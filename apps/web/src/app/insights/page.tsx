"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { TransactionResponse, TransactionSummaryResponse } from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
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
  const [recentTxns, setRecentTxns] = useState<TransactionResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, txRes] = await Promise.all([
        client.getTransactionSummary(""),
        client.listTransactions("limit=50"),
      ]);
      setSummary(sumRes);
      setRecentTxns(txRes.items);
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

  return (
    <AppShell
      pageTitle="Financial Insights"
      pageSubtitle="Deterministic cash-flow indicators & upcoming ML intelligence status"
    >
      {loading ? (
        <LoadingState rows={4} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadInsights()} />
      ) : !summary || summary.transaction_count === 0 ? (
        <EmptyState
          title="Insufficient financial history for insights"
          description="Record or import verified transactions first. ArthIQ never invents synthetic predictions when history is unavailable."
        />
      ) : (
        <div className="arthiq-grid-12">
          <div className="arthiq-col-12">
            <NoticeBanner
              tone="info"
              title="ML Recurring, Anomaly & Forecasting Modules Scheduled for Future Phase"
              description="Metrics below are deterministic calculations from your verified PostgreSQL ledger. Probabilistic forecasts and anomaly detection will activate once ML inference phases land."
            />
          </div>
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
          <div className="arthiq-col-12">
            <DataCard
              title="Ledger Readiness for ML Training"
              subtitle={`${recentTxns.length} recent verified entries inspected`}
              action={<Badge tone="brand">Deterministic Baseline</Badge>}
            >
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
                Confirmed transactions: <strong>{summary.transaction_count}</strong> ·{" "}
                {summary.transaction_count < 30
                  ? "Insufficient history (< 30 verified transactions) for statistical forecasting."
                  : "Sufficient verified history accumulated for upcoming recurring and forecast models."}
              </p>
            </DataCard>
          </div>
        </div>
      )}
    </AppShell>
  );
}
