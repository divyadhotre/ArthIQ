"use client";

import React, { type ReactNode } from "react";

export type NoticeTone = "info" | "success" | "warning" | "error";

const stylesByTone: Record<NoticeTone, { bg: string; border: string; fg: string }> = {
  info: {
    bg: "var(--status-info-tint)",
    border: "var(--status-info)",
    fg: "var(--status-info)",
  },
  success: {
    bg: "var(--status-success-tint)",
    border: "var(--status-success)",
    fg: "var(--status-success)",
  },
  warning: {
    bg: "var(--status-warning-tint)",
    border: "var(--status-warning)",
    fg: "var(--status-warning)",
  },
  error: {
    bg: "var(--status-error-tint)",
    border: "var(--status-error)",
    fg: "var(--status-error)",
  },
};

export interface NoticeBannerProps {
  tone?: NoticeTone;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function NoticeBanner({
  tone = "info",
  title,
  description,
  action,
}: NoticeBannerProps) {
  const palette = stylesByTone[tone];
  return (
    <div
      role={tone === "error" || tone === "warning" ? "alert" : "status"}
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "12px 16px",
        borderRadius: 10,
        backgroundColor: palette.bg,
        borderLeft: `3px solid ${palette.border}`,
      }}
    >
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, color: palette.fg }}>{title}</div>
        {description && (
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
            {description}
          </div>
        )}
      </div>
      {action}
    </div>
  );
}
