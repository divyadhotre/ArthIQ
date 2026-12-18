"use client";

import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";

export default function GoalsPage() {
  useRequireAuth();

  return (
    <AppShell
      pageTitle="Savings Goals"
      pageSubtitle="Target amounts, timelines, and verified goal contributions"
      headerActions={<Badge tone="info">Backend Phase Scheduled</Badge>}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <NoticeBanner
          tone="info"
          title="Savings Goals API Scheduled for Next Planning Phase"
          description="PostgreSQL tables savings_goals and goal_contributions are ready in the schema. Interactive goal tracking and contribution allocation will connect once the planning endpoints are released."
        />
        <DataCard
          title="Track Net Savings Capacity Today"
          subtitle="Your verified net cash flow and savings rate are computed live on Overview"
        >
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link href="/">
              <Button variant="primary" size="sm">
                View Net Cash Flow
              </Button>
            </Link>
            <Link href="/accounts">
              <Button variant="secondary" size="sm">
                Manage Savings Accounts
              </Button>
            </Link>
          </div>
        </DataCard>
      </div>
    </AppShell>
  );
}
