"use client";

import React from "react";
import { formatIndianMoney } from "@/lib/formatMoney";

export interface CategorySlice {
  name: string;
  amount: string;
  percent: number;
  colorIndex: 1 | 2 | 3 | 4 | 5 | 6;
}

export function CategoryDistributionBars({ items }: { items: readonly CategorySlice[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {items.map((item) => (
        <div key={item.name} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              fontSize: 13,
            }}
          >
            <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{item.name}</span>
            <span className="tnum" style={{ color: "var(--text-secondary)", fontSize: 12.5 }}>
              <strong style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                {formatIndianMoney(item.amount, { showDecimals: false })}
              </strong>{" "}
              ({item.percent}%)
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${item.name} share of spending`}
            aria-valuenow={item.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{
              height: 7,
              width: "100%",
              borderRadius: 9999,
              backgroundColor: "var(--bg-elevated)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${Math.min(100, Math.max(2, item.percent))}%`,
                backgroundColor: `var(--chart-${item.colorIndex})`,
                borderRadius: 9999,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
