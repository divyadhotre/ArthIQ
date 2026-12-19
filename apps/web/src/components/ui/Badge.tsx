"use client";

import React, { type ReactNode } from "react";

export type BadgeTone = "neutral" | "brand" | "success" | "warning" | "error" | "info";

const toneMap: Record<BadgeTone, { bg: string; fg: string }> = {
  neutral: { bg: "var(--bg-elevated)", fg: "var(--text-secondary)" },
  brand: { bg: "var(--brand-tint)", fg: "var(--brand-primary)" },
  success: { bg: "var(--status-success-tint)", fg: "var(--status-success)" },
  warning: { bg: "var(--status-warning-tint)", fg: "var(--status-warning)" },
  error: { bg: "var(--status-error-tint)", fg: "var(--status-error)" },
  info: { bg: "var(--status-info-tint)", fg: "var(--status-info)" },
};

export function Badge({
  tone = "neutral",
  compact = false,
  children,
}: {
  tone?: BadgeTone;
  compact?: boolean;
  children: ReactNode;
}) {
  const palette = toneMap[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: compact ? "2px 8px" : "3px 10px",
        borderRadius: 9999,
        fontSize: compact ? 11.5 : 12.5,
        lineHeight: 1.35,
        fontWeight: 600,
        backgroundColor: palette.bg,
        color: palette.fg,
        whiteSpace: "nowrap",
        maxWidth: "100%",
        flexShrink: 0,
      }}
    >
      {children}
    </span>
  );
}
