import { expect, test } from "@playwright/test";

test.describe("ArthIQ End-to-End Integration Journey (PostgreSQL + FastAPI + Next.js)", () => {
  test("full authenticated ledger, transfer, CSV import review/commit, search, responsive & logout flow", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const uniqueEmail = `e2e_${Date.now()}@arthiq.in`;

    // 1. Register via /login
    await page.goto("/login");
    await page.getByRole("button", { name: "New to ArthIQ? Create an account" }).click();
    await page.getByLabel("Full Name").fill("Priya E2E");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password").fill("ArthIQStrongPass#2026");
    await page.getByRole("button", { name: "Create account" }).click();

    // Redirects to Overview onboarding empty state
    await page.waitForURL("**/");
    await expect(page.getByText("Welcome to ArthIQ — Add your first account")).toBeVisible();

    // 2. Navigate to Accounts and create two accounts
    await page.getByRole("link", { name: "Accounts" }).first().click();
    await page.waitForURL("**/accounts");

    await page.getByRole("button", { name: "+ New account" }).click();
    await page.getByLabel("Account Name").fill("HDFC Salary");
    await page.getByLabel("Opening Balance (INR)").fill("10000.00");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("HDFC Salary")).toBeVisible();
    await expect(page.getByText("₹10,000.00").first()).toBeVisible();

    await page.getByRole("button", { name: "+ New account" }).click();
    await page.getByLabel("Account Name").fill("Cash Wallet");
    await page.getByLabel("Account Type").selectOption("cash");
    await page.getByLabel("Opening Balance (INR)").fill("0.00");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Cash Wallet" })).toBeVisible();

    // 3. Navigate to Transactions: add Income, Expense, and Internal Transfer
    await page.getByRole("link", { name: "Transactions" }).first().click();
    await page.waitForURL("**/transactions");

    const txDialog = page.getByRole("dialog", { name: "Add Verified Transaction" });

    // Income 40,000
    await page.getByRole("button", { name: "+ Add transaction" }).click();
    await txDialog.getByLabel("Transaction Type").selectOption("income");
    await txDialog.getByLabel("Amount (INR)").fill("40000.00");
    await txDialog.getByLabel("Description").fill("December Salary");
    await txDialog.getByRole("button", { name: "Create entry" }).click();
    await expect(page.getByText("Transaction recorded in PostgreSQL ledger.")).toBeVisible();

    // Expense 450
    await page.getByRole("button", { name: "+ Add transaction" }).click();
    await txDialog.getByLabel("Transaction Type").selectOption("expense");
    await txDialog.getByLabel("Amount (INR)").fill("450.00");
    await txDialog.getByLabel("Description").fill("UPI DR SWIGGY 450");
    await txDialog.getByLabel("Merchant (optional)").fill("Swiggy");
    await txDialog.getByRole("button", { name: "Create entry" }).click();
    await expect(page.getByText("UPI DR SWIGGY 450").first()).toBeVisible();

    // Internal transfer 1,000 (HDFC Salary -> Cash Wallet)
    await page.getByRole("button", { name: "+ Add transaction" }).click();
    await txDialog.getByLabel("Transaction Type").selectOption("transfer");
    await txDialog.getByLabel("Destination Account").selectOption({ label: "Cash Wallet" });
    await txDialog.getByLabel("Amount (INR)").fill("1000.00");
    await txDialog.getByLabel("Description").fill("ATM Withdrawal Sweep");
    await txDialog.getByRole("button", { name: "Create entry" }).click();
    await expect(page.getByText("ATM Withdrawal Sweep").first()).toBeVisible();

    // 4. Upload synthetic CSV statement with duplicate, valid row, refund, and invalid row
    await page.getByRole("link", { name: "Import & Documents" }).first().click();
    await page.waitForURL("**/imports");

    const today = new Date();
    const dd = String(today.getUTCDate()).padStart(2, "0");
    const mm = String(today.getUTCMonth() + 1).padStart(2, "0");
    const yyyy = today.getUTCFullYear();
    const dStr = `${dd}/${mm}/${yyyy}`;

    const csvPayload = [
      "Txn Date,Narration,Withdrawal Amt.,Deposit Amt.,Ref No",
      `${dStr},UPI/DR/SWIGGY/450,450.00,,UTR1`,
      `${dStr},UBER INDIA TRIP,150.00,,UTR2`,
      `${dStr},UPI/REFUND/SWIGGY,,100.00,UTR3`,
      "bad-date,Broken Entry,-50.00,,UTR4",
    ].join("\n");

    await page.locator("#import-file-input").setInputFiles({
      name: "synthetic_dec_statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvPayload, "utf-8"),
    });
    await page.getByRole("button", { name: "Upload & Extract" }).click();

    await expect(page.getByText("exact_duplicate")).toBeVisible();
    await expect(page.getByText("Uber").first()).toBeVisible();

    // Fix invalid row #4 so it becomes valid ₹200 expense
    const editButtons = page.getByRole("button", { name: "Edit row" });
    await editButtons.nth(3).click();
    const rowDialog = page.getByRole("dialog", { name: "Correct Staged Row #4" });
    await rowDialog.getByLabel("Date").fill(`${yyyy}-${mm}-${dd}`);
    await rowDialog.getByLabel("Amount (INR)").fill("200.00");
    await rowDialog.getByLabel("Description").fill("Corrected Metro Top-up");
    await rowDialog.getByRole("button", { name: "Save correction" }).click();

    // Include corrected row #4 (previously excluded because it was invalid)
    const includeButtons = page.getByRole("button", { name: "Include row" });
    await includeButtons.last().click();

    // Confirm & Commit staged import
    await page.getByRole("button", { name: "Confirm & Commit" }).click();
    await expect(page.getByText(/Committed 3 verified transaction\(s\) into ledger/)).toBeVisible();

    // 5. Verify Overview reflects updated totals (transfers excluded; refund netted)
    // Tracked balance: 10000 + 40000 - 450 - 1000 + 1000 - 150 + 100 - 200 = ₹49,300
    await page.getByRole("link", { name: "Overview" }).first().click();
    await page.waitForURL("**/");
    await expect(page.getByText("₹49,300")).toBeVisible();
    await expect(page.getByText("Transfers excluded: ₹1,000")).toBeVisible();

    // 6. Verify Transactions search & filtering
    await page.getByRole("link", { name: "Transactions" }).first().click();
    await page.waitForURL("**/transactions");
    await page.getByLabel("Search").fill("UBER");
    await expect(page.getByText("UBER INDIA TRIP").first()).toBeVisible();

    // 7. Verify Workspace, Intelligence, Planning, Manual Budgets, Savings Goals, Copilot & Reports
    await page.getByRole("link", { name: "Workspace" }).first().click();
    await page.waitForURL("**/workspace");
    await expect(page.getByRole("heading", { name: "Action Inbox & Alerts" })).toBeVisible();

    await page.getByRole("link", { name: "Intelligence" }).first().click();
    await page.waitForURL("**/intelligence");
    await expect(page.getByText("Intelligence Summary")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Verified Savings Rate" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "30-Day Expense Forecast" })).toBeVisible();

    // Verify Dark Mode toggle, actual computed canvas color, persistence across reload & navigation
    await page.getByRole("button", { name: "Toggle light or dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(darkBg).toBe("rgb(16, 21, 19)");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("heading", { name: "Verified Savings Rate" })).toBeVisible();

    await page.getByRole("link", { name: "Budgets" }).first().click();
    await page.waitForURL("**/budgets");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByText("No active budgets yet")).toBeVisible();

    // Create a manual budget directly on /budgets (verifying Indian comma formatting support)
    await page.getByRole("button", { name: "+ New budget" }).click();
    await page.getByLabel("Budget Name").fill("Transport Cap");
    await page.getByLabel("Limit Amount (INR)").fill("1,500");
    await page.getByRole("button", { name: "Save budget" }).click();
    await expect(page.getByRole("heading", { name: "Transport Cap" })).toBeVisible();

    // Navigate to dedicated /goals route and create + fund a Savings Goal (without mutating ledger balance)
    await page.getByRole("link", { name: "Savings Goals" }).first().click();
    await page.waitForURL("**/goals");
    await expect(page.getByText("No savings goals created yet")).toBeVisible();
    await page.getByRole("button", { name: "+ New goal" }).click();
    await page.getByLabel("Goal Name").fill("Emergency Fund");
    await page.getByLabel("Target Amount (INR)").fill("50,000");
    await page.getByLabel("Target Date").fill("2028-12-31");
    await page.getByRole("button", { name: "Save goal" }).click();
    await expect(page.getByRole("heading", { name: "Emergency Fund" })).toBeVisible();
    await page.getByRole("button", { name: "+ Contribute" }).first().click();
    const contribDialog = page.getByRole("dialog", { name: "Update Emergency Fund" });
    await contribDialog.getByLabel("Amount (INR)").fill("5000");
    await contribDialog.getByRole("button", { name: "Record" }).click();
    await expect(page.getByText("10.0% funded")).toBeVisible();

    // Verify completed /planning hub reflects budgets & goals dynamically
    await page.getByRole("link", { name: "Planning" }).first().click();
    await page.waitForURL("**/planning");
    await expect(page.getByRole("heading", { name: "Monthly Budget Allocation" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Savings Goal Milestones" })).toBeVisible();

    await page.getByRole("link", { name: "AI Copilot" }).first().click();
    await page.waitForURL("**/copilot");
    await expect(page.getByText("ArthIQ Financial Intelligence", { exact: true })).toBeVisible();

    // Verify Markdown rendering strips raw ** and renders formatted <strong> insights
    await page
      .getByLabel("Ask ArthIQ Copilot")
      .fill("Where did most of my money go this month?");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText(/Your biggest expense in/i)).toBeVisible();
    await expect(page.locator("strong").filter({ hasText: /Your biggest expense in/i }).first()).toBeVisible();
    await expect(page.getByText("**Your biggest expense")).toHaveCount(0);

    await page
      .getByLabel("Ask ArthIQ Copilot")
      .fill("Propose a monthly Dining budget of 8000");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Action Proposals (Human Confirmation Required)")).toBeVisible();
    await page.getByRole("button", { name: "Approve & Execute" }).click();
    await expect(page.getByText("Proposal confirmed & executed")).toBeVisible();

    await page.getByRole("link", { name: "Budgets" }).first().click();
    await page.waitForURL("**/budgets");
    await expect(page.getByRole("heading", { name: "Dining Budget" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Transport Cap" })).toBeVisible();

    // Verify upgraded /reports export centre
    await page.getByRole("link", { name: "Reports" }).first().click();
    await page.waitForURL("**/reports");
    await expect(page.getByRole("heading", { name: "Verified Ledger CSV Export" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Executive Cash-Flow Summary" })).toBeVisible();

    // 8. Verify Mobile Responsive Viewport (no horizontal overflow)
    await page.setViewportSize({ width: 375, height: 812 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);

    // Verify Light Mode toggle restores Warm Ivory surface & persists
    await page.getByRole("button", { name: "Toggle light or dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).toBe("rgb(250, 246, 239)");

    // 9. Settings & Logout
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.waitForURL("**/settings");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Profile and privacy preferences saved.")).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).first().click();
    await page.waitForURL("**/login");

    // Log back in with newly registered credentials and verify persistence
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password").fill("ArthIQStrongPass#2026");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Accounts" }).first().click();
    await page.waitForURL("**/accounts");
    await expect(page.getByText("HDFC Salary")).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("registration validation, duplicate email, incorrect password & unauthenticated guard", async ({
    page,
  }) => {
    const email = `e2e_sec_${Date.now()}@arthiq.in`;

    // Protected route redirects unauthenticated users cleanly to /login
    await page.goto("/accounts");
    await page.waitForURL("**/login");

    // Expired session query banner renders cleanly
    await page.goto("/login?expired=1");
    await expect(page.getByText("Session expired")).toBeVisible();

    // Switch to registration tab
    await page.getByRole("tab", { name: "Create account" }).click();

    // Empty required fields
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();

    // Invalid email
    await page.getByLabel("Full Name").fill("Validation User");
    await page.getByLabel("Email address").fill("invalid-email");
    await page.getByLabel("Password").fill("ArthIQStrongPass#2026");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();

    // Weak password (missing symbol/number & <12 chars)
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill("onlylettersonly");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(
      page.getByText("Password must include letters and at least one number or symbol."),
    ).toBeVisible();

    // Valid registration succeeds and logs in automatically
    await page.getByLabel("Password").fill("ArthIQStrongPass#2026");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/");

    // Sign out
    await page.getByRole("button", { name: "Sign out" }).first().click();
    await page.waitForURL("**/login");

    // Duplicate email registration rejected clearly
    await page.getByRole("tab", { name: "Create account" }).click();
    await page.getByLabel("Full Name").fill("Duplicate User");
    await page.getByLabel("Email address").fill(email.toUpperCase());
    await page.getByLabel("Password").fill("ArthIQStrongPass#2026");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("An account with this email already exists.")).toBeVisible();

    // Incorrect login password rejected cleanly
    await page.getByRole("tab", { name: "Sign in" }).click();
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill("WrongPassword#2026");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Invalid email or password.")).toBeVisible();
  });
});
