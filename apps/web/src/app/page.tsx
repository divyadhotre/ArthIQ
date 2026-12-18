"use client";

import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import type {
  AccountResponse,
  CategoryResponse,
  TransactionResponse,
  TransactionSummaryResponse,
  TransactionType,
} from "@arthiq/shared-types";
import { CashFlowBarChart, type MonthlyCashFlowBar } from "@/components/charts/CashFlowBarChart";
import {
  CategoryDistributionBars,
  type CategorySlice,
} from "@/components/charts/CategoryDistributionBars";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ChartContainer } from "@/components/ui/ChartContainer";
import { DataCard } from "@/components/ui/DataCard";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { DateRangeSelector, type DateRangePreset } from "@/components/ui/DateRangeSelector";
import { Dialog } from "@/components/ui/Dialog";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { formatIndianMoney } from "@/lib/formatMoney";
import {
  decimalToIntegerRupees,
  getErrorMessage,
  sumDecimalStrings,
} from "@/lib/moneyHelpers";

function getWindowStartIso(preset: DateRangePreset): string | undefined {
  const now = new Date();
  if (preset === "last_30d") {
    return new Date(now.getTime() - 30 * 86400_000).toISOString();
  }
  if (preset === "last_90d") {
    return new Date(now.getTime() - 90 * 86400_000).toISOString();
  }
  if (preset === "current_cycle") {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  }
  return undefined;
}

export default function OverviewDashboardPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [range, setRange] = useState<DateRangePreset>("last_90d");
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [transactions, setTransactions] = useState<TransactionResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedTxn, setSelectedTxn] = useState<TransactionResponse | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [txType, setTxType] = useState<TransactionType>("expense");
  const [txAccountId, setTxAccountId] = useState("");
  const [txDestAccountId, setTxDestAccountId] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDescription, setTxDescription] = useState("");
  const [txMerchant, setTxMerchant] = useState("");
  const [txCategoryId, setTxCategoryId] = useState("");
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txFormError, setTxFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const startIso = getWindowStartIso(range);
      const summaryQuery = startIso ? `date_from=${encodeURIComponent(startIso)}` : "";
      const listQuery = startIso
        ? `limit=100&date_from=${encodeURIComponent(startIso)}`
        : "limit=100";

      const [acctRes, txRes, sumRes, catRes] = await Promise.all([
        client.listAccounts(false),
        client.listTransactions(listQuery),
        client.getTransactionSummary(summaryQuery),
        client.listCategories(),
      ]);
      setAccounts(acctRes.items);
      setTransactions(txRes.items);
      setSummary(sumRes);
      setCategories(catRes);
      if (acctRes.items[0] && !txAccountId) {
        setTxAccountId(acctRes.items[0].id);
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, range, txAccountId, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadData();
    }
  }, [authLoading, user, loadData]);

  const catNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );
  const acctNameById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts],
  );

  const totalTrackedBalance = useMemo(
    () => sumDecimalStrings(accounts.map((a) => a.balances.ledger_balance)),
    [accounts],
  );

  const monthlyBars = useMemo<MonthlyCashFlowBar[]>(() => {
    const map = new Map<string, { income: number; expense: number }>();
    for (const tx of transactions) {
      if (tx.status === "voided" || tx.status === "pending") continue;
      if (tx.transaction_type !== "income" && tx.transaction_type !== "expense") continue;
      const d = new Date(tx.transaction_date);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      const bucket = map.get(key) ?? { income: 0, expense: 0 };
      const val = decimalToIntegerRupees(tx.amount);
      if (tx.transaction_type === "income") bucket.income += val;
      else bucket.expense += val;
      map.set(key, bucket);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([ym, vals]) => ({ label: ym, income: vals.income, expense: vals.expense }));
  }, [transactions]);

  const categorySlices = useMemo<CategorySlice[]>(() => {
    const totals = new Map<string, string[]>();
    for (const tx of transactions) {
      if (tx.status === "voided" || tx.status === "pending") continue;
      if (tx.transaction_type !== "expense") continue;
      const name = (tx.category_id && catNameById.get(tx.category_id)) || "Uncategorized";
      const arr = totals.get(name) ?? [];
      arr.push(tx.amount);
      totals.set(name, arr);
    }
    const entries = [...totals.entries()].map(([name, amts]) => {
      const summed = sumDecimalStrings(amts);
      return { name, summed, intVal: decimalToIntegerRupees(summed) };
    });
    entries.sort((a, b) => b.intVal - a.intVal);
    const grandTotal = entries.reduce((acc, e) => acc + e.intVal, 0) || 1;
    return entries.slice(0, 6).map((e, i) => ({
      name: e.name,
      amount: e.summed,
      percent: Math.round((e.intVal / grandTotal) * 100),
      colorIndex: ((i % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6,
    }));
  }, [transactions, catNameById]);

  const handleQuickLog = async (e: FormEvent) => {
    e.preventDefault();
    setTxFormError(null);
    if (!txAccountId) {
      setTxFormError("Create or select an account first.");
      return;
    }
    if (!/^\d+(\.\d{1,4})?$/.test(txAmount.trim()) || Number(txAmount) <= 0) {
      setTxFormError("Enter a valid positive decimal amount (up to 4 decimals).");
      return;
    }
    if (!txDescription.trim()) {
      setTxFormError("Description is required.");
      return;
    }

    setTxSubmitting(true);
    try {
      await client.createTransaction(
        {
          account_id: txAccountId,
          counterparty_account_id: txType === "transfer" ? txDestAccountId || null : null,
          amount: txAmount.trim(),
          currency: "INR",
          transaction_type: txType,
          merchant_name: txMerchant.trim() || null,
          description: txDescription.trim(),
          category_id: txCategoryId || null,
          transaction_date: new Date().toISOString(),
        },
        `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      );
      setLogOpen(false);
      setTxAmount("");
      setTxDescription("");
      setTxMerchant("");
      await loadData();
    } catch (err) {
      setTxFormError(getErrorMessage(err));
    } finally {
      setTxSubmitting(false);
    }
  };

  const columns: readonly TableColumn<TransactionResponse>[] = [
    {
      key: "date",
      header: "Date",
      hideOnMobile: true,
      render: (row) => (
        <span className="tnum" style={{ color: "var(--text-secondary)" }}>
          {new Date(row.transaction_date).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
        </span>
      ),
    },
    {
      key: "desc",
      header: "Description & Account",
      render: (row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{row.merchant_name || row.description}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {acctNameById.get(row.account_id) ?? "Account"} ·{" "}
            {(row.category_id && catNameById.get(row.category_id)) || "Uncategorized"}
          </div>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      hideOnMobile: true,
      render: (row) => (
        <Badge
          tone={
            row.transaction_type === "income" || row.transaction_type === "refund"
              ? "success"
              : row.transaction_type === "transfer"
                ? "info"
                : "neutral"
          }
        >
          {row.transaction_type}
        </Badge>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (row) => (
        <MoneyText amount={row.amount} currency={row.currency} transactionType={row.transaction_type} />
      ),
    },
  ];

  if (authLoading || (!user && loading)) {
    return (
      <main style={{ maxWidth: 900, margin: "48px auto", padding: 24 }}>
        <LoadingState rows={5} label="Restoring authenticated ArthIQ session…" />
      </main>
    );
  }

  return (
    <AppShell
      pageTitle="Financial Overview"
      pageSubtitle="Authoritative PostgreSQL ledger summary · Transfers excluded from spend"
      headerActions={
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="arthiq-hide-mobile">
            <DateRangeSelector value={range} onChange={setRange} />
          </span>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setLogOpen(true)}
            disabled={accounts.length === 0}
          >
            + Log entry
          </Button>
        </div>
      }
    >
      {loading ? (
        <LoadingState rows={6} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadData()} />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="Welcome to ArthIQ — Add your first account"
          description="Create a savings, bank, cash wallet, or credit card account and optionally import a CSV/PDF statement or receipt to start building your verified financial intelligence."
          action={
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
              <Link href="/accounts">
                <Button variant="primary">Create first account</Button>
              </Link>
              <Link href="/imports">
                <Button variant="secondary">Go to Statement Import</Button>
              </Link>
            </div>
          }
        />
      ) : (
        <div className="arthiq-grid-12">
          <div className="arthiq-col-3">
            <DataCard title="Tracked Ledger Balance" subtitle={`Across ${accounts.length} active account(s)`}>
              <MoneyText amount={totalTrackedBalance} size="hero" showDecimals={false} />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard title="Verified Income" subtitle="Posted & reconciled inflows">
              <MoneyText
                amount={summary?.gross_income ?? "0.0000"}
                transactionType="income"
                size="hero"
                showDecimals={false}
              />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard
              title="Net Expenses"
              subtitle={`Refunds offset: ${formatIndianMoney(summary?.total_refunds ?? "0", { showDecimals: false })}`}
            >
              <MoneyText
                amount={summary?.net_expense ?? "0.0000"}
                transactionType="expense"
                size="hero"
                showDecimals={false}
              />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard
              title="Net Cash Flow"
              subtitle={`Savings rate ${summary?.savings_rate_pct ?? "0.00"}%`}
            >
              <MoneyText
                amount={summary?.net_cash_flow ?? "0.0000"}
                transactionType={
                  Number(summary?.net_cash_flow ?? 0) >= 0 ? "income" : "expense"
                }
                size="hero"
                showDecimals={false}
              />
              <div style={{ marginTop: 8 }}>
                <Badge tone="info">
                  Transfers excluded:{" "}
                  {formatIndianMoney(summary?.internal_transfer_volume ?? "0", {
                    showDecimals: false,
                  })}
                </Badge>
              </div>
            </DataCard>
          </div>

          <div className="arthiq-col-8">
            <ChartContainer
              questionTitle="How do verified inflows compare against expenses over recent months?"
              unitAndRange={`INR (₹) · ${summary?.transaction_count ?? 0} verified entries in window`}
              interpretation={
                monthlyBars.length > 0
                  ? `Showing ${monthlyBars.length} month(s) of verified income vs. expense activity with internal self-transfers excluded.`
                  : "Record or import income and expense transactions to render monthly cash-flow trends."
              }
            >
              {monthlyBars.length > 0 ? (
                <CashFlowBarChart bars={monthlyBars} />
              ) : (
                <EmptyState
                  title="No cash-flow activity in selected range"
                  description="Add a transaction or import a bank statement to visualize your monthly inflows and outflows."
                />
              )}
            </ChartContainer>
          </div>

          <div className="arthiq-col-4">
            <ChartContainer
              questionTitle="Where is spending concentrated?"
              unitAndRange="INR (₹) · Expense share by category"
              interpretation={
                categorySlices.length > 0
                  ? `Top category: ${categorySlices[0]?.name} (${categorySlices[0]?.percent}% of expenses).`
                  : "No expense categories recorded in this window."
              }
            >
              {categorySlices.length > 0 ? (
                <CategoryDistributionBars items={categorySlices} />
              ) : (
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                  Log or import an expense to inspect category breakdown.
                </p>
              )}
            </ChartContainer>
          </div>

          <div className="arthiq-col-12">
            <DataCard
              title="Recent Verified Transactions"
              subtitle="Click any entry for full provenance, or open Transactions for full search"
              action={
                <div style={{ display: "flex", gap: 8 }}>
                  <Link href="/imports">
                    <Button variant="secondary" size="sm">
                      Import Statement
                    </Button>
                  </Link>
                  <Link href="/transactions">
                    <Button variant="ghost" size="sm">
                      View all →
                    </Button>
                  </Link>
                </div>
              }
            >
              {transactions.length === 0 ? (
                <EmptyState
                  title="No transactions recorded yet"
                  description="Log your first income or expense entry or upload a CSV/PDF statement."
                  action={
                    <Button variant="primary" size="sm" onClick={() => setLogOpen(true)}>
                      Log first transaction
                    </Button>
                  }
                />
              ) : (
                <DataTable
                  columns={columns}
                  rows={transactions.slice(0, 8)}
                  rowKey={(r) => r.id}
                  onRowClick={setSelectedTxn}
                />
              )}
            </DataCard>
          </div>
        </div>
      )}

      <Drawer
        open={Boolean(selectedTxn)}
        onClose={() => setSelectedTxn(null)}
        title={selectedTxn?.merchant_name || selectedTxn?.description || "Transaction"}
        subtitle={
          selectedTxn ? acctNameById.get(selectedTxn.account_id) ?? selectedTxn.account_id : undefined
        }
      >
        {selectedTxn && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: 13 }}>
            <MoneyText
              amount={selectedTxn.amount}
              currency={selectedTxn.currency}
              transactionType={selectedTxn.transaction_type}
              size="hero"
            />
            <div style={{ display: "flex", gap: 8 }}>
              <Badge tone="brand">{selectedTxn.transaction_type}</Badge>
              <Badge tone="neutral">{selectedTxn.status}</Badge>
              <Badge tone="info">{selectedTxn.source}</Badge>
            </div>
            <div>
              <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Description</div>
              <div>{selectedTxn.description}</div>
            </div>
            <div>
              <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Category</div>
              <div>
                {(selectedTxn.category_id && catNameById.get(selectedTxn.category_id)) ||
                  "Uncategorized"}
              </div>
            </div>
            <div>
              <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Ledger ID</div>
              <div className="font-mono" style={{ fontSize: 12 }}>
                {selectedTxn.id}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Dialog
        open={logOpen}
        onClose={() => setLogOpen(false)}
        title="Log Verified Ledger Entry"
        description="Persists atomically to PostgreSQL with exact Decimal precision."
        footer={
          <>
            <Button variant="secondary" onClick={() => setLogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="quick-log-form" variant="primary" loading={txSubmitting}>
              Save transaction
            </Button>
          </>
        }
      >
        <form id="quick-log-form" onSubmit={handleQuickLog} style={{ display: "grid", gap: 12 }}>
          {txFormError && <NoticeBanner tone="error" title="Validation Error" description={txFormError} />}
          <Select
            label="Transaction Type"
            value={txType}
            onChange={(e) => setTxType(e.target.value as TransactionType)}
            options={[
              { value: "expense", label: "Expense (Outflow)" },
              { value: "income", label: "Income (Inflow)" },
              { value: "transfer", label: "Internal Transfer (Net-Neutral)" },
              { value: "refund", label: "Refund (Offsets Expense)" },
            ]}
          />
          <Select
            label={txType === "transfer" ? "Source Account" : "Account"}
            value={txAccountId}
            onChange={(e) => setTxAccountId(e.target.value)}
            options={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))}
          />
          {txType === "transfer" && (
            <Select
              label="Destination Account"
              value={txDestAccountId}
              onChange={(e) => setTxDestAccountId(e.target.value)}
              options={[
                { value: "", label: "Select destination account…" },
                ...accounts
                  .filter((a) => a.id !== txAccountId)
                  .map((a) => ({ value: a.id, label: a.name })),
              ]}
            />
          )}
          <Input
            label="Amount (INR)"
            value={txAmount}
            onChange={(e) => setTxAmount(e.target.value)}
            placeholder="1250.00"
            monospace
            required
          />
          <Input
            label="Description"
            value={txDescription}
            onChange={(e) => setTxDescription(e.target.value)}
            placeholder="e.g., Metro card recharge"
            required
          />
          <Input
            label="Merchant (optional)"
            value={txMerchant}
            onChange={(e) => setTxMerchant(e.target.value)}
            placeholder="e.g., Swiggy"
          />
          <Select
            label="Category"
            value={txCategoryId}
            onChange={(e) => setTxCategoryId(e.target.value)}
            options={[
              { value: "", label: "Uncategorized" },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </form>
      </Dialog>
    </AppShell>
  );
}
