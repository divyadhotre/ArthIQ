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

export type PostingDirection = "debit" | "credit";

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

// --- Authentication & Users ---

export interface RegisterRequest {
  email: string;
  password: string;
  full_name?: string;
  persona_type?: string;
  timezone?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  device_label?: string | null;
}

export interface UserSummary {
  id: string;
  email: string;
  is_active: boolean;
  email_verified_at: string | null;
  full_name: string;
  persona_type: string;
  default_currency: CurrencyCode;
  timezone: string;
  cycle_start_day: number;
  onboarding_completed: boolean;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
  user: UserSummary;
}

export interface UserMeResponse extends UserSummary {
  last_login_at: string | null;
  theme_mode: "light" | "dark" | string;
  ai_copilot_enabled: boolean;
  ml_personalization_enabled: boolean;
}

export interface UserMeUpdateRequest {
  full_name?: string;
  persona_type?: string;
  default_currency?: CurrencyCode;
  timezone?: string;
  cycle_start_day?: number;
  onboarding_completed?: boolean;
  theme_mode?: "light" | "dark";
  ai_copilot_enabled?: boolean;
  ml_personalization_enabled?: boolean;
}

// --- Accounts ---

export interface AccountBalanceResponse {
  currency: CurrencyCode;
  ledger_balance: DecimalMoneyString;
  available_balance: DecimalMoneyString;
  reconciled_balance: DecimalMoneyString;
  pending_debits: DecimalMoneyString;
  pending_credits: DecimalMoneyString;
}

export interface AccountResponse {
  id: string;
  name: string;
  account_type_code: string;
  account_type_label: string;
  normal_balance: "asset" | "liability" | string;
  currency: CurrencyCode;
  opening_balance: DecimalMoneyString;
  opening_balance_date: string;
  institution_name: string | null;
  masked_number: string | null;
  credit_limit: DecimalMoneyString | null;
  notes: string | null;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  balances: AccountBalanceResponse;
}

export interface AccountCreateRequest {
  name: string;
  account_type_code?: string;
  custom_account_type_label?: string | null;
  custom_normal_balance?: "asset" | "liability";
  currency?: CurrencyCode;
  opening_balance?: DecimalMoneyString;
  opening_balance_date?: string | null;
  institution_name?: string | null;
  masked_number?: string | null;
  credit_limit?: DecimalMoneyString | null;
  notes?: string | null;
}

export interface AccountListResponse {
  items: AccountResponse[];
  total: number;
}

// --- Transactions ---

export interface TransactionResponse {
  id: string;
  account_id: string;
  counterparty_account_id: string | null;
  amount: DecimalMoneyString;
  currency: CurrencyCode;
  transaction_type: TransactionType;
  direction: PostingDirection;
  merchant_id: string | null;
  merchant_name: string | null;
  description: string;
  category_id: string | null;
  transaction_date: string;
  posting_date: string | null;
  status: TransactionStatus;
  source: string;
  linked_transaction_id: string | null;
  transfer_group_id: string | null;
  user_confirmed: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionCreateRequest {
  account_id: string;
  counterparty_account_id?: string | null;
  amount: DecimalMoneyString;
  currency?: CurrencyCode;
  transaction_type: TransactionType;
  direction?: PostingDirection | null;
  merchant_name?: string | null;
  description: string;
  category_id?: string | null;
  transaction_date: string;
  posting_date?: string | null;
  status?: TransactionStatus;
  source?: string;
  linked_transaction_id?: string | null;
  user_confirmed?: boolean;
  notes?: string | null;
}

export interface TransactionCreateResponse {
  transaction: TransactionResponse;
  paired_transaction: TransactionResponse | null;
}

export interface TransactionListResponse {
  items: TransactionResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface TransactionSummaryResponse {
  currency: CurrencyCode;
  gross_income: DecimalMoneyString;
  gross_expense: DecimalMoneyString;
  total_refunds: DecimalMoneyString;
  net_expense: DecimalMoneyString;
  net_reversals: DecimalMoneyString;
  net_adjustments: DecimalMoneyString;
  internal_transfer_volume: DecimalMoneyString;
  net_cash_flow: DecimalMoneyString;
  savings_rate_pct: DecimalMoneyString;
  transaction_count: number;
}

export interface CategoryResponse {
  id: string;
  slug: string;
  name: string;
  kind: "income" | "expense" | "transfer" | "system";
  is_system: boolean;
}

export interface CategoryCreateRequest {
  name: string;
  kind?: "income" | "expense" | "transfer";
}

export interface TransactionUpdateRequest {
  merchant_name?: string | null;
  description?: string | null;
  category_id?: string | null;
  posting_date?: string | null;
  status?: TransactionStatus | null;
  user_confirmed?: boolean | null;
  notes?: string | null;
  reason?: string | null;
}

// --- Imports & Document Ingestion (Prompt 04) ---

export interface ExtractedFieldResponse {
  field_name: string;
  field_value: string;
  confidence: string;
}

export interface ImportRowResponse {
  id: string;
  row_index: number;
  parsed_date: string | null;
  parsed_amount: DecimalMoneyString;
  parsed_currency: CurrencyCode;
  transaction_type: TransactionType;
  direction: PostingDirection;
  merchant_name: string | null;
  parsed_description: string;
  normalized_description: string;
  external_ref: string | null;
  tax_amount: DecimalMoneyString | null;
  suggested_category_id: string | null;
  confidence: string | null;
  duplicate_status: "none" | "exact_duplicate" | "possible_duplicate" | string;
  matched_transaction_id: string | null;
  counterparty_account_id: string | null;
  linked_transaction_id: string | null;
  validation_errors: string[];
  is_excluded: boolean;
  user_corrected: boolean;
  committed_transaction_id: string | null;
  review_status: string;
  raw_payload: Record<string, unknown>;
}

export interface ImportJobSummaryResponse {
  id: string;
  account_id: string;
  document_id: string | null;
  source_format: "csv" | "pdf" | "receipt" | string;
  file_sha256: string;
  status: string;
  total_rows: number;
  committed_rows: number;
  duplicate_rows: number;
  invalid_rows: number;
  stated_closing_balance: DecimalMoneyString | null;
  reconciliation_status: "pending" | "reconciled" | "discrepancy" | string;
  reconciliation_diff: DecimalMoneyString | null;
  error_message: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
  cancelled_at: string | null;
}

export interface ImportBatchDetailResponse {
  import_job: ImportJobSummaryResponse;
  rows: ImportRowResponse[];
  extracted_fields: ExtractedFieldResponse[];
}

export interface ImportListResponse {
  items: ImportJobSummaryResponse[];
  total: number;
}

export interface ImportRowUpdateRequest {
  parsed_date?: string | null;
  parsed_amount?: DecimalMoneyString | null;
  parsed_currency?: CurrencyCode | null;
  transaction_type?: TransactionType | null;
  direction?: PostingDirection | null;
  merchant_name?: string | null;
  normalized_description?: string | null;
  suggested_category_id?: string | null;
  counterparty_account_id?: string | null;
  linked_transaction_id?: string | null;
  is_excluded?: boolean | null;
}

export interface ImportConfirmRequest {
  selected_row_ids?: string[] | null;
  acknowledge_reconciliation_discrepancy?: boolean;
  reviewer_notes?: string | null;
}

export interface ImportConfirmResponse {
  import_job: ImportJobSummaryResponse;
  committed_transaction_ids: string[];
  skipped_count: number;
}
