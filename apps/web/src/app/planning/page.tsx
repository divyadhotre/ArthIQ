"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  BudgetOverrunResponse,
  BudgetResponse,
  CategoryResponse,
  GoalResponse,
  RecurringListResponse,
  TransactionSummaryResponse,
} from "@arthiq/shared-types";
import { AnimatedMoneyText } from "@/components/ui/AnimatedMoneyText";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { useRequireAuth } from "@/lib/authContext";
import { formatIndianMoney } from "@/lib/formatMoney";
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function PlanningPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(null);
  const [budgets, setBudgets] = useState<BudgetResponse[]>([]);
  const [goals, setGoals] = useState<GoalResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [recurring, setRecurring] = useState<RecurringListResponse | null>(null);
  const [overruns, setOverruns] = useState<BudgetOverrunResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPlanning = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
        .toISOString()
        .slice(0, 10);
      const monthEnd = now.toISOString().slice(0, 10);

      const [sumRes, budRes, goalRes, catRes, recRes, ovrRes] = await Promise.all([
        client.getTransactionSummary(`date_from=${monthStart}&date_to=${monthEnd}`),
        client.listBudgets(false),
        client.listGoals(false),
        client.listCategories(),
        client.listRecurring("INR").catch(() => ({ items: [], total: 0 })),
        client.getBudgetOverruns().catch(() => ({ items: [], total: 0 })),
      ]);
      setSummary(sumRes);
      setBudgets(budRes.items);
      setGoals(goalRes.items);
      setCategories(catRes);
      setRecurring(recRes);
      setOverruns(ovrRes);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadPlanning();
    }
  }, [authLoading, user, loadPlanning]);

  const monthIncome = Number.parseFloat(summary?.gross_income ?? "0") || 0;
  const monthExpense = Number.parseFloat(summary?.net_expense ?? "0") || 0;
  const totalBudgetCaps = budgets.reduce(
    (acc, b) => acc + (Number.parseFloat(b.limit_amount) || 0),
    0,
  );
  const totalBudgetSpent = budgets.reduce(
    (acc, b) => acc + (Number.parseFloat(b.spent_amount) || 0),
    0,
  );
  const requiredMonthlyGoals = goals
    .filter((g) => g.status === "active")
    .reduce((acc, g) => acc + (Number.parseFloat(g.required_monthly_saving) || 0), 0);

  const recurringTotal = (recurring?.items ?? [])
    .filter((r) => r.status !== "dismissed")
    .reduce((acc, r) => acc + (Number.parseFloat(r.expected_amount) || 0), 0);

  const unallocatedMonthlyCapacity = monthIncome - totalBudgetCaps - requiredMonthlyGoals;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <AppShell
      pageTitle="Financial Planning"
      pageSubtitle="Monthly cash-flow allocation · Budget caps · Goal pace · Upcoming commitments"
      headerActions={
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/budgets">
            <Button variant="secondary" size="sm">
              + Manage Budgets
            </Button>
          </Link>
          <Link href="/goals">
            <Button variant="primary" size="sm">
              + Manage Goals
            </Button>
          </Link>
        </div>
      }
    >
      {loading ? (
        <LoadingState rows={5} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadPlanning()} />
      ) : (
        <div className="arthiq-grid-12">
          {/* 1. Monthly Allocation Overview Cards */}
          <div className="arthiq-col-3">
            <DataCard title="Month Income" subtitle="Verified inflows this month">
              <AnimatedMoneyText
                amount={monthIncome.toFixed(2)}
                transactionType="income"
                showDecimals={false}
              />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard title="Allocated Caps" subtitle={`${budgets.length} active budget limit(s)`}>
              <AnimatedMoneyText amount={totalBudgetCaps.toFixed(2)} showDecimals={false} />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard title="Goal Target Pace" subtitle="Required monthly savings">
              <AnimatedMoneyText
                amount={requiredMonthlyGoals.toFixed(2)}
                transactionType="transfer"
                showDecimals={false}
              />
            </DataCard>
          </div>

          <div className="arthiq-col-3">
            <DataCard title="Unallocated Cushion" subtitle="Income − caps − goal pace">
              <AnimatedMoneyText
                amount={unallocatedMonthlyCapacity.toFixed(2)}
                transactionType={unallocatedMonthlyCapacity >= 0 ? "income" : "expense"}
                showSign
                showDecimals={false}
              />
            </DataCard>
          </div>

          {/* 2. Monthly Budget Utilization & Approaching Limits */}
          <div className="arthiq-col-6">
            <DataCard
              title="Monthly Budget Allocation"
              subtitle={`Total spent across caps: ${formatIndianMoney(totalBudgetSpent.toFixed(2), { showDecimals: false })} (Month spend: ${formatIndianMoney(monthExpense.toFixed(2), { showDecimals: false })})`}
              action={
                <Link href="/budgets">
                  <Button variant="ghost" size="sm">
                    Edit Budgets →
                  </Button>
                </Link>
              }
            >
              {budgets.length === 0 ? (
                <EmptyState
                  title="No active spending budgets"
                  description="Allocate category or overall monthly spending limits so Planning can track approaching limits."
                  action={
                    <Link href="/budgets">
                      <Button variant="primary" size="sm">
                        Create Budget
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <div style={{ display: "grid", gap: 14 }}>
                  {budgets.map((b) => {
                    const pct = Math.min(100, Math.max(0, Number.parseFloat(b.utilization_pct) || 0));
                    const ovr = overruns?.items.find((o) => o.budget_id === b.id);
                    const catLabel =
                      b.category_ids.length > 0
                        ? catMap.get(b.category_ids[0]!) ?? "Category"
                        : "All Expenses";
                    return (
                      <div
                        key={b.id}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          backgroundColor: "var(--bg-elevated)",
                          border: "1px solid var(--border-default)",
                          display: "grid",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div>
                            <strong style={{ fontSize: 15 }}>{b.name}</strong>
                            <span style={{ fontSize: 12.5, color: "var(--text-muted)", marginLeft: 8 }}>
                              {catLabel} · {b.period_type}
                            </span>
                          </div>
                          <Badge
                            tone={
                              b.is_exceeded
                                ? "error"
                                : b.is_alert_triggered
                                  ? "warning"
                                  : "success"
                            }
                          >
                            {pct.toFixed(1)}% used
                          </Badge>
                        </div>
                        <div
                          style={{
                            height: 8,
                            borderRadius: 999,
                            backgroundColor: "var(--bg-surface)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              borderRadius: 999,
                              backgroundColor: b.is_exceeded
                                ? "var(--status-error)"
                                : b.is_alert_triggered
                                  ? "var(--status-warning)"
                                  : "var(--brand-primary)",
                            }}
                          />
                        </div>
                        <div className="tnum" style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "var(--text-secondary)" }}>
                          <span>
                            Remaining: <strong>{formatIndianMoney(b.remaining_amount, { showDecimals: false })}</strong>
                          </span>
                          <span>
                            Cap: {formatIndianMoney(b.limit_amount, { showDecimals: false })}
                            {ovr ? ` · Risk ${Math.round(ovr.overrun_probability * 100)}%` : ""}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </DataCard>
          </div>

          {/* 3. Savings Milestones & Required Monthly Pace */}
          <div className="arthiq-col-6">
            <DataCard
              title="Savings Goal Milestones"
              subtitle="Track target dates and monthly contribution progress"
              action={
                <Link href="/goals">
                  <Button variant="ghost" size="sm">
                    Update Goals →
                  </Button>
                </Link>
              }
            >
              {goals.length === 0 ? (
                <EmptyState
                  title="No savings goals planned yet"
                  description="Set an emergency fund, tuition, or purchase milestone without altering actual ledger balances."
                  action={
                    <Link href="/goals">
                      <Button variant="primary" size="sm">
                        Create Savings Goal
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <div style={{ display: "grid", gap: 14 }}>
                  {goals.map((g) => {
                    const pct = Math.min(100, Math.max(0, Number.parseFloat(g.progress_pct) || 0));
                    return (
                      <div
                        key={g.id}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          backgroundColor: "var(--bg-elevated)",
                          border: "1px solid var(--border-default)",
                          display: "grid",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div>
                            <strong style={{ fontSize: 15 }}>{g.name}</strong>
                            <span style={{ fontSize: 12.5, color: "var(--text-muted)", marginLeft: 8 }}>
                              Due {g.target_date} ({g.days_remaining}d left)
                            </span>
                          </div>
                          <Badge tone={g.status === "completed" ? "success" : "brand"}>
                            {pct.toFixed(1)}% funded
                          </Badge>
                        </div>
                        <div
                          style={{
                            height: 8,
                            borderRadius: 999,
                            backgroundColor: "var(--bg-surface)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              borderRadius: 999,
                              backgroundColor:
                                g.status === "completed" ? "var(--status-success)" : "var(--brand-secondary)",
                            }}
                          />
                        </div>
                        <div className="tnum" style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "var(--text-secondary)" }}>
                          <span>
                            Saved {formatIndianMoney(g.contributed_amount, { showDecimals: false })} /{" "}
                            {formatIndianMoney(g.target_amount, { showDecimals: false })}
                          </span>
                          <span>
                            Needed/mo:{" "}
                            <strong>{formatIndianMoney(g.required_monthly_saving, { showDecimals: false })}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </DataCard>
          </div>

          {/* 4. Upcoming Financial Commitments */}
          <div className="arthiq-col-12">
            <DataCard
              title="Upcoming Financial Commitments"
              subtitle="Detected recurring bills & subscriptions anchored in actual transaction cycles"
              action={
                <Badge tone="info">
                  Est. recurring: {formatIndianMoney(recurringTotal.toFixed(2), { showDecimals: false })}
                </Badge>
              }
            >
              {!recurring || recurring.items.length === 0 ? (
                <p style={{ margin: 0, fontSize: 14, color: "var(--text-muted)" }}>
                  No recurring payment cycles detected yet. Upcoming commitments unlock automatically once ≥ 2
                  consistent payment cycles are recorded for the same merchant or utility.
                </p>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                    gap: 12,
                  }}
                >
                  {recurring.items.map((r) => (
                    <div
                      key={r.id}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong style={{ fontSize: 14.5 }}>{r.label}</strong>
                        <Badge tone={r.status === "confirmed" ? "success" : "info"}>
                          {r.cadence}
                        </Badge>
                      </div>
                      <div className="tnum" style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)" }}>
                        {formatIndianMoney(r.expected_amount, { showDecimals: false })}
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                        {r.next_expected_date
                          ? `Next expected: ${r.next_expected_date}`
                          : `Observed ${r.occurrence_count} cycle(s)`}
                      </div>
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
