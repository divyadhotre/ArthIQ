import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { ErrorView } from "../components/States";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme, type ThemePreference } from "../theme/theme";
import { getErrorMessage } from "../utils/money";

const THEME_CHOICES: Array<{ key: ThemePreference; label: string }> = [
  { key: "system", label: "System" },
  { key: "light", label: "Precision Light" },
  { key: "dark", label: "Obsidian Dark" },
];

export function SettingsScreen() {
  const { palette: t, preference, setPreference } = useAndroidTheme();
  const { user, profile, updatePreferences, logout } = useAuth();
  const { isOnline, pendingCount, conflictCount, lastSyncedAt, syncing, syncNow } = useLedger();

  const [fullName, setFullName] = useState(profile?.full_name ?? user?.full_name ?? "");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveProfile = async () => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updatePreferences({
        full_name: fullName.trim(),
        ...(preference === "system" ? {} : { theme_mode: preference }),
      });
      setStatusMsg("Profile and theme preference saved to backend.");
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.heading, { color: t.text.primary }]}>Settings & Privacy</Text>
        <Text style={[styles.sub, { color: t.text.muted }]}>
          {user?.email} · Currency {profile?.default_currency ?? "INR"} · {profile?.timezone ?? "Asia/Kolkata"}
        </Text>

        {errorMsg ? <ErrorView message={errorMsg} /> : null}
        {statusMsg ? <ArthIQBadge tone="success" label={statusMsg} /> : null}

        <ArthIQCard title="Profile & Appearance">
          <ArthIQInput
            label="Full Name"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Your name"
          />
          <Text style={[styles.label, { color: t.text.secondary }]}>Theme Preference</Text>
          <View style={styles.rowWrap}>
            {THEME_CHOICES.map((item) => {
              const active = preference === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setPreference(item.key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? t.brand.tint : t.bg.canvas,
                      borderColor: active ? t.brand.primary : t.border.default,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: fontWeights.semibold,
                      color: active ? t.brand.primary : t.text.secondary,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ArthIQButton
            label="Save Profile & Theme"
            disabled={!isOnline}
            loading={saving}
            onPress={() => void handleSaveProfile()}
            variant="primary"
          />
        </ArthIQCard>

        <ArthIQCard
          title="Offline Sync & Security Diagnostics"
          subtitle="Tokens reside in Keystore-backed SecureStore; queued drafts keep idempotency keys"
        >
          <Text style={[styles.meta, { color: t.text.secondary }]}>
            Network: {isOnline ? "Online" : "Offline"} · Pending Queue: {pendingCount} · Conflicts:{" "}
            {conflictCount}
          </Text>
          <Text style={[styles.meta, { color: t.text.muted }]}>
            Last ledger sync: {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString("en-IN") : "Not yet synced"}
          </Text>
          <ArthIQButton
            label={syncing ? "Syncing…" : "Force Sync Queue"}
            disabled={!isOnline}
            loading={syncing}
            onPress={() => void syncNow()}
            variant="secondary"
          />
        </ArthIQCard>

        <ArthIQCard
          title="Scheduled Future Phases"
          subtitle="Explicitly unavailable until upcoming backend & AI milestones"
        >
          <Text style={[styles.meta, { color: t.text.secondary }]}>
            • Savings Goals & Contributions (Backend APIs deferred){"\n"}
            • Counterfactual Purchase Simulator (Phase 08 deferred){"\n"}
            • LangGraph Financial Copilot & PDF Reports Export (Phases 09–10 deferred)
          </Text>
        </ArthIQCard>

        <ArthIQCard title="Session Control">
          <View style={styles.rowWrap}>
            <ArthIQButton
              label="Sign out"
              onPress={() => void logout(false)}
              variant="secondary"
              style={styles.flexOne}
            />
            <ArthIQButton
              label="Revoke all sessions"
              onPress={() => void logout(true)}
              variant="danger"
              style={styles.flexOne}
            />
          </View>
        </ArthIQCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  heading: { fontSize: 22, fontWeight: fontWeights.bold },
  sub: { fontSize: 12 },
  label: { fontSize: 13, fontWeight: fontWeights.medium },
  meta: { fontSize: 13, lineHeight: 20 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  flexOne: { flex: 1 },
});
