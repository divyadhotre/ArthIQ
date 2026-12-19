"use client";

import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AccountResponse, GoalResponse } from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { formatIndianMoney } from "@/lib/formatMoney";
import { getErrorMessage } from "@/lib/moneyHelpers";

function sanitizeMoney(raw: string): string {
  return raw.trim().replace(/[₹,\s]/g, "");
}

function isValidPositive(val: string): boolean {
  return /^\d+(\.\d{1,4})?$/.test(val) && Number.parseFloat(val) > 0;
}

export default function GoalsPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [goals, setGoals] = useState<GoalResponse[]>([]);
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [totalTarget, setTotalTarget] = useState("0.0000");
  const [totalSaved, setTotalSaved] = useState("0.0000");

  const [showForm, setShowForm] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [plannedMonthly, setPlannedMonthly] = useState("");
  const [linkedAccountId, setLinkedAccountId] = useState("");

  // Contribution modal
  const [contribGoal, setContribGoal] = useState<GoalResponse | null>(null);
  const [contribAmount, setContribAmount] = useState("");
  const [contribDir, setContribDir] = useState<"contribution" | "withdrawal">("contribution");
  const [savingContrib, setSavingContrib] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [goalsRes, acctsRes] = await Promise.all([
        client.listGoals(false),
        client.listAccounts(false),
      ]);
      setGoals(goalsRes.items);
      setTotalTarget(goalsRes.total_target_amount);
      setTotalSaved(goalsRes.total_contributed_amount);
      setAccounts(acctsRes.items);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadData();
    }
  }, [authLoading, user, loadData]);

  const handleCreateGoal = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setNotice(null);

    const cleanName = goalName.trim();
    const cleanTarget = sanitizeMoney(targetAmount);
    const cleanMonthly = sanitizeMoney(plannedMonthly);

    if (!cleanName) {
      setFormError("Goal name is required.");
      return;
    }
    if (!isValidPositive(cleanTarget)) {
      setFormError("Enter a positive target amount (e.g. 50000).");
      return;
    }
    if (!targetDate) {
      setFormError("Select a target date.");
      return;
    }
    if (cleanMonthly && !isValidPositive(cleanMonthly)) {
      setFormError("Planned monthly contribution must be positive.");
      return;
    }

    setSubmitting(true);
    try {
      await client.createGoal({
        name: cleanName,
        target_amount: cleanTarget,
        currency: "INR",
        target_date: targetDate,
        planned_monthly_contribution: cleanMonthly || null,
        linked_account_id: linkedAccountId || null,
      });
      setGoalName("");
      setTargetAmount("");
      setPlannedMonthly("");
      setLinkedAccountId("");
      setShowForm(false);
      setNotice(`Savings goal "${cleanName}" created without modifying ledger balances.`);
      await loadData();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleContribution = async (e: FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    const cleanAmt = sanitizeMoney(contribAmount);
    if (!isValidPositive(cleanAmt)) {
      setFormError("Enter a positive contribution amount.");
      return;
    }
    setSavingContrib(true);
    setFormError(null);
    try {
      await client.addGoalContribution(contribGoal.id, {
        amount: cleanAmt,
        direction: contribDir,
      });
      setContribGoal(null);
      setContribAmount("");
      setNotice(
        contribDir === "contribution"
          ? "Contribution allocated to savings goal."
          : "Withdrawal recorded against goal progress.",
      );
      await loadData();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSavingContrib(false);
    }
  };

  const handleArchive = async (goal: GoalResponse) => {
    setErrorMsg(null);
    try {
      await client.archiveGoal(goal.id);
      setNotice(`Archived goal "${goal.name}". Account balances remain untouched.`);
      await loadData();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  return (
    <AppShell
      pageTitle="Savings Goals"
      pageSubtitle="Target milestones, earmarked contributions & required monthly savings pace"
      headerActions={
        <Button variant="primary" size="sm" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Cancel" : "+ New goal"}
        </Button>
      }
    >
      <div style={{ display: "grid", gap: 18 }}>
        {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadData()} />}
        {notice && <NoticeBanner tone="success" title={notice} />}

        {showForm && (
          <DataCard
            title="Create Savings Goal"
            subtitle="Planning targets never invent cash or modify your actual account ledger"
          >
            {formError && (
              <div style={{ marginBottom: 12 }}>
                <NoticeBanner tone="error" title="Validation Error" description={formError} />
              </div>
            )}
            <form
              onSubmit={(e) => void handleCreateGoal(e)}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: 12,
              }}
            >
              <Input
                label="Goal Name"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                placeholder="e.g. Emergency Fund"
                required
              />
              <Input
                label="Target Amount (INR)"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="100000"
                required
              />
              <Input
                label="Target Date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                required
              />
              <Input
                label="Planned Monthly Save (optional)"
                value={plannedMonthly}
                onChange={(e) => setPlannedMonthly(e.target.value)}
                placeholder="10000"
              />
              <Select
                label="Linked Account (optional)"
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
                options={[
                  { value: "", label: "Unlinked planning goal" },
                  ...accounts.map((a) => ({ value: a.id, label: a.name })),
                ]}
              />
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <Button type="submit" variant="primary" loading={submitting}>
                  Save goal
                </Button>
              </div>
            </form>
          </DataCard>
        )}

        {!loading && goals.length > 0 && (
          <div className="arthiq-grid-12">
            <div className="arthiq-col-6">
              <DataCard title="Total Earmarked Progress" subtitle="Across active goals">
                <MoneyText amount={totalSaved} transactionType="income" size="hero" />
              </DataCard>
            </div>
            <div className="arthiq-col-6">
              <DataCard title="Combined Goal Target" subtitle="Target allocation">
                <MoneyText amount={totalTarget} transactionType="transfer" size="hero" />
              </DataCard>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState rows={4} />
        ) : goals.length === 0 ? (
          <EmptyState
            title="No savings goals created yet"
            description="Set a target amount and target date to track your monthly savings pace toward emergencies, tuition, or purchases."
            action={
              <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
                Create your first goal
              </Button>
            }
          />
        ) : (
          <div className="arthiq-grid-12">
            {goals.map((g) => {
              const pct = Math.min(100, Math.max(0, Number.parseFloat(g.progress_pct) || 0));
              const isDone = g.status === "completed";
              return (
                <div key={g.id} className="arthiq-col-6">
                  <DataCard
                    title={g.name}
                    subtitle={`Target ${g.target_date} · ${g.days_remaining} day(s) remaining`}
                    action={
                      <Badge tone={isDone ? "success" : "brand"}>
                        {isDone ? "Completed" : `${pct.toFixed(1)}% funded`}
                      </Badge>
                    }
                  >
                    <div style={{ display: "grid", gap: 14 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Saved So Far</div>
                          <MoneyText
                            amount={g.contributed_amount}
                            currency={g.currency}
                            transactionType="income"
                            size="lg"
                          />
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Target</div>
                          <MoneyText
                            amount={g.target_amount}
                            currency={g.currency}
                            transactionType="transfer"
                            size="lg"
                          />
                        </div>
                      </div>

                      <div
                        aria-label={`${g.name} progress ${g.progress_pct}%`}
                        style={{
                          width: "100%",
                          height: 9,
                          borderRadius: 999,
                          backgroundColor: "var(--bg-elevated)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 999,
                            transition: "width 360ms cubic-bezier(0.16, 1, 0.3, 1)",
                            backgroundColor: isDone ? "var(--status-success)" : "var(--brand-primary)",
                          }}
                        />
                      </div>

                      <div
                        className="tnum"
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 13,
                          color: "var(--text-secondary)",
                        }}
                      >
                        <span>
                          Remaining:{" "}
                          <strong>{formatIndianMoney(g.remaining_amount, { showDecimals: false })}</strong>
                        </span>
                        <span>
                          Needed/mo:{" "}
                          <strong>
                            {formatIndianMoney(g.required_monthly_saving, { showDecimals: false })}
                          </strong>
                        </span>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setContribGoal(g);
                            setContribAmount("");
                            setContribDir("contribution");
                            setFormError(null);
                          }}
                        >
                          + Contribute
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => void handleArchive(g)}>
                          Archive
                        </Button>
                      </div>
                    </div>
                  </DataCard>
                </div>
              );
            })}
          </div>
        )}

        <Dialog
          open={Boolean(contribGoal)}
          onClose={() => setContribGoal(null)}
          title={contribGoal ? `Update ${contribGoal.name}` : "Goal Contribution"}
        >
          <form onSubmit={(e) => void handleContribution(e)} style={{ display: "grid", gap: 12 }}>
            {formError && <NoticeBanner tone="error" title="Error" description={formError} />}
            <Select
              label="Action Type"
              value={contribDir}
              onChange={(e) =>
                setContribDir(e.target.value === "withdrawal" ? "withdrawal" : "contribution")
              }
              options={[
                { value: "contribution", label: "Allocate savings contribution (+)" },
                { value: "withdrawal", label: "Withdraw from goal progress (-)" },
              ]}
            />
            <Input
              label="Amount (INR)"
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              placeholder="5000"
              required
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="secondary" size="sm" onClick={() => setContribGoal(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={savingContrib}>
                Record
              </Button>
            </div>
          </form>
        </Dialog>
      </div>
    </AppShell>
  );
}
