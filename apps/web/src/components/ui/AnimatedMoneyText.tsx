"use client";

import React, { useEffect, useState } from "react";
import { formatIndianMoney } from "@/lib/formatMoney";
import type { TransactionType } from "@arthiq/shared-types";

export interface AnimatedMoneyTextProps {
  amount: string;
  currency?: string | undefined;
  transactionType?: TransactionType | undefined;
  size?: "sm" | "md" | "lg" | "hero";
  showSign?: boolean;
  showDecimals?: boolean;
}

const sizeMap = {
  sm: 13.5,
  md: 15,
  lg: 22,
  hero: 34,
};

function colorForType(type?: TransactionType): string {
  if (type === "income" || type === "refund") return "var(--fin-positive)";
  if (type === "expense" || type === "reversal") return "var(--fin-negative)";
  if (type === "transfer") return "var(--fin-transfer)";
  return "var(--text-primary)";
}

/**
 * Animated KPI numeral transition respecting prefers-reduced-motion.
 */
export function AnimatedMoneyText({
  amount,
  currency = "INR",
  transactionType,
  size = "hero",
  showSign = false,
  showDecimals = false,
}: AnimatedMoneyTextProps) {
  const parsed = Number.parseFloat(amount);
  const target = Number.isFinite(parsed) ? parsed : 0;
  const [displayVal, setDisplayVal] = useState<number>(target);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      Math.abs(target - displayVal) < 1
    ) {
      setDisplayVal(target);
      return;
    }
    const startVal = displayVal;
    const delta = target - startVal;
    const duration = 380;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayVal(startVal + delta * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayVal(target);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // Intentionally animate only when backend target changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const rounded = showDecimals ? displayVal.toFixed(2) : String(Math.round(displayVal));
  const resolvedSign = showSign ? (displayVal >= 0 ? "plus" : "minus") : "none";

  return (
    <span
      className={size === "hero" || size === "lg" ? "font-display tnum" : "tnum"}
      style={{
        fontSize: sizeMap[size],
        fontWeight: 700,
        lineHeight: 1.12,
        letterSpacing: "-0.03em",
        color: colorForType(transactionType),
        whiteSpace: "nowrap",
      }}
    >
      {formatIndianMoney(rounded, { currency, showDecimals, sign: resolvedSign })}
    </span>
  );
}
