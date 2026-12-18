import { ArthIQApiError } from "@arthiq/api-client";
import type { DecimalMoneyString } from "@arthiq/shared-types";

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
};

/**
 * Parse a decimal money string into exact scaled integer units (10^-4) using BigInt.
 * Never passes monetary amounts through IEEE-754 binary floating-point arithmetic.
 */
export function parseMoneyScaled(raw: DecimalMoneyString | null | undefined): bigint {
  const trimmed = (raw ?? "0").trim().replace(/,/g, "");
  if (!trimmed || !/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    return 0n;
  }
  const negative = trimmed.startsWith("-");
  const unsigned = trimmed.replace(/^[+-]/, "");
  const [wholePart = "0", fracPart = ""] = unsigned.split(".");
  const paddedFrac = (fracPart + "0000").slice(0, 4);
  const scaled = BigInt(wholePart) * 10000n + BigInt(paddedFrac);
  return negative ? -scaled : scaled;
}

export function sumDecimalStrings(values: Array<DecimalMoneyString | null | undefined>): string {
  let total = 0n;
  for (const val of values) {
    total += parseMoneyScaled(val);
  }
  return formatScaledToDecimal(total);
}

export function formatScaledToDecimal(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const whole = abs / 10000n;
  const frac = (abs % 10000n).toString().padStart(4, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}

function formatIndianGrouping(wholeDigits: string): string {
  if (wholeDigits.length <= 3) return wholeDigits;
  const lastThree = wholeDigits.slice(-3);
  const rest = wholeDigits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRest},${lastThree}`;
}

/**
 * Pure string-based Indian Rupee / ISO currency formatting without binary floats.
 */
export function formatIndianMoney(
  rawAmount: DecimalMoneyString | null | undefined,
  currency = "INR",
  options: { showDecimals?: boolean; showSign?: boolean } = {},
): string {
  const { showDecimals = true, showSign = false } = options;
  const scaled = parseMoneyScaled(rawAmount);
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;

  // Round to 2 decimal digits (nearest paisa) using integer half-up
  const roundedPaise = (abs + 50n) / 100n;
  const whole = roundedPaise / 100n;
  const paise = (roundedPaise % 100n).toString().padStart(2, "0");

  const wholeFormatted =
    currency === "INR"
      ? formatIndianGrouping(whole.toString())
      : whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const prefix = negative ? "-" : showSign && roundedPaise > 0n ? "+" : "";
  return showDecimals
    ? `${prefix}${symbol}${wholeFormatted}.${paise}`
    : `${prefix}${symbol}${wholeFormatted}`;
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof ArthIQApiError) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "An unexpected network or application error occurred.";
}

export function isValidDecimalInput(raw: string): boolean {
  const cleaned = raw.trim();
  return /^\d{1,14}(?:\.\d{1,4})?$/.test(cleaned) && parseMoneyScaled(cleaned) > 0n;
}
