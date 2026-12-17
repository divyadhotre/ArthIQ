"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { BudgetConsumptionList } from "@/components/charts/BudgetConsumptionList";
import { SAMPLE_BUDGETS, SAMPLE_GOALS } from "@/data/samplePrototype";
import { formatIndianMoney } from "@/lib/formatMoney";

export default function PlanningAndSimulatorPage() {
  const [purchaseAmount, setPurchaseAmount] = useState("45000");
  const [paymentMode, setPaymentMode] = useState("upfront");

  const numericAmount = Math.max(0, Number.parseInt(purchaseAmount || "0", 10) || 0);
  const projectedMinBalance =
    paymentMode === "upfront" ? 129800 - numericAmount : 129800 - Math.round(numericAmount / 6);
  const goalDelayDays =
    paymentMode === "upfront" ? Math.round(numericAmount / 950) : Math.round(numericAmount / 2400);

  return (
    <AppShell
      pageTitle="Planning & Affordability Simulator"
      pageSubtitle="Budgets, savings goals, and non-mutating what-if simulations"
    >
      <div className="arthiq-grid-12">
        <div className="arthiq-col-12">
          <NoticeBanner
            tone="info"
            title="Isolated Simulation Mode — Real Financial Ledger Untouched"
            description="Every simulation runs on a read-only snapshot of your balances and recurring commitments."
          />
        </div>

        <div className="arthiq-col-6">
          <DataCard title="Cycle Budgets" subtitle="80% threshold alert line">
            <BudgetConsumptionList items={SAMPLE_BUDGETS} />
          </DataCard>
        </div>

        <div className="arthiq-col-6">
          <DataCard title="Savings Goals" subtitle="Tracked against net monthly surplus">
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {SAMPLE_GOALS.map((goal) => (
                <div
                  key={goal.id}
                  style={{
                    padding: 14,
                    borderRadius: 8,
                    border: "1px solid var(--border-default)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: 14 }}>{goal.name}</strong>
                    <Badge tone="success">{goal.status}</Badge>
                  </div>
                  <div className="tnum" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    Saved {formatIndianMoney(goal.saved, { showDecimals: false })} / Target{" "}
                    {formatIndianMoney(goal.target, { showDecimals: false })}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Target {goal.targetDate} · Planned {formatIndianMoney(goal.monthlyPace, { showDecimals: false })}/mo
                  </div>
                </div>
              ))}
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-12">
          <DataCard
            title="Affordability & Purchase Simulator (Sample Interactive)"
            subtitle="Compare upfront purchase vs. 6-month installment impact"
            action={<Badge tone="brand">Non-mutating snapshot</Badge>}
          >
            <div className="arthiq-grid-12" style={{ alignItems: "end" }}>
              <div className="arthiq-col-4">
                <Input
                  label="Planned Purchase (INR)"
                  value={purchaseAmount}
                  onChange={(e) => setPurchaseAmount(e.target.value.replace(/[^\d]/g, ""))}
                  monospace
                />
              </div>
              <div className="arthiq-col-4">
                <Select
                  label="Payment Structure"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  options={[
                    { value: "upfront", label: "Pay Upfront (One-Time)" },
                    { value: "emi_6m", label: "6-Month No-Cost EMI" },
                  ]}
                />
              </div>
              <div className="arthiq-col-4">
                <Button variant="secondary" onClick={() => setPurchaseAmount("45000")}>
                  Reset ₹45,000 preset
                </Button>
              </div>
            </div>

            <div
              style={{
                marginTop: 18,
                padding: 16,
                borderRadius: 10,
                backgroundColor: "var(--bg-elevated)",
                display: "flex",
                flexWrap: "wrap",
                gap: 24,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Projected 30-Day Minimum Balance
                </div>
                <div className="tnum" style={{ fontSize: 22, fontWeight: 600 }}>
                  {formatIndianMoney(String(Math.max(0, projectedMinBalance)), { showDecimals: false })}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Estimated Goal Delay (Workstation)
                </div>
                <div className="tnum" style={{ fontSize: 22, fontWeight: 600 }}>
                  +{goalDelayDays} days
                </div>
              </div>
            </div>
          </DataCard>
        </div>
      </div>
    </AppShell>
  );
}
