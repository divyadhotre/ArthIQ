"use client";

import React from "react";
import { formatIndianMoney } from "@/lib/formatMoney";
import { Badge } from "@/components/ui/Badge";

export interface BudgetRow {
  category: string;
  spent: string;
  limit: string;
  percentUsed: number;
}

export function BudgetConsumptionList({ items }: { items: readonly BudgetRow[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {items.map((item) => {
        const tone =
          item.percentUsed >= 100
            ? "error"
            : item.percentUsed >= 80
              ? "warning"
              : "success";
        const barColor =
          item.percentUsed >= 100
            ? "var(--status-error)"
            : item.percentUsed >= 80
              ? "var(--status-warning)"
              : "var(--brand-primary)";
        const statusLabel =
          item.percentUsed >= 100
            ? "Exceeded"
            : item.percentUsed >= 80
              ? "Near cap"
              : "On track";

        return (
          <div key={item.category} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 500 }}>{item.category}</span>
              <Badge tone={tone}>
                {statusLabel} · {item.percentUsed}%
              </Badge>
            </div>
            <div
              style={{
                position: "relative",
                height: 8,
                borderRadius: 9999,
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${Math.min(100, item.percentUsed)}%`,
                  backgroundColor: barColor,
                  borderRadius: 9999,
                }}
              />
              {/* 80% warning threshold tick */}
              <div
                title="80% threshold"
                style={{
                  position: "absolute",
                  left: "80%",
                  top: -2,
                  bottom: -2,
                  width: 1.5,
                  backgroundColor: "var(--border-strong)",
                }}
              />
            </div>
            <div
              className="tnum"
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12,
                color: "var(--text-muted)",
              }}
            >
              <span>Spent {formatIndianMoney(item.spent, { showDecimals: false })}</span>
              <span>Cap {formatIndianMoney(item.limit, { showDecimals: false })}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
