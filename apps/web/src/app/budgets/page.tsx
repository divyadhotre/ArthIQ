"use client";

import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";

export default function BudgetsPage() {
  useRequireAuth();

  return (
    <AppShell
      pageTitle="Budgets"
      pageSubtitle="Category caps, cycle thresholds, and overrun alerts"
      headerActions={<Badge tone="info">Backend Phase Scheduled</Badge>}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <NoticeBanner
          tone="info"
          title="Budgets API & Rules Scheduled for Next Planning Phase"
          description="No fake budget numbers are displayed. The PostgreSQL budgets, budget_categories, and budget_periods tables are provisioned in Migration 0001; API endpoints and threshold alerts will activate in the Budgeting & Planning phase."
        />
        <DataCard
          title="Ready Today: Verified Category Spend"
          subtitle="Categorize and verify transactions now so future budgets compute accurately from day one"
        >
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link href="/transactions">
              <Button variant="primary" size="sm">
                Review Transaction Categories
              </Button>
            </Link>
            <Link href="/imports">
              <Button variant="secondary" size="sm">
                Import Bank Statement
              </Button>
            </Link>
          </div>
        </DataCard>
      </div>
    </AppShell>
  );
}
