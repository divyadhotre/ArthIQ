"use client";

import React, { useId } from "react";

export type ArthAIState = "idle" | "thinking" | "analyzing" | "happy" | "alert";

export interface ArthAIEmblemProps {
  state?: ArthAIState;
  size?: "sm" | "md" | "lg";
  label?: string;
}

const SIZE_PX = {
  sm: 34,
  md: 52,
  lg: 72,
} as const;

/**
 * ArthAIEmblem — Minimal, lotus-inspired abstract intelligence identity.
 * Pairs a calm geometric lotus blossom with subtle orbital motion for
 * thinking, analyzing, positive health, and attention states.
 */
export function ArthAIEmblem({
  state = "idle",
  size = "md",
  label = "ArthIQ Lotus Financial Intelligence",
}: ArthAIEmblemProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `arthai-grad-${uid}`;
  const px = SIZE_PX[size];

  const sparkColor =
    state === "alert"
      ? "var(--status-error)"
      : state === "happy"
        ? "var(--status-success)"
        : state === "thinking"
          ? "var(--accent-champagne)"
          : "var(--brand-primary)";

  return (
    <div
      className={state === "idle" || state === "happy" ? "arthiq-ai-breathe" : undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
      role="img"
      aria-label={label}
    >
      <svg width={px} height={px} viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id={gradId} x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--brand-primary)" />
            <stop offset="100%" stopColor="var(--brand-secondary)" />
          </linearGradient>
        </defs>

        {/* Soft halo disc */}
        <circle cx="32" cy="32" r="28" fill="var(--brand-tint)" />

        {/* Concentric intelligence orbit ring */}
        <circle
          cx="32"
          cy="32"
          r="25"
          stroke="var(--border-default)"
          strokeWidth="1.25"
        />
        <circle
          cx="32"
          cy="32"
          r="25"
          stroke={sparkColor}
          strokeWidth={state === "thinking" || state === "analyzing" ? "2" : "1.4"}
          strokeDasharray={state === "thinking" ? "26 18 10 18" : "44 120"}
          strokeLinecap="round"
          className={state === "thinking" || state === "analyzing" ? "arthiq-ai-orbit" : undefined}
        />

        {/* Minimal side lotus petals */}
        <path
          d="M32 45C23.5 43.2 18 36 18 25.5C24.8 27.2 29.6 33 32 42.5V45Z"
          fill="var(--brand-secondary)"
          fillOpacity="0.62"
        />
        <path
          d="M32 45C40.5 43.2 46 36 46 25.5C39.2 27.2 34.4 33 32 42.5V45Z"
          fill="var(--brand-secondary)"
          fillOpacity="0.62"
        />

        {/* Central geometric lotus petal */}
        <path
          d="M32 14C37.5 22 38.8 33.5 32 45.5C25.2 33.5 26.5 22 32 14Z"
          fill={`url(#${gradId})`}
        />

        {/* Abstract four-point intelligence core */}
        <path
          d="M32 23L34 28.5L39.5 30.5L34 32.5L32 38L30 32.5L24.5 30.5L30 28.5L32 23Z"
          fill="var(--bg-surface)"
          fillOpacity="0.94"
        />
        <circle cx="32" cy="30.5" r="2.2" fill={sparkColor} />
      </svg>
    </div>
  );
}
