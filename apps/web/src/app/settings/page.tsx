"use client";

import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { UserMeResponse } from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { Select } from "@/components/ui/Select";
import { useTheme } from "@/components/ui/ThemeProvider";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function SettingsPage() {
  const router = useRouter();
  const { user, loading: authLoading, client, logout, setUser } = useRequireAuth();
  const { setTheme } = useTheme();

  const [me, setMe] = useState<UserMeResponse | null>(null);
  const [fullName, setFullName] = useState("");
  const [persona, setPersona] = useState("individual");
  const [cycleDay, setCycleDay] = useState("1");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [themeMode, setThemeMode] = useState<"light" | "dark">("light");
  const [aiEnabled, setAiEnabled] = useState(true);
  const [mlEnabled, setMlEnabled] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const loadMe = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const profile = await client.getMe();
      setMe(profile);
      setFullName(profile.full_name);
      setPersona(profile.persona_type);
      setCycleDay(String(profile.cycle_start_day));
      setTimezone(profile.timezone);
      setThemeMode(profile.theme_mode === "dark" ? "dark" : "light");
      setAiEnabled(profile.ai_copilot_enabled);
      setMlEnabled(profile.ml_personalization_enabled);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadMe();
    }
  }, [authLoading, user, loadMe]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedBanner(null);
    try {
      const updated = await client.updateMe({
        full_name: fullName.trim(),
        persona_type: persona,
        cycle_start_day: Number.parseInt(cycleDay, 10) || 1,
        timezone: timezone.trim(),
        theme_mode: themeMode,
        ai_copilot_enabled: aiEnabled,
        ml_personalization_enabled: mlEnabled,
        onboarding_completed: true,
      });
      setMe(updated);
      setTheme(themeMode);
      setUser((prev) =>
        prev
          ? {
              ...prev,
              full_name: updated.full_name,
              persona_type: updated.persona_type,
              cycle_start_day: updated.cycle_start_day,
              timezone: updated.timezone,
              onboarding_completed: updated.onboarding_completed,
            }
          : prev,
      );
      setSavedBanner("Profile and privacy preferences saved.");
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeAll = async () => {
    await logout(true);
    router.replace("/login");
  };

  return (
    <AppShell pageTitle="Settings & Privacy" pageSubtitle="Profile, financial cycle, theme, and session controls">
      {loading ? (
        <LoadingState rows={4} />
      ) : errorMsg && !me ? (
        <ErrorState message={errorMsg} onRetry={() => void loadMe()} />
      ) : (
        <div className="arthiq-grid-12">
          <div className="arthiq-col-8">
            <DataCard title="Profile & Financial Cycle" subtitle={me?.email}>
              <form onSubmit={handleSave} style={{ display: "grid", gap: 14 }}>
                {errorMsg && <NoticeBanner tone="error" title="Save Failed" description={errorMsg} />}
                {savedBanner && <NoticeBanner tone="success" title={savedBanner} />}
                <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                <Select
                  label="Profile Type"
                  value={persona}
                  onChange={(e) => setPersona(e.target.value)}
                  options={[
                    { value: "student", label: "Student" },
                    { value: "salaried", label: "Salaried Professional" },
                    { value: "individual", label: "Individual" },
                  ]}
                />
                <Input
                  label="Monthly Cycle Start Day (1–28)"
                  type="number"
                  min={1}
                  max={28}
                  value={cycleDay}
                  onChange={(e) => setCycleDay(e.target.value)}
                />
                <Input label="Timezone (IANA)" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
                <Select
                  label="Interface Theme"
                  value={themeMode}
                  onChange={(e) => setThemeMode(e.target.value as "light" | "dark")}
                  options={[
                    { value: "light", label: "Mineral Light" },
                    { value: "dark", label: "Obsidian Dark" },
                  ]}
                />
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={mlEnabled}
                    onChange={(e) => setMlEnabled(e.target.checked)}
                  />
                  Allow ML categorization &amp; recurring pattern learning from my corrections
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={aiEnabled}
                    onChange={(e) => setAiEnabled(e.target.checked)}
                  />
                  Enable Financial Copilot access (when AI phase is activated)
                </label>
                <div>
                  <Button type="submit" variant="primary" loading={saving}>
                    Save settings
                  </Button>
                </div>
              </form>
            </DataCard>
          </div>

          <div className="arthiq-col-4">
            <DataCard title="Security & Sessions" subtitle="Rotating refresh token family controls">
              <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 13 }}>
                <p style={{ margin: 0, color: "var(--text-secondary)" }}>
                  Your refresh session is stored exclusively in an HttpOnly SameSite cookie. Revoke all
                  active sessions across browsers if you suspect unauthorized access.
                </p>
                <Button variant="danger" size="sm" onClick={() => void handleRevokeAll()}>
                  Sign out &amp; revoke all sessions
                </Button>
              </div>
            </DataCard>
          </div>
        </div>
      )}
    </AppShell>
  );
}
