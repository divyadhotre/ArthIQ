"use client";

import React, { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArthIQLogo } from "@/components/ui/ArthIQLogo";
import { ArthAIEmblem } from "@/components/ui/ArthAIEmblem";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useTheme } from "@/components/ui/ThemeProvider";
import { NoticeBanner } from "@/components/ui/Toast";
import { useAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function LoginPage() {
  const router = useRouter();
  const { user, loading: sessionLoading, login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [persona, setPersona] = useState("salaried");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expiredNotice, setExpiredNotice] = useState(false);

  const switchMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setErrorMsg(null);
    setExpiredNotice(false);
    setPassword("");
    setShowPassword(false);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("expired") === "1") {
        setExpiredNotice(true);
      }
      if (params.get("mode") === "register") {
        setMode("register");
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

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg("Enter a valid email address.");
      return;
    }
    if (mode === "register") {
      if (!fullName.trim()) {
        setErrorMsg("Full name is required to create an account.");
        return;
      }
      if (password.length < 12) {
        setErrorMsg("Password must be at least 12 characters long.");
        return;
      }
      const hasLetter = /[a-zA-Z]/.test(password);
      const hasDigitOrSymbol = /[^a-zA-Z]/.test(password);
      if (!hasLetter || !hasDigitOrSymbol) {
        setErrorMsg("Password must include letters and at least one number or symbol.");
        return;
      }
    } else if (!password) {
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
    <main className="arthiq-login-shell">
      <style>{`
        .arthiq-login-shell {
          min-height: 100vh;
          background: transparent;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 32px 28px;
        }
        .arthiq-login-grid {
          width: 100%;
          max-width: 960px;
          margin: 0 auto;
          display: grid;
          grid-template-columns: minmax(0, 1.06fr) minmax(0, 424px);
          align-items: center;
          gap: 44px;
        }
        .arthiq-login-brand {
          width: 100%;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .arthiq-login-brand-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 14px;
          border-bottom: 1px solid var(--border-default);
        }
        .arthiq-login-hero {
          margin: 2px 0 0;
          font-size: clamp(30px, 3.2vw, 40px);
          font-weight: 700;
          letter-spacing: -0.03em;
          line-height: 1.1;
          color: var(--text-primary);
        }
        .arthiq-login-card-wrap {
          width: 100%;
          min-width: 0;
        }
        @media (max-width: 1023px) {
          .arthiq-login-shell {
            padding: 24px 20px;
          }
          .arthiq-login-grid {
            max-width: 820px;
            grid-template-columns: minmax(0, 1.02fr) minmax(0, 380px);
            gap: 28px;
          }
          .arthiq-login-hero {
            font-size: clamp(27px, 3.4vw, 34px);
          }
        }
        @media (max-width: 767px) {
          .arthiq-login-shell {
            align-items: flex-start;
            padding: 20px 16px 32px;
          }
          .arthiq-login-grid {
            grid-template-columns: minmax(0, 1fr);
            gap: 22px;
          }
          .arthiq-login-brand {
            gap: 14px;
          }
        }
      `}</style>

      <div className="arthiq-login-grid">
        <section className="arthiq-login-brand">
          <div className="arthiq-login-brand-bar">
            <ArthIQLogo variant="full" size={36} />
            <Button
              variant="secondary"
              size="sm"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
            >
              {theme === "light" ? "Dark Mode" : "Light Mode"}
            </Button>
          </div>

          <h1 className="font-display arthiq-login-hero">
            Understand Money.
            <br />
            <span style={{ color: "var(--brand-primary)" }}>Master Decisions.</span>
          </h1>

          <p
            style={{
              margin: 0,
              fontSize: 15.5,
              color: "var(--text-secondary)",
              lineHeight: 1.6,
            }}
          >
            Transform verified bank statements, receipts, and daily spending into clear budgets,
            forecasts, and explainable financial guidance.
          </p>

          <div
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 14,
              padding: "16px 18px",
              borderRadius: 14,
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              borderLeft: "3px solid var(--brand-primary)",
              boxShadow: "var(--shadow-level1)",
            }}
          >
            <ArthAIEmblem state="idle" size="sm" />
            <div style={{ minWidth: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.45 }}>
              <strong
                style={{
                  color: "var(--text-primary)",
                  display: "block",
                  fontSize: 14,
                  marginBottom: 2,
                }}
              >
                Calm, Verifiable Financial Intelligence
              </strong>
              Deterministic INR ledger · ML forecasts · Human-confirmed actions
            </div>
          </div>

          <div style={{ width: "100%", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <Badge compact tone="brand">
              INR Default
            </Badge>
            <Badge compact tone="info">
              Argon2id + Rotating Refresh
            </Badge>
            <Badge compact tone="success">
              No Bank Passwords Collected
            </Badge>
          </div>
        </section>

        <div className="arthiq-login-card-wrap">
          <DataCard
            title={mode === "login" ? "Sign in to ArthIQ" : "Create your ArthIQ workspace"}
            subtitle="Connected directly to FastAPI /api/v1 authentication"
            padding="lg"
          >
            <div
              role="tablist"
              aria-label="Authentication mode"
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 4,
                padding: 4,
                marginBottom: 16,
                borderRadius: 10,
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-default)",
              }}
            >
              {(["login", "register"] as const).map((tabMode) => {
                const active = mode === tabMode;
                return (
                  <div
                    key={tabMode}
                    role="tab"
                    tabIndex={0}
                    aria-selected={active}
                    onClick={() => switchMode(tabMode)}
                    onKeyDown={(evt) => {
                      if (evt.key === "Enter" || evt.key === " ") {
                        evt.preventDefault();
                        switchMode(tabMode);
                      }
                    }}
                    style={{
                      textAlign: "center",
                      padding: "7px 10px",
                      borderRadius: 7,
                      fontSize: 13.5,
                      fontWeight: active ? 600 : 500,
                      cursor: "pointer",
                      backgroundColor: active ? "var(--bg-surface)" : "transparent",
                      color: active ? "var(--text-primary)" : "var(--text-muted)",
                      boxShadow: active ? "var(--shadow-level1)" : "none",
                      userSelect: "none",
                    }}
                  >
                    {tabMode === "login" ? "Sign in" : "Create account"}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSubmit}
              noValidate
              style={{ display: "flex", flexDirection: "column", gap: 16 }}
            >
              {expiredNotice && !errorMsg && (
                <NoticeBanner
                  tone="warning"
                  title="Session expired"
                  description="Your authentication session timed out. Please sign in again."
                />
              )}
              {errorMsg && (
                <NoticeBanner
                  tone="error"
                  title={mode === "register" ? "Registration Error" : "Authentication Error"}
                  description={errorMsg}
                />
              )}

              {mode === "register" && (
                <>
                  <Input
                    id="auth-full-name"
                    label="Full Name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Priya Nair"
                    autoComplete="name"
                    required
                  />
                  <Select
                    id="auth-persona"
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
                id="auth-email"
                label="Email address"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@example.in"
                autoComplete="email"
                required
              />
              <div style={{ position: "relative" }}>
                <Input
                  id="auth-password"
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "register"
                      ? "Minimum 12 characters (letters + digits/symbols)"
                      : "Enter password"
                  }
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  helperText={
                    mode === "register"
                      ? "Must be 12+ chars with letters and at least one number or symbol. Hashed with Argon2id."
                      : undefined
                  }
                  style={{ paddingRight: 64 }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Toggle visibility"
                  aria-pressed={showPassword}
                  style={{
                    position: "absolute",
                    right: 10,
                    top: 31,
                    height: 28,
                    padding: "0 8px",
                    borderRadius: 6,
                    border: "none",
                    background: "transparent",
                    color: "var(--text-secondary)",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                style={{ width: "100%", marginTop: 2 }}
              >
                {mode === "login" ? "Sign in" : "Create account"}
              </Button>

              <div
                style={{
                  paddingTop: 12,
                  borderTop: "1px solid var(--border-default)",
                  display: "flex",
                  justifyContent: "center",
                }}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  style={{ width: "100%" }}
                  onClick={() => switchMode(mode === "login" ? "register" : "login")}
                >
                  {mode === "login"
                    ? "New to ArthIQ? Create an account"
                    : "Already have an account? Sign in"}
                </Button>
              </div>
            </form>
          </DataCard>
        </div>
      </div>
    </main>
  );
}
