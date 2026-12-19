"use client";

import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArthIQApiError } from "@arthiq/api-client";
import type {
  AIConversationDetailResponse,
  AIConversationSummaryResponse,
  AIProposalResponse,
} from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

const DEFAULT_SUGGESTED_QUESTIONS = [
  "Where did most of my money go this month?",
  "Am I likely to exceed my monthly budget?",
  "How are my savings goals tracking?",
  "What recurring payments do I have?",
  "Explain my unusual transactions",
  "Propose a monthly Dining budget of ₹12,000",
];

function proposalStatusTone(
  status: AIProposalResponse["status"],
): "warning" | "success" | "neutral" | "error" {
  switch (status) {
    case "pending_confirmation":
      return "warning";
    case "approved":
      return "success";
    case "rejected":
      return "neutral";
    case "expired":
      return "error";
  }
}

export default function CopilotPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [conversations, setConversations] = useState<AIConversationSummaryResponse[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AIConversationDetailResponse | null>(null);
  const [promptInput, setPromptInput] = useState("");
  const [lastProviderLabel, setLastProviderLabel] = useState<string | null>(null);
  const [dynamicQuestions, setDynamicQuestions] = useState<string[]>(DEFAULT_SUGGESTED_QUESTIONS);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [decidingProposalId, setDecidingProposalId] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copilotDisabled, setCopilotDisabled] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "info" | "success" | "warning" | "error";
    title: string;
    description?: string;
  } | null>(null);

  const loadConversations = useCallback(
    async (preferId?: string | null) => {
      if (!user) return;
      setLoadingList(true);
      setErrorMsg(null);
      try {
        const [list, budRes, goalRes] = await Promise.all([
          client.listAIConversations(),
          client.listBudgets(false).catch(() => ({ items: [], total: 0 })),
          client.listGoals(false).catch(() => ({ items: [], total: 0 })),
        ]);
        setConversations(list.items);

        // Tailor suggested prompts to user's actual workspace state
        const tailored = ["Where did most of my money go this month?"];
        if (budRes.items.length > 0) {
          tailored.push(`Am I likely to exceed my ${budRes.items[0]!.name} budget?`);
        } else {
          tailored.push("Propose a monthly Dining budget of ₹8,000");
        }
        if (goalRes.items.length > 0) {
          tailored.push(`How are my savings goals tracking?`);
        }
        tailored.push("What recurring payments do I have?", "Explain my unusual transactions");
        setDynamicQuestions(tailored);

        const targetId =
          preferId && list.items.some((item) => item.id === preferId)
            ? preferId
            : (list.items[0]?.id ?? null);
        setSelectedId(targetId);
        if (!targetId) {
          setDetail(null);
        }
      } catch (err) {
        if (err instanceof ArthIQApiError && err.code === "AI_COPILOT_DISABLED") {
          setCopilotDisabled(true);
        } else {
          setErrorMsg(getErrorMessage(err));
        }
      } finally {
        setLoadingList(false);
      }
    },
    [client, user],
  );

  const loadThread = useCallback(
    async (conversationId: string) => {
      setLoadingThread(true);
      setErrorMsg(null);
      try {
        const thread = await client.getAIConversation(conversationId);
        setDetail(thread);
      } catch (err) {
        setErrorMsg(getErrorMessage(err));
      } finally {
        setLoadingThread(false);
      }
    },
    [client],
  );

  useEffect(() => {
    if (!authLoading && user) {
      void loadConversations();
    }
  }, [authLoading, user, loadConversations]);

  useEffect(() => {
    if (selectedId) {
      void loadThread(selectedId);
    }
  }, [selectedId, loadThread]);

  const handleCreateConversation = async (title = "Financial Copilot") => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const created = await client.createAIConversation(title);
      setConversations((prev) => [created, ...prev]);
      setSelectedId(created.id);
      return created.id;
    } catch (err) {
      if (err instanceof ArthIQApiError && err.code === "AI_COPILOT_DISABLED") {
        setCopilotDisabled(true);
      } else {
        setErrorMsg(getErrorMessage(err));
      }
      return null;
    }
  };

  const handleDeleteConversation = async (conversationId: string) => {
    setErrorMsg(null);
    try {
      await client.deleteAIConversation(conversationId);
      const remaining = conversations.filter((c) => c.id !== conversationId);
      setConversations(remaining);
      if (selectedId === conversationId) {
        const nextId = remaining[0]?.id ?? null;
        setSelectedId(nextId);
        if (!nextId) setDetail(null);
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const sendQuestion = async (rawText: string) => {
    const content = rawText.trim();
    if (!content || sending) return;

    setSending(true);
    setErrorMsg(null);
    setStatusNotice(null);

    try {
      let targetConversationId = selectedId;
      if (!targetConversationId) {
        targetConversationId = await handleCreateConversation("Financial Analysis");
        if (!targetConversationId) {
          setSending(false);
          return;
        }
      }

      const res = await client.sendAICopilotMessage(targetConversationId, content);
      setPromptInput("");
      setLastProviderLabel(`${res.provider_name} · ${res.model_name}`);

      if (res.is_blocked) {
        setStatusNotice({
          tone: "warning",
          title: "Safety guardrail triggered",
          description:
            res.block_reason_code ??
            "Blocked because the request violated ArthIQ financial safety or tenant rules.",
        });
      }

      await loadThread(targetConversationId);
      const refreshedList = await client.listAIConversations();
      setConversations(refreshedList.items);
    } catch (err) {
      if (err instanceof ArthIQApiError && err.code === "AI_COPILOT_DISABLED") {
        setCopilotDisabled(true);
      } else {
        setErrorMsg(getErrorMessage(err));
      }
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await sendQuestion(promptInput);
  };

  const handleProposalDecision = async (
    proposalId: string,
    decision: "approve" | "reject",
  ) => {
    setDecidingProposalId(proposalId);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const result =
        decision === "approve"
          ? await client.approveAIProposal(proposalId)
          : await client.rejectAIProposal(proposalId);

      setStatusNotice({
        tone: decision === "approve" ? "success" : "info",
        title: decision === "approve" ? "Proposal confirmed & executed" : "Proposal rejected",
        description: result.message,
      });
      if (selectedId) {
        await loadThread(selectedId);
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setDecidingProposalId(null);
    }
  };

  return (
    <AppShell
      pageTitle="Financial Copilot"
      pageSubtitle="Decision-first ledger Q&A · Confirmation-gated budget drafts"
      headerActions={lastProviderLabel ? <Badge tone="neutral">{lastProviderLabel}</Badge> : undefined}
    >
      {copilotDisabled ? (
        <NoticeBanner
          tone="warning"
          title="AI Copilot disabled in Privacy Settings"
          description="Enable AI Copilot consent in Settings to run grounded queries."
          action={
            <Link
              href="/settings"
              style={{
                fontSize: 13.5,
                fontWeight: 600,
                color: "var(--brand-primary)",
                textDecoration: "underline",
              }}
            >
              Open Settings
            </Link>
          }
        />
      ) : loadingList ? (
        <LoadingState rows={5} />
      ) : errorMsg && !detail ? (
        <ErrorState message={errorMsg} onRetry={() => void loadConversations(selectedId)} />
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          {errorMsg && <ErrorState message={errorMsg} />}
          {statusNotice && (
            <NoticeBanner
              tone={statusNotice.tone}
              title={statusNotice.title}
              {...(statusNotice.description ? { description: statusNotice.description } : {})}
            />
          )}

          <div className="arthiq-grid-12">
            <div className="arthiq-col-4" style={{ display: "grid", gap: 16, alignContent: "start" }}>
              <DataCard
                title="Conversations"
                subtitle={`${conversations.length} thread(s)`}
                action={
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void handleCreateConversation("Financial Analysis")}
                  >
                    + New
                  </Button>
                }
              >
                {conversations.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>
                    Click a suggested prompt to start a grounded analysis.
                  </p>
                ) : (
                  <div style={{ display: "grid", gap: 8 }}>
                    {conversations.map((conv) => {
                      const active = conv.id === selectedId;
                      return (
                        <div
                          key={conv.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "9px 11px",
                            borderRadius: 10,
                            backgroundColor: active ? "var(--brand-tint)" : "var(--bg-elevated)",
                            border: active
                              ? "1px solid var(--brand-primary)"
                              : "1px solid var(--border-default)",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedId(conv.id)}
                            style={{
                              flex: 1,
                              textAlign: "left",
                              background: "transparent",
                              border: "none",
                              padding: 0,
                              cursor: "pointer",
                              color: "var(--text-primary)",
                            }}
                          >
                            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{conv.title}</div>
                            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              {new Date(conv.updated_at).toLocaleString("en-IN")}
                            </div>
                          </button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete conversation ${conv.title}`}
                            onClick={() => void handleDeleteConversation(conv.id)}
                          >
                            Delete
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </DataCard>

              <DataCard title="Ask Based On Your Data" subtitle="Authorised backend & ML tools">
                <div style={{ display: "grid", gap: 8 }}>
                  {dynamicQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendQuestion(q)}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        color: "var(--text-primary)",
                        fontSize: 13,
                        cursor: sending ? "not-allowed" : "pointer",
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </DataCard>
            </div>

            <div className="arthiq-col-8" style={{ display: "grid", gap: 16, alignContent: "start" }}>
              <DataCard
                title={detail?.conversation.title ?? "New Copilot Session"}
                subtitle="Numbers come strictly from PostgreSQL & ML endpoints · Writes require confirmation"
              >
                {loadingThread ? (
                  <LoadingState rows={4} />
                ) : !detail || detail.messages.length === 0 ? (
                  <EmptyState
                    title="Ready to analyze your finances"
                    description="Ask where your money went this month, check budget overrun risk, review savings goals, or draft a budget for approval."
                  />
                ) : (
                  <div style={{ display: "grid", gap: 14, maxHeight: 540, overflowY: "auto", paddingRight: 4 }}>
                    {detail.messages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <div
                          key={msg.id}
                          className="arthiq-fade-in"
                          style={{
                            padding: "14px 16px",
                            borderRadius: 12,
                            backgroundColor: isUser ? "var(--bg-elevated)" : "var(--bg-canvas)",
                            border: "1px solid var(--border-default)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              marginBottom: 8,
                            }}
                          >
                            <Badge tone={isUser ? "neutral" : "brand"}>
                              {isUser ? "You" : "ArthIQ Copilot"}
                            </Badge>
                            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              {new Date(msg.created_at).toLocaleTimeString("en-IN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>

                          <div
                            style={{
                              fontSize: 14.5,
                              lineHeight: 1.6,
                              color: "var(--text-primary)",
                              whiteSpace: "pre-wrap",
                            }}
                          >
                            {msg.content}
                          </div>

                          {(msg.tool_activity.length > 0 || msg.evidence.length > 0) && (
                            <details
                              style={{
                                marginTop: 10,
                                paddingTop: 8,
                                borderTop: "1px solid var(--border-default)",
                                fontSize: 12,
                                color: "var(--text-muted)",
                              }}
                            >
                              <summary style={{ cursor: "pointer", color: "var(--text-secondary)" }}>
                                Verified sources ({msg.evidence.length}) &amp; tools (
                                {msg.tool_activity.length})
                              </summary>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                                {msg.tool_activity.map((t, idx) => (
                                  <Badge
                                    key={`${msg.id}-tool-${idx}`}
                                    tone={t.status === "ok" ? "info" : "warning"}
                                  >
                                    {t.tool_name} ({t.duration_ms}ms)
                                  </Badge>
                                ))}
                                {msg.evidence.map((ev, idx) => (
                                  <Badge key={`${msg.id}-ev-${idx}`} tone="neutral">
                                    {ev.label}
                                  </Badge>
                                ))}
                              </div>
                            </details>
                          )}
                        </div>
                      );
                    })}

                    {sending && (
                      <div
                        style={{
                          padding: "12px 16px",
                          borderRadius: 12,
                          backgroundColor: "var(--bg-canvas)",
                          border: "1px solid var(--border-default)",
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          fontSize: 13.5,
                          color: "var(--text-secondary)",
                        }}
                      >
                        <div className="arthiq-typing-dots" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </div>
                        <span>Querying verified ledger tools…</span>
                      </div>
                    )}
                  </div>
                )}

                {detail && detail.proposals.length > 0 && (
                  <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
                    <h4
                      style={{
                        margin: 0,
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: "var(--text-primary)",
                      }}
                    >
                      Action Proposals (Human Confirmation Required)
                    </h4>
                    {detail.proposals.map((prop) => {
                      const isPending = prop.status === "pending_confirmation";
                      const busy = decidingProposalId === prop.id;
                      return (
                        <div
                          key={prop.id}
                          style={{
                            padding: 14,
                            borderRadius: 10,
                            backgroundColor: "var(--bg-elevated)",
                            border: "1px solid var(--border-default)",
                            display: "grid",
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 13.5,
                                fontWeight: 600,
                                color: "var(--text-primary)",
                              }}
                            >
                              Proposed Action: {prop.proposal_type}
                            </span>
                            <Badge tone={proposalStatusTone(prop.status)}>{prop.status}</Badge>
                          </div>

                          <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                            {prop.rationale}
                          </p>

                          <pre
                            style={{
                              margin: 0,
                              padding: 10,
                              borderRadius: 8,
                              backgroundColor: "var(--bg-surface)",
                              border: "1px solid var(--border-default)",
                              fontSize: 12.5,
                              color: "var(--text-primary)",
                              overflowX: "auto",
                            }}
                          >
                            {JSON.stringify(prop.diff_payload, null, 2)}
                          </pre>

                          {isPending && (
                            <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                              <Button
                                size="sm"
                                variant="primary"
                                loading={busy}
                                disabled={busy}
                                onClick={() => void handleProposalDecision(prop.id, "approve")}
                              >
                                Approve &amp; Execute
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => void handleProposalDecision(prop.id, "reject")}
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleFormSubmit(e)}
                  style={{
                    display: "flex",
                    gap: 10,
                    marginTop: 16,
                    paddingTop: 14,
                    borderTop: "1px solid var(--border-default)",
                  }}
                >
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder="Ask about spending, budgets, goals, forecasts, or draft a budget…"
                    maxLength={2000}
                    aria-label="Ask ArthIQ Copilot"
                    disabled={sending}
                    style={{
                      flex: 1,
                      height: 42,
                      padding: "0 14px",
                      borderRadius: 8,
                      border: "1px solid var(--border-default)",
                      backgroundColor: "var(--bg-canvas)",
                      color: "var(--text-primary)",
                      fontSize: 14,
                    }}
                  />
                  <Button type="submit" variant="primary" loading={sending} disabled={!promptInput.trim()}>
                    Send
                  </Button>
                </form>
              </DataCard>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
