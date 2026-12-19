"use client";

import React, { useId } from "react";

export interface ArthIQLogoProps {
  variant?: "full" | "compact" | "mark";
  size?: number;
}

/**
 * ArthIQ Lotus Brand Emblem — minimal sacred-geometry lotus representing
 * clarity, balanced growth, wisdom, and calm financial stewardship.
 */
export function ArthIQLogo({ variant = "full", size = 34 }: ArthIQLogoProps) {
  const uid = useId().replace(/:/g, "");
  const petalGrad = `arthiq-lotus-core-${uid}`;
  const sideGrad = `arthiq-lotus-side-${uid}`;

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: variant === "compact" ? 10 : 12,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        role="img"
        aria-label="ArthIQ Lotus mark"
      >
        <defs>
          <linearGradient id={petalGrad} x1="20" y1="4" x2="20" y2="33" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--brand-primary)" />
            <stop offset="100%" stopColor="var(--brand-secondary)" />
          </linearGradient>
          <linearGradient id={sideGrad} x1="6" y1="14" x2="34" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--brand-secondary)" stopOpacity="0.88" />
            <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0.68" />
          </linearGradient>
        </defs>

        {/* Outer open petals */}
        <path
          d="M20 31.5C12 31.5 5.5 27.5 4 19.5C9.5 19.5 14.5 22.8 18 28.2L20 31.5Z"
          fill={`url(#${sideGrad})`}
          fillOpacity="0.52"
        />
        <path
          d="M20 31.5C28 31.5 34.5 27.5 36 19.5C30.5 19.5 25.5 22.8 22 28.2L20 31.5Z"
          fill={`url(#${sideGrad})`}
          fillOpacity="0.52"
        />

        {/* Inner embracing petals */}
        <path
          d="M20 31C13.8 29.4 9.5 23.2 9.5 14.5C14.8 15.8 18.4 20.8 20 28.8V31Z"
          fill="var(--brand-secondary)"
          fillOpacity="0.82"
        />
        <path
          d="M20 31C26.2 29.4 30.5 23.2 30.5 14.5C25.2 15.8 21.6 20.8 20 28.8V31Z"
          fill="var(--brand-secondary)"
          fillOpacity="0.82"
        />

        {/* Central rising lotus crown */}
        <path
          d="M20 5.5C24.8 12.2 25.8 21.8 20 31.5C14.2 21.8 15.2 12.2 20 5.5Z"
          fill={`url(#${petalGrad})`}
        />

        {/* Subtle champagne seed diamond at center */}
        <path d="M20 15.5L22.2 19.5L20 23.5L17.8 19.5L20 15.5Z" fill="var(--bg-surface)" fillOpacity="0.92" />

        {/* Calibrated serenity baseline */}
        <path
          d="M9.5 34.5H30.5"
          stroke="var(--accent-champagne)"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>

      {variant !== "mark" && (
        <span
          className="font-display"
          style={{
            fontSize: variant === "compact" ? 21 : 25,
            fontWeight: 700,
            letterSpacing: "-0.03em",
            color: "var(--text-primary)",
            lineHeight: 1,
            display: "inline-flex",
            alignItems: "baseline",
          }}
        >
          Arth
          <span
            style={{
              color: "var(--brand-primary)",
              fontWeight: 600,
              marginLeft: 1,
            }}
          >
            IQ
          </span>
        </span>
      )}
    </span>
  );
}
