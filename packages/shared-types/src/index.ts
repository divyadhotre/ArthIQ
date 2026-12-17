/**
 * Shared ArthIQ domain & API contract primitives used across Web and Android.
 * Financial amounts are represented as decimal strings (never JS number floats)
 * matching PostgreSQL NUMERIC(19, 4) and Python Decimal serialization.
 */

export type CurrencyCode = "INR" | (string & {});

/** Base-10 decimal string up to 4 fractional digits, e.g. "1250.5000". */
export type DecimalMoneyString = string;

export type TransactionType =
  | "income"
  | "expense"
  | "transfer"
  | "refund"
  | "reversal"
  | "adjustment";

export type TransactionStatus =
  | "pending"
  | "posted"
  | "voided"
  | "reconciled";

export interface ApiErrorDetail {
  code: string;
  message: string;
  details: Array<Record<string, unknown>>;
  request_id: string | null;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
}

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  environment: string;
  default_currency: CurrencyCode;
  timestamp: string;
}

export interface DependencyStatus {
  configured: boolean;
  status: "ready" | "not_checked" | "unavailable";
  detail: string;
}

export interface ReadinessResponse {
  status: "ready" | "degraded";
  checks: Record<string, DependencyStatus>;
  timestamp: string;
}
