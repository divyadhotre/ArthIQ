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
  expected_updated_at?: string | null;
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

// --- Budgets (Planning Foundation) ---

export type BudgetPeriodType = "monthly" | "weekly";

export interface BudgetCreateRequest {
  name: string;
  limit_amount: DecimalMoneyString;
  currency?: CurrencyCode;
  period_type?: BudgetPeriodType;
  alert_threshold_pct?: number;
  category_ids?: string[];
}

export interface BudgetUpdateRequest {
  name?: string | null;
  limit_amount?: DecimalMoneyString | null;
  alert_threshold_pct?: number | null;
  is_active?: boolean | null;
  category_ids?: string[] | null;
}

export interface BudgetResponse {
  id: string;
  name: string;
  period_type: BudgetPeriodType | string;
  limit_amount: DecimalMoneyString;
  currency: CurrencyCode;
  alert_threshold_pct: number;
  is_active: boolean;
  category_ids: string[];
  period_start: string;
  period_end: string;
  spent_amount: DecimalMoneyString;
  remaining_amount: DecimalMoneyString;
  utilization_pct: DecimalMoneyString;
  is_alert_triggered: boolean;
  is_exceeded: boolean;
  created_at: string;
  updated_at: string;
}

export interface BudgetListResponse {
  items: BudgetResponse[];
  total: number;
}

// --- ML Intelligence Engine ---

export interface CategorizeItemInput {
  client_ref?: string | null;
  description: string;
  merchant_name?: string | null;
  transaction_type?: TransactionType;
  amount?: DecimalMoneyString;
}

export interface CategorizeRequest {
  items: CategorizeItemInput[];
  confidence_threshold?: number;
}

export interface CategoryAlternativeResponse {
  category_id: string | null;
  category_slug: string;
  category_name: string;
  confidence: number;
}

export interface CategorizePredictionResponse {
  client_ref: string | null;
  predicted_category_id: string | null;
  predicted_category_slug: string | null;
  predicted_category_name: string | null;
  confidence: number;
  is_unknown: boolean;
  source: string;
  normalized_text: string;
  top_alternatives: CategoryAlternativeResponse[];
  explanation: string;
  model_version: string;
}

export interface CategorizeBatchResponse {
  predictions: CategorizePredictionResponse[];
  model_version: string;
}

export interface CategoryFeedbackRequest {
  transaction_id?: string | null;
  description?: string | null;
  merchant_name?: string | null;
  corrected_category_id: string;
  create_rule?: boolean;
  rule_pattern?: string | null;
  reason?: string | null;
}

export interface CategoryFeedbackResponse {
  transaction_updated: boolean;
  rule_created: boolean;
  rule_id: string | null;
  corrected_category_id: string;
  corrected_category_slug: string;
  message: string;
}

export interface MerchantResolveResponse {
  raw_text: string;
  canonical_name: string | null;
  normalized_key: string;
  matched_merchant_id: string | null;
  confidence: number;
  match_source: string;
  explanation: string;
}

export interface AnomalyItemResponse {
  id: string;
  transaction_id: string;
  transaction_date: string;
  description: string;
  merchant_name: string | null;
  category_slug: string | null;
  amount: DecimalMoneyString;
  currency: CurrencyCode;
  severity: "low" | "medium" | "high";
  score: number;
  reason_codes: string[];
  resolution_status: string;
  explanation: string;
}

export interface AnomalyListResponse {
  data_sufficiency: string;
  analyzed_count: number;
  items: AnomalyItemResponse[];
  message: string;
}

export interface RecurringPatternResponse {
  id: string;
  merchant_id: string | null;
  label: string;
  cadence: string;
  expected_amount: DecimalMoneyString;
  currency: CurrencyCode;
  next_expected_date: string | null;
  confidence: number;
  status: string;
  occurrence_count: number;
  explanation: string;
}

export interface RecurringListResponse {
  items: RecurringPatternResponse[];
  total: number;
}

export interface ForecastPointResponse {
  forecast_date: string;
  p10_expense: DecimalMoneyString;
  p50_expense: DecimalMoneyString;
  p90_expense: DecimalMoneyString;
  recurring_component: DecimalMoneyString;
  discretionary_component: DecimalMoneyString;
}

export interface ExpenseForecastResponse {
  currency: CurrencyCode;
  horizon_days: number;
  data_sufficiency: string;
  history_days: number;
  active_expense_days: number;
  model_version: string;
  predicted_total_p10: DecimalMoneyString;
  predicted_total_p50: DecimalMoneyString;
  predicted_total_p90: DecimalMoneyString;
  backtest_daily_mae: DecimalMoneyString | null;
  warning: string | null;
  explanation: string;
  daily_points: ForecastPointResponse[];
}

export interface BudgetOverrunItemResponse {
  budget_id: string;
  budget_name: string;
  currency: CurrencyCode;
  limit_amount: DecimalMoneyString;
  actual_spent_to_date: DecimalMoneyString;
  upcoming_recurring_amount: DecimalMoneyString;
  predicted_remaining_discretionary: DecimalMoneyString;
  projected_total_spend: DecimalMoneyString;
  projected_variance: DecimalMoneyString;
  overrun_probability: number;
  risk_level: "on_track" | "watch" | "high_risk" | "exceeded";
  explanation: string;
}

export interface BudgetOverrunResponse {
  items: BudgetOverrunItemResponse[];
  total: number;
}

export interface CategoryBehaviourTrendResponse {
  category_slug: string;
  category_name: string;
  current_window_spend: DecimalMoneyString;
  previous_window_spend: DecimalMoneyString;
  delta_amount: DecimalMoneyString;
  delta_pct: DecimalMoneyString | null;
  share_of_expense_pct: DecimalMoneyString;
}

export interface SpendingRecommendationResponse {
  code: string;
  title: string;
  detail: string;
  estimated_monthly_impact: DecimalMoneyString | null;
  currency: CurrencyCode;
}

export interface SpendingBehaviourResponse {
  currency: CurrencyCode;
  data_sufficiency: string;
  current_30d_expense: DecimalMoneyString;
  previous_30d_expense: DecimalMoneyString;
  current_30d_income: DecimalMoneyString;
  recurring_commitment_total: DecimalMoneyString;
  recurring_share_of_expense_pct: DecimalMoneyString;
  weekend_share_pct: DecimalMoneyString;
  category_trends: CategoryBehaviourTrendResponse[];
  recommendations: SpendingRecommendationResponse[];
}

export interface MLStatusResponse {
  active_model_name: string;
  active_model_version: string | null;
  dataset_manifest_hash: string | null;
  feature_schema_version: string | null;
  registered_metrics: Record<string, unknown>;
  monitoring: Record<string, unknown>;
}

// --- Agentic AI Financial Copilot ---

export interface AIConversationSummaryResponse {
  id: string;
  title: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface AIConversationListResponse {
  items: AIConversationSummaryResponse[];
  total: number;
}

export interface AIToolActivityResponse {
  tool_name: string;
  sanitized_args: Record<string, unknown>;
  duration_ms: number;
  status: string;
}

export interface AIEvidenceRefResponse {
  reference_type: string;
  reference_id: string;
  label: string;
}

export interface AIProposalResponse {
  id: string;
  conversation_id: string;
  proposal_type: string;
  diff_payload: Record<string, unknown>;
  rationale: string;
  status: "pending_confirmation" | "approved" | "rejected" | "expired";
  decided_at: string | null;
  created_at: string;
}

export interface AIMessageResponse {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  tool_activity: AIToolActivityResponse[];
  evidence: AIEvidenceRefResponse[];
  created_at: string;
}

export interface AIConversationDetailResponse {
  conversation: AIConversationSummaryResponse;
  messages: AIMessageResponse[];
  proposals: AIProposalResponse[];
}

export interface AISendMessageResponse {
  user_message: AIMessageResponse;
  assistant_message: AIMessageResponse;
  proposal: AIProposalResponse | null;
  is_blocked: boolean;
  block_reason_code: string | null;
  provider_name: string;
  model_name: string;
}

export interface AIProposalDecisionResponse {
  proposal: AIProposalResponse;
  executed_resource_id: string | null;
  message: string;
}

export interface AIProposalListResponse {
  items: AIProposalResponse[];
  total: number;
}

// --- Savings Goals ---

export type GoalStatus = "active" | "completed" | "archived";
export type GoalContributionDirection = "contribution" | "withdrawal";

export interface GoalContributionResponse {
  id: string;
  goal_id: string;
  transaction_id: string | null;
  amount: DecimalMoneyString;
  currency: CurrencyCode;
  contributed_at: string;
}

export interface GoalResponse {
  id: string;
  name: string;
  linked_account_id: string | null;
  target_amount: DecimalMoneyString;
  contributed_amount: DecimalMoneyString;
  remaining_amount: DecimalMoneyString;
  progress_pct: DecimalMoneyString;
  required_monthly_saving: DecimalMoneyString;
  days_remaining: number;
  currency: CurrencyCode;
  target_date: string;
  planned_monthly_contribution: DecimalMoneyString | null;
  status: GoalStatus | string;
  contributions_count: number;
  recent_contributions: GoalContributionResponse[];
  created_at: string;
  updated_at: string;
}

export interface GoalListResponse {
  items: GoalResponse[];
  total: number;
  total_target_amount: DecimalMoneyString;
  total_contributed_amount: DecimalMoneyString;
}

export interface GoalCreateRequest {
  name: string;
  target_amount: DecimalMoneyString;
  currency?: CurrencyCode;
  target_date: string;
  planned_monthly_contribution?: DecimalMoneyString | null;
  linked_account_id?: string | null;
}

export interface GoalUpdateRequest {
  name?: string | null;
  target_amount?: DecimalMoneyString | null;
  target_date?: string | null;
  planned_monthly_contribution?: DecimalMoneyString | null;
  linked_account_id?: string | null;
  status?: GoalStatus | null;
}

export interface GoalContributionCreateRequest {
  amount: DecimalMoneyString;
  direction?: GoalContributionDirection;
  transaction_id?: string | null;
  contributed_at?: string | null;
}
