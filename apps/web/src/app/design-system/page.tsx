"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ArthAIEmblem, type ArthAIState } from "@/components/ui/ArthAIEmblem";
import { ArthIQLogo } from "@/components/ui/ArthIQLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { useTheme } from "@/components/ui/ThemeProvider";
import { Tooltip } from "@/components/ui/Tooltip";

const SWATCHES = [
  { name: "bg.canvas", cssVar: "--bg-canvas", hexLight: "#FAF6EF", hexDark: "#101513" },
  { name: "bg.surface", cssVar: "--bg-surface", hexLight: "#FFFFFF", hexDark: "#171E1C" },
  { name: "brand.primary", cssVar: "--brand-primary", hexLight: "#1F6E58", hexDark: "#68C2A3" },
  { name: "brand.secondary", cssVar: "--brand-secondary", hexLight: "#2B6D8E", hexDark: "#7AB8DF" },
  { name: "fin.positive", cssVar: "--fin-positive", hexLight: "#1D6F51", hexDark: "#68C2A3" },
  { name: "fin.negative", cssVar: "--fin-negative", hexLight: "#B84231", hexDark: "#EB8B73" },
  { name: "status.warning", cssVar: "--status-warning", hexLight: "#8C5815", hexDark: "#E0B465" },
  { name: "status.info", cssVar: "--status-info", hexLight: "#266185", hexDark: "#7AB8DF" },
];

export default function DesignSystemShowcasePage() {
  const { theme, toggleTheme } = useTheme();
  const [stateView, setStateView] = useState<"loading" | "empty" | "error">("loading");
  const [aiState, setAiState] = useState<ArthAIState>("idle");

  return (
    <AppShell
      pageTitle="ArthIQ Design System"
      pageSubtitle="Warm Botanical Pastels — Lotus emblem, WCAG contrast & component library"
      headerActions={
        <Button variant="secondary" size="sm" onClick={toggleTheme}>
          Theme: {theme === "light" ? "Warm Ivory" : "Botanical Dark"}
        </Button>
      }
    >
      <div className="arthiq-grid-12">
        <div className="arthiq-col-6">
          <DataCard title="Original Brand Identity" subtitle="Minimal Sacred-Geometry Lotus Mark">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" }}>
              <ArthIQLogo variant="full" size={40} />
              <ArthIQLogo variant="compact" size={32} />
              <ArthIQLogo variant="mark" size={36} />
            </div>
            <p style={{ margin: "14px 0 0", fontSize: 14, color: "var(--text-secondary)" }}>
              Architectural overlapping lotus petals anchored by a champagne horizon line, symbolizing
              clarity, measured growth, balance, and wisdom paired with Sora display typography.
            </p>
          </DataCard>
        </div>

        <div className="arthiq-col-6">
          <DataCard
            title="Lotus AI Intelligence Emblem"
            subtitle="Minimal animated states for Copilot & Intelligence"
            action={
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {(["idle", "thinking", "analyzing", "happy", "alert"] as const).map((m) => (
                  <Button
                    key={m}
                    size="sm"
                    variant={aiState === m ? "primary" : "ghost"}
                    onClick={() => setAiState(m)}
                  >
                    {m}
                  </Button>
                ))}
              </div>
            }
          >
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <ArthAIEmblem state={aiState} size="lg" />
              <div style={{ fontSize: 14, color: "var(--text-secondary)" }}>
                Active state: <strong style={{ color: "var(--text-primary)" }}>{aiState}</strong>
                <div style={{ marginTop: 4, fontSize: 13 }}>
                  Used seamlessly across AI Copilot, Intelligence, Workspace, and onboarding states.
                </div>
              </div>
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-6">
          <DataCard title="Tabular Financial Numerals" subtitle="en-IN grouping with non-color prefixes">
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Verified Income</span>
                <MoneyText amount="95000.0000" transactionType="income" size="lg" />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Expense Outflow</span>
                <MoneyText amount="1420.5000" transactionType="expense" size="lg" />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Internal Self-Transfer</span>
                <MoneyText amount="18000.0000" transactionType="transfer" size="lg" />
              </div>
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
                    borderRadius: 10,
                    overflow: "hidden",
                  }}
                >
                  <div style={{ height: 48, backgroundColor: `var(${s.cssVar})` }} />
                  <div style={{ padding: 10, fontSize: 12.5 }}>
                    <div style={{ fontWeight: 700 }}>{s.name}</div>
                    <div className="font-mono" style={{ color: "var(--text-muted)" }}>
                      {theme === "light" ? s.hexLight : s.hexDark}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </DataCard>
        </div>

        <div className="arthiq-col-12">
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
                emblemState="happy"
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
