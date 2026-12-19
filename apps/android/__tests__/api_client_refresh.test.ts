import { ArthIQApiClient, ArthIQApiError } from "@arthiq/api-client";

describe("ArthIQApiClient 401 Single-Flight Refresh & Retry Interceptor", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("refreshes expired token once across concurrent 401 requests and retries cleanly", async () => {
    let activeToken = "expired-access-token";
    let refreshCallCount = 0;

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = new Headers(init?.headers);
      const auth = headers.get("Authorization");

      if (auth === "Bearer expired-access-token") {
        return new Response(
          JSON.stringify({
            error: {
              code: "AUTH_TOKEN_EXPIRED",
              message: "Access token has expired",
            },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        );
      }

      if (auth === "Bearer fresh-access-token") {
        return new Response(
          JSON.stringify({ items: [{ id: url.endsWith("/goals") ? "goal-1" : "budget-1" }], total: 1 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(JSON.stringify({ error: { code: "UNEXPECTED", message: "Unexpected auth" } }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const client = new ArthIQApiClient({
      baseUrl: "http://127.0.0.1:8000",
      getAccessToken: () => activeToken,
      onUnauthorized: async () => {
        refreshCallCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        activeToken = "fresh-access-token";
        return activeToken;
      },
    });

    const [budgets, goals] = await Promise.all([client.listBudgets(), client.listGoals()]);

    expect(refreshCallCount).toBe(1);
    expect(budgets.total).toBe(1);
    expect(goals.total).toBe(1);
  });

  it("never enters an infinite loop if retried request also returns 401 or on /auth/* routes", async () => {
    let refreshCallCount = 0;

    global.fetch = jest.fn(async () => {
      return new Response(
        JSON.stringify({
          error: {
            code: "AUTH_TOKEN_EXPIRED",
            message: "Access token has expired",
          },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const client = new ArthIQApiClient({
      baseUrl: "http://127.0.0.1:8000",
      getAccessToken: () => "still-invalid-token",
      onUnauthorized: async () => {
        refreshCallCount += 1;
        return "rotated-invalid-token";
      },
    });

    await expect(client.listBudgets()).rejects.toBeInstanceOf(ArthIQApiError);
    expect(refreshCallCount).toBe(1);

    await expect(client.login({ email: "a@b.in", password: "wrongpassword1" })).rejects.toBeInstanceOf(
      ArthIQApiError,
    );
    // /auth/login must NEVER invoke refresh callback
    expect(refreshCallCount).toBe(1);
  });
});
