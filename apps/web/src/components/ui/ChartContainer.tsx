"use client";

import React, { type ReactNode } from "react";

export interface ChartContainerProps {
  questionTitle: string;
  unitAndRange: string;
  interpretation: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

/**
 * Mandatory chart wrapper enforcing ArthIQ visualization standards:
 * question-led title, explicit units & date range, and textual interpretation.
 */
export function ChartContainer({
  questionTitle,
  unitAndRange,
  interpretation,
  headerRight,
  children,
}: ChartContainerProps) {
  return (
    <section
      className="arthiq-card-interactive arthiq-fade-in"
      style={{
        backgroundColor: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        borderRadius: 14,
        padding: 22,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
        }}
      >
        <div>
          <h3
            className="font-display"
            style={{
              margin: 0,
              fontSize: 17.5,
              fontWeight: 700,
              letterSpacing: "-0.02em",
              color: "var(--text-primary)",
            }}
          >
            {questionTitle}
          </h3>
          <p
            className="tnum"
            style={{
              margin: "3px 0 0",
              fontSize: 12.5,
              fontWeight: 500,
              color: "var(--text-muted)",
            }}
          >
            {unitAndRange}
          </p>
        </div>
        {headerRight}
      </header>

      <div style={{ width: "100%", minHeight: 160 }}>{children}</div>

      <footer
        style={{
          borderTop: "1px solid var(--border-default)",
          paddingTop: 10,
          fontSize: 13,
          color: "var(--text-secondary)",
          lineHeight: 1.5,
        }}
      >
        <strong style={{ fontWeight: 700, color: "var(--text-primary)" }}>Takeaway: </strong>
        {interpretation}
      </footer>
    </section>
  );
}
