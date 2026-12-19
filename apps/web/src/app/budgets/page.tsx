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
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { formatIndianMoney } from "@/lib/formatMoney";
import { getErrorMessage } from "@/lib/moneyHelpers";

function sanitizeMoneyInput(raw: string): string {
  return raw.trim().replace(/[₹,\s]/g, "");
}

function isValidPositiveMoney(val: string): boolean {
  return /^\d+(\.\d{1,4})?$/.test(val) && Number.parseFloat(val) > 0;
}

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

  // Edit dialog state
  const [editingBudget, setEditingBudget] = useState<BudgetResponse | null>(null);
  const [editName, setEditName] = useState("");
  const [editLimit, setEditLimit] = useState("");
  const [editThreshold, setEditThreshold] = useState("80");
  const [editCatId, setEditCatId] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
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
    setFormError(null);
    setStatusNotice(null);

    const cleanName = name.trim();
    const cleanLimit = sanitizeMoneyInput(limitAmount);
    const parsedPct = Number.parseInt(thresholdPct.trim() || "80", 10);

    if (!cleanName) {
      setFormError("Budget name is required.");
      return;
    }
    if (!isValidPositiveMoney(cleanLimit)) {
      setFormError("Enter a valid positive limit amount (e.g. 8000 or 8000.00).");
      return;
    }
    if (Number.isNaN(parsedPct) || parsedPct < 1 || parsedPct > 100) {
      setFormError("Alert threshold must be a whole number between 1 and 100.");
      return;
    }

    setSubmitting(true);
    try {
      await client.createBudget({
        name: cleanName,
        limit_amount: cleanLimit,
        currency: "INR",
        period_type: periodType,
        alert_threshold_pct: parsedPct,
        category_ids: categoryId ? [categoryId] : [],
      });
      setName("");
      setLimitAmount("");
      setThresholdPct("80");
      setCategoryId("");
      setShowForm(false);
      setStatusNotice(`Saved "${cleanName}" and synced active-cycle spending.`);
      await loadData();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (b: BudgetResponse) => {
    setEditingBudget(b);
    setEditName(b.name);
    setEditLimit(b.limit_amount);
    setEditThreshold(String(b.alert_threshold_pct));
    setEditCatId(b.category_ids[0] ?? "");
    setFormError(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingBudget) return;
    const cleanLimit = sanitizeMoneyInput(editLimit);
    const parsedPct = Number.parseInt(editThreshold.trim(), 10);
    if (!editName.trim() || !isValidPositiveMoney(cleanLimit)) {
      setFormError("Enter a valid budget name and positive limit amount.");
      return;
    }
    if (Number.isNaN(parsedPct) || parsedPct < 1 || parsedPct > 100) {
      setFormError("Alert threshold must be between 1 and 100.");
      return;
    }
    setSavingEdit(true);
    setFormError(null);
    try {
      await client.updateBudget(editingBudget.id, {
        name: editName.trim(),
        limit_amount: cleanLimit,
        alert_threshold_pct: parsedPct,
        category_ids: editCatId ? [editCatId] : [],
      });
      setEditingBudget(null);
      setStatusNotice("Budget updated.");
      await loadData();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleArchive = async (budgetId: string, budgetName: string) => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await client.archiveBudget(budgetId);
      setStatusNotice(`Archived "${budgetName}". Ledger history stays intact.`);
      await loadData();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  return (
    <AppShell
      pageTitle="Budgets"
      pageSubtitle="Active-cycle caps · Decimal spending vs ML overrun risk"
      headerActions={
        <Button variant="primary" size="sm" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Cancel" : "+ New budget"}
        </Button>
      }
    >
      <div style={{ display: "grid", gap: 18 }}>
        {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadData()} />}
        {statusNotice && <NoticeBanner tone="success" title={statusNotice} />}

        {showForm && (
          <DataCard
            title="Create Active-Cycle Budget"
            subtitle="Track weekly or monthly limits across all expenses or one category"
          >
            {formError && (
              <div style={{ marginBottom: 12 }}>
                <NoticeBanner tone="error" title="Could not save budget" description={formError} />
              </div>
            )}
            <form
              onSubmit={(e) => void handleCreate(e)}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: 12,
              }}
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
                placeholder="8000"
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
            title="No active budgets yet"
            description="Create a monthly or weekly spending cap above to monitor utilization and overrun risk."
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

              const catLabel =
                b.category_ids.length > 0
                  ? categories.find((c) => c.id === b.category_ids[0])?.name ?? "Category scoped"
                  : "All expenses";

              return (
                <div key={b.id} className="arthiq-col-6">
                  <DataCard
                    title={b.name}
                    subtitle={`${b.period_type.toUpperCase()} · ${catLabel} · ${b.period_start} to ${b.period_end}`}
                    action={
                      <Badge tone={statusTone}>
                        {b.is_exceeded
                          ? "Exceeded"
                          : b.is_alert_triggered
                            ? `Alert ≥ ${b.alert_threshold_pct}%`
                            : "On Track"}
                      </Badge>
                    }
                  >
                    <div style={{ display: "grid", gap: 14 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: 12,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Actual Spent</div>
                          <MoneyText
                            amount={b.spent_amount}
                            currency={b.currency}
                            transactionType="expense"
                            size="lg"
                          />
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Budget Cap</div>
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
                          height: 9,
                          borderRadius: 999,
                          backgroundColor: "var(--bg-elevated)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 999,
                            transition: "width 360ms cubic-bezier(0.16, 1, 0.3, 1)",
                            backgroundColor: b.is_exceeded
                              ? "var(--status-error)"
                              : b.is_alert_triggered
                                ? "var(--status-warning)"
                                : "var(--brand-primary)",
                          }}
                        />
                      </div>

                      <div
                        className="tnum"
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 13,
                          color: "var(--text-secondary)",
                        }}
                      >
                        <span>
                          Used: <strong>{b.utilization_pct}%</strong>
                        </span>
                        <span>
                          Remaining:{" "}
                          <strong>{formatIndianMoney(b.remaining_amount, { showDecimals: false })}</strong>
                        </span>
                      </div>

                      {overrun && (
                        <div
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            backgroundColor: "var(--bg-elevated)",
                            border: "1px solid var(--border-default)",
                            display: "grid",
                            gap: 6,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span style={{ fontSize: 13, fontWeight: 600 }}>
                              Projected cycle end:{" "}
                              {formatIndianMoney(overrun.projected_total_spend, {
                                showDecimals: false,
                              })}
                            </span>
                            <Badge tone={riskTone(overrun.risk_level)}>
                              {Math.round(overrun.overrun_probability * 100)}% risk
                            </Badge>
                          </div>
                          <details style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                            <summary style={{ cursor: "pointer", color: "var(--text-secondary)" }}>
                              Forecast rationale &amp; breakdown
                            </summary>
                            <p style={{ margin: "6px 0 0" }}>{overrun.explanation}</p>
                          </details>
                        </div>
                      )}

                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                        <Button variant="secondary" size="sm" onClick={() => openEdit(b)}>
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleArchive(b.id, b.name)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </DataCard>
                </div>
              );
            })}
          </div>
        )}

        <Dialog
          open={Boolean(editingBudget)}
          onClose={() => setEditingBudget(null)}
          title={editingBudget ? `Edit ${editingBudget.name}` : "Edit Budget"}
        >
          <form onSubmit={(e) => void handleSaveEdit(e)} style={{ display: "grid", gap: 12 }}>
            {formError && <NoticeBanner tone="error" title="Invalid budget input" description={formError} />}
            <Input
              label="Budget Name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
            />
            <Input
              label="Limit Amount (INR)"
              value={editLimit}
              onChange={(e) => setEditLimit(e.target.value)}
              required
            />
            <Input
              label="Alert Threshold (%)"
              value={editThreshold}
              onChange={(e) => setEditThreshold(e.target.value)}
              required
            />
            <Select
              label="Expense Category (optional)"
              value={editCatId}
              onChange={(e) => setEditCatId(e.target.value)}
              options={[
                { value: "", label: "All expense categories" },
                ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
              ]}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
              <Button variant="secondary" size="sm" onClick={() => setEditingBudget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={savingEdit}>
                Save changes
              </Button>
            </div>
          </form>
        </Dialog>
      </div>
    </AppShell>
  );
}
