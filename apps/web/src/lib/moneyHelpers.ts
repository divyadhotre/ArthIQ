import { ArthIQApiError } from "@arthiq/api-client";

/**
 * Formats FastAPI / ArthIQApiError errors safely for user display without leaking internals.
 */
export function getErrorMessage(err: unknown, fallback = "An unexpected error occurred."): string {
  if (err instanceof ArthIQApiError) {
    return err.requestId ? `${err.message} (Ref: ${err.requestId})` : err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

/**
 * Pure string-based Decimal sum in minor units (10^-4) so UI charts/totals never use JS float math.
 */
export function sumDecimalStrings(values: readonly string[]): string {
  let totalScaled = 0n;
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const neg = trimmed.startsWith("-");
    const unsigned = neg ? trimmed.slice(1) : trimmed.replace(/^\+/, "");
    const [intPart = "0", fracPart = ""] = unsigned.split(".");
    const paddedFrac = (fracPart + "0000").slice(0, 4);
    const scaled = BigInt(intPart.replace(/[^\d]/g, "") || "0") * 10000n + BigInt(paddedFrac);
    totalScaled += neg ? -scaled : scaled;
  }
  const sign = totalScaled < 0n ? "-" : "";
  const absScaled = totalScaled < 0n ? -totalScaled : totalScaled;
  const whole = absScaled / 10000n;
  const frac = (absScaled % 10000n).toString().padStart(4, "0");
  return `${sign}${whole}.${frac}`;
}

export function decimalToIntegerRupees(raw: string): number {
  const [intPart = "0"] = raw.trim().split(".");
  return Number.parseInt(intPart, 10) || 0;
}
