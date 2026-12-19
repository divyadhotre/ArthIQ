"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  AccountResponse,
  AIProposalResponse,
  BudgetOverrunResponse,
  BudgetResponse,
  GoalResponse,
  ImportJobSummaryResponse,
  TransactionResponse,
  TransactionSummaryResponse,
} from "@arthiq/shared-types";
import { AnimatedMoneyText } from "@/components/ui/AnimatedMoneyText";
import { AppShell } from "@/components/ui/AppShell";
import { ArthAIEmblem } from "@/components/ui/ArthAIEmblem";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { useRequireAuth } from "@/lib/authContext";
import { formatIndianMoney } from "@/lib/formatMoney";
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function WorkspacePage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(null);
  const [recentTxs, setRecentTxs] = useState<TransactionResponse[]>([]);
  const [budgets, setBudgets] = useState<BudgetResponse[]>([]);
  const [goals, setGoals] = useState<GoalResponse[]>([]);
  const [imports, setImports] = useState<ImportJobSummaryResponse[]>([]);
  const [proposals, setProposals] = useState<AIProposalResponse[]>([]);
  const [overruns, setOverruns] = useState<BudgetOverrunResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [accRes, sumRes, txRes, budRes, goalRes, impRes, propRes, ovrRes] = await Promise.all([
        client.listAccounts(false),
        client.getTransactionSummary(""),
        client.listTransactions("limit=6&offset=0"),
        client.listBudgets(false),
        client.listGoals(false),
        client.listImports(15, 0),
        client.listAIProposals().catch(() => ({ items: [], total: 0 })),
        client.getBudgetOverruns().catch(() => ({ items: [], total: 0 })),
      ]);
      setAccounts(accRes.items);
      setSummary(sumRes);
      setRecentTxs(txRes.items);
      setBudgets(budRes.items);
      setGoals(goalRes.items);
      setImports(impRes.items);
      setProposals(propRes.items);
      setOverruns(ovrRes);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadWorkspace();
    }
  }, [authLoading, user, loadWorkspace]);

  const totalBalance = accounts.reduce(
    (acc, a) => acc + (Number.parseFloat(a.balances.ledger_balance) || 0),
    0,
  );
  const pendingImports = imports.filter(
    (j) => j.status === "parsed" || j.status === "needs_review" || j.status === "staged",
  );
  const flaggedBudgets = budgets.filter((b) => b.is_exceeded || b.is_alert_triggered);
  const pendingProposals = proposals.filter((p) => p.status === "pending_confirmation");
  const alertCount = pendingImports.length + flaggedBudgets.length + pendingProposals.length;

  return (
    <AppShell
      pageTitle="Financial Workspace"
      pageSubtitle="Command centre · Balances, pending reviews, alerts & quick actions"
      headerActions={
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/imports">
            <Button variant="secondary" size="sm">
              Import Statement
            </Button>
          </Link>
          <Link href="/transactions">
            <Button variant="primary" size="sm">
              + Record Entry
            </Button>
          </Link>
        </div>
      }
    >
      {loading ? (
        <LoadingState rows={5} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadWorkspace()} />
      ) : (
        <div className="arthiq-grid-12">
          {/* Quick Command Pulse Strip */}
          <div className="arthiq-col-12">
            <DataCard padding="md">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 16,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <ArthAIEmblem state={alertCount > 0 ? "alert" : "happy"} size="md" />
                  <div style={{ display: "grid", gap: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <Badge tone={alertCount > 0 ? "warning" : "success"}>
                        {alertCount > 0
                          ? `${alertCount} item(s) awaiting attention`
                          : "All ledgers & reviews up to date"}
                      </Badge>
                      <Badge tone="neutral">{accounts.length} active account(s)</Badge>
                    </div>
                    <h2 className="font-display" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
                      {user?.full_name ? `${user.full_name}'s Command Hub` : "Daily Financial Command Hub"}
                    </h2>
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <Link href="/transactions">
                    <Button variant="primary" size="sm">
                      + Expense / Income
                    </Button>
                  </Link>
                  <Link href="/planning">
                    <Button variant="secondary" size="sm">
                      Monthly Plan
                    </Button>
                  </Link>
                  <Link href="/copilot">
                    <Button variant="secondary" size="sm">
                      Ask Copilot
                    </Button>
                  </Link>
                  <Link href="/reports">
                    <Button variant="ghost" size="sm">
                      Export Report →
                    </Button>
                  </Link>
                </div>
              </div>
            </DataCard>
          </div>

          {/* Key Metric Pulse Cards */}
          <div className="arthiq-col-3">
            <DataCard title="Tracked Balance" subtitle="Combined account ledger">
              <AnimatedMoneyText amount={totalBalance.toFixed(2)} showDecimals={false} />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard title="Verified Income" subtitle="Excludes internal transfers">
              <AnimatedMoneyText
                amount={summary?.gross_income ?? "0"}
                transactionType="income"
                showDecimals={false}
              />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard title="Net Expenses" subtitle="Refunds already netted">
              <AnimatedMoneyText
                amount={summary?.net_expense ?? "0"}
                transactionType="expense"
                showDecimals={false}
              />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard title="Net Cash Flow" subtitle="Income minus net spend">
              <AnimatedMoneyText
                amount={summary?.net_cash_flow ?? "0"}
                transactionType={
                  Number.parseFloat(summary?.net_cash_flow ?? "0") >= 0 ? "income" : "expense"
                }
                showSign
                showDecimals={false}
              />
            </DataCard>
          </div>

          {/* Action Inbox & Alerts */}
          <div className="arthiq-col-6">
            <DataCard
              title="Action Inbox & Alerts"
              subtitle="Pending reviews, threshold alerts & AI confirmations"
              action={<Badge tone={alertCount > 0 ? "warning" : "success"}>{alertCount} open</Badge>}
            >
              {alertCount === 0 ? (
                <EmptyState
                  title="Inbox clear"
                  description="No unconfirmed statement imports, breached budget thresholds, or pending AI proposals."
                />
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {pendingImports.map((imp) => (
                    <div
                      key={imp.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: "var(--status-info-tint)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: 14 }}>
                          {imp.source_format.toUpperCase()} import awaiting review ({imp.total_rows} rows)
                        </strong>
                        <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                          Status: {imp.status} · Duplicates flagged: {imp.duplicate_rows}
                        </div>
                      </div>
                      <Link href="/imports">
                        <Button size="sm" variant="primary">
                          Review
                        </Button>
                      </Link>
                    </div>
                  ))}

                  {flaggedBudgets.map((b) => (
                    <div
                      key={b.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: b.is_exceeded
                          ? "var(--status-error-tint)"
                          : "var(--status-warning-tint)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: 14 }}>
                          {b.name}: {b.utilization_pct}% utilized
                        </strong>
                        <div className="tnum" style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                          Spent {formatIndianMoney(b.spent_amount, { showDecimals: false })} of{" "}
                          {formatIndianMoney(b.limit_amount, { showDecimals: false })}
                        </div>
                      </div>
                      <Link href="/budgets">
                        <Button size="sm" variant="secondary">
                          Adjust Cap
                        </Button>
                      </Link>
                    </div>
                  ))}

                  {pendingProposals.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: "var(--brand-tint)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: 14 }}>
                          AI Proposal Pending Confirmation ({p.proposal_type})
                        </strong>
                        <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                          {p.rationale}
                        </div>
                      </div>
                      <Link href="/copilot">
                        <Button size="sm" variant="primary">
                          Decide
                        </Button>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </DataCard>
          </div>

          {/* Account Context + Planning Pulse */}
          <div className="arthiq-col-6">
            <DataCard
              title="Accounts & Savings Snapshot"
              subtitle="Live ledger balances alongside goal targets"
              action={
                <Link href="/accounts">
                  <Button variant="ghost" size="sm">
                    All Accounts →
                  </Button>
                </Link>
              }
            >
              {accounts.length === 0 ? (
                <EmptyState
                  title="No accounts added yet"
                  description="Add a bank, cash, or wallet account to activate tracked balances and imports."
                  action={
                    <Link href="/accounts">
                      <Button variant="primary" size="sm">
                        + Add Account
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {accounts.slice(0, 5).map((acc) => (
                    <div
                      key={acc.id}
                      style={{
                        padding: "10px 14px",
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14.5 }}>{acc.name}</div>
                        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                          {acc.account_type_label}
                        </div>
                      </div>
                      <MoneyText
                        amount={acc.balances.ledger_balance}
                        currency={acc.currency}
                        showDecimals={false}
                        size="lg"
                      />
                    </div>
                  ))}

                  {goals.length > 0 && (
                    <div
                      style={{
                        marginTop: 4,
                        paddingTop: 10,
                        borderTop: "1px solid var(--border-default)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: 13.5,
                      }}
                    >
                      <span style={{ color: "var(--text-secondary)" }}>
                        Active Savings Goals: <strong>{goals.length}</strong>
                      </span>
                      <Link href="/goals">
                        <Button size="sm" variant="ghost">
                          Track Goals →
                        </Button>
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </DataCard>
          </div>

          {/* Recent Verified Activity + Intelligence Preview */}
          <div className="arthiq-col-8">
            <DataCard
              title="Recent Verified Activity"
              subtitle="Latest committed entries in PostgreSQL ledger"
              action={
                <Link href="/transactions">
                  <Button variant="ghost" size="sm">
                    View Full Ledger →
                  </Button>
                </Link>
              }
            >
              {recentTxs.length === 0 ? (
                <EmptyState
                  title="No verified transactions yet"
                  description="Record your first entry manually or stage a CSV/PDF statement."
                />
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {recentTxs.map((tx) => (
                    <div
                      key={tx.id}
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: "1px solid var(--border-default)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 14.5 }}>
                          {tx.merchant_name || tx.description}
                        </div>
                        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                          {tx.transaction_date.slice(0, 10)} · {tx.transaction_type}
                        </div>
                      </div>
                      <MoneyText
                        amount={tx.amount}
                        currency={tx.currency}
                        transactionType={tx.transaction_type}
                      />
                    </div>
                  ))}
                </div>
              )}
            </DataCard>
          </div>

          <div className="arthiq-col-4">
            <DataCard
              title="ML Risk Radar"
              subtitle="Live budget overrun watch"
              action={
                <Link href="/intelligence">
                  <Button variant="ghost" size="sm">
                    Intelligence →
                  </Button>
                </Link>
              }
            >
              {!overruns || overruns.items.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>
                  Add an active budget cap to track cycle overrun probability here.
                </p>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {overruns.items.slice(0, 4).map((o) => (
                    <div
                      key={o.budget_id}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 13.5, fontWeight: 600 }}>{o.budget_name}</span>
                      <Badge
                        tone={
                          o.risk_level === "exceeded"
                            ? "error"
                            : o.risk_level === "high_risk"
                              ? "warning"
                              : "success"
                        }
                      >
                        {Math.round(o.overrun_probability * 100)}% risk
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </DataCard>
          </div>
        </div>
      )}
    </AppShell>
  );
}
