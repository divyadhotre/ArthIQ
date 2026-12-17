"use client";

import React, { useState } from "react";
import { formatIndianMoney } from "@/lib/formatMoney";

export interface ForecastPoint {
  dateLabel: string;
  isForecast: boolean;
  actualOrMedian: number;
  p10?: number;
  p90?: number;
}

export interface CashFlowForecastChartProps {
  points: readonly ForecastPoint[];
}

/**
 * Interactive SVG line & uncertainty-band chart distinguishing verified
 * historical balance (solid) from forecasted p50 + p10-p90 range (dashed + band).
 */
export function CashFlowForecastChart({ points }: CashFlowForecastChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number>(points.length - 1);

  const width = 680;
  const height = 230;
  const pad = { top: 16, right: 20, bottom: 32, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    100000,
    ...points.map((p) => p.p90 ?? p.actualOrMedian),
  );
  const yMax = Math.ceil(maxVal / 20000) * 20000;

  const xFor = (idx: number) =>
    pad.left + (points.length <= 1 ? 0 : (idx / (points.length - 1)) * plotW);
  const yFor = (val: number) => pad.top + plotH - (val / yMax) * plotH;

  const historicalPoints = points
    .map((p, idx) => ({ ...p, idx }))
    .filter((p) => !p.isForecast);
  const forecastStartIdx = Math.max(0, historicalPoints.length - 1);
  const forecastPoints = points
    .map((p, idx) => ({ ...p, idx }))
    .slice(forecastStartIdx);

  const histPath = historicalPoints
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(p.idx).toFixed(1)} ${yFor(p.actualOrMedian).toFixed(1)}`)
    .join(" ");

  const forecastPath = forecastPoints
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(p.idx).toFixed(1)} ${yFor(p.actualOrMedian).toFixed(1)}`)
    .join(" ");

  const bandUpper = forecastPoints
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(p.idx).toFixed(1)} ${yFor(p.p90 ?? p.actualOrMedian).toFixed(1)}`)
    .join(" ");
  const bandLower = [...forecastPoints]
    .reverse()
    .map((p) => `L ${xFor(p.idx).toFixed(1)} ${yFor(p.p10 ?? p.actualOrMedian).toFixed(1)}`)
    .join(" ");
  const bandPath = forecastPoints.length > 1 ? `${bandUpper} ${bandLower} Z` : "";

  const active = points[selectedIndex] ?? points[0];
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];

  const formatAxis = (val: number) => {
    if (val === 0) return "₹0";
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    return `₹${Math.round(val / 1000)}k`;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {active && (
        <div
          className="tnum"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "8px 12px",
            borderRadius: 8,
            backgroundColor: "var(--bg-elevated)",
            fontSize: 12,
          }}
        >
          <div>
            <span style={{ fontWeight: 600 }}>{active.dateLabel}</span>{" "}
            <span style={{ color: "var(--text-muted)" }}>
              ({active.isForecast ? "Projected median (p50)" : "Verified closing balance"})
            </span>
          </div>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <strong style={{ fontSize: 14 }}>
              {formatIndianMoney(String(active.actualOrMedian), { showDecimals: false })}
            </strong>
            {active.isForecast && active.p10 !== undefined && active.p90 !== undefined && (
              <span style={{ color: "var(--text-secondary)" }}>
                Range: {formatIndianMoney(String(active.p10), { showDecimals: false })} –{" "}
                {formatIndianMoney(String(active.p90), { showDecimals: false })}
              </span>
            )}
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: "100%", height: "auto", overflow: "visible" }}
        role="img"
        aria-label="Liquid balance historical trend and 30-day probabilistic forecast"
      >
        {/* Horizontal zero-anchored gridlines */}
        {yTicks.map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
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
                {formatAxis(tick)}
              </text>
            </g>
          );
        })}

        {/* Today divider */}
        {historicalPoints.length > 0 && (
          <g>
            <line
              x1={xFor(forecastStartIdx)}
              x2={xFor(forecastStartIdx)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="var(--border-strong)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <text
              x={xFor(forecastStartIdx)}
              y={pad.top - 4}
              textAnchor="middle"
              fontSize="10"
              fill="var(--text-muted)"
            >
              Today
            </text>
          </g>
        )}

        {/* p10-p90 Uncertainty Band */}
        {bandPath && <path d={bandPath} fill="var(--fin-forecast-band)" />}

        {/* Historical Solid Line */}
        {histPath && (
          <path
            d={histPath}
            fill="none"
            stroke="var(--chart-1)"
            strokeWidth="2.25"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Forecast Dashed Median Line */}
        {forecastPath && (
          <path
            d={forecastPath}
            fill="none"
            stroke="var(--chart-2)"
            strokeWidth="2.25"
            strokeDasharray="6 4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Interactive Focusable Points */}
        {points.map((pt, idx) => {
          const cx = xFor(idx);
          const cy = yFor(pt.actualOrMedian);
          const isSelected = idx === selectedIndex;
          const showXLabel =
            idx === 0 || idx === forecastStartIdx || idx === points.length - 1;
          return (
            <g key={pt.dateLabel}>
              {showXLabel && (
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="11"
                  fill="var(--text-muted)"
                >
                  {pt.dateLabel}
                </text>
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isSelected ? 5 : 3.5}
                fill={pt.isForecast ? "var(--chart-2)" : "var(--chart-1)"}
                stroke="var(--bg-surface)"
                strokeWidth="1.5"
                style={{ cursor: "pointer" }}
                tabIndex={0}
                role="button"
                aria-label={`${pt.dateLabel}: ${formatIndianMoney(String(pt.actualOrMedian), { showDecimals: false })}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onFocus={() => setSelectedIndex(idx)}
                onClick={() => setSelectedIndex(idx)}
              />
            </g>
          );
        })}
      </svg>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 16,
          fontSize: 12,
          color: "var(--text-secondary)",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 16, height: 2, backgroundColor: "var(--chart-1)" }} />
          Verified Balance
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 16,
              height: 0,
              borderTop: "2px dashed var(--chart-2)",
            }}
          />
          Forecast Median (p50)
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 12,
              height: 10,
              borderRadius: 2,
              backgroundColor: "var(--fin-forecast-band)",
              border: "1px solid var(--chart-2)",
            }}
          />
          p10–p90 Uncertainty Band
        </span>
      </div>
    </div>
  );
}
