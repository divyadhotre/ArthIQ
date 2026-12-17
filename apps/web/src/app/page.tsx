"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ChartContainer } from "@/components/ui/ChartContainer";
import { DataCard } from "@/components/ui/DataCard";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { DateRangeSelector, type DateRangePreset } from "@/components/ui/DateRangeSelector";
import { Dialog } from "@/components/ui/Dialog";
import { Drawer } from "@/components/ui/Drawer";
import { Input } from "@/components/ui/Input";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { BudgetConsumptionList } from "@/components/charts/BudgetConsumptionList";
import { CashFlowForecastChart } from "@/components/charts/CashFlowForecastChart";
import { CategoryDistributionBars } from "@/components/charts/CategoryDistributionBars";
import {
  SAMPLE_BUDGETS,
  SAMPLE_CATEGORIES,
  SAMPLE_FORECAST_POINTS,
  SAMPLE_GOALS,
  SAMPLE_KPI_SUMMARY,
  SAMPLE_TRANSACTIONS,
  type SampleTransaction,
} from "@/data/samplePrototype";
import { formatIndianMoney } from "@/lib/formatMoney";

export default function OverviewDashboardPage() {
  const [range, setRange] = useState<DateRangePreset>("current_cycle");
  const [selectedTxn, setSelectedTxn] = useState<SampleTransaction | null>(null);
  const [logOpen, setLogOpen] = useState(false);

  const columns: readonly TableColumn<SampleTransaction>[] = [
    {
      key: "date",
      header: "Date",
      hideOnMobile: true,
      render: (row) => <span className="tnum" style={{ color: "var(--text-secondary)" }}>{row.date}</span>,
    },
    {
      key: "merchant",
      header: "Merchant & Account",
      render: (row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{row.merchant}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {row.account} · {row.category}
          </div>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      hideOnMobile: true,
      render: (row) => {
        const tone =
          row.type === "income" || row.type === "refund"
            ? "success"
            : row.type === "transfer"
              ? "info"
              : "neutral";
        return <Badge tone={tone}>{row.type}</Badge>;
      },
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (row) => <MoneyText amount={row.amount} transactionType={row.type} />,
    },
  ];

  return (
    <AppShell
      pageTitle="Financial Overview"
      pageSubtitle={`Cycle ${SAMPLE_KPI_SUMMARY.cycleLabel} · Sample preview dataset`}
      headerActions={
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="arthiq-hide-mobile">
            <DateRangeSelector value={range} onChange={setRange} />
          </span>
          <Button variant="primary" size="sm" onClick={() => setLogOpen(true)}>
            + Log entry
          </Button>
        </div>
      }
    >
      <div className="arthiq-grid-12">
        <div className="arthiq-col-12">
          <NoticeBanner
            tone="info"
            title="Phase 02 High-Fidelity Design Prototype — Sample Preview Data"
            description="Figures below illustrate Precision Ledger visual hierarchy and INR tabular formatting. Live backend ledger wiring begins in Phase 03."
            action={
              <Badge tone="brand">
                Internal transfers excluded: {formatIndianMoney(SAMPLE_KPI_SUMMARY.internalTransfersExcluded, { showDecimals: false })}
              </Badge>
            }
          />
        </div>

        {/* 4 Headline KPI Strip */}
        <div className="arthiq-col-3">
          <DataCard title="Liquid Balance" subtitle="Across 2 verified bank accounts">
            <MoneyText amount={SAMPLE_KPI_SUMMARY.liquidBalance} size="hero" showDecimals={false} />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Reconciled through 17 Dec 2026
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-3">
          <DataCard title="Cycle Inflow" subtitle="Verified income only">
            <MoneyText
              amount={SAMPLE_KPI_SUMMARY.cycleInflow}
              transactionType="income"
              size="hero"
              showDecimals={false}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Transfers excluded from totals
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-3">
          <DataCard title="Cycle Outflow" subtitle="Net of ₹485 linked refund">
            <MoneyText
              amount={SAMPLE_KPI_SUMMARY.cycleOutflow}
              transactionType="expense"
              size="hero"
              showDecimals={false}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              ₹2,218/day average burn rate
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-3">
          <DataCard title="Net Surplus" subtitle="Savings rate 29.9%">
            <MoneyText
              amount={SAMPLE_KPI_SUMMARY.netSurplus}
              transactionType="income"
              size="hero"
              showDecimals={false}
            />
            <div style={{ marginTop: 8 }}>
              <Badge tone="success">On track for goal pace</Badge>
            </div>
          </DataCard>
        </div>

        {/* Primary Forecast & Trajectory Chart (8 cols) */}
        <div className="arthiq-col-8">
          <ChartContainer
            questionTitle="Is your liquid balance sustainable through the next salary cycle?"
            unitAndRange={`INR (₹) · Verified 20 Nov – 17 Dec · Projected 18 Dec – 15 Jan (${range})`}
            interpretation="Projected minimum balance reaches ₹1,29,800 (p10: ₹1,18,500) on 31 Dec before the 05 Jan salary credit. No liquidity crunch detected."
            headerRight={<Badge tone="neutral">Model v1 Baseline</Badge>}
          >
            <CashFlowForecastChart points={SAMPLE_FORECAST_POINTS} />
          </ChartContainer>
        </div>

        {/* Budget Consumption & Insight (4 cols) */}
        <div className="arthiq-col-4" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <DataCard title="Cycle Budget Consumption" subtitle="80% threshold marked">
            <BudgetConsumptionList items={SAMPLE_BUDGETS} />
          </DataCard>

          <DataCard title="Savings Goals" subtitle="Active commitments">
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {SAMPLE_GOALS.map((g) => (
                <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span style={{ fontWeight: 500 }}>{g.name}</span>
                    <span className="tnum" style={{ color: "var(--text-muted)" }}>
                      {g.targetDate}
                    </span>
                  </div>
                  <div className="tnum" style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                    {formatIndianMoney(g.saved, { showDecimals: false })} of{" "}
                    {formatIndianMoney(g.target, { showDecimals: false })}
                  </div>
                </div>
              ))}
            </div>
          </DataCard>
        </div>

        {/* Category Breakdown (5/6 cols) + Recent Ledger (6/7 cols) */}
        <div className="arthiq-col-6">
          <ChartContainer
            questionTitle="Where did verified cycle spending concentrate?"
            unitAndRange="INR (₹) · Outflows excluding internal transfers"
            interpretation="Fixed housing, utilities, and education EMI account for 49% of total outflows; Dining exceeded its ₹7,000 cap by ₹900."
          >
            <CategoryDistributionBars items={SAMPLE_CATEGORIES} />
          </ChartContainer>
        </div>

        <div className="arthiq-col-6">
          <DataCard
            title="Recent Verified Ledger"
            subtitle="Click any row to inspect provenance & details"
          >
            <DataTable
              columns={columns}
              rows={SAMPLE_TRANSACTIONS}
              rowKey={(r) => r.id}
              onRowClick={(row) => setSelectedTxn(row)}
            />
          </DataCard>
        </div>
      </div>

      {/* Transaction Detail Slide-over Drawer */}
      <Drawer
        open={Boolean(selectedTxn)}
        onClose={() => setSelectedTxn(null)}
        title={selectedTxn?.merchant ?? "Transaction"}
        subtitle={selectedTxn ? `${selectedTxn.date} · ${selectedTxn.account}` : undefined}
      >
        {selectedTxn && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <MoneyText
                amount={selectedTxn.amount}
                transactionType={selectedTxn.type}
                size="hero"
              />
              <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                <Badge tone="brand">{selectedTxn.type}</Badge>
                <Badge tone="neutral">{selectedTxn.status}</Badge>
              </div>
            </div>

            <div
              style={{
                borderTop: "1px solid var(--border-default)",
                paddingTop: 14,
                display: "grid",
                gap: 10,
                fontSize: 13,
              }}
            >
              <div>
                <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Category</div>
                <div>{selectedTxn.category}</div>
              </div>
              <div>
                <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Bank Narration</div>
                <div className="font-mono" style={{ fontSize: 12 }}>
                  {selectedTxn.narration}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Provenance</div>
                <div>{selectedTxn.provenance}</div>
              </div>
              <div>
                <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Ledger ID</div>
                <div className="font-mono" style={{ fontSize: 12 }}>
                  {selectedTxn.id}
                </div>
              </div>
              {selectedTxn.linkedRefundNote && (
                <NoticeBanner
                  tone="success"
                  title="Linked Refund Verified"
                  description={selectedTxn.linkedRefundNote}
                />
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Manual Entry Modal */}
      <Dialog
        open={logOpen}
        onClose={() => setLogOpen(false)}
        title="Log Verified Ledger Entry"
        description="Prototype form illustrating explicit transaction type & Decimal validation."
        footer={
          <>
            <Button variant="secondary" onClick={() => setLogOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setLogOpen(false)}>
              Save entry (Preview)
            </Button>
          </>
        }
      >
        <div style={{ display: "grid", gap: 14 }}>
          <Select
            label="Transaction Type"
            defaultValue="expense"
            options={[
              { value: "expense", label: "Expense (Outflow)" },
              { value: "income", label: "Income (Inflow)" },
              { value: "transfer", label: "Internal Transfer (Net-Neutral)" },
              { value: "refund", label: "Refund (Links to Expense)" },
            ]}
          />
          <Input
            label="Amount (INR)"
            placeholder="1250.00"
            helperText="Stored as exact Decimal NUMERIC(19,4) — never binary float."
            monospace
          />
          <Input label="Merchant / Description" placeholder="e.g., Metro Card Top-up" />
        </div>
      </Dialog>
    </AppShell>
  );
}
