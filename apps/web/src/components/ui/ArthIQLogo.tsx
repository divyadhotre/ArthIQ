"use client";

import React from "react";

export interface ArthIQLogoProps {
  variant?: "full" | "compact" | "mark";
  size?: number;
}

export function ArthIQLogo({ variant = "full", size = 28 }: ArthIQLogoProps) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: variant === "compact" ? 8 : 10,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        role="img"
        aria-label="ArthIQ mark"
      >
        <path
          d="M4 27V15.5L15.5 4H20V9.5L9.5 20V27H4Z"
          fill="var(--brand-primary)"
        />
        <rect x="22.5" y="4" width="5" height="23" fill="var(--brand-primary)" />
        <rect x="13.5" y="21.5" width="5.5" height="5.5" fill="var(--brand-secondary)" />
      </svg>
      {variant !== "mark" && (
        <span
          className="font-display"
          style={{
            fontSize: variant === "compact" ? 17 : 20,
            fontWeight: 600,
            letterSpacing: "-0.03em",
            color: "var(--text-primary)",
            lineHeight: 1,
          }}
        >
          Arth<span style={{ fontWeight: 500, color: "var(--brand-primary)" }}>IQ</span>
        </span>
      )}
    </span>
  );
}
