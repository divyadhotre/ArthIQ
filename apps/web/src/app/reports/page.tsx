"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  AccountResponse,
  BudgetResponse,
  CategoryResponse,
  GoalResponse,
  TransactionResponse,
  TransactionSummaryResponse,
} from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { formatIndianMoney } from "@/lib/formatMoney";
import { getErrorMessage } from "@/lib/moneyHelpers";

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csvBody = "\uFEFF" + rows.map((r) => r.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [transactions, setTransactions] = useState<TransactionResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(null);
  const [budgets, setBudgets] = useState<BudgetResponse[]>([]);
  const [goals, setGoals] = useState<GoalResponse[]>([]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [accRes, firstTxPage, catRes, sumRes, budRes, goalRes] = await Promise.all([
        client.listAccounts(false),
        client.listTransactions("limit=200&offset=0"),
        client.listCategories(),
        client.getTransactionSummary(""),
        client.listBudgets(false),
        client.listGoals(false),
      ]);
      const allTxs = [...firstTxPage.items];
      let nextOffset = allTxs.length;
      while (allTxs.length < firstTxPage.total && nextOffset < 2000) {
        const page = await client.listTransactions(`limit=200&offset=${nextOffset}`);
        if (page.items.length === 0) break;
        allTxs.push(...page.items);
        nextOffset += page.items.length;
      }
      setAccounts(accRes.items);
      setTransactions(allTxs);
      setCategories(catRes);
      setSummary(sumRes);
      setBudgets(budRes.items);
      setGoals(goalRes.items);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadReports();
    }
  }, [authLoading, user, loadReports]);

  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const handleExportLedgerCsv = () => {
    const header = [
      "Date",
      "Type",
      "Amount",
      "Currency",
      "Account",
      "Category",
      "Merchant",
      "Description",
      "Status",
    ];
    const body = transactions.map((tx) => [
      tx.transaction_date.slice(0, 10),
      tx.transaction_type,
      tx.amount,
      tx.currency,
      accMap.get(tx.account_id) ?? tx.account_id,
      tx.category_id ? (catMap.get(tx.category_id) ?? "Uncategorized") : "Uncategorized",
      tx.merchant_name ?? "",
      tx.description,
      tx.status,
    ]);
    downloadCsv(`arthiq_verified_ledger_${new Date().toISOString().slice(0, 10)}.csv`, [
      header,
      ...body,
    ]);
    setNotice(`Exported ${transactions.length} verified ledger rows to CSV.`);
  };

  const handleExportPlanningCsv = () => {
    const rows: string[][] = [
      ["Section", "Name", "Metric", "Current/Spent", "Target/Limit", "Utilization %", "Currency"],
    ];
    budgets.forEach((b) =>
      rows.push([
        "Budget",
        b.name,
        b.period_type,
        b.spent_amount,
        b.limit_amount,
        b.utilization_pct,
        b.currency,
      ]),
    );
    goals.forEach((g) =>
      rows.push([
        "Savings Goal",
        g.name,
        `Due ${g.target_date}`,
        g.contributed_amount,
        g.target_amount,
        g.progress_pct,
        g.currency,
      ]),
    );
    downloadCsv(`arthiq_planning_summary_${new Date().toISOString().slice(0, 10)}.csv`, rows);
    setNotice(`Exported ${budgets.length} budget(s) and ${goals.length} goal(s) to CSV.`);
  };

  return (
    <AppShell
      pageTitle="Financial Reports"
      pageSubtitle="Verified CSV ledger exports, executive cash-flow summary & original documents"
      headerActions={
        <Button variant="secondary" size="sm" onClick={() => window.print()}>
          Print / Save PDF
        </Button>
      }
    >
      {loading ? (
        <LoadingState rows={4} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadReports()} />
      ) : (
        <div className="arthiq-grid-12">
          {notice && (
            <div className="arthiq-col-12">
              <NoticeBanner tone="success" title={notice} />
            </div>
          )}

          {/* Export Generators */}
          <div className="arthiq-col-6">
            <DataCard
              title="Verified Ledger CSV Export"
              subtitle="Exact NUMERIC strings with formula-injection protection"
              action={<Badge tone="success">{transactions.length} rows ready</Badge>}
            >
              <p style={{ margin: "0 0 14px", fontSize: 14, color: "var(--text-secondary)" }}>
                Exports your authenticated transactions including transfers, refund links, accounts,
                and category classifications directly from the PostgreSQL ledger.
              </p>
              <Button
                variant="primary"
                onClick={handleExportLedgerCsv}
                disabled={transactions.length === 0}
              >
                Download Ledger CSV
              </Button>
            </DataCard>
          </div>

          <div className="arthiq-col-6">
            <DataCard
              title="Budgets &amp; Savings Goals CSV"
              subtitle="Consolidated cycle limits, utilization % and milestone targets"
              action={<Badge tone="brand">{budgets.length + goals.length} records</Badge>}
            >
              <p style={{ margin: "0 0 14px", fontSize: 14, color: "var(--text-secondary)" }}>
                Generates a structured spreadsheet summary of active budgets, actual spend, and
                earmarked savings goal targets.
              </p>
              <Button
                variant="secondary"
                onClick={handleExportPlanningCsv}
                disabled={budgets.length + goals.length === 0}
              >
                Download Planning CSV
              </Button>
            </DataCard>
          </div>

          {/* Executive Cash-Flow Report Preview */}
          <div className="arthiq-col-8">
            <DataCard
              title="Executive Cash-Flow Summary"
              subtitle={`Generated for ${user?.full_name || user?.email || "Account Owner"}`}
            >
              {!summary || summary.transaction_count === 0 ? (
                <EmptyState
                  title="No verified transactions to summarize"
                  description="Add or import transactions to populate your verifiable financial report."
                />
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: 12,
                    }}
                  >
                    <div style={{ padding: 12, borderRadius: 10, backgroundColor: "var(--bg-elevated)" }}>
                      <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Gross Income</div>
                      <MoneyText amount={summary.gross_income} transactionType="income" size="lg" />
                    </div>
                    <div style={{ padding: 12, borderRadius: 10, backgroundColor: "var(--bg-elevated)" }}>
                      <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Net Expenses</div>
                      <MoneyText amount={summary.net_expense} transactionType="expense" size="lg" />
                    </div>
                    <div style={{ padding: 12, borderRadius: 10, backgroundColor: "var(--bg-elevated)" }}>
                      <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Transfers Excluded</div>
                      <MoneyText
                        amount={summary.internal_transfer_volume}
                        transactionType="transfer"
                        size="lg"
                      />
                    </div>
                  </div>
                  <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                    Verified entries included:{" "}
                    <strong className="tnum">{summary.transaction_count}</strong> · Savings rate:{" "}
                    <strong className="tnum">{summary.savings_rate_pct}%</strong> · Refunds netted:{" "}
                    <strong className="tnum">{formatIndianMoney(summary.total_refunds)}</strong>
                  </div>
                </div>
              )}
            </DataCard>
          </div>

          {/* Private Uploaded Documents Vault */}
          <div className="arthiq-col-4">
            <DataCard
              title="Uploaded Evidence Vault"
              subtitle="Download raw CSV, PDF, or receipt files stored privately"
            >
              <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "var(--text-secondary)" }}>
                Original bank statements and receipt images remain accessible through Import &amp;
                Documents with per-user access control.
              </p>
              <Link href="/imports">
                <Button variant="secondary" size="sm">
                  Open Import &amp; Documents →
                </Button>
              </Link>
            </DataCard>
          </div>
        </div>
      )}
    </AppShell>
  );
}
