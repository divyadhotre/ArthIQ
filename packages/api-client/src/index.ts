import type {
  AccountCreateRequest,
  AccountListResponse,
  AccountResponse,
  ApiErrorResponse,
  AuthTokenResponse,
  CategoryCreateRequest,
  CategoryResponse,
  HealthResponse,
  LoginRequest,
  ReadinessResponse,
  RegisterRequest,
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

  constructor(status: number, code: string, message: string, requestId: string | null = null) {
    super(message);
    this.name = "ArthIQApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  getAccessToken?: () => Promise<string | null> | string | null;
}

/**
 * Shared typed HTTP client connecting both Web (Next.js) and Android (Expo)
 * to the FastAPI /api/v1 backend contract.
 */
export class ArthIQApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: () => Promise<string | null> | string | null;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    if (config.getAccessToken) {
      this.getAccessToken = config.getAccessToken;
    }
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (this.getAccessToken) {
      const token = await this.getAccessToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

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
}
