"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArthIQLogo } from "@/components/ui/ArthIQLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Input } from "@/components/ui/Input";
import { NoticeBanner } from "@/components/ui/Toast";

export default function LoginAndOnboardingPreviewPage() {
  const [mode, setMode] = useState<"login" | "register">("login");

  return (
    <main
      style={{
        minHeight: "100vh",
        backgroundColor: "var(--bg-canvas)",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
        alignItems: "center",
        maxWidth: 1080,
        margin: "0 auto",
        padding: 24,
        gap: 32,
      }}
    >
      <section style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <ArthIQLogo variant="full" size={32} />
        <h1
          style={{
            margin: 0,
            fontSize: 30,
            fontWeight: 600,
            letterSpacing: "-0.025em",
            lineHeight: 1.2,
          }}
        >
          Financial clarity built on verified arithmetic, not guesswork.
        </h1>
        <p style={{ margin: 0, fontSize: 15, color: "var(--text-secondary)", lineHeight: 1.6 }}>
          Ingest Indian bank statements safely, separate internal transfers from real spending,
          forecast upcoming cash-flow pressure, and simulate purchases without mutating your ledger.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Badge tone="brand">INR Native</Badge>
          <Badge tone="neutral">Argon2id + Rotating Refresh Tokens</Badge>
          <Badge tone="success">No Bank Passwords Collected</Badge>
        </div>
        <div>
          <Link href="/" style={{ color: "var(--brand-primary)", fontSize: 13, fontWeight: 600 }}>
            ← Back to Overview Design Prototype
          </Link>
        </div>
      </section>

      <DataCard
        title={mode === "login" ? "Sign in to ArthIQ" : "Create your ArthIQ workspace"}
        subtitle="Phase 02 auth UI prototype (backend auth endpoints land in next implementation phase)"
        padding="lg"
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <NoticeBanner
            tone="info"
            title="Design Prototype Only"
            description="Authentication endpoints (/api/v1/auth/*) are scheduled for backend Phase 02 execution."
          />
          <Input label="Email address" type="email" placeholder="priya@example.in" />
          <Input
            label="Password"
            type="password"
            placeholder="Minimum 12 characters"
            helperText={
              mode === "register"
                ? "Hashed with Argon2id on server; never logged."
                : undefined
            }
          />
          <Button variant="primary" size="lg">
            {mode === "login" ? "Sign in (Preview)" : "Create account (Preview)"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setMode((m) => (m === "login" ? "register" : "login"))}
          >
            {mode === "login"
              ? "New to ArthIQ? Switch to Sign up"
              : "Already have an account? Switch to Sign in"}
          </Button>
        </div>
      </DataCard>
    </main>
  );
}
