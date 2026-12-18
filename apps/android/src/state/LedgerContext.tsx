import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import NetInfo from "@react-native-community/netinfo";
import { ArthIQApiError } from "@arthiq/api-client";
import type {
  AccountResponse,
  BudgetResponse,
  CategoryResponse,
  TransactionCreateRequest,
  TransactionResponse,
  TransactionSummaryResponse,
  TransactionUpdateRequest,
} from "@arthiq/shared-types";
import {
  loadLedgerCache,
  loadOfflineOperations,
  saveLedgerCache,
  saveOfflineOperations,
  type OfflineTransactionOperation,
} from "../storage/offlineStore";
import {
  createOfflineDraftOperation,
  createOfflineUpdateOperation,
  queueDraftForSync,
  syncOfflineOperations,
} from "../sync/syncEngine";
import { getErrorMessage } from "../utils/money";
import { useAuth } from "./AuthContext";

export interface LedgerContextValue {
  isOnline: boolean;
  loading: boolean;
  syncing: boolean;
  error: string | null;
  lastSyncedAt: string | null;
  accounts: AccountResponse[];
  transactions: TransactionResponse[];
  categories: CategoryResponse[];
  budgets: BudgetResponse[];
  summary: TransactionSummaryResponse | null;
  offlineOps: OfflineTransactionOperation[];
  pendingCount: number;
  conflictCount: number;
  refreshAll: () => Promise<void>;
  submitTransaction: (
    payload: TransactionCreateRequest,
    options?: { saveAsDraftOnly?: boolean },
  ) => Promise<{ mode: "online" | "queued" | "draft"; message: string }>;
  submitTransactionEdit: (
    existing: TransactionResponse,
    payload: TransactionUpdateRequest,
    options?: { saveAsDraftOnly?: boolean },
  ) => Promise<{ mode: "online" | "queued" | "draft" | "conflict"; message: string }>;
  queueDraft: (localId: string) => Promise<void>;
  syncNow: () => Promise<{ syncedCount: number; failedCount: number; conflictCount: number }>;
  resolveConflictKeepServer: (localId: string) => Promise<void>;
  resolveConflictForceMine: (localId: string) => Promise<void>;
  discardOperation: (localId: string) => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

function isLikelyNetworkFailure(err: unknown): boolean {
  if (err instanceof ArthIQApiError) {
    return err.status >= 500 || err.status === 0;
  }
  return true;
}

export function LedgerProvider({ children }: { children: ReactNode }) {
  const { user, client, withAuthRetry, refreshSession } = useAuth();

  const [isOnline, setIsOnline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [transactions, setTransactions] = useState<TransactionResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [budgets, setBudgets] = useState<BudgetResponse[]>([]);
  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(null);
  const [offlineOps, setOfflineOps] = useState<OfflineTransactionOperation[]>([]);

  const opsRef = useRef<OfflineTransactionOperation[]>([]);
  const prevOnlineRef = useRef<boolean>(true);
  const syncingRef = useRef<boolean>(false);

  const persistOps = useCallback(
    async (nextOps: OfflineTransactionOperation[]) => {
      opsRef.current = nextOps;
      setOfflineOps(nextOps);
      if (user) {
        await saveOfflineOperations(user.id, nextOps);
      }
    },
    [user],
  );

  const refreshAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [acctRes, txRes, sumRes, catRes, budRes] = await withAuthRetry(() =>
        Promise.all([
          client.listAccounts(false),
          client.listTransactions("limit=100"),
          client.getTransactionSummary(),
          client.listCategories(),
          client.listBudgets(false),
        ]),
      );
      const nowIso = new Date().toISOString();
      setAccounts(acctRes.items);
      setTransactions(txRes.items);
      setSummary(sumRes);
      setCategories(catRes);
      setBudgets(budRes.items);
      setLastSyncedAt(nowIso);
      await saveLedgerCache(user.id, {
        accounts: acctRes.items,
        transactions: txRes.items,
        categories: catRes,
        budgets: budRes.items,
        summary: sumRes,
        lastSyncedAt: nowIso,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user, withAuthRetry]);

  const syncNow = useCallback(async () => {
    if (!user || syncingRef.current) {
      return { syncedCount: 0, failedCount: 0, conflictCount: 0 };
    }
    syncingRef.current = true;
    setSyncing(true);
    try {
      const result = await syncOfflineOperations(opsRef.current, client, {
        includeRetries: true,
        onUnauthorizedRefresh: refreshSession,
      });
      await persistOps(result.updatedOps);
      if (result.syncedCount > 0) {
        await refreshAll();
      }
      return {
        syncedCount: result.syncedCount,
        failedCount: result.failedCount,
        conflictCount: result.conflictCount,
      };
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [client, persistOps, refreshAll, refreshSession, user]);

  // Hydrate cached snapshots & persisted drafts whenever authenticated user changes
  useEffect(() => {
    if (!user) {
      setAccounts([]);
      setTransactions([]);
      setCategories([]);
      setBudgets([]);
      setSummary(null);
      setOfflineOps([]);
      opsRef.current = [];
      return;
    }

    let active = true;
    (async () => {
      const [cache, storedOps] = await Promise.all([
        loadLedgerCache(user.id),
        loadOfflineOperations(user.id),
      ]);
      if (!active) return;
      setAccounts(cache.accounts);
      setTransactions(cache.transactions);
      setCategories(cache.categories);
      setBudgets(cache.budgets);
      setSummary(cache.summary);
      setLastSyncedAt(cache.lastSyncedAt);
      opsRef.current = storedOps;
      setOfflineOps(storedOps);

      const net = await NetInfo.fetch();
      const onlineNow = Boolean(net.isConnected && net.isInternetReachable !== false);
      if (!active) return;
      setIsOnline(onlineNow);
      prevOnlineRef.current = onlineNow;
      if (onlineNow) {
        await refreshAll();
        if (storedOps.some((o) => o.status === "pending_sync")) {
          await syncNow();
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [refreshAll, syncNow, user]);

  // Connectivity listener: auto-sync pending queue when returning online
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const onlineNow = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(onlineNow);
      if (!prevOnlineRef.current && onlineNow && user) {
        void syncNow();
      }
      prevOnlineRef.current = onlineNow;
    });
    return () => unsubscribe();
  }, [syncNow, user]);

  const submitTransaction = useCallback(
    async (
      payload: TransactionCreateRequest,
      options: { saveAsDraftOnly?: boolean } = {},
    ): Promise<{ mode: "online" | "queued" | "draft"; message: string }> => {
      if (options.saveAsDraftOnly) {
        const draft = createOfflineDraftOperation(payload, { saveAsDraftOnly: true });
        await persistOps([draft, ...opsRef.current]);
        return {
          mode: "draft",
          message: "Saved locally as draft. Tap Sync when ready to commit.",
        };
      }

      const queuedOp = createOfflineDraftOperation(payload, { saveAsDraftOnly: false });
      if (!isOnline) {
        await persistOps([queuedOp, ...opsRef.current]);
        return {
          mode: "queued",
          message: "Offline: queued with idempotency key and will sync automatically.",
        };
      }

      try {
        await withAuthRetry(() => client.createTransaction(payload, queuedOp.idempotencyKey));
        await refreshAll();
        return { mode: "online", message: "Transaction saved to PostgreSQL ledger." };
      } catch (err) {
        if (isLikelyNetworkFailure(err)) {
          const failedOp: OfflineTransactionOperation = {
            ...queuedOp,
            status: "sync_failed",
            errorMessage: getErrorMessage(err),
            retryCount: 1,
          };
          await persistOps([failedOp, ...opsRef.current]);
          return {
            mode: "queued",
            message: "Network issue detected: transaction preserved offline for safe retry.",
          };
        }
        throw err;
      }
    },
    [client, isOnline, persistOps, refreshAll, withAuthRetry],
  );

  const submitTransactionEdit = useCallback(
    async (
      existing: TransactionResponse,
      payload: TransactionUpdateRequest,
      options: { saveAsDraftOnly?: boolean } = {},
    ): Promise<{ mode: "online" | "queued" | "draft" | "conflict"; message: string }> => {
      if (options.saveAsDraftOnly) {
        const draft = createOfflineUpdateOperation(existing, payload, { saveAsDraftOnly: true });
        await persistOps([draft, ...opsRef.current]);
        return { mode: "draft", message: "Saved edit as local draft." };
      }

      const op = createOfflineUpdateOperation(existing, payload, { saveAsDraftOnly: false });
      if (!isOnline) {
        await persistOps([op, ...opsRef.current]);
        return {
          mode: "queued",
          message: "Offline: update queued with version check.",
        };
      }

      try {
        await withAuthRetry(() =>
          client.updateTransaction(existing.id, {
            ...payload,
            expected_updated_at: existing.updated_at,
          }),
        );
        await refreshAll();
        return { mode: "online", message: "Transaction updated in PostgreSQL ledger." };
      } catch (err) {
        if (err instanceof ArthIQApiError && err.status === 409) {
          let latest: TransactionResponse = existing;
          try {
            latest = await client.getTransaction(existing.id);
          } catch {
            // Retain existing snapshot
          }
          const conflictOp: OfflineTransactionOperation = {
            ...op,
            status: "conflict",
            serverSnapshot: latest,
            errorMessage: err.message,
          };
          await persistOps([conflictOp, ...opsRef.current]);
          return {
            mode: "conflict",
            message: "Server version changed while editing. Please review conflict.",
          };
        }
        if (isLikelyNetworkFailure(err)) {
          const failedOp: OfflineTransactionOperation = {
            ...op,
            status: "sync_failed",
            errorMessage: getErrorMessage(err),
            retryCount: 1,
          };
          await persistOps([failedOp, ...opsRef.current]);
          return {
            mode: "queued",
            message: "Network issue detected: edit preserved offline for safe retry.",
          };
        }
        throw err;
      }
    },
    [client, isOnline, persistOps, refreshAll, withAuthRetry],
  );

  const queueDraft = useCallback(
    async (localId: string) => {
      const next = queueDraftForSync(opsRef.current, localId);
      await persistOps(next);
      if (isOnline) {
        await syncNow();
      }
    },
    [isOnline, persistOps, syncNow],
  );

  const resolveConflictKeepServer = useCallback(
    async (localId: string) => {
      const next = opsRef.current.filter((op) => op.localId !== localId);
      await persistOps(next);
      if (isOnline) {
        await refreshAll();
      }
    },
    [isOnline, persistOps, refreshAll],
  );

  const resolveConflictForceMine = useCallback(
    async (localId: string) => {
      const target = opsRef.current.find((op) => op.localId === localId);
      if (!target) return;
      const refreshedTimestamp = target.serverSnapshot?.updated_at ?? null;
      const next = opsRef.current.map((op) =>
        op.localId === localId
          ? {
              ...op,
              status: "pending_sync" as const,
              expectedUpdatedAt: refreshedTimestamp,
              errorMessage: null,
              updatedAt: new Date().toISOString(),
            }
          : op,
      );
      await persistOps(next);
      if (isOnline) {
        await syncNow();
      }
    },
    [isOnline, persistOps, syncNow],
  );

  const discardOperation = useCallback(
    async (localId: string) => {
      const next = opsRef.current.filter((op) => op.localId !== localId);
      await persistOps(next);
    },
    [persistOps],
  );

  const pendingCount = useMemo(
    () =>
      offlineOps.filter(
        (o) =>
          o.status === "local_draft" || o.status === "pending_sync" || o.status === "sync_failed",
      ).length,
    [offlineOps],
  );
  const conflictCount = useMemo(
    () => offlineOps.filter((o) => o.status === "conflict").length,
    [offlineOps],
  );

  const value = useMemo<LedgerContextValue>(
    () => ({
      isOnline,
      loading,
      syncing,
      error,
      lastSyncedAt,
      accounts,
      transactions,
      categories,
      budgets,
      summary,
      offlineOps,
      pendingCount,
      conflictCount,
      refreshAll,
      submitTransaction,
      submitTransactionEdit,
      queueDraft,
      syncNow,
      resolveConflictKeepServer,
      resolveConflictForceMine,
      discardOperation,
    }),
    [
      isOnline,
      loading,
      syncing,
      error,
      lastSyncedAt,
      accounts,
      transactions,
      categories,
      budgets,
      summary,
      offlineOps,
      pendingCount,
      conflictCount,
      refreshAll,
      submitTransaction,
      submitTransactionEdit,
      queueDraft,
      syncNow,
      resolveConflictKeepServer,
      resolveConflictForceMine,
      discardOperation,
    ],
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) {
    throw new Error("useLedger must be used within LedgerProvider");
  }
  return ctx;
}
