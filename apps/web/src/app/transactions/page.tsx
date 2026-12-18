"use client";

import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type {
  AccountResponse,
  CategoryResponse,
  TransactionResponse,
  TransactionType,
} from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterBar } from "@/components/ui/FilterBar";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { getPublicApiBaseUrl, useRequireAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

const PAGE_SIZE = 20;

interface TxHistoryRow {
  id: string;
  change_type: string;
  changed_fields: Record<string, unknown>;
  reason: string | null;
  changed_at: string;
}

export default function TransactionsPage() {
  const { user, accessToken, loading: authLoading, client } = useRequireAuth();

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [rows, setRows] = useState<TransactionResponse[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newType, setNewType] = useState<TransactionType>("expense");
  const [newAcctId, setNewAcctId] = useState("");
  const [newDestAcctId, setNewDestAcctId] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newMerchant, setNewMerchant] = useState("");
  const [newCatId, setNewCatId] = useState("");
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newLinkedId, setNewLinkedId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail & Edit drawer
  const [selected, setSelected] = useState<TransactionResponse | null>(null);
  const [editDesc, setEditDesc] = useState("");
  const [editMerchant, setEditMerchant] = useState("");
  const [editCatId, setEditCatId] = useState("");
  const [editReason, setEditReason] = useState("");
  const [history, setHistory] = useState<TxHistoryRow[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadMeta = useCallback(async () => {
    if (!user) return;
    const [acctRes, catRes] = await Promise.all([
      client.listAccounts(true),
      client.listCategories(),
    ]);
    setAccounts(acctRes.items);
    setCategories(catRes);
    const activeFirst = acctRes.items.find((a) => !a.is_archived);
    if (activeFirst && !newAcctId) {
      setNewAcctId(activeFirst.id);
    }
  }, [client, newAcctId, user]);

  const loadTransactions = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));
      if (search.trim()) params.set("q", search.trim());
      if (typeFilter !== "all") params.set("transaction_type", typeFilter);
      if (accountFilter !== "all") params.set("account_id", accountFilter);
      if (categoryFilter !== "all") params.set("category_id", categoryFilter);
      if (dateFrom) params.set("date_from", `${dateFrom}T00:00:00Z`);
      if (dateTo) params.set("date_to", `${dateTo}T23:59:59Z`);

      const res = await client.listTransactions(params.toString());
      setRows(res.items);
      setTotal(res.total);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [accountFilter, categoryFilter, client, dateFrom, dateTo, offset, search, typeFilter, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadMeta();
    }
  }, [authLoading, user, loadMeta]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadTransactions();
    }
  }, [authLoading, user, loadTransactions]);

  const acctMap = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const openDetail = async (tx: TransactionResponse) => {
    setSelected(tx);
    setEditDesc(tx.description);
    setEditMerchant(tx.merchant_name ?? "");
    setEditCatId(tx.category_id ?? "");
    setEditReason("");
    setHistory([]);
    if (accessToken) {
      try {
        const res = await fetch(`${getPublicApiBaseUrl()}/transactions/${tx.id}/history`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (res.ok) {
          setHistory((await res.json()) as TxHistoryRow[]);
        }
      } catch {
        // Non-fatal
      }
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newAcctId) {
      setFormError("Select an account.");
      return;
    }
    if (!/^\d+(\.\d{1,4})?$/.test(newAmount.trim()) || Number(newAmount) <= 0) {
      setFormError("Amount must be a positive decimal (up to 4 decimals).");
      return;
    }
    setSubmitting(true);
    try {
      await client.createTransaction(
        {
          account_id: newAcctId,
          counterparty_account_id: newType === "transfer" ? newDestAcctId || null : null,
          amount: newAmount.trim(),
          currency: "INR",
          transaction_type: newType,
          merchant_name: newMerchant.trim() || null,
          description: newDesc.trim(),
          category_id: newCatId || null,
          linked_transaction_id:
            (newType === "refund" || newType === "reversal") && newLinkedId.trim()
              ? newLinkedId.trim()
              : null,
          transaction_date: `${newDate}T12:00:00Z`,
        },
        `web-tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      );
      setCreateOpen(false);
      setNewAmount("");
      setNewDesc("");
      setNewMerchant("");
      setNewLinkedId("");
      setBannerMsg("Transaction recorded in PostgreSQL ledger.");
      await loadTransactions();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSavingEdit(true);
    try {
      const updated = await client.updateTransaction(selected.id, {
        description: editDesc.trim(),
        merchant_name: editMerchant.trim() || null,
        category_id: editCatId || null,
        reason: editReason.trim() || null,
      });
      setBannerMsg("Transaction updated and change logged in audit history.");
      await loadTransactions();
      await openDetail(updated);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleVoid = async (tx: TransactionResponse) => {
    setSavingEdit(true);
    try {
      const voided = await client.voidTransaction(tx.id, "Voided from Web Ledger");
      setBannerMsg("Transaction safely voided (audit history preserved).");
      await loadTransactions();
      await openDetail(voided);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const columns: readonly TableColumn<TransactionResponse>[] = [
    {
      key: "date",
      header: "Date",
      render: (r) => (
        <span className="tnum">
          {new Date(r.transaction_date).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
        </span>
      ),
    },
    {
      key: "desc",
      header: "Merchant & Description",
      render: (r) => (
        <div>
          <div style={{ fontWeight: 500 }}>{r.merchant_name || r.description}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {acctMap.get(r.account_id) ?? "Account"} · {r.description}
          </div>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      hideOnMobile: true,
      render: (r) => (r.category_id && catMap.get(r.category_id)) || "Uncategorized",
    },
    {
      key: "type",
      header: "Type / Status",
      hideOnMobile: true,
      render: (r) => (
        <div style={{ display: "flex", gap: 6 }}>
          <Badge tone={r.transaction_type === "transfer" ? "info" : "neutral"}>
            {r.transaction_type}
          </Badge>
          {r.status === "voided" && <Badge tone="error">voided</Badge>}
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (r) => (
        <MoneyText amount={r.amount} currency={r.currency} transactionType={r.transaction_type} />
      ),
    },
  ];

  const activeAccounts = accounts.filter((a) => !a.is_archived);

  return (
    <AppShell
      pageTitle="Transactions & Ledger"
      pageSubtitle="Search, filter, categorize, transfer, refund, and audit every verified entry"
      headerActions={
        <Button
          variant="primary"
          size="sm"
          onClick={() => setCreateOpen(true)}
          disabled={activeAccounts.length === 0}
        >
          + Add transaction
        </Button>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {bannerMsg && (
          <NoticeBanner
            tone="success"
            title={bannerMsg}
            action={
              <Button variant="ghost" size="sm" onClick={() => setBannerMsg(null)}>
                Dismiss
              </Button>
            }
          />
        )}

        <FilterBar
          searchValue={search}
          onSearchChange={(v) => {
            setOffset(0);
            setSearch(v);
          }}
          typeValue={typeFilter}
          onTypeChange={(v) => {
            setOffset(0);
            setTypeFilter(v);
          }}
          typeOptions={[
            { value: "all", label: "All Types" },
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
            { value: "transfer", label: "Internal Transfer" },
            { value: "refund", label: "Refund" },
            { value: "reversal", label: "Reversal" },
            { value: "adjustment", label: "Adjustment" },
          ]}
          extraActions={
            <>
              <div style={{ minWidth: 160 }}>
                <Select
                  label="Account"
                  value={accountFilter}
                  onChange={(e) => {
                    setOffset(0);
                    setAccountFilter(e.target.value);
                  }}
                  options={[
                    { value: "all", label: "All Accounts" },
                    ...accounts.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                />
              </div>
              <div style={{ minWidth: 160 }}>
                <Select
                  label="Category"
                  value={categoryFilter}
                  onChange={(e) => {
                    setOffset(0);
                    setCategoryFilter(e.target.value);
                  }}
                  options={[
                    { value: "all", label: "All Categories" },
                    ...categories.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>
              <div style={{ minWidth: 140 }}>
                <Input
                  label="From"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setOffset(0);
                    setDateFrom(e.target.value);
                  }}
                />
              </div>
              <div style={{ minWidth: 140 }}>
                <Input
                  label="To"
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setOffset(0);
                    setDateTo(e.target.value);
                  }}
                />
              </div>
            </>
          }
          onReset={() => {
            setOffset(0);
            setSearch("");
            setTypeFilter("all");
            setAccountFilter("all");
            setCategoryFilter("all");
            setDateFrom("");
            setDateTo("");
          }}
        />

        {loading ? (
          <LoadingState rows={5} />
        ) : errorMsg ? (
          <ErrorState message={errorMsg} onRetry={() => void loadTransactions()} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No matching transactions"
            description="Adjust your filters or add/import verified transactions."
          />
        ) : (
          <DataCard>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(r) => r.id}
              onRowClick={(r) => void openDetail(r)}
            />
            <div
              className="tnum"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 14,
                fontSize: 12.5,
                color: "var(--text-secondary)",
              }}
            >
              <span>
                Showing {offset + 1}–{Math.min(offset + rows.length, total)} of {total}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => setOffset((o) => o + PAGE_SIZE)}
                >
                  Next
                </Button>
              </div>
            </div>
          </DataCard>
        )}
      </div>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Verified Transaction"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-tx-form" variant="primary" loading={submitting}>
              Create entry
            </Button>
          </>
        }
      >
        <form id="add-tx-form" onSubmit={handleCreate} style={{ display: "grid", gap: 12 }}>
          {formError && <NoticeBanner tone="error" title="Error" description={formError} />}
          <Select
            label="Transaction Type"
            value={newType}
            onChange={(e) => setNewType(e.target.value as TransactionType)}
            options={[
              { value: "expense", label: "Expense" },
              { value: "income", label: "Income" },
              { value: "transfer", label: "Internal Transfer" },
              { value: "refund", label: "Refund" },
              { value: "reversal", label: "Reversal" },
              { value: "adjustment", label: "Adjustment" },
            ]}
          />
          <Select
            label={newType === "transfer" ? "Source Account" : "Account"}
            value={newAcctId}
            onChange={(e) => setNewAcctId(e.target.value)}
            options={activeAccounts.map((a) => ({ value: a.id, label: a.name }))}
          />
          {newType === "transfer" && (
            <Select
              label="Destination Account"
              value={newDestAcctId}
              onChange={(e) => setNewDestAcctId(e.target.value)}
              options={[
                { value: "", label: "Select destination…" },
                ...activeAccounts
                  .filter((a) => a.id !== newAcctId)
                  .map((a) => ({ value: a.id, label: a.name })),
              ]}
            />
          )}
          {(newType === "refund" || newType === "reversal") && (
            <Input
              label={`Linked Original Transaction ID (${newType === "reversal" ? "required" : "optional"})`}
              value={newLinkedId}
              onChange={(e) => setNewLinkedId(e.target.value)}
              placeholder="UUID of original transaction"
              monospace
            />
          )}
          <Input
            label="Amount (INR)"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            placeholder="450.00"
            monospace
            required
          />
          <Input
            label="Date"
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            required
          />
          <Input
            label="Description"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="UPI payment or narration"
            required
          />
          <Input
            label="Merchant (optional)"
            value={newMerchant}
            onChange={(e) => setNewMerchant(e.target.value)}
            placeholder="Swiggy"
          />
          <Select
            label="Category"
            value={newCatId}
            onChange={(e) => setNewCatId(e.target.value)}
            options={[
              { value: "", label: "Uncategorized" },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </form>
      </Dialog>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Transaction Detail & Audit"
        subtitle={selected ? acctMap.get(selected.account_id) ?? selected.account_id : undefined}
      >
        {selected && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <MoneyText
              amount={selected.amount}
              currency={selected.currency}
              transactionType={selected.transaction_type}
              size="hero"
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Badge tone="brand">{selected.transaction_type}</Badge>
              <Badge tone={selected.status === "voided" ? "error" : "neutral"}>
                {selected.status}
              </Badge>
              <Badge tone="info">{selected.source}</Badge>
            </div>

            <form onSubmit={handleSaveEdit} style={{ display: "grid", gap: 10 }}>
              <Input
                label="Description"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                disabled={selected.status === "voided"}
              />
              <Input
                label="Merchant"
                value={editMerchant}
                onChange={(e) => setEditMerchant(e.target.value)}
                disabled={selected.status === "voided"}
              />
              <Select
                label="Category"
                value={editCatId}
                onChange={(e) => setEditCatId(e.target.value)}
                disabled={selected.status === "voided"}
                options={[
                  { value: "", label: "Uncategorized" },
                  ...categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
              <Input
                label="Change Reason (Audit note)"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g., Corrected merchant category"
                disabled={selected.status === "voided"}
              />
              {selected.status !== "voided" && (
                <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                  <Button type="submit" variant="primary" size="sm" loading={savingEdit}>
                    Save changes
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => void handleVoid(selected)}
                    disabled={savingEdit}
                  >
                    Void transaction
                  </Button>
                </div>
              )}
            </form>

            <div style={{ borderTop: "1px solid var(--border-default)", paddingTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                Immutable Change History ({history.length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12 }}>
                {history.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      backgroundColor: "var(--bg-elevated)",
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>
                      {h.change_type} · {new Date(h.changed_at).toLocaleString("en-IN")}
                    </div>
                    {h.reason && <div style={{ color: "var(--text-secondary)" }}>{h.reason}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
