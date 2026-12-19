"use client";

import React, { useState } from "react";
import { formatIndianMoney } from "@/lib/formatMoney";

export interface SpendingTrendPoint {
  label: string;
  expense: number;
}

/**
 * Interactive SVG area/line chart for daily, weekly, or monthly outflow velocity.
 */
export function SpendingTrendChart({
  points,
  currency = "INR",
}: {
  points: readonly SpendingTrendPoint[];
  currency?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (points.length === 0) return null;

  const width = 640;
  const height = 200;
  const pad = { top: 18, right: 16, bottom: 30, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const rawMax = Math.max(500, ...points.map((p) => p.expense));
  const yMax = Math.ceil(rawMax / 500) * 500;
  const xFor = (i: number) =>
    points.length === 1
      ? pad.left + plotW / 2
      : pad.left + (i / (points.length - 1)) * plotW;
  const yFor = (val: number) => pad.top + plotH - (val / yMax) * plotH;

  const coords = points.map((p, i) => ({ x: xFor(i), y: yFor(p.expense), ...p }));
  const linePath = coords.map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x} ${pad.top + plotH} L ${coords[0]!.x} ${pad.top + plotH} Z`
      : "";

  const active = hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  const formatAxis = (val: number) => {
    if (val === 0) return "₹0";
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    if (val >= 1000) return `₹${Math.round(val / 1000)}k`;
    return `₹${val}`;
  };

  return (
    <div style={{ display: "grid", gap: 10 }}>
      {active && (
        <div
          className="tnum"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 12px",
            borderRadius: 8,
            backgroundColor: "var(--bg-elevated)",
            fontSize: 13,
          }}
        >
          <span style={{ fontWeight: 600 }}>{active.label}</span>
          <span style={{ color: "var(--brand-primary)", fontWeight: 600 }}>
            Outflow: {formatIndianMoney(String(active.expense), { currency, showDecimals: false })}
          </span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: "100%", height: "auto" }}
        role="img"
        aria-label="Spending trend line chart"
      >
        <defs>
          <linearGradient id="arthiqTrendFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, yMax * 0.5, yMax].map((t) => {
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

        {coords.length > 1 && <path d={areaPath} fill="url(#arthiqTrendFill)" />}
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--brand-primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, idx) => {
          const showLabel =
            coords.length <= 7 || idx === 0 || idx === coords.length - 1 || idx % Math.ceil(coords.length / 5) === 0;
          const isHover = hoverIdx === idx;
          return (
            <g
              key={`${c.label}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: "pointer" }}
            >
              <circle
                cx={c.x}
                cy={c.y}
                r={isHover ? 5.5 : 3.5}
                fill="var(--brand-primary)"
                stroke="var(--bg-surface)"
                strokeWidth="2"
              />
              <title>{`${c.label}: ${formatIndianMoney(String(c.expense), { currency, showDecimals: false })}`}</title>
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="var(--text-muted)"
                >
                  {c.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
