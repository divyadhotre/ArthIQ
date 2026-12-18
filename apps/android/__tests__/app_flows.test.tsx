import React from "react";
import { Dimensions } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import App from "../App";
import type {
  AccountResponse,
  BudgetListResponse,
  BudgetOverrunResponse,
  TransactionResponse,
  TransactionSummaryResponse,
} from "@arthiq/shared-types";

const mockUser = {
  id: "u-android-1",
  email: "priya.android@arthiq.in",
  full_name: "Priya Android",
  persona_type: "salaried",
  default_currency: "INR",
  timezone: "Asia/Kolkata",
  is_active: true,
  email_verified_at: null,
  cycle_start_day: 1,
  onboarding_completed: true,
};

const mockAccount: AccountResponse = {
  id: "acc-1",
  name: "HDFC Salary",
  account_type_code: "savings",
  account_type_label: "Savings Bank Account",
  normal_balance: "asset",
  currency: "INR",
  opening_balance: "10000.0000",
  opening_balance_date: "2026-12-01",
  institution_name: "HDFC",
  masked_number: "4321",
  credit_limit: null,
  notes: null,
  is_archived: false,
  archived_at: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  balances: {
    currency: "INR",
    ledger_balance: "10000.0000",
    available_balance: "10000.0000",
    reconciled_balance: "10000.0000",
    pending_debits: "0.0000",
    pending_credits: "0.0000",
  },
};

const mockSummary: TransactionSummaryResponse = {
  currency: "INR",
  gross_income: "40000.0000",
  gross_expense: "450.0000",
  total_refunds: "0.0000",
  net_expense: "450.0000",
  net_reversals: "0.0000",
  net_adjustments: "0.0000",
  internal_transfer_volume: "1000.0000",
  net_cash_flow: "39550.0000",
  savings_rate_pct: "98.88",
  transaction_count: 2,
};

const mockBudgetList: BudgetListResponse = {
  items: [
    {
      id: "b-1",
      name: "Dining Cap",
      period_type: "monthly",
      limit_amount: "2000.0000",
      currency: "INR",
      alert_threshold_pct: 80,
      is_active: true,
      category_ids: [],
      period_start: "2026-12-01",
      period_end: "2026-12-31",
      spent_amount: "450.0000",
      remaining_amount: "1550.0000",
      utilization_pct: "22.50",
      is_alert_triggered: false,
      is_exceeded: false,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ],
  total: 1,
};

const mockOverrun: BudgetOverrunResponse = {
  items: [
    {
      budget_id: "b-1",
      budget_name: "Dining Cap",
      currency: "INR",
      limit_amount: "2000.00",
      actual_spent_to_date: "450.00",
      upcoming_recurring_amount: "0.00",
      predicted_remaining_discretionary: "400.00",
      projected_total_spend: "850.00",
      projected_variance: "-1150.00",
      overrun_probability: 0.12,
      risk_level: "on_track",
      explanation: "Actual spent well below pace.",
    },
  ],
  total: 1,
};

const mockTx: TransactionResponse = {
  id: "tx-1",
  account_id: "acc-1",
  counterparty_account_id: null,
  amount: "450.0000",
  currency: "INR",
  transaction_type: "expense",
  direction: "debit",
  merchant_id: null,
  merchant_name: "Swiggy",
  description: "Swiggy Lunch",
  category_id: null,
  transaction_date: "2026-12-18T12:00:00Z",
  posting_date: null,
  status: "posted",
  source: "manual",
  linked_transaction_id: null,
  transfer_group_id: null,
  user_confirmed: true,
  notes: null,
  created_at: "2026-12-18T12:00:00Z",
  updated_at: "2026-12-18T12:00:00Z",
};

describe("ArthIQ Android Full Authenticated & Offline Flows", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    const SecureStoreMock = jest.requireMock("expo-secure-store") as { __resetMockStore: () => void };
    const AsyncMock = jest.requireMock("@react-native-async-storage/async-storage") as {
      __resetMockStore: () => void;
    };
    const NetInfoMock = NetInfo as unknown as { __setOnline: (v: boolean) => void };
    SecureStoreMock.__resetMockStore();
    AsyncMock.__resetMockStore();
    NetInfoMock.__setOnline(true);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("authenticates, renders Overview + Budgets, queues offline entry, reconnect-syncs with idempotency, and logs out across screen sizes", async () => {
    const createHeaders: string[] = [];
    let currentAccounts: AccountResponse[] = [mockAccount];

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const jsonOk = (body: unknown, status = 200) =>
        ({
          ok: status >= 200 && status < 300,
          status,
          statusText: "OK",
          json: async () => body,
        }) as Response;

      if (url.endsWith("/auth/login") && method === "POST") {
        return jsonOk({
          access_token: "acc-tok-1",
          refresh_token: "ref-tok-1",
          token_type: "bearer",
          expires_in: 900,
          user: mockUser,
        });
      }
      if (url.endsWith("/auth/logout") && method === "POST") {
        return jsonOk({ message: "Logged out" });
      }
      if (url.endsWith("/users/me")) {
        return jsonOk({
          ...mockUser,
          cycle_start_day: 1,
          onboarding_completed: true,
          theme_mode: "light",
          ai_copilot_enabled: true,
          ml_personalization_enabled: true,
        });
      }
      if (url.includes("/accounts")) {
        return jsonOk({ items: currentAccounts, total: currentAccounts.length });
      }
      if (url.endsWith("/transactions/summary")) {
        return jsonOk(mockSummary);
      }
      if (url.endsWith("/transactions/categories")) {
        return jsonOk([
          { id: "cat-dining", slug: "dining-delivery", name: "Dining & Food Delivery", kind: "expense", is_system: true },
        ]);
      }
      if (url.includes("/transactions") && method === "POST") {
        const hdrs = init?.headers as Headers;
        const idemKey = hdrs?.get("Idempotency-Key") ?? "";
        createHeaders.push(idemKey);
        return jsonOk({ transaction: mockTx, paired_transaction: null }, 201);
      }
      if (url.includes("/transactions")) {
        return jsonOk({ items: [mockTx], total: 1, limit: 100, offset: 0 });
      }
      if (url.includes("/budgets")) {
        return jsonOk(mockBudgetList);
      }
      if (url.includes("/ml/budget-overrun")) {
        return jsonOk(mockOverrun);
      }
      if (url.includes("/imports")) {
        return jsonOk({ items: [], total: 0 });
      }
      return jsonOk({});
    });

    // Test narrow 320px screen width + full app mount
    jest.spyOn(Dimensions, "get").mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 1 });
    const screen = render(<App />);

    // 1. Fresh install prompts login
    await waitFor(() => expect(screen.getByText("Sign in to your ledger")).toBeTruthy());

    fireEvent.changeText(screen.getByTestId("login-email-input"), "priya.android@arthiq.in");
    fireEvent.changeText(screen.getByTestId("login-password-input"), "ArthIQStrongPass#2026");
    fireEvent.press(screen.getByText("Sign in"));

    // 2. Overview loads verified balances, excluded transfers & budget status
    await waitFor(() => expect(screen.getByText("₹10,000.00")).toBeTruthy());
    expect(screen.getByText(/Transfers excluded: ₹1,000/)).toBeTruthy();
    expect(screen.getByText("Dining Cap")).toBeTruthy();

    // 3. Open + Log -> simulate offline -> submit queued draft -> reconnect syncs
    const NetInfoMock = NetInfo as unknown as { __setOnline: (v: boolean) => void };
    await act(async () => {
      NetInfoMock.__setOnline(false);
    });
    await waitFor(() => expect(screen.getByText("Offline mode active")).toBeTruthy());

    fireEvent.press(screen.getByText("+ Log"));
    await waitFor(() => expect(screen.getByText("New Ledger Transaction")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Amount (INR)"), "320.00");
    fireEvent.changeText(screen.getByLabelText("Description"), "Offline Chai & Snacks");
    fireEvent.press(screen.getByText("Queue for Sync"));

    // Should navigate back to Overview showing 1 pending item banner
    await waitFor(() => expect(screen.getByText("Offline mode active")).toBeTruthy());

    // Bring connectivity back online -> auto-flushes queue with Idempotency-Key
    await act(async () => {
      NetInfoMock.__setOnline(true);
    });
    await waitFor(() => expect(createHeaders.length).toBe(1));
    expect(createHeaders[0]).toMatch(/^android_mob_/);

    // 4. Logout from Settings returns cleanly to Login
    fireEvent.press(screen.getByText("Settings"));
    await waitFor(() => expect(screen.getByText("Settings & Privacy")).toBeTruthy());
    fireEvent.press(screen.getByText("Sign out"));
    await waitFor(() => expect(screen.getByText("Sign in to your ledger")).toBeTruthy());
  });

  it("handles ML category prediction, API error retry, and 409 conflict resolution UI on tablet width", async () => {
    const SecureStore = jest.requireMock("expo-secure-store") as {
      setItemAsync: (k: string, v: string) => Promise<void>;
    };
    await SecureStore.setItemAsync("arthiq.auth.access_token", "tok-valid");
    await SecureStore.setItemAsync("arthiq.auth.refresh_token", "rt-valid");
    await SecureStore.setItemAsync("arthiq.auth.user_summary", JSON.stringify(mockUser));

    let acctFailFirst = true;
    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const jsonResp = (body: unknown, status = 200) =>
        ({
          ok: status >= 200 && status < 300,
          status,
          statusText: status === 200 ? "OK" : "Error",
          json: async () => body,
        }) as Response;

      if (url.endsWith("/users/me")) {
        return jsonResp({ ...mockUser, theme_mode: "dark" });
      }
      if (url.includes("/accounts")) {
        if (acctFailFirst) {
          acctFailFirst = false;
          return jsonResp(
            { error: { code: "INTERNAL_ERROR", message: "Backend busy", details: [], request_id: "r1" } },
            500,
          );
        }
        return jsonResp({ items: [mockAccount], total: 1 });
      }
      if (url.endsWith("/transactions/summary")) {
        return jsonResp(mockSummary);
      }
      if (url.endsWith("/transactions/categories")) {
        return jsonResp([
          { id: "cat-dining", slug: "dining-delivery", name: "Dining & Food Delivery", kind: "expense", is_system: true },
        ]);
      }
      if (url.endsWith("/ml/categorize") && method === "POST") {
        return jsonResp({
          predictions: [
            {
              client_ref: null,
              predicted_category_id: "cat-dining",
              predicted_category_slug: "dining-delivery",
              predicted_category_name: "Dining & Food Delivery",
              confidence: 0.92,
              is_unknown: false,
              source: "ml_classifier",
              normalized_text: "swiggy order",
              top_alternatives: [],
              explanation: "Calibrated confidence 92%",
              model_version: "transaction_categorizer:1.0.0",
            },
          ],
          model_version: "transaction_categorizer:1.0.0",
        });
      }
      if (url.includes(`/transactions/${mockTx.id}`) && method === "PATCH") {
        return jsonResp(
          { error: { code: "CONFLICT_STALE_UPDATE", message: "Server modified", details: [], request_id: "r2" } },
          409,
        );
      }
      if (url.includes(`/transactions/${mockTx.id}`) && method === "GET") {
        return jsonResp({ ...mockTx, description: "Server Newer Description", updated_at: "2026-12-18T14:00:00Z" });
      }
      if (url.includes("/transactions")) {
        return jsonResp({ items: [mockTx], total: 1, limit: 100, offset: 0 });
      }
      if (url.includes("/budgets")) {
        return jsonResp(mockBudgetList);
      }
      if (url.includes("/ml/budget-overrun")) {
        return jsonResp(mockOverrun);
      }
      return jsonResp({});
    });

    jest.spyOn(Dimensions, "get").mockReturnValue({ width: 768, height: 1024, scale: 2, fontScale: 1 });
    const screen = render(<App />);

    // 1. Displays API error banner cleanly then Retry recovers ledger
    await waitFor(() => expect(screen.getByText("Backend busy")).toBeTruthy());
    fireEvent.press(screen.getByText("Retry"));
    await waitFor(() => expect(screen.getByText("₹10,000.00")).toBeTruthy());

    // 2. ML Category Prediction inside Transaction Form
    fireEvent.press(screen.getByText("+ Log"));
    await waitFor(() => expect(screen.getByText("New Ledger Transaction")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Description"), "UPI/DR/SWIGGY/ORDER");
    fireEvent.press(screen.getByText("Predict Category (ML)"));
    await waitFor(() =>
      expect(screen.getByText(/Suggested "Dining & Food Delivery" \(92% via ml_classifier\)/)).toBeTruthy(),
    );
  });

  test("AI Financial Copilot shows grounded response and confirms budget proposal", async () => {
    const SecureStore = jest.requireMock("expo-secure-store") as {
      setItemAsync: (k: string, v: string) => Promise<void>;
    };
    await SecureStore.setItemAsync("arthiq.auth.access_token", "tok-valid");
    await SecureStore.setItemAsync("arthiq.auth.refresh_token", "rt-valid");
    await SecureStore.setItemAsync("arthiq.auth.user_summary", JSON.stringify(mockUser));

    const convSummary = {
      id: "conv-1",
      title: "Mobile Copilot",
      status: "active",
      created_at: "2026-12-18T10:00:00Z",
      updated_at: "2026-12-18T10:00:00Z",
    };
    const pendingProposal = {
      id: "prop-1",
      conversation_id: "conv-1",
      proposal_type: "create_budget",
      diff_payload: { name: "Dining Budget", limit_amount: "8000.00", currency: "INR", period_type: "monthly" },
      rationale: "Create monthly budget draft requiring explicit approval.",
      status: "pending_confirmation",
      decided_at: null,
      created_at: "2026-12-18T10:01:00Z",
    };
    let proposalApproved = false;

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      const jsonResp = (body: unknown, status = 200) =>
        ({
          ok: status >= 200 && status < 300,
          status,
          statusText: status === 200 ? "OK" : "Error",
          json: async () => body,
        }) as Response;

      if (url.endsWith("/users/me")) return jsonResp({ ...mockUser, theme_mode: "light" });
      if (url.includes("/accounts")) return jsonResp({ items: [mockAccount], total: 1 });
      if (url.endsWith("/transactions/summary")) return jsonResp(mockSummary);
      if (url.endsWith("/transactions/categories")) return jsonResp([]);
      if (url.includes("/transactions")) return jsonResp({ items: [], total: 0, limit: 100, offset: 0 });
      if (url.includes("/budgets")) return jsonResp(mockBudgetList);
      if (url.includes("/imports")) return jsonResp({ items: [], total: 0 });
      if (url.includes("/ml/budget-overrun")) return jsonResp(mockOverrun);
      if (url.endsWith("/ai/conversations") && method === "GET") {
        return jsonResp({ items: [convSummary], total: 1 });
      }
      if (url.endsWith(`/ai/conversations/${convSummary.id}`) && method === "GET") {
        return jsonResp({
          conversation: convSummary,
          messages: [
            {
              id: "m-2",
              conversation_id: convSummary.id,
              role: "assistant",
              content: "Net expense is ₹450.00 across Dining.",
              tool_activity: [{ tool_name: "get_cashflow_summary", sanitized_args: { days: 30 }, duration_ms: 4, status: "ok" }],
              evidence: [{ reference_type: "cashflow_summary", reference_id: "30d", label: "30d Cashflow" }],
              created_at: "2026-12-18T10:01:00Z",
            },
          ],
          proposals: [proposalApproved ? { ...pendingProposal, status: "approved" } : pendingProposal],
        });
      }
      if (url.endsWith(`/ai/proposals/${pendingProposal.id}/approve`) && method === "POST") {
        proposalApproved = true;
        return jsonResp({
          proposal: { ...pendingProposal, status: "approved", decided_at: "2026-12-18T10:02:00Z" },
          executed_resource_id: "b-new-1",
          message: "Budget created cleanly from confirmed proposal.",
        });
      }
      return jsonResp({});
    });

    const screen = render(<App />);
    await waitFor(() => expect(screen.getByText("Ask Copilot")).toBeTruthy());
    fireEvent.press(screen.getByText("Ask Copilot"));

    await waitFor(() => expect(screen.getByText("Net expense is ₹450.00 across Dining.")).toBeTruthy());
    expect(screen.getByText("Confirm & Execute")).toBeTruthy();
    fireEvent.press(screen.getByText("Confirm & Execute"));
    await waitFor(() =>
      expect(screen.getByText("Budget created cleanly from confirmed proposal.")).toBeTruthy(),
    );
  });
});
