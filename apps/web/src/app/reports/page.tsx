"use client";

import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";

export default function ReportsPage() {
  useRequireAuth();

  return (
    <AppShell
      pageTitle="Reports & Exports"
      pageSubtitle="Verified CSV/PDF financial summaries and full personal data archives"
      headerActions={<Badge tone="info">Backend Phase Scheduled</Badge>}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <NoticeBanner
          tone="info"
          title="Scheduled Report Generation & Privacy Export Endpoint"
          description="Structured PDF/CSV financial report generation and full data export endpoints are scheduled for the Reporting & Privacy Hardening phase."
        />
        <DataCard
          title="Original Uploaded Documents Available Now"
          subtitle="Download any statement or receipt you uploaded privately"
        >
          <Link href="/imports">
            <Button variant="primary" size="sm">
              Open Import &amp; Documents
            </Button>
          </Link>
        </DataCard>
      </div>
    </AppShell>
  );
}
