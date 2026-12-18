"use client";

import React, { useCallback, useEffect, useState } from "react";
import type {
  AnomalyListResponse,
  ExpenseForecastResponse,
  MLStatusResponse,
  RecurringListResponse,
  SpendingBehaviourResponse,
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
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function InsightsPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(null);
  const [behaviour, setBehaviour] = useState<SpendingBehaviourResponse | null>(null);
  const [forecast, setForecast] = useState<ExpenseForecastResponse | null>(null);
  const [recurring, setRecurring] = useState<RecurringListResponse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyListResponse | null>(null);
  const [mlStatus, setMlStatus] = useState<MLStatusResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, behRes, fcRes, recRes, anomRes, statusRes] = await Promise.all([
        client.getTransactionSummary(""),
        client.getSpendingInsights("INR"),
        client.getExpenseForecast("INR", 30),
        client.listRecurring("INR"),
        client.listAnomalies("INR", 90),
        client.getMLStatus(),
      ]);
      setSummary(sumRes);
      setBehaviour(behRes);
      setForecast(fcRes);
      setRecurring(recRes);
      setAnomalies(anomRes);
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

  return (
    <AppShell
      pageTitle="ML Financial Intelligence"
      pageSubtitle="Deterministic cash-flow facts, recurring patterns, spending anomalies & uncertainty-bounded forecasts"
    >
      {loading ? (
        <LoadingState rows={5} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadInsights()} />
      ) : !summary || summary.transaction_count === 0 ? (
        <EmptyState
          title="Insufficient financial history for ML intelligence"
          description="Record or import verified transactions first. ArthIQ never fabricates synthetic predictions when ledger history is unavailable."
        />
      ) : (
        <div className="arthiq-grid-12">
          <div className="arthiq-col-12">
            <NoticeBanner
              tone="info"
              title="Verified Ledger vs Predictive Intelligence"
              description="Savings rate, transfers excluded, and refund offsets reflect exact PostgreSQL ledger math. Forecasts, recurring candidates, and anomalies use Scikit-learn / statistical pipelines over your own history and withhold estimates when sufficiency thresholds are not met."
              {...(mlStatus?.active_model_version
                ? { action: <Badge tone="neutral">{mlStatus.active_model_name} v{mlStatus.active_model_version}</Badge> }
                : {})}
            />
          </div>

          {actionMsg && (
            <div className="arthiq-col-12">
              <NoticeBanner tone="success" title={actionMsg} />
            </div>
          )}

          <div className="arthiq-col-4">
            <DataCard title="Verified Savings Rate" subtitle="Net cash flow / Gross income">
              <div className="tnum" style={{ fontSize: 28, fontWeight: 600 }}>
                {summary.savings_rate_pct}%
              </div>
            </DataCard>
          </div>
          <div className="arthiq-col-4">
            <DataCard title="Internal Transfers Excluded" subtitle="Prevented from inflating spend">
              <MoneyText
                amount={summary.internal_transfer_volume}
                currency={summary.currency}
                transactionType="transfer"
                size="hero"
              />
            </DataCard>
          </div>
          <div className="arthiq-col-4">
            <DataCard title="Refund Offsets Applied" subtitle="Netted against gross expenses">
              <MoneyText
                amount={summary.total_refunds}
                currency={summary.currency}
                transactionType="refund"
                size="hero"
              />
            </DataCard>
          </div>

          <div className="arthiq-col-6">
            <DataCard
              title="30-Day Expense Forecast (ML)"
              subtitle={forecast ? `${forecast.history_days} history day(s), ${forecast.active_expense_days} active spend day(s)` : ""}
              action={
                <Badge tone={forecast?.data_sufficiency === "insufficient_history" ? "warning" : "brand"}>
                  {forecast?.data_sufficiency ?? "unavailable"}
                </Badge>
              }
            >
              {!forecast || forecast.data_sufficiency === "insufficient_history" ? (
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
                  {forecast?.warning ??
                    "At least 14 days of history and 5 active expense days are required before emitting regression intervals."}
                </p>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                      Median Projected (p50)
                    </span>
                    <strong className="tnum">₹{forecast.predicted_total_p50}</strong>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    Uncertainty band (p10 – p90): ₹{forecast.predicted_total_p10} to ₹
                    {forecast.predicted_total_p90}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                    {forecast.explanation}
                  </div>
                </div>
              )}
            </DataCard>
          </div>

          <div className="arthiq-col-6">
            <DataCard
              title="30-Day Behaviour Trends"
              subtitle="Current 30d vs previous 30d outflows"
              action={<Badge tone="neutral">{behaviour?.data_sufficiency ?? "ok"}</Badge>}
            >
              {behaviour && (
                <div style={{ display: "grid", gap: 8 }}>
                  <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    Current 30d expense: <strong className="tnum">₹{behaviour.current_30d_expense}</strong>{" "}
                    · Prior 30d: <strong className="tnum">₹{behaviour.previous_30d_expense}</strong>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    Recurring share: {behaviour.recurring_share_of_expense_pct}% · Weekend spend share:{" "}
                    {behaviour.weekend_share_pct}%
                  </div>
                  {behaviour.recommendations.slice(0, 2).map((r) => (
                    <div key={r.code} style={{ fontSize: 12.5, color: "var(--text-primary)" }}>
                      • <strong>{r.title}</strong>: {r.detail}
                    </div>
                  ))}
                </div>
              )}
            </DataCard>
          </div>

          <div className="arthiq-col-6">
            <DataCard
              title="Detected Recurring Commitments"
              subtitle="Requires ≥ 2 observed cycles with stable amount & cadence"
            >
              {!recurring || recurring.items.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                  No multi-cycle recurring commitments confirmed yet. Single payments are never marked as subscriptions.
                </p>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {recurring.items.map((pat) => (
                    <div
                      key={pat.id}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{pat.label}</strong>
                        <Badge tone={pat.status === "confirmed" ? "success" : "info"}>
                          {pat.status} · {Math.round(pat.confidence * 100)}%
                        </Badge>
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                        Expected ₹{pat.expected_amount} ({pat.cadence}) · {pat.explanation}
                      </div>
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

          <div className="arthiq-col-6">
            <DataCard
              title="Unusual Spending Activity"
              subtitle="Flagged via robust MAD / category-novelty / burst checks (not fraud accusations)"
            >
              {!anomalies || anomalies.items.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                  {anomalies?.message ?? "No unusual spending spikes flagged across recent history."}
                </p>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {anomalies.items.map((anom) => (
                    <div
                      key={anom.id}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>
                          {anom.merchant_name || anom.description} · ₹{anom.amount}
                        </strong>
                        <Badge tone={anom.severity === "high" ? "error" : "warning"}>
                          {anom.severity} · {anom.resolution_status}
                        </Badge>
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                        {anom.explanation}
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleAnomalyAction(anom.id, "confirmed_unusual")}
                        >
                          Mark Expected/Unusual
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
        </div>
      )}
    </AppShell>
  );
}
