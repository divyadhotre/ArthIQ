"use client";

import React, { useState } from "react";
import { formatIndianMoney } from "@/lib/formatMoney";

export interface MonthlyCashFlowBar {
  label: string;
  income: number;
  expense: number;
}

/**
 * Zero-anchored grouped income vs. expense SVG bar chart derived from verified transactions.
 */
export function CashFlowBarChart({ bars }: { bars: readonly MonthlyCashFlowBar[] }) {
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, bars.length - 1));
  if (bars.length === 0) return null;

  const width = 640;
  const height = 210;
  const pad = { top: 18, right: 16, bottom: 32, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const rawMax = Math.max(1000, ...bars.flatMap((b) => [b.income, b.expense]));
  const yMax = Math.ceil(rawMax / 1000) * 1000;
  const yFor = (val: number) => pad.top + plotH - (val / yMax) * plotH;
  const slotW = plotW / bars.length;
  const barW = Math.min(28, Math.max(12, slotW * 0.28));
  const ticks = [0, yMax * 0.5, yMax];

  const formatAxis = (val: number) => {
    if (val === 0) return "₹0";
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    return `₹${Math.round(val / 1000)}k`;
  };

  const active = bars[activeIdx] ?? bars[0];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {active && (
        <div
          className="tnum"
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 12,
            padding: "8px 12px",
            borderRadius: 8,
            backgroundColor: "var(--bg-elevated)",
            fontSize: 12.5,
          }}
        >
          <span style={{ fontWeight: 600 }}>{active.label}</span>
          <span style={{ display: "flex", gap: 16 }}>
            <span style={{ color: "var(--fin-positive)" }}>
              Inflow: {formatIndianMoney(String(active.income), { showDecimals: false })}
            </span>
            <span style={{ color: "var(--fin-negative)" }}>
              Outflow: {formatIndianMoney(String(active.expense), { showDecimals: false })}
            </span>
          </span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: "100%", height: "auto" }}
        role="img"
        aria-label="Income versus expense bar chart"
      >
        {ticks.map((t) => {
          const y = yFor(t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--border-default)"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--text-muted)"
                className="tnum"
              >
                {formatAxis(t)}
              </text>
            </g>
          );
        })}

        {bars.map((bar, idx) => {
          const cx = pad.left + idx * slotW + slotW / 2;
          const incY = yFor(bar.income);
          const expY = yFor(bar.expense);
          const baseLine = yFor(0);
          return (
            <g
              key={bar.label}
              tabIndex={0}
              role="button"
              aria-label={`${bar.label}: Inflow ₹${bar.income}, Outflow ₹${bar.expense}`}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setActiveIdx(idx)}
              onFocus={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx(idx)}
            >
              <rect
                x={cx - barW - 2}
                y={incY}
                width={barW}
                height={Math.max(2, baseLine - incY)}
                rx={3}
                fill="var(--chart-1)"
              />
              <rect
                x={cx + 2}
                y={expY}
                width={barW}
                height={Math.max(2, baseLine - expY)}
                rx={3}
                fill="var(--chart-2)"
              />
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                fontSize="11"
                fill="var(--text-muted)"
              >
                {bar.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div style={{ display: "flex", gap: 16, fontSize: 12, color: "var(--text-secondary)" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "var(--chart-1)" }} />
          Verified Income
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "var(--chart-2)" }} />
          Verified Expenses (Excl. Transfers)
        </span>
      </div>
    </div>
  );
}
