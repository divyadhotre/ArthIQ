import type { DecimalMoneyString } from "@arthiq/shared-types";

/**
 * Formats a base-10 decimal money string using Indian digit grouping (e.g. ₹1,24,500.00)
 * using purely string-based arithmetic — never IEEE-754 floating-point numbers.
 */
export function formatIndianMoney(
  raw: DecimalMoneyString,
  options: { currency?: string; showDecimals?: boolean; sign?: "plus" | "minus" | "none" } = {},
): string {
  const { currency = "INR", showDecimals = true, sign = "none" } = options;
  const trimmed = raw.trim();
  const isNegative = trimmed.startsWith("-");
  const unsigned = isNegative ? trimmed.slice(1) : trimmed.replace(/^\+/, "");

  const [intPartRaw = "0", fracPartRaw = ""] = unsigned.split(".");
  const cleanInt = intPartRaw.replace(/^0+(?=\d)/, "") || "0";

  // Indian numbering system: last 3 digits, then groups of 2
  let groupedInt = cleanInt;
  if (cleanInt.length > 3) {
    const lastThree = cleanInt.slice(-3);
    const rest = cleanInt.slice(0, -3);
    const pairs = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    groupedInt = `${pairs},${lastThree}`;
  }

  const symbol = currency === "INR" ? "₹" : `${currency} `;
  const frac = showDecimals ? `.${(fracPartRaw + "00").slice(0, 2)}` : "";

  const prefix =
    sign === "plus" ? "+" : sign === "minus" || isNegative ? "−" : "";

  return `${prefix}${symbol}${groupedInt}${frac}`;
}
