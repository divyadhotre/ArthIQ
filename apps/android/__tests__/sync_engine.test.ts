import { ArthIQApiClient, ArthIQApiError } from "@arthiq/api-client";
import type { TransactionResponse } from "@arthiq/shared-types";
import {
  loadLedgerCache,
  loadOfflineOperations,
  purgeOfflineCacheOnLogout,
  saveLedgerCache,
  saveOfflineOperations,
} from "../src/storage/offlineStore";
import {
  createOfflineDraftOperation,
  createOfflineUpdateOperation,
  queueDraftForSync,
  syncOfflineOperations,
} from "../src/sync/syncEngine";

const sampleTx: TransactionResponse = {
  id: "tx-1",
  account_id: "acc-1",
  counterparty_account_id: null,
  amount: "450.0000",
  currency: "INR",
  transaction_type: "expense",
  direction: "debit",
  merchant_id: null,
  merchant_name: "Swiggy",
  description: "Lunch order",
  category_id: null,
  transaction_date: "2026-12-18T12:00:00Z",
  posting_date: null,
  status: "posted",
  source: "manual",
  linked_transaction_id: null,
  transfer_group_id: null,
  user_confirmed: true,
  notes: null,
  created_at: "2026-12-18T12:00:00Z",
  updated_at: "2026-12-18T12:00:00Z",
};

describe("Offline Drafts, Idempotency & Conflict Sync Engine", () => {
  it("keeps local_draft untouched, preserves idempotency keys on network retry, and syncs cleanly", async () => {
    const draft = createOfflineDraftOperation(
      {
        account_id: "acc-1",
        amount: "220.00",
        transaction_type: "expense",
        description: "Local draft snack",
        transaction_date: "2026-12-18T12:00:00Z",
      },
      { saveAsDraftOnly: true },
    );
    const queued = createOfflineDraftOperation({
      account_id: "acc-1",
      amount: "450.00",
      transaction_type: "expense",
      description: "Metro top-up",
      transaction_date: "2026-12-18T12:00:00Z",
    });

    const createMock = jest
      .fn()
      .mockRejectedValueOnce(new Error("Network request failed"))
      .mockResolvedValueOnce({ transaction: sampleTx, paired_transaction: null });

    const client = {
      createTransaction: createMock,
    } as unknown as ArthIQApiClient;

    // 1. Offline/transient network failure preserves data and marks sync_failed; local_draft untouched
    const first = await syncOfflineOperations([draft, queued], client);
    expect(first.syncedCount).toBe(0);
    expect(first.failedCount).toBe(1);
    expect(first.updatedOps[0]?.status).toBe("local_draft");
    expect(first.updatedOps[1]?.status).toBe("sync_failed");
    expect(first.updatedOps[1]?.createPayload?.description).toBe("Metro top-up");

    // 2. Retry reuses identical idempotencyKey so backend never double-creates
    const second = await syncOfflineOperations(first.updatedOps, client);
    expect(second.syncedCount).toBe(1);
    expect(second.updatedOps[1]?.status).toBe("synced");
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0]?.[1]).toBe(queued.idempotencyKey);
    expect(createMock.mock.calls[1]?.[1]).toBe(queued.idempotencyKey);

    // 3. Explicit queueDraftForSync promotes local_draft -> pending_sync
    const promoted = queueDraftForSync(second.updatedOps, draft.localId);
    expect(promoted[0]?.status).toBe("pending_sync");
  });

  it("refreshes expired token on 401 and explicitly flags 409 server conflicts", async () => {
    const updOp = createOfflineUpdateOperation(sampleTx, {
      description: "Edited offline lunch",
    });

    const refreshMock = jest.fn(async () => true);
    const updatedServerTx: TransactionResponse = {
      ...sampleTx,
      description: "Edited on web",
      updated_at: "2026-12-18T13:00:00Z",
    };

    const client401Then409 = {
      updateTransaction: jest
        .fn()
        .mockRejectedValueOnce(new ArthIQApiError(401, "AUTHENTICATION_FAILED", "Expired JWT"))
        .mockRejectedValueOnce(
          new ArthIQApiError(409, "CONFLICT_STALE_UPDATE", "Server record modified"),
        ),
      getTransaction: jest.fn(async () => updatedServerTx),
    } as unknown as ArthIQApiClient;

    const result = await syncOfflineOperations([updOp], client401Then409, {
      onUnauthorizedRefresh: refreshMock,
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(result.conflictCount).toBe(1);
    expect(result.updatedOps[0]?.status).toBe("conflict");
    expect(result.updatedOps[0]?.serverSnapshot?.description).toBe("Edited on web");
    expect(result.updatedOps[0]?.updatePayload?.description).toBe("Edited offline lunch");
  });

  it("purges plaintext AsyncStorage ledger cache on logout while preserving unsynced offline drafts unless revoked all", async () => {
    const uid = "u-sec-purge-1";
    await saveLedgerCache(uid, {
      accounts: [],
      transactions: [sampleTx],
      categories: [],
      budgets: [],
      summary: null,
      lastSyncedAt: "2026-12-18T12:00:00Z",
    });
    const pendingDraft = createOfflineDraftOperation({
      account_id: "acc-1",
      amount: "99.00",
      transaction_type: "expense",
      description: "Pending unsynced entry",
      transaction_date: "2026-12-18T12:00:00Z",
    });
    await saveOfflineOperations(uid, [pendingDraft]);

    // Standard logout removes cached ledger snapshot immediately but keeps unsynced queue
    await purgeOfflineCacheOnLogout(uid, false);
    const cacheAfterLogout = await loadLedgerCache(uid);
    expect(cacheAfterLogout.transactions).toEqual([]);
    expect((await loadOfflineOperations(uid)).length).toBe(1);

    // Revoke-all purges offline queue too
    await purgeOfflineCacheOnLogout(uid, true);
    expect((await loadOfflineOperations(uid)).length).toBe(0);
  });
});
