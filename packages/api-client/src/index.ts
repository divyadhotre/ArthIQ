import type {
  AccountCreateRequest,
  AccountListResponse,
  AccountResponse,
  AIConversationDetailResponse,
  AIConversationListResponse,
  AIConversationSummaryResponse,
  AIProposalDecisionResponse,
  AIProposalListResponse,
  AISendMessageResponse,
  AnomalyListResponse,
  ApiErrorResponse,
  AuthTokenResponse,
  BudgetCreateRequest,
  BudgetListResponse,
  BudgetOverrunResponse,
  BudgetResponse,
  BudgetUpdateRequest,
  CategorizeBatchResponse,
  CategorizeRequest,
  CategoryCreateRequest,
  CategoryFeedbackRequest,
  CategoryFeedbackResponse,
  CategoryResponse,
  ExpenseForecastResponse,
  GoalContributionCreateRequest,
  GoalCreateRequest,
  GoalListResponse,
  GoalResponse,
  GoalUpdateRequest,
  HealthResponse,
  ImportBatchDetailResponse,
  ImportConfirmRequest,
  ImportConfirmResponse,
  ImportJobSummaryResponse,
  ImportListResponse,
  ImportRowResponse,
  ImportRowUpdateRequest,
  LoginRequest,
  MerchantResolveResponse,
  MLStatusResponse,
  ReadinessResponse,
  RecurringListResponse,
  RegisterRequest,
  SpendingBehaviourResponse,
  TransactionCreateRequest,
  TransactionCreateResponse,
  TransactionListResponse,
  TransactionResponse,
  TransactionSummaryResponse,
  TransactionUpdateRequest,
  UserMeResponse,
  UserMeUpdateRequest,
} from "@arthiq/shared-types";

export class ArthIQApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId: string | null;
  public readonly details: Record<string, unknown>[];

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string | null = null,
    details: Record<string, unknown>[] = [],
  ) {
    super(message);
    this.name = "ArthIQApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  getAccessToken?: () => Promise<string | null> | string | null;
  onUnauthorized?: () => Promise<string | null>;
}

/**
 * Shared typed HTTP client connecting both Web (Next.js) and Android (Expo)
 * to the FastAPI /api/v1 backend contract.
 */
export class ArthIQApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: () => Promise<string | null> | string | null;
  private readonly onUnauthorized?: () => Promise<string | null>;
  private refreshInFlight: Promise<string | null> | null = null;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    if (config.getAccessToken) {
      this.getAccessToken = config.getAccessToken;
    }
    if (config.onUnauthorized) {
      this.onUnauthorized = config.onUnauthorized;
    }
  }

  private async runSingleFlightRefresh(): Promise<string | null> {
    if (!this.onUnauthorized) return null;
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.onUnauthorized().finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    hasRetried = false,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (init.body && !isFormData && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (this.getAccessToken && !hasRetried) {
      const token = await this.getAccessToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (
      response.status === 401 &&
      !hasRetried &&
      this.onUnauthorized &&
      !path.startsWith("/auth/")
    ) {
      const freshToken = await this.runSingleFlightRefresh();
      if (freshToken) {
        const retryHeaders = new Headers(init.headers);
        retryHeaders.set("Accept", "application/json");
        if (init.body && !isFormData && !retryHeaders.has("Content-Type")) {
          retryHeaders.set("Content-Type", "application/json");
        }
        retryHeaders.set("Authorization", `Bearer ${freshToken}`);
        return this.request<T>(path, { ...init, headers: retryHeaders }, true);
      }
    }

    if (!response.ok) {
      let parsed: ApiErrorResponse | null = null;
      try {
        parsed = (await response.json()) as ApiErrorResponse;
      } catch {
        // Non-JSON error body handled below
      }
      throw new ArthIQApiError(
        response.status,
        parsed?.error?.code ?? `HTTP_${response.status}`,
        parsed?.error?.message ?? response.statusText,
        parsed?.error?.request_id ?? null,
        parsed?.error?.details ?? [],
      );
    }

    return (await response.json()) as T;
  }

  public getHealth(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/health");
  }

  public getReadiness(): Promise<ReadinessResponse> {
    return this.request<ReadinessResponse>("/health/ready");
  }

  public register(payload: RegisterRequest): Promise<AuthTokenResponse> {
    return this.request<AuthTokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public login(payload: LoginRequest): Promise<AuthTokenResponse> {
    return this.request<AuthTokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public refresh(refreshToken: string): Promise<AuthTokenResponse> {
    return this.request<AuthTokenResponse>("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  }

  public getMe(): Promise<UserMeResponse> {
    return this.request<UserMeResponse>("/users/me");
  }

  public updateMe(payload: UserMeUpdateRequest): Promise<UserMeResponse> {
    return this.request<UserMeResponse>("/users/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  public listAccounts(includeArchived = false): Promise<AccountListResponse> {
    return this.request<AccountListResponse>(
      `/accounts?include_archived=${includeArchived ? "true" : "false"}`,
    );
  }

  public createAccount(payload: AccountCreateRequest): Promise<AccountResponse> {
    return this.request<AccountResponse>("/accounts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public listTransactions(query = ""): Promise<TransactionListResponse> {
    return this.request<TransactionListResponse>(`/transactions${query ? `?${query}` : ""}`);
  }

  public createTransaction(
    payload: TransactionCreateRequest,
    idempotencyKey?: string,
  ): Promise<TransactionCreateResponse> {
    const headers: Record<string, string> = {};
    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }
    return this.request<TransactionCreateResponse>("/transactions", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  }

  public getTransactionSummary(query = ""): Promise<TransactionSummaryResponse> {
    return this.request<TransactionSummaryResponse>(
      `/transactions/summary${query ? `?${query}` : ""}`,
    );
  }

  public updateTransaction(
    transactionId: string,
    payload: TransactionUpdateRequest,
  ): Promise<TransactionResponse> {
    return this.request<TransactionResponse>(`/transactions/${transactionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  public voidTransaction(transactionId: string, reason?: string): Promise<TransactionResponse> {
    const qs = reason ? `?reason=${encodeURIComponent(reason)}` : "";
    return this.request<TransactionResponse>(`/transactions/${transactionId}${qs}`, {
      method: "DELETE",
    });
  }

  public listCategories(): Promise<CategoryResponse[]> {
    return this.request<CategoryResponse[]>("/transactions/categories");
  }

  public createCategory(payload: CategoryCreateRequest): Promise<CategoryResponse> {
    return this.request<CategoryResponse>("/transactions/categories", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public logout(refreshToken?: string, revokeAllSessions = false): Promise<{ message: string }> {
    return this.request<{ message: string }>("/auth/logout", {
      method: "POST",
      body: JSON.stringify({
        refresh_token: refreshToken ?? null,
        revoke_all_sessions: revokeAllSessions,
      }),
    });
  }

  public archiveAccount(accountId: string): Promise<AccountResponse> {
    return this.request<AccountResponse>(`/accounts/${accountId}`, {
      method: "DELETE",
    });
  }

  public updateAccount(
    accountId: string,
    payload: {
      name?: string | null;
      institution_name?: string | null;
      masked_number?: string | null;
      credit_limit?: string | null;
      notes?: string | null;
    },
  ): Promise<AccountResponse> {
    return this.request<AccountResponse>(`/accounts/${accountId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  public uploadImport(
    kind: "csv" | "pdf" | "receipt",
    formData: FormData,
  ): Promise<ImportBatchDetailResponse> {
    return this.request<ImportBatchDetailResponse>(`/imports/${kind}`, {
      method: "POST",
      body: formData,
    });
  }

  public listImports(limit = 50, offset = 0): Promise<ImportListResponse> {
    return this.request<ImportListResponse>(`/imports?limit=${limit}&offset=${offset}`);
  }

  public getImportDetail(importId: string): Promise<ImportBatchDetailResponse> {
    return this.request<ImportBatchDetailResponse>(`/imports/${importId}`);
  }

  public updateImportRow(
    importId: string,
    rowId: string,
    payload: ImportRowUpdateRequest,
  ): Promise<ImportRowResponse> {
    return this.request<ImportRowResponse>(`/imports/${importId}/rows/${rowId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  public confirmImport(
    importId: string,
    payload: ImportConfirmRequest,
  ): Promise<ImportConfirmResponse> {
    return this.request<ImportConfirmResponse>(`/imports/${importId}/confirm`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public cancelImport(importId: string): Promise<ImportJobSummaryResponse> {
    return this.request<ImportJobSummaryResponse>(`/imports/${importId}/cancel`, {
      method: "POST",
    });
  }

  public async fetchDocumentBlob(documentId: string): Promise<Blob> {
    const headers = new Headers();
    if (this.getAccessToken) {
      const token = await this.getAccessToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }
    const response = await fetch(`${this.baseUrl}/imports/documents/${documentId}`, { headers });
    if (!response.ok) {
      throw new ArthIQApiError(response.status, `HTTP_${response.status}`, response.statusText);
    }
    return response.blob();
  }

  public getTransaction(transactionId: string): Promise<TransactionResponse> {
    return this.request<TransactionResponse>(`/transactions/${transactionId}`);
  }

  // --- Budgets ---

  public listBudgets(includeInactive = false): Promise<BudgetListResponse> {
    return this.request<BudgetListResponse>(
      `/budgets?include_inactive=${includeInactive ? "true" : "false"}`,
    );
  }

  public createBudget(payload: BudgetCreateRequest): Promise<BudgetResponse> {
    return this.request<BudgetResponse>("/budgets", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public updateBudget(budgetId: string, payload: BudgetUpdateRequest): Promise<BudgetResponse> {
    return this.request<BudgetResponse>(`/budgets/${budgetId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  public archiveBudget(budgetId: string): Promise<BudgetResponse> {
    return this.request<BudgetResponse>(`/budgets/${budgetId}`, {
      method: "DELETE",
    });
  }

  // --- ML Intelligence ---

  public getMLStatus(): Promise<MLStatusResponse> {
    return this.request<MLStatusResponse>("/ml/status");
  }

  public categorizeTransactions(payload: CategorizeRequest): Promise<CategorizeBatchResponse> {
    return this.request<CategorizeBatchResponse>("/ml/categorize", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public submitCategoryFeedback(
    payload: CategoryFeedbackRequest,
  ): Promise<CategoryFeedbackResponse> {
    return this.request<CategoryFeedbackResponse>("/ml/feedback/category", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public resolveMerchant(rawText: string): Promise<MerchantResolveResponse> {
    return this.request<MerchantResolveResponse>("/ml/merchants/resolve", {
      method: "POST",
      body: JSON.stringify({ raw_text: rawText }),
    });
  }

  public listAnomalies(currency = "INR", lookbackDays = 90): Promise<AnomalyListResponse> {
    return this.request<AnomalyListResponse>(
      `/ml/anomalies?currency=${encodeURIComponent(currency)}&lookback_days=${lookbackDays}`,
    );
  }

  public resolveAnomaly(
    anomalyId: string,
    resolutionStatus: "open" | "confirmed_unusual" | "dismissed",
    notes?: string,
  ): Promise<{ id: string; resolution_status: string }> {
    return this.request<{ id: string; resolution_status: string }>(
      `/ml/anomalies/${anomalyId}/resolve`,
      {
        method: "POST",
        body: JSON.stringify({ resolution_status: resolutionStatus, notes: notes ?? null }),
      },
    );
  }

  public listRecurring(currency = "INR"): Promise<RecurringListResponse> {
    return this.request<RecurringListResponse>(
      `/ml/recurring?currency=${encodeURIComponent(currency)}`,
    );
  }

  public confirmRecurring(
    patternId: string,
    status: "confirmed" | "dismissed" | "detected",
    notes?: string,
  ): Promise<{ id: string; status: string }> {
    return this.request<{ id: string; status: string }>(`/ml/recurring/${patternId}/confirm`, {
      method: "POST",
      body: JSON.stringify({ status, notes: notes ?? null }),
    });
  }

  public getExpenseForecast(currency = "INR", horizonDays = 30): Promise<ExpenseForecastResponse> {
    return this.request<ExpenseForecastResponse>(
      `/ml/forecast?currency=${encodeURIComponent(currency)}&horizon_days=${horizonDays}`,
    );
  }

  public getBudgetOverruns(): Promise<BudgetOverrunResponse> {
    return this.request<BudgetOverrunResponse>("/ml/budget-overrun");
  }

  public getSpendingInsights(currency = "INR"): Promise<SpendingBehaviourResponse> {
    return this.request<SpendingBehaviourResponse>(
      `/ml/insights?currency=${encodeURIComponent(currency)}`,
    );
  }

  // --- Agentic AI Financial Copilot ---

  public listAIConversations(): Promise<AIConversationListResponse> {
    return this.request<AIConversationListResponse>("/ai/conversations");
  }

  public createAIConversation(title = "Financial Copilot"): Promise<AIConversationSummaryResponse> {
    return this.request<AIConversationSummaryResponse>("/ai/conversations", {
      method: "POST",
      body: JSON.stringify({ title }),
    });
  }

  public getAIConversation(conversationId: string): Promise<AIConversationDetailResponse> {
    return this.request<AIConversationDetailResponse>(`/ai/conversations/${conversationId}`);
  }

  public deleteAIConversation(conversationId: string): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/ai/conversations/${conversationId}`, {
      method: "DELETE",
    });
  }

  public sendAICopilotMessage(
    conversationId: string,
    content: string,
  ): Promise<AISendMessageResponse> {
    return this.request<AISendMessageResponse>(`/ai/conversations/${conversationId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    });
  }

  public listAIProposals(): Promise<AIProposalListResponse> {
    return this.request<AIProposalListResponse>("/ai/proposals");
  }

  public approveAIProposal(proposalId: string): Promise<AIProposalDecisionResponse> {
    return this.request<AIProposalDecisionResponse>(`/ai/proposals/${proposalId}/approve`, {
      method: "POST",
    });
  }

  public rejectAIProposal(proposalId: string): Promise<AIProposalDecisionResponse> {
    return this.request<AIProposalDecisionResponse>(`/ai/proposals/${proposalId}/reject`, {
      method: "POST",
    });
  }

  // --- Savings Goals ---

  public listGoals(includeArchived = false): Promise<GoalListResponse> {
    return this.request<GoalListResponse>(
      `/goals?include_archived=${includeArchived ? "true" : "false"}`,
    );
  }

  public createGoal(payload: GoalCreateRequest): Promise<GoalResponse> {
    return this.request<GoalResponse>("/goals", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  public getGoal(goalId: string): Promise<GoalResponse> {
    return this.request<GoalResponse>(`/goals/${goalId}`);
  }

  public updateGoal(goalId: string, payload: GoalUpdateRequest): Promise<GoalResponse> {
    return this.request<GoalResponse>(`/goals/${goalId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  public archiveGoal(goalId: string): Promise<GoalResponse> {
    return this.request<GoalResponse>(`/goals/${goalId}`, {
      method: "DELETE",
    });
  }

  public addGoalContribution(
    goalId: string,
    payload: GoalContributionCreateRequest,
  ): Promise<GoalResponse> {
    return this.request<GoalResponse>(`/goals/${goalId}/contributions`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }
}
