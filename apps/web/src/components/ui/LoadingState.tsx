"use client";

import React from "react";

export function LoadingState({ rows = 4, label = "Loading verified ledger data…" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="arthiq-skeleton"
          style={{ height: i === 0 ? 28 : 42, width: i === 0 ? "45%" : "100%" }}
        />
      ))}
    </div>
  );
}
