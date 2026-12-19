"use client";

import React, { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArthIQLogo } from "@/components/ui/ArthIQLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { useAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function LoginPage() {
  const router = useRouter();
  const { user, loading: sessionLoading, login, register } = useAuth();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [persona, setPersona] = useState("salaried");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expiredNotice, setExpiredNotice] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("expired") === "1") {
        setExpiredNotice(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!sessionLoading && user) {
      router.replace("/");
    }
  }, [sessionLoading, user, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setErrorMsg("Enter a valid email address.");
      return;
    }
    if (mode === "register" && password.length < 12) {
      setErrorMsg("Password must be at least 12 characters long.");
      return;
    }
    if (!password) {
      setErrorMsg("Password is required.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(cleanEmail, password);
      } else {
        await register({
          email: cleanEmail,
          password,
          full_name: fullName.trim(),
          persona_type: persona,
        });
      }
      router.replace("/");
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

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
          Understand Money. Master Decisions.
        </h1>
        <p style={{ margin: 0, fontSize: 15, color: "var(--text-secondary)", lineHeight: 1.6 }}>
          Verify bank statements and receipts, isolate internal self-transfers from spending, and
          track exact INR balances in a calm, deterministic financial workspace.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Badge tone="brand">INR Default</Badge>
          <Badge tone="neutral">Argon2id + Rotating HttpOnly Refresh</Badge>
          <Badge tone="success">No Bank Passwords Collected</Badge>
        </div>
      </section>

      <DataCard
        title={mode === "login" ? "Sign in to ArthIQ" : "Create your ArthIQ workspace"}
        subtitle="Connected directly to FastAPI /api/v1 authentication"
        padding="lg"
      >
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {expiredNotice && !errorMsg && (
            <NoticeBanner
              tone="warning"
              title="Session expired"
              description="Your authentication session timed out. Please sign in again."
            />
          )}
          {errorMsg && <NoticeBanner tone="error" title="Authentication Error" description={errorMsg} />}

          {mode === "register" && (
            <>
              <Input
                label="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Priya Nair"
                autoComplete="name"
              />
              <Select
                label="Financial Profile"
                value={persona}
                onChange={(e) => setPersona(e.target.value)}
                options={[
                  { value: "student", label: "College Student (Allowance & Expenses)" },
                  { value: "salaried", label: "Salaried Professional" },
                  { value: "individual", label: "Personal Finance Consolidation" },
                ]}
              />
            </>
          )}

          <Input
            label="Email address"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="priya@example.in"
            autoComplete="email"
            required
          />
          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "register" ? "Minimum 12 characters (letters + digits/symbols)" : "Enter password"}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            helperText={
              mode === "register"
                ? "Hashed with Argon2id; refresh session stored in HttpOnly cookie."
                : undefined
            }
            required
          />

          <Button type="submit" variant="primary" size="lg" loading={submitting}>
            {mode === "login" ? "Sign in" : "Create account"}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setErrorMsg(null);
              setMode((m) => (m === "login" ? "register" : "login"));
            }}
          >
            {mode === "login"
              ? "New to ArthIQ? Create an account"
              : "Already have an account? Sign in"}
          </Button>
        </form>
      </DataCard>
    </main>
  );
}
