"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Input } from "@/components/ui/Input";
import { NoticeBanner } from "@/components/ui/Toast";

export default function FinancialCopilotPage() {
  const [proposalState, setProposalState] = useState<"pending" | "approved" | "rejected">("pending");
  const [draft, setDraft] = useState("");

  return (
    <AppShell
      pageTitle="Financial Copilot"
      pageSubtitle="Tool-grounded explanations · Explicit confirmation required for any write"
      headerActions={<Badge tone="info">LangGraph Guardrails Active (Preview)</Badge>}
    >
      <div className="arthiq-grid-12">
        {/* Conversation History & Suggested Prompts (4 cols) */}
        <div className="arthiq-col-4" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <DataCard title="Suggested Questions" subtitle="Grounded in deterministic backend tools">
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                "Why did Dining exceed my budget this cycle?",
                "Can I afford a ₹45,000 workstation upfront?",
                "Which recurring bills hit before 05 Jan?",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setDraft(q)}
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--border-default)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--text-primary)",
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </DataCard>

          <DataCard title="Authorised Tool Trace" subtitle="Read-only user-scoped execution">
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span className="font-mono">get_budget_status</span>
                <Badge tone="success">24ms</Badge>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span className="font-mono">get_cashflow_summary</span>
                <Badge tone="success">31ms</Badge>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span className="font-mono">propose_budget_change</span>
                <Badge tone="warning">Proposal Only</Badge>
              </div>
            </div>
          </DataCard>
        </div>

        {/* Central Thread & Confirmation Card (8 cols) */}
        <div className="arthiq-col-8" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <DataCard title="Conversation · Cycle Optimization" subtitle="Sample preview interaction">
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div
                style={{
                  alignSelf: "flex-end",
                  maxWidth: "85%",
                  padding: "10px 14px",
                  borderRadius: 10,
                  backgroundColor: "var(--brand-tint)",
                  color: "var(--text-primary)",
                  fontSize: 13.5,
                }}
              >
                Dining went over my ₹7,000 limit. Can you check the numbers and propose a realistic cap without hurting my Workstation goal?
              </div>

              <div
                style={{
                  padding: 16,
                  borderRadius: 10,
                  border: "1px solid var(--border-default)",
                  backgroundColor: "var(--bg-canvas)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Badge tone="info">Source: get_budget_status</Badge>
                  <Badge tone="info">Source: get_goals_progress</Badge>
                </div>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
                  Verified Dining &amp; Food Delivery spend for <strong>18 Nov – 17 Dec</strong> is{" "}
                  <strong className="tnum">₹7,900.00</strong> (net of the ₹485.00 Swiggy refund),
                  exceeding your ₹7,000.00 cap by <strong className="tnum">₹900.00</strong>. Your
                  Transit budget still has <strong className="tnum">₹2,600.00</strong> unspent headroom.
                </p>
              </div>

              {/* Mandatory Human Confirmation Card */}
              <div
                style={{
                  padding: 16,
                  borderRadius: 10,
                  border: "1px solid var(--brand-secondary)",
                  backgroundColor: "var(--bg-surface)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>Proposed Budget Rebalance (Confirmation Required)</strong>
                  <Badge
                    tone={
                      proposalState === "approved"
                        ? "success"
                        : proposalState === "rejected"
                          ? "error"
                          : "warning"
                    }
                  >
                    {proposalState === "pending"
                      ? "Pending confirmation"
                      : proposalState === "approved"
                        ? "Approved (Preview)"
                        : "Rejected"}
                  </Badge>
                </div>
                <div className="tnum" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  • Dining &amp; Food Delivery cap: ₹7,000 → <strong>₹7,800</strong> (+₹800)
                  <br />• Transit &amp; Fuel cap: ₹8,000 → <strong>₹7,200</strong> (−₹800)
                  <br />• Net impact on Workstation Goal: <strong>₹0.00</strong> (goal timeline unchanged)
                </div>

                {proposalState === "pending" ? (
                  <div style={{ display: "flex", gap: 10 }}>
                    <Button variant="primary" size="sm" onClick={() => setProposalState("approved")}>
                      Approve &amp; Apply
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setProposalState("rejected")}>
                      Reject Proposal
                    </Button>
                  </div>
                ) : (
                  <NoticeBanner
                    tone={proposalState === "approved" ? "success" : "info"}
                    title={
                      proposalState === "approved"
                        ? "Proposal marked approved in UI preview"
                        : "Proposal rejected — zero changes applied"
                    }
                    action={
                      <Button variant="ghost" size="sm" onClick={() => setProposalState("pending")}>
                        Reset
                      </Button>
                    }
                  />
                )}
              </div>

              <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
                <div style={{ flex: 1 }}>
                  <Input
                    label="Ask ArthIQ Copilot"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Ask about verified spending, recurring bills, or simulate a purchase…"
                  />
                </div>
                <Button variant="primary" size="md" onClick={() => setDraft("")}>
                  Send (Preview)
                </Button>
              </div>
            </div>
          </DataCard>
        </div>
      </div>
    </AppShell>
  );
}
