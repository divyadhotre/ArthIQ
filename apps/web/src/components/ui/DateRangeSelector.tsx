"use client";

import React from "react";

export type DateRangePreset = "current_cycle" | "last_30d" | "last_90d" | "fy_2026_27";

const PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: "current_cycle", label: "Current Cycle" },
  { id: "last_30d", label: "30D" },
  { id: "last_90d", label: "90D" },
  { id: "fy_2026_27", label: "FY 26–27" },
];

export interface DateRangeSelectorProps {
  value: DateRangePreset;
  onChange: (value: DateRangePreset) => void;
}

export function DateRangeSelector({ value, onChange }: DateRangeSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Date range"
      style={{
        display: "inline-flex",
        borderRadius: 8,
        border: "1px solid var(--border-default)",
        backgroundColor: "var(--bg-surface)",
        overflow: "hidden",
      }}
    >
      {PRESETS.map((preset, idx) => {
        const active = preset.id === value;
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(preset.id)}
            style={{
              height: 34,
              padding: "0 12px",
              border: "none",
              borderLeft: idx > 0 ? "1px solid var(--border-default)" : "none",
              backgroundColor: active ? "var(--brand-tint)" : "transparent",
              color: active ? "var(--brand-primary)" : "var(--text-secondary)",
              fontWeight: active ? 600 : 500,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            {preset.label}
          </button>
        );
      })}
    </div>
  );
}
