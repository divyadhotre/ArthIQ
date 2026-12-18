import { ArthIQApiClient, ArthIQApiError } from "@arthiq/api-client";
import type {
  TransactionCreateRequest,
  TransactionResponse,
  TransactionUpdateRequest,
} from "@arthiq/shared-types";
import {
  generateLocalOperationId,
  type OfflineTransactionOperation,
} from "../storage/offlineStore";

export interface SyncBatchSummary {
  updatedOps: OfflineTransactionOperation[];
  syncedCount: number;
  failedCount: number;
  conflictCount: number;
  authExpired: boolean;
}

export function createOfflineDraftOperation(
  payload: TransactionCreateRequest,
  options: { saveAsDraftOnly?: boolean } = {},
): OfflineTransactionOperation {
  const localId = generateLocalOperationId();
  const now = new Date().toISOString();
  return {
    localId,
    opType: "create_transaction",
    status: options.saveAsDraftOnly ? "local_draft" : "pending_sync",
    // Generated once at draft creation so retries never create duplicates on server
    idempotencyKey: `android_${localId}`,
    targetTransactionId: null,
    expectedUpdatedAt: null,
    createPayload: payload,
    updatePayload: null,
    serverSnapshot: null,
    syncedTransactionId: null,
    errorMessage: null,
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function createOfflineUpdateOperation(
  existing: TransactionResponse,
  payload: TransactionUpdateRequest,
  options: { saveAsDraftOnly?: boolean } = {},
): OfflineTransactionOperation {
  const localId = generateLocalOperationId();
  const now = new Date().toISOString();
  return {
    localId,
    opType: "update_transaction",
    status: options.saveAsDraftOnly ? "local_draft" : "pending_sync",
    idempotencyKey: `android_upd_${localId}`,
    targetTransactionId: existing.id,
    expectedUpdatedAt: existing.updated_at,
    createPayload: null,
    updatePayload: payload,
    serverSnapshot: existing,
    syncedTransactionId: null,
    errorMessage: null,
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function queueDraftForSync(
  ops: OfflineTransactionOperation[],
  localId: string,
): OfflineTransactionOperation[] {
  const now = new Date().toISOString();
  return ops.map((op) =>
    op.localId === localId && (op.status === "local_draft" || op.status === "sync_failed")
      ? { ...op, status: "pending_sync", errorMessage: null, updatedAt: now }
      : op,
  );
}

/**
 * Flush pending and previously failed (when includeRetries=true) operations FIFO.
 * Never submits "local_draft" or unresolved "conflict" records automatically.
 */
export async function syncOfflineOperations(
  ops: OfflineTransactionOperation[],
  client: ArthIQApiClient,
  options: {
    includeRetries?: boolean;
    onUnauthorizedRefresh?: () => Promise<boolean>;
  } = {},
): Promise<SyncBatchSummary> {
  const { includeRetries = true, onUnauthorizedRefresh } = options;
  const updatedOps: OfflineTransactionOperation[] = [...ops];
  let syncedCount = 0;
  let failedCount = 0;
  let conflictCount = 0;
  let authExpired = false;

  for (let i = 0; i < updatedOps.length; i++) {
    const op = updatedOps[i];
    if (!op) continue;
    const eligible =
      op.status === "pending_sync" || (includeRetries && op.status === "sync_failed");
    if (!eligible) {
      if (op.status === "conflict") conflictCount += 1;
      continue;
    }

    const attemptExec = async (): Promise<TransactionResponse> => {
      if (op.opType === "create_transaction" && op.createPayload) {
        const res = await client.createTransaction(op.createPayload, op.idempotencyKey);
        return res.transaction;
      }
      if (op.opType === "update_transaction" && op.targetTransactionId && op.updatePayload) {
        return client.updateTransaction(op.targetTransactionId, {
          ...op.updatePayload,
          expected_updated_at: op.expectedUpdatedAt,
        });
      }
      throw new Error("Malformed offline operation payload.");
    };

    try {
      let syncedTx: TransactionResponse;
      try {
        syncedTx = await attemptExec();
      } catch (err) {
        if (err instanceof ArthIQApiError && err.status === 401 && onUnauthorizedRefresh) {
          const refreshed = await onUnauthorizedRefresh();
          if (refreshed) {
            syncedTx = await attemptExec();
          } else {
            authExpired = true;
            updatedOps[i] = {
              ...op,
              status: "sync_failed",
              errorMessage: "Session expired. Sign in again to safely retry queued entry.",
              retryCount: op.retryCount + 1,
              updatedAt: new Date().toISOString(),
            };
            failedCount += 1;
            break;
          }
        } else {
          throw err;
        }
      }

      updatedOps[i] = {
        ...op,
        status: "synced",
        syncedTransactionId: syncedTx.id,
        serverSnapshot: syncedTx,
        errorMessage: null,
        updatedAt: new Date().toISOString(),
      };
      syncedCount += 1;
    } catch (err) {
      const now = new Date().toISOString();
      if (err instanceof ArthIQApiError && err.status === 409 && op.targetTransactionId) {
        let latestServer: TransactionResponse | null = op.serverSnapshot;
        try {
          latestServer = await client.getTransaction(op.targetTransactionId);
        } catch {
          // Keep stored snapshot if live fetch transiently fails
        }
        updatedOps[i] = {
          ...op,
          status: "conflict",
          serverSnapshot: latestServer,
          errorMessage: err.message,
          updatedAt: now,
        };
        conflictCount += 1;
      } else {
        const message =
          err instanceof Error ? err.message : "Network unavailable; entry preserved offline.";
        updatedOps[i] = {
          ...op,
          status: "sync_failed",
          errorMessage: message,
          retryCount: op.retryCount + 1,
          updatedAt: now,
        };
        failedCount += 1;
      }
    }
  }

  return { updatedOps, syncedCount, failedCount, conflictCount, authExpired };
}
