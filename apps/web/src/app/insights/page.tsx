"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  AnomalyListResponse,
  BudgetOverrunResponse,
  ExpenseForecastResponse,
  MLStatusResponse,
  RecurringListResponse,
  SpendingBehaviourResponse,
  TransactionSummaryResponse,
} from "@arthiq/shared-types";
import { CashFlowForecastChart } from "@/components/charts/CashFlowForecastChart";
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

function SufficiencyMeter({
  label,
  observed,
  required,
}: {
  label: string;
  observed: number;
  required: number;
}) {
  const pct = Math.min(100, Math.round((observed / Math.max(1, required)) * 100));
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
        <span style={{ color: "var(--text-secondary)" }}>{label}</span>
        <strong className="tnum" style={{ color: "var(--text-primary)" }}>
          {observed} / {required}
        </strong>
      </div>
      <div
        style={{
          height: 6,
          borderRadius: 999,
          backgroundColor: "var(--bg-elevated)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: "100%",
            backgroundColor: pct >= 100 ? "var(--status-success)" : "var(--brand-primary)",
          }}
        />
      </div>
    </div>
  );
}

export default function InsightsPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(null);
  const [behaviour, setBehaviour] = useState<SpendingBehaviourResponse | null>(null);
  const [forecast, setForecast] = useState<ExpenseForecastResponse | null>(null);
  const [recurring, setRecurring] = useState<RecurringListResponse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyListResponse | null>(null);
  const [overruns, setOverruns] = useState<BudgetOverrunResponse | null>(null);
  const [mlStatus, setMlStatus] = useState<MLStatusResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, behRes, fcRes, recRes, anomRes, ovrRes, statusRes] = await Promise.all([
        client.getTransactionSummary(""),
        client.getSpendingInsights("INR"),
        client.getExpenseForecast("INR", 30),
        client.listRecurring("INR"),
        client.listAnomalies("INR", 90),
        client.getBudgetOverruns(),
        client.getMLStatus(),
      ]);
      setSummary(sumRes);
      setBehaviour(behRes);
      setForecast(fcRes);
      setRecurring(recRes);
      setAnomalies(anomRes);
      setOverruns(ovrRes);
      setMlStatus(statusRes);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadInsights();
    }
  }, [authLoading, user, loadInsights]);

  const handleAnomalyAction = async (
    anomalyId: string,
    decision: "confirmed_unusual" | "dismissed",
  ) => {
    setErrorMsg(null);
    setActionMsg(null);
    try {
      await client.resolveAnomaly(anomalyId, decision);
      setActionMsg(`Anomaly marked as ${decision}.`);
      await loadInsights();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const handleRecurringAction = async (
    patternId: string,
    decision: "confirmed" | "dismissed",
  ) => {
    setErrorMsg(null);
    setActionMsg(null);
    try {
      await client.confirmRecurring(patternId, decision);
      setActionMsg(`Recurring pattern marked as ${decision}.`);
      await loadInsights();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const topTrend = behaviour?.category_trends[0];
  const cur30 = Number.parseFloat(behaviour?.current_30d_expense ?? "0") || 0;
  const prev30 = Number.parseFloat(behaviour?.previous_30d_expense ?? "0") || 0;
  const spendingHeadline =
    prev30 >= 100 && cur30 > prev30 * 1.1
      ? "30-day spending is rising."
      : prev30 >= 100 && cur30 < prev30 * 0.9
        ? "30-day spending is cooling."
        : "Spending baseline is forming.";

  return (
    <AppShell
      pageTitle="ML Intelligence"
      pageSubtitle="Rolling 30-day behaviour · Category shifts · Recurring bills · Forecasts"
      headerActions={
        <Link href="/copilot">
          <Button variant="secondary" size="sm">
            Ask Copilot →
          </Button>
        </Link>
      }
    >
      {loading ? (
        <LoadingState rows={5} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadInsights()} />
      ) : !summary || summary.transaction_count === 0 ? (
        <EmptyState
          title="Insufficient ledger history for ML intelligence"
          description="Record or import verified transactions first. ArthIQ never invents synthetic forecasts when history is absent."
          action={
            <Link href="/imports">
              <Button variant="primary" size="sm">
                Import Bank Statement
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="arthiq-grid-12">
          {actionMsg && (
            <div className="arthiq-col-12">
              <NoticeBanner tone="success" title={actionMsg} />
            </div>
          )}

          {/* 1. Headline Financial & Savings KPIs */}
          <div className="arthiq-col-4">
            <DataCard
              title="Verified Savings Rate"
              subtitle="All-time ledger ratio"
              action={
                <Link href="/goals">
                  <Button variant="ghost" size="sm">
                    Goals →
                  </Button>
                </Link>
              }
            >
              <div className="tnum" style={{ fontSize: 30, fontWeight: 700, color: "var(--brand-primary)" }}>
                {summary.savings_rate_pct}%
              </div>
              <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
                {Number.parseFloat(summary.savings_rate_pct) >= 20
                  ? "Healthy surplus capacity for savings goals."
                  : "Suggested action: Automate a weekly transfer into a savings goal."}
              </p>
            </DataCard>
          </div>

          <div className="arthiq-col-4">
            <DataCard title="Internal Transfers Excluded" subtitle="Self-transfers never inflate spend">
              <MoneyText
                amount={summary.internal_transfer_volume}
                currency={summary.currency}
                transactionType="transfer"
                size="hero"
              />
            </DataCard>
          </div>

          <div className="arthiq-col-4">
            <DataCard title="Refund Offsets Applied" subtitle="Subtracted from gross outflows">
              <MoneyText
                amount={summary.total_refunds}
                currency={summary.currency}
                transactionType="refund"
                size="hero"
              />
            </DataCard>
          </div>

          {/* 2. Spending Behaviour + Category Trends (What happened / Why / What to do) */}
          <div className="arthiq-col-6">
            <DataCard
              title={spendingHeadline}
              subtitle="Rolling 30d window (anchored to today UTC) vs prior 30d"
              action={<Badge tone="brand">{behaviour?.data_sufficiency ?? "ok"}</Badge>}
            >
              {behaviour && (
                <div style={{ display: "grid", gap: 12 }}>
                  <div className="tnum" style={{ fontSize: 14, color: "var(--text-primary)" }}>
                    Last 30d:{" "}
                    <strong>{formatIndianMoney(behaviour.current_30d_expense, { showDecimals: false })}</strong>{" "}
                    vs prior 30d:{" "}
                    <strong>{formatIndianMoney(behaviour.previous_30d_expense, { showDecimals: false })}</strong>
                  </div>

                  {topTrend && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "grid",
                        gap: 4,
                      }}
                    >
                      <strong style={{ fontSize: 13.5 }}>
                        What happened: {topTrend.category_name} leads at{" "}
                        {formatIndianMoney(topTrend.current_window_spend, { showDecimals: false })} (
                        {topTrend.share_of_expense_pct}% share)
                      </strong>
                      <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                        Why it matters: Weekend share is {behaviour.weekend_share_pct}%; recurring bills take{" "}
                        {behaviour.recurring_share_of_expense_pct}%.
                      </span>
                      <span style={{ fontSize: 13, color: "var(--brand-primary)", fontWeight: 600 }}>
                        Suggested action:{" "}
                        {behaviour.recommendations[0]?.title ??
                          `Set a category budget cap for ${topTrend.category_name}.`}
                      </span>
                    </div>
                  )}

                  {behaviour.category_trends.length > 0 && (
                    <details style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                        Expand category deltas ({behaviour.category_trends.length})
                      </summary>
                      <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                        {behaviour.category_trends.slice(0, 6).map((ct) => (
                          <div
                            key={ct.category_slug}
                            className="tnum"
                            style={{ display: "flex", justifyContent: "space-between" }}
                          >
                            <span>{ct.category_name}</span>
                            <span>
                              {formatIndianMoney(ct.current_window_spend, { showDecimals: false })} (
                              {ct.delta_pct !== null ? `${Number(ct.delta_pct) > 0 ? "+" : ""}${ct.delta_pct}%` : "new"})
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </DataCard>
          </div>

          {/* 3. 30-Day Expense Forecast with Insufficient-History Progress */}
          <div className="arthiq-col-6">
            <DataCard
              title="30-Day Expense Forecast"
              subtitle="Scikit-learn Ridge trend + recurring overlay (p10–p90 band)"
              action={
                <Badge tone={forecast?.data_sufficiency === "insufficient_history" ? "warning" : "brand"}>
                  {forecast?.data_sufficiency ?? "unavailable"}
                </Badge>
              }
            >
              {!forecast || forecast.data_sufficiency === "insufficient_history" ? (
                <div style={{ display: "grid", gap: 12 }}>
                  <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-primary)", fontWeight: 500 }}>
                    Forecast withheld until statistical history criteria are met.
                  </p>
                  <SufficiencyMeter
                    label="Ledger history span (days)"
                    observed={forecast?.history_days ?? 0}
                    required={14}
                  />
                  <SufficiencyMeter
                    label="Distinct active expense days"
                    observed={forecast?.active_expense_days ?? 0}
                    required={5}
                  />
                  <details style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    <summary style={{ cursor: "pointer" }}>When does forecasting unlock?</summary>
                    <p style={{ margin: "6px 0 0" }}>
                      {forecast?.warning ??
                        "Log or import transactions spanning at least 14 calendar days and 5 distinct expense days."}
                    </p>
                  </details>
                </div>
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                      Median projected 30d spend (p50)
                    </span>
                    <strong className="tnum" style={{ fontSize: 22, color: "var(--brand-primary)" }}>
                      {formatIndianMoney(forecast.predicted_total_p50, { showDecimals: false })}
                    </strong>
                  </div>
                  <div className="tnum" style={{ fontSize: 13, color: "var(--text-muted)" }}>
                    Expected range (p10 – p90):{" "}
                    {formatIndianMoney(forecast.predicted_total_p10, { showDecimals: false })} –{" "}
                    {formatIndianMoney(forecast.predicted_total_p90, { showDecimals: false })}
                  </div>
                  {forecast.daily_points.length > 0 && (
                    <CashFlowForecastChart
                      points={forecast.daily_points.slice(0, 14).map((p) => ({
                        dateLabel: p.forecast_date.slice(5),
                        isForecast: true,
                        actualOrMedian: Number.parseFloat(p.p50_expense) || 0,
                        p10: Number.parseFloat(p.p10_expense) || 0,
                        p90: Number.parseFloat(p.p90_expense) || 0,
                      }))}
                    />
                  )}
                  <details style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    <summary style={{ cursor: "pointer" }}>Technical forecast diagnostics</summary>
                    <p style={{ margin: "6px 0 0" }}>{forecast.explanation}</p>
                  </details>
                </div>
              )}
            </DataCard>
          </div>

          {/* 4. Budget Overrun Probabilities */}
          <div className="arthiq-col-12">
            <DataCard
              title="Budget Overrun Intelligence"
              subtitle="End-of-cycle projection across active budgets"
              action={
                <Link href="/budgets">
                  <Button variant="ghost" size="sm">
                    Open Budgets →
                  </Button>
                </Link>
              }
            >
              {!overruns || overruns.items.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>
                  Create an active budget on Budgets to monitor live overrun risk.
                </p>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                    gap: 12,
                  }}
                >
                  {overruns.items.map((o) => (
                    <div
                      key={o.budget_id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong style={{ fontSize: 14 }}>{o.budget_name}</strong>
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
                      <div className="tnum" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                        Spent {formatIndianMoney(o.actual_spent_to_date, { showDecimals: false })} ·
                        Projected {formatIndianMoney(o.projected_total_spend, { showDecimals: false })}
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{o.explanation}</div>
                    </div>
                  ))}
                </div>
              )}
            </DataCard>
          </div>

          {/* 5. Recurring Commitments */}
          <div className="arthiq-col-6">
            <DataCard
              title="Recurring Payment Commitments"
              subtitle="Requires ≥ 2 observed cycles with stable amount & cadence"
            >
              {!recurring || recurring.items.length === 0 ? (
                <div style={{ display: "grid", gap: 8 }}>
                  <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-primary)", fontWeight: 500 }}>
                    No multi-cycle commitments detected yet.
                  </p>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>
                    ArthIQ requires at least 2 payments to the same merchant separated by a consistent weekly,
                    biweekly, or monthly interval so single purchases are never mislabelled as subscriptions.
                  </p>
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {recurring.items.map((pat) => (
                    <div
                      key={pat.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong style={{ fontSize: 13.5 }}>{pat.label}</strong>
                        <Badge tone={pat.status === "confirmed" ? "success" : "info"}>
                          {pat.status} · {Math.round(pat.confidence * 100)}%
                        </Badge>
                      </div>
                      <div className="tnum" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                        {formatIndianMoney(pat.expected_amount, { showDecimals: false })} / {pat.cadence}
                      </div>
                      <details style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                        <summary style={{ cursor: "pointer" }}>Detection evidence</summary>
                        <p style={{ margin: "4px 0 0" }}>{pat.explanation}</p>
                      </details>
                      <div style={{ display: "flex", gap: 8 }}>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleRecurringAction(pat.id, "confirmed")}
                        >
                          Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleRecurringAction(pat.id, "dismissed")}
                        >
                          Dismiss
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DataCard>
          </div>

          {/* 6. Anomaly Detection */}
          <div className="arthiq-col-6">
            <DataCard
              title="Unusual Spending Activity"
              subtitle="Robust MAD spikes, category novelty & 24h bursts"
            >
              {!anomalies || anomalies.items.length === 0 ? (
                <div style={{ display: "grid", gap: 8 }}>
                  <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-primary)", fontWeight: 500 }}>
                    {anomalies?.data_sufficiency === "insufficient_history"
                      ? "Insufficient baseline for anomaly scoring."
                      : "No unusual spending spikes flagged."}
                  </p>
                  <SufficiencyMeter
                    label="Analyzed non-voided expenses (min 5 needed)"
                    observed={anomalies?.analyzed_count ?? 0}
                    required={5}
                  />
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {anomalies.items.map((anom) => (
                    <div
                      key={anom.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong style={{ fontSize: 13.5 }}>
                          {anom.merchant_name || anom.description} ·{" "}
                          {formatIndianMoney(anom.amount, { showDecimals: false })}
                        </strong>
                        <Badge tone={anom.severity === "high" ? "error" : "warning"}>
                          {anom.severity}
                        </Badge>
                      </div>
                      <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                        {anom.explanation}
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleAnomalyAction(anom.id, "confirmed_unusual")}
                        >
                          Confirm Unusual
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleAnomalyAction(anom.id, "dismissed")}
                        >
                          Dismiss
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DataCard>
          </div>

          {mlStatus && (
            <div className="arthiq-col-12">
              <details style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                <summary style={{ cursor: "pointer" }}>
                  ML Model Registry &amp; Evaluation Disclosure ({mlStatus.active_model_name}{" "}
                  {mlStatus.active_model_version ? `v${mlStatus.active_model_version}` : ""})
                </summary>
                <pre
                  style={{
                    margin: "8px 0 0",
                    padding: 12,
                    borderRadius: 8,
                    backgroundColor: "var(--bg-surface)",
                    border: "1px solid var(--border-default)",
                    overflowX: "auto",
                  }}
                >
                  {JSON.stringify(mlStatus, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
