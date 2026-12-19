"use client";

import React from "react";
import type { AccountResponse } from "@arthiq/shared-types";
import { Badge } from "@/components/ui/Badge";
import { formatIndianMoney } from "@/lib/formatMoney";

/**
 * Displays per-account tracked balance shares without concealing liability accounts.
 */
export function AccountBalanceBars({ accounts }: { accounts: readonly AccountResponse[] }) {
  if (accounts.length === 0) return null;

  const balances = accounts.map((a) => ({
    account: a,
    num: Number.parseFloat(a.balances.ledger_balance) || 0,
  }));
  const maxAbs = Math.max(1, ...balances.map((b) => Math.abs(b.num)));

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {balances.map(({ account, num }) => {
        const widthPct = Math.max(4, Math.min(100, Math.round((Math.abs(num) / maxAbs) * 100)));
        const isNegative = num < 0;
        return (
          <div key={account.id} style={{ display: "grid", gap: 5 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                fontSize: 13.5,
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                  {account.name}
                </strong>
                <Badge tone="neutral">{account.account_type_label}</Badge>
              </span>
              <span
                className="tnum"
                style={{
                  fontWeight: 600,
                  color: isNegative ? "var(--fin-negative)" : "var(--text-primary)",
                }}
              >
                {formatIndianMoney(account.balances.ledger_balance, {
                  currency: account.currency,
                  showDecimals: false,
                })}
              </span>
            </div>
            <div
              style={{
                height: 8,
                width: "100%",
                borderRadius: 9999,
                backgroundColor: "var(--bg-elevated)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${widthPct}%`,
                  borderRadius: 9999,
                  backgroundColor: isNegative ? "var(--fin-negative)" : "var(--chart-1)",
                  transition: "width 340ms cubic-bezier(0.16, 1, 0.3, 1)",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
