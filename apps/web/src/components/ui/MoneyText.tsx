"use client";

import React from "react";
import type { DecimalMoneyString, TransactionType } from "@arthiq/shared-types";
import { formatIndianMoney } from "@/lib/formatMoney";

export interface MoneyTextProps {
  amount: DecimalMoneyString;
  currency?: string;
  transactionType?: TransactionType;
  showDecimals?: boolean;
  size?: "sm" | "md" | "lg" | "hero";
}

const fontSizes = {
  sm: 13.5,
  md: 15,
  lg: 22,
  hero: 34,
};

export function MoneyText({
  amount,
  currency = "INR",
  transactionType,
  showDecimals = true,
  size = "md",
}: MoneyTextProps) {
  let color = "var(--text-primary)";
  let sign: "plus" | "minus" | "none" = "none";
  let prefixBadge = "";

  if (transactionType === "income" || transactionType === "refund") {
    color = "var(--fin-positive)";
    sign = "plus";
  } else if (transactionType === "expense") {
    color = "var(--text-primary)";
    sign = "minus";
  } else if (transactionType === "transfer") {
    color = "var(--fin-transfer)";
    prefixBadge = "⇄ ";
  }

  return (
    <span
      className={size === "hero" || size === "lg" ? "font-display tnum" : "tnum"}
      style={{
        color,
        fontSize: fontSizes[size],
        fontWeight: size === "hero" || size === "lg" ? 700 : 600,
        letterSpacing: size === "hero" ? "-0.03em" : "-0.015em",
        whiteSpace: "nowrap",
      }}
    >
      {prefixBadge}
      {formatIndianMoney(amount, { currency, showDecimals, sign })}
    </span>
  );
}
