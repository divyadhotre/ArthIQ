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

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  const palette = toneMap[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "2px 8px",
        borderRadius: 9999,
        fontSize: 12,
        fontWeight: 500,
        backgroundColor: palette.bg,
        color: palette.fg,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}
