"use client";

import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  BudgetOverrunItemResponse,
  BudgetResponse,
  CategoryResponse,
} from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

function riskTone(
  risk: BudgetOverrunItemResponse["risk_level"],
): "success" | "info" | "warning" | "error" {
  switch (risk) {
    case "on_track":
      return "success";
    case "watch":
      return "info";
    case "high_risk":
      return "warning";
    case "exceeded":
      return "error";
  }
}

export default function BudgetsPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [budgets, setBudgets] = useState<BudgetResponse[]>([]);
  const [overruns, setOverruns] = useState<BudgetOverrunItemResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [limitAmount, setLimitAmount] = useState("");
  const [periodType, setPeriodType] = useState<"monthly" | "weekly">("monthly");
  const [thresholdPct, setThresholdPct] = useState("80");
  const [categoryId, setCategoryId] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [budgetList, overrunRes, catList] = await Promise.all([
        client.listBudgets(false),
        client.getBudgetOverruns(),
        client.listCategories(),
      ]);
      setBudgets(budgetList.items);
      setOverruns(overrunRes.items);
      setCategories(catList.filter((c) => c.kind === "expense"));
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadData();
    }
  }, [authLoading, user, loadData]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !limitAmount.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await client.createBudget({
        name: name.trim(),
        limit_amount: limitAmount.trim(),
        period_type: periodType,
        alert_threshold_pct: Number.parseInt(thresholdPct, 10) || 80,
        category_ids: categoryId ? [categoryId] : [],
      });
      setName("");
      setLimitAmount("");
      setCategoryId("");
      setShowForm(false);
      setStatusNotice("Budget created and linked to live ledger spending.");
      await loadData();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchive = async (budgetId: string) => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await client.archiveBudget(budgetId);
      setStatusNotice("Budget archived without affecting verified ledger entries.");
      await loadData();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  return (
    <AppShell
      pageTitle="Budgets"
      pageSubtitle="Category spending caps, active-cycle Decimal tracking & ML overrun probability"
      headerActions={
        <Button variant="primary" size="sm" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Cancel" : "+ New budget"}
        </Button>
      }
    >
      <div style={{ display: "grid", gap: 16 }}>
        <NoticeBanner
          tone="info"
          title="Actual Ledger Spend vs ML Overrun Projection"
          description="Spent and remaining totals are deterministic Decimal queries over verified expenses (excluding transfers and netting refunds). Projected end-of-cycle spend and overrun risk come from the ML Budget-Overrun engine."
        />

        {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadData()} />}
        {statusNotice && <NoticeBanner tone="success" title={statusNotice} />}

        {showForm && (
          <DataCard
            title="Create Active-Cycle Budget"
            subtitle="Track weekly or monthly limits across all expenses or a single expense category"
          >
            <form
              onSubmit={(e) => void handleCreate(e)}
              style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}
            >
              <Input
                label="Budget Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dining & Food Delivery"
                required
              />
              <Input
                label="Limit Amount (INR)"
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
                placeholder="8000.00"
                required
              />
              <Select
                label="Cycle Period"
                value={periodType}
                onChange={(e) =>
                  setPeriodType(e.target.value === "weekly" ? "weekly" : "monthly")
                }
                options={[
                  { value: "monthly", label: "Monthly" },
                  { value: "weekly", label: "Weekly" },
                ]}
              />
              <Input
                label="Alert Threshold (%)"
                value={thresholdPct}
                onChange={(e) => setThresholdPct(e.target.value)}
                placeholder="80"
              />
              <Select
                label="Expense Category (optional)"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                options={[
                  { value: "", label: "All expense categories" },
                  ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
                ]}
              />
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <Button type="submit" variant="primary" loading={submitting}>
                  Save budget
                </Button>
              </div>
            </form>
          </DataCard>
        )}

        {loading ? (
          <LoadingState rows={4} />
        ) : budgets.length === 0 ? (
          <EmptyState
            title="No active budgets created yet"
            description="Create a monthly or weekly budget above, or ask the Financial Copilot to draft a category budget for your confirmation."
            action={
              <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
                Create your first budget
              </Button>
            }
          />
        ) : (
          <div className="arthiq-grid-12">
            {budgets.map((b) => {
              const overrun = overruns.find((o) => o.budget_id === b.id);
              const pct = Math.min(100, Math.max(0, Number.parseFloat(b.utilization_pct) || 0));
              const statusTone = b.is_exceeded
                ? "error"
                : b.is_alert_triggered
                  ? "warning"
                  : "success";

              return (
                <div key={b.id} className="arthiq-col-6">
                  <DataCard
                    title={b.name}
                    subtitle={`${b.period_type.toUpperCase()} · ${b.period_start} to ${b.period_end} · Alert at ${b.alert_threshold_pct}%`}
                    action={
                      <Badge tone={statusTone}>
                        {b.is_exceeded ? "Exceeded" : b.is_alert_triggered ? "Alert" : "On Track"}
                      </Badge>
                    }
                  >
                    <div style={{ display: "grid", gap: 12 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            Actual Spent
                          </div>
                          <MoneyText
                            amount={b.spent_amount}
                            currency={b.currency}
                            transactionType="expense"
                            size="lg"
                          />
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            Budget Limit
                          </div>
                          <MoneyText
                            amount={b.limit_amount}
                            currency={b.currency}
                            transactionType="transfer"
                            size="lg"
                          />
                        </div>
                      </div>

                      <div
                        aria-label={`${b.name} utilization ${b.utilization_pct}%`}
                        style={{
                          width: "100%",
                          height: 8,
                          borderRadius: 999,
                          backgroundColor: "var(--bg-elevated)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            backgroundColor: b.is_exceeded
                              ? "var(--status-error)"
                              : b.is_alert_triggered
                                ? "var(--status-warning)"
                                : "var(--brand-primary)",
                          }}
                        />
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 12.5,
                          color: "var(--text-secondary)",
                        }}
                      >
                        <span>Utilization: {b.utilization_pct}%</span>
                        <span>Remaining: ₹{b.remaining_amount}</span>
                      </div>

                      {overrun && (
                        <div
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            backgroundColor: "var(--bg-elevated)",
                            border: "1px solid var(--border-default)",
                            display: "grid",
                            gap: 4,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <span style={{ fontSize: 12, fontWeight: 600 }}>
                              ML Cycle Projection: ₹{overrun.projected_total_spend}
                            </span>
                            <Badge tone={riskTone(overrun.risk_level)}>
                              {overrun.risk_level} · {Math.round(overrun.overrun_probability * 100)}%
                            </Badge>
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            {overrun.explanation}
                          </div>
                        </div>
                      )}

                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleArchive(b.id)}
                        >
                          Archive
                        </Button>
                      </div>
                    </div>
                  </DataCard>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
