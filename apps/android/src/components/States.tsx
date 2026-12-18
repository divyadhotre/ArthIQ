import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { fontWeights } from "@arthiq/design-tokens";
import { type OfflineOperationStatus } from "../storage/offlineStore";
import { useAndroidTheme } from "../theme/theme";
import { ArthIQBadge, ArthIQButton, ArthIQCard, type BadgeTone } from "./Primitives";

export function LoadingView({ label = "Loading financial records…" }: { label?: string }) {
  const { palette: t } = useAndroidTheme();
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={t.brand.primary} />
      <Text style={[styles.mutedText, { color: t.text.muted }]}>{label}</Text>
    </View>
  );
}

export function EmptyView({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
}) {
  const { palette: t } = useAndroidTheme();
  return (
    <ArthIQCard title={title}>
      <Text style={[styles.bodyText, { color: t.text.secondary }]}>{description}</Text>
      {actionLabel && onAction ? (
        <ArthIQButton label={actionLabel} onPress={onAction} variant="primary" />
      ) : null}
    </ArthIQCard>
  );
}

export function ErrorView({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { palette: t } = useAndroidTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: t.semantic.errorTint, borderColor: t.semantic.error },
      ]}
    >
      <Text style={[styles.bannerTitle, { color: t.semantic.error }]}>Request issue</Text>
      <Text style={[styles.bodyText, { color: t.text.primary }]}>{message}</Text>
      {onRetry ? <ArthIQButton label="Retry" onPress={onRetry} variant="secondary" /> : null}
    </View>
  );
}

export function OfflineStatusBadge({ status }: { status: OfflineOperationStatus }) {
  const map: Record<OfflineOperationStatus, { label: string; tone: BadgeTone }> = {
    local_draft: { label: "Local Draft", tone: "neutral" },
    pending_sync: { label: "Pending Sync", tone: "info" },
    synced: { label: "Synced", tone: "success" },
    sync_failed: { label: "Sync Failed", tone: "warning" },
    conflict: { label: "Conflict Review", tone: "error" },
  };
  const cfg = map[status];
  return <ArthIQBadge label={cfg.label} tone={cfg.tone} />;
}

export function ConnectivityAndSyncBanner({
  isOnline,
  pendingCount,
  conflictCount,
  syncing,
  onSyncNow,
}: {
  isOnline: boolean;
  pendingCount: number;
  conflictCount: number;
  syncing: boolean;
  onSyncNow: () => void;
}) {
  const { palette: t } = useAndroidTheme();
  if (isOnline && pendingCount === 0 && conflictCount === 0) {
    return null;
  }

  const toneBg =
    conflictCount > 0
      ? t.semantic.errorTint
      : !isOnline
        ? t.semantic.warningTint
        : t.semantic.infoTint;
  const toneBorder =
    conflictCount > 0
      ? t.semantic.error
      : !isOnline
        ? t.semantic.warning
        : t.semantic.info;
  const toneText = toneBorder;

  const title =
    conflictCount > 0
      ? `${conflictCount} conflict(s) require your review`
      : !isOnline
        ? "Offline mode active"
        : `${pendingCount} offline item(s) waiting to sync`;

  const desc = !isOnline
    ? "New entries are persisted safely as local drafts and will synchronize automatically when network returns."
    : conflictCount > 0
      ? "Review conflicting server updates before overwriting ledger records."
      : "Connectivity detected. Synchronize queued drafts with the verified PostgreSQL ledger.";

  return (
    <View style={[styles.banner, { backgroundColor: toneBg, borderColor: toneBorder }]}>
      <Text style={[styles.bannerTitle, { color: toneText }]}>{title}</Text>
      <Text style={[styles.bodyText, { color: t.text.secondary }]}>{desc}</Text>
      {isOnline && pendingCount > 0 ? (
        <ArthIQButton
          label={syncing ? "Syncing…" : "Sync Now"}
          loading={syncing}
          onPress={onSyncNow}
          variant="primary"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    paddingVertical: 32,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  mutedText: {
    fontSize: 13,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  banner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: fontWeights.semibold,
  },
});
