"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ArthIQLogo } from "@/components/ui/ArthIQLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Tooltip } from "@/components/ui/Tooltip";
import { useTheme } from "@/components/ui/ThemeProvider";

const SWATCHES = [
  { name: "bg.canvas", cssVar: "--bg-canvas", hexLight: "#F7F6F2", hexDark: "#0D1111" },
  { name: "bg.surface", cssVar: "--bg-surface", hexLight: "#FFFFFF", hexDark: "#141A1A" },
  { name: "brand.primary", cssVar: "--brand-primary", hexLight: "#0E4D4A", hexDark: "#4EB3AC" },
  { name: "brand.secondary", cssVar: "--brand-secondary", hexLight: "#7A5C3E", hexDark: "#C99F70" },
  { name: "fin.positive", cssVar: "--fin-positive", hexLight: "#16653E", hexDark: "#49C389" },
  { name: "fin.negative", cssVar: "--fin-negative", hexLight: "#A63232", hexDark: "#E87A7A" },
  { name: "status.warning", cssVar: "--status-warning", hexLight: "#8A4F11", hexDark: "#E0A458" },
  { name: "status.info", cssVar: "--status-info", hexLight: "#2B547E", hexDark: "#74ACE0" },
];

export default function DesignSystemShowcasePage() {
  const { theme, toggleTheme } = useTheme();
  const [stateView, setStateView] = useState<"loading" | "empty" | "error">("loading");

  return (
    <AppShell
      pageTitle="ArthIQ Design System"
      pageSubtitle="Precision Ledger — Brand identity, verified contrast tokens & component library"
      headerActions={
        <Button variant="secondary" size="sm" onClick={toggleTheme}>
          Theme: {theme === "light" ? "Mineral Light" : "Obsidian Dark"}
        </Button>
      }
    >
      <div className="arthiq-grid-12">
        <div className="arthiq-col-6">
          <DataCard title="Original Brand Identity" subtitle="The Calibrated Prism geometric mark">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" }}>
              <ArthIQLogo variant="full" size={32} />
              <ArthIQLogo variant="compact" size={26} />
              <ArthIQLogo variant="mark" size={32} />
            </div>
            <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
              Constructed on a 32×32 architectural grid: ascending structural beam, calibrated
              ledger column, and bronze decision node. Zero currency or brain clichés.
            </p>
          </DataCard>
        </div>

        <div className="arthiq-col-6">
          <DataCard title="Tabular Financial Numerals" subtitle="en-IN grouping with non-color prefixes">
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Verified Income</span>
                <MoneyText amount="95000.0000" transactionType="income" size="lg" />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Expense Outflow</span>
                <MoneyText amount="1420.5000" transactionType="expense" size="lg" />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Internal Self-Transfer</span>
                <MoneyText amount="18000.0000" transactionType="transfer" size="lg" />
              </div>
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-12">
          <DataCard title="Color System Tokens" subtitle="All pairs WCAG 2.1 AA/AAA verified via scripts/verify_contrast.py">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                gap: 12,
              }}
            >
              {SWATCHES.map((s) => (
                <div
                  key={s.name}
                  style={{
                    border: "1px solid var(--border-default)",
                    borderRadius: 8,
                    overflow: "hidden",
                  }}
                >
                  <div style={{ height: 48, backgroundColor: `var(${s.cssVar})` }} />
                  <div style={{ padding: 10, fontSize: 12 }}>
                    <div style={{ fontWeight: 600 }}>{s.name}</div>
                    <div className="font-mono" style={{ color: "var(--text-muted)" }}>
                      {theme === "light" ? s.hexLight : s.hexDark}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-6">
          <DataCard title="Interactive Controls & Badges" subtitle="Accessible focus rings & keyboard navigation">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              <Button variant="primary">Primary Action</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Destructive</Button>
              <Tooltip content="Verified against deterministic backend calculation">
                <Badge tone="brand">Hover / Focus Tooltip</Badge>
              </Tooltip>
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-6">
          <DataCard
            title="Async & Edge State Library"
            subtitle="Loading, Empty, and Error patterns"
            action={
              <div style={{ display: "flex", gap: 6 }}>
                <Button size="sm" variant={stateView === "loading" ? "primary" : "secondary"} onClick={() => setStateView("loading")}>
                  Loading
                </Button>
                <Button size="sm" variant={stateView === "empty" ? "primary" : "secondary"} onClick={() => setStateView("empty")}>
                  Empty
                </Button>
                <Button size="sm" variant={stateView === "error" ? "primary" : "secondary"} onClick={() => setStateView("error")}>
                  Error
                </Button>
              </div>
            }
          >
            {stateView === "loading" && <LoadingState rows={3} />}
            {stateView === "empty" && (
              <EmptyState
                title="No accounts connected yet"
                description="Create your first savings or cash account and record an opening balance to start tracking."
                action={<Button size="sm">Create account</Button>}
              />
            )}
            {stateView === "error" && (
              <ErrorState
                message="Could not reach /api/v1/analytics/cashflow. Your local draft remains safe."
                requestId="req_01j9f82k_sample"
                onRetry={() => setStateView("loading")}
              />
            )}
          </DataCard>
        </div>
      </div>
    </AppShell>
  );
}
