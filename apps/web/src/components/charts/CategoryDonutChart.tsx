"use client";

import React, { useState } from "react";
import { formatIndianMoney } from "@/lib/formatMoney";
import type { CategorySlice } from "./CategoryDistributionBars";

/**
 * Interactive SVG Donut Chart for expense concentration with hover slice detail & accessible legend.
 */
export function CategoryDonutChart({
  items,
  currency = "INR",
}: {
  items: readonly CategorySlice[];
  currency?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (items.length === 0) return null;

  const numericAmounts = items.map((i) => Math.max(0, Number.parseFloat(i.amount) || 0));
  const total = numericAmounts.reduce((a, b) => a + b, 0) || 1;

  const size = 180;
  const cx = 90;
  const cy = 90;
  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  let offsetAccumulator = 0;
  const segments = items.map((item, idx) => {
    const val = numericAmounts[idx] ?? 0;
    const fraction = val / total;
    const dash = fraction * circumference;
    const dashOffset = -offsetAccumulator;
    offsetAccumulator += dash;
    return {
      item,
      idx,
      dash,
      dashOffset,
    };
  });

  const active = hoverIdx !== null ? items[hoverIdx] : items[0];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ position: "relative", width: size, height: size, flexShrink: 0, margin: "0 auto" }}>
          <svg
            viewBox={`0 0 ${size} ${size}`}
            width={size}
            height={size}
            role="img"
            aria-label="Expense category donut breakdown"
          >
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="var(--bg-elevated)"
              strokeWidth={strokeWidth}
            />
            {segments.map(({ item, idx, dash, dashOffset }) => {
              const isHover = hoverIdx === idx;
              return (
                <circle
                  key={item.name}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={`var(--chart-${item.colorIndex})`}
                  strokeWidth={isHover ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${Math.max(0, dash - 2)} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${cx} ${cy})`}
                  style={{
                    cursor: "pointer",
                    transition: "stroke-width 180ms ease, opacity 180ms ease",
                    opacity: hoverIdx !== null && !isHover ? 0.45 : 1,
                  }}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <title>{`${item.name}: ${formatIndianMoney(item.amount, { currency, showDecimals: false })} (${item.percent}%)`}</title>
                </circle>
              );
            })}
          </svg>
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              textAlign: "center",
              padding: 20,
            }}
          >
            <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
              {hoverIdx !== null && active ? active.name : "Total Net"}
            </span>
            <span className="tnum" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
              {hoverIdx !== null && active
                ? `${active.percent}%`
                : formatIndianMoney(String(Math.round(total)), { currency, showDecimals: false })}
            </span>
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 200, display: "grid", gap: 9 }}>
          {items.map((item, idx) => {
            const isHover = hoverIdx === idx;
            return (
              <div
                key={item.name}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: "6px 8px",
                  borderRadius: 8,
                  backgroundColor: isHover ? "var(--bg-elevated)" : "transparent",
                  transition: "background-color 150ms ease",
                  cursor: "default",
                }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 3,
                      backgroundColor: `var(--chart-${item.colorIndex})`,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ color: "var(--text-primary)", fontWeight: 500 }}>{item.name}</span>
                </span>
                <span className="tnum" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  <strong style={{ color: "var(--text-primary)" }}>
                    {formatIndianMoney(item.amount, { currency, showDecimals: false })}
                  </strong>{" "}
                  ({item.percent}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
