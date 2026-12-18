"use client";

import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";

export default function CopilotNoticePage() {
  useRequireAuth();

  return (
    <AppShell
      pageTitle="Financial Copilot"
      pageSubtitle="LangGraph tool-grounded assistant with human confirmation gates"
      headerActions={<Badge tone="info">AI Phase Scheduled</Badge>}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <NoticeBanner
          tone="info"
          title="Agentic Financial Copilot Scheduled for AI Orchestration Phase"
          description="ArthIQ never runs an ungrounded LLM over financial records. The Copilot will activate once all deterministic analytics, forecasting, and simulation tools are complete."
        />
        <div>
          <Link href="/">
            <Button variant="primary" size="sm">
              Return to Financial Overview
            </Button>
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
