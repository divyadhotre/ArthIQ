import type {
  ApiErrorResponse,
  HealthResponse,
  ReadinessResponse,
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
}
