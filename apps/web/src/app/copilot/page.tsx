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
import { ArthAIEmblem } from "@/components/ui/ArthAIEmblem";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

const DEFAULT_SUGGESTED_QUESTIONS = [
  "Where did my money go this month?",
  "What expenses can I reduce?",
  "Am I spending more than usual?",
  "Predict my upcoming expenses",
  "How much can I safely save?",
  "Explain my financial health",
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

        const tailored = ["Where did my money go this month?", "What expenses can I reduce?"];
        if (budRes.items.length > 0) {
          tailored.push(`Am I likely to exceed my ${budRes.items[0]!.name} budget?`);
        } else {
          tailored.push("Propose a monthly Dining budget of ₹8,000");
        }
        if (goalRes.items.length > 0) {
          tailored.push("How much can I safely save toward my goals?");
        } else {
          tailored.push("How much can I safely save?");
        }
        tailored.push(
          "Am I spending more than usual?",
          "Predict my upcoming expenses",
          "Explain my financial health",
        );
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
      pageTitle="AI Financial Copilot"
      pageSubtitle="Explainable ledger Q&A, spending diagnostics & confirmation-gated budget drafts"
      headerActions={
        lastProviderLabel ? <Badge tone="brand">{lastProviderLabel}</Badge> : <Badge tone="brand">Verified Intelligence</Badge>
      }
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
        <div style={{ display: "grid", gap: 18 }}>
          {errorMsg && <ErrorState message={errorMsg} />}
          {statusNotice && (
            <NoticeBanner
              tone={statusNotice.tone}
              title={statusNotice.title}
              {...(statusNotice.description ? { description: statusNotice.description } : {})}
            />
          )}

          {/* Lotus AI Companion Strip */}
          <DataCard padding="md">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 16,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 16, flex: "1 1 320px" }}>
                <ArthAIEmblem state={sending ? "thinking" : "idle"} size="md" />
                <div style={{ display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 className="font-display" style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                      ArthIQ Financial Intelligence
                    </h2>
                    <Badge tone="success">Deterministic Ledger Grounded</Badge>
                  </div>
                  <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
                    Every balance, forecast, and category total is computed by backend tools—never
                    invented. Drafted changes wait for your explicit approval.
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleCreateConversation("New Intelligence Session")}
              >
                + New Chat
              </Button>
            </div>
          </DataCard>

          <div className="arthiq-grid-12">
            <div className="arthiq-col-4" style={{ display: "grid", gap: 16, alignContent: "start" }}>
              <DataCard
                title="Conversations"
                subtitle={`${conversations.length} saved thread(s)`}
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
                    Click any starter question below to begin your session.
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
                            padding: "10px 12px",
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
                            <div style={{ fontSize: 14, fontWeight: 600 }}>{conv.title}</div>
                            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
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

              <DataCard title="Suggested Prompts" subtitle="Ask using your verified ledger data">
                <div style={{ display: "grid", gap: 8 }}>
                  {dynamicQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendQuestion(q)}
                      className="arthiq-nav-link"
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 10,
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-default)",
                        color: "var(--text-primary)",
                        fontSize: 13.5,
                        fontWeight: 500,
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
                subtitle="Authorised backend tools · Numeric Decimal sources · Explicit write confirmation"
              >
                {loadingThread ? (
                  <LoadingState rows={4} />
                ) : !detail || detail.messages.length === 0 ? (
                  <div
                    style={{
                      padding: "28px 18px",
                      borderRadius: 14,
                      backgroundColor: "var(--bg-elevated)",
                      border: "1px dashed var(--border-strong)",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      textAlign: "center",
                      gap: 12,
                    }}
                  >
                    <ArthAIEmblem state="happy" size="lg" />
                    <h3 className="font-display" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
                      Calm, data-backed answers for every money question.
                    </h3>
                    <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)", maxWidth: 460 }}>
                      Ask where your money went this month, inspect unusual spending, check budget
                      headroom, review savings goals, or draft a budget for explicit confirmation.
                    </p>
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 14, maxHeight: 560, overflowY: "auto", paddingRight: 4 }}>
                    {detail.messages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <div
                          key={msg.id}
                          className="arthiq-fade-in"
                          style={{
                            display: "flex",
                            justifyContent: isUser ? "flex-end" : "flex-start",
                          }}
                        >
                          <div
                            style={{
                              width: "100%",
                              maxWidth: isUser ? "84%" : "96%",
                              padding: "14px 16px",
                              borderRadius: 14,
                              backgroundColor: isUser ? "var(--brand-tint)" : "var(--bg-elevated)",
                              border: isUser
                                ? "1px solid var(--brand-primary)"
                                : "1px solid var(--border-default)",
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
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                {!isUser && <ArthAIEmblem state="analyzing" size="sm" />}
                                <Badge tone={isUser ? "brand" : "info"}>
                                  {isUser ? "You" : "ArthIQ Copilot"}
                                </Badge>
                              </div>
                              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                {new Date(msg.created_at).toLocaleTimeString("en-IN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>

                            {isUser ? (
                              <div
                                style={{
                                  fontSize: 15,
                                  lineHeight: 1.62,
                                  color: "var(--text-primary)",
                                  whiteSpace: "pre-wrap",
                                }}
                              >
                                {msg.content}
                              </div>
                            ) : (
                              <SafeMarkdown content={msg.content} />
                            )}

                            {(msg.tool_activity.length > 0 || msg.evidence.length > 0) && (
                              <details
                                style={{
                                  marginTop: 10,
                                  paddingTop: 8,
                                  borderTop: "1px solid var(--border-default)",
                                  fontSize: 12.5,
                                  color: "var(--text-muted)",
                                }}
                              >
                                <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--text-secondary)" }}>
                                  Verified evidence ({msg.evidence.length}) &amp; tools (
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
                        </div>
                      );
                    })}

                    {sending && (
                      <div
                        style={{
                          padding: "12px 16px",
                          borderRadius: 14,
                          backgroundColor: "var(--bg-elevated)",
                          border: "1px solid var(--border-default)",
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          fontSize: 14,
                          color: "var(--text-secondary)",
                        }}
                      >
                        <ArthAIEmblem state="thinking" size="sm" />
                        <div className="arthiq-typing-dots" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </div>
                        <span>Analyzing verified ledger &amp; ML signals…</span>
                      </div>
                    )}
                  </div>
                )}

                {detail && detail.proposals.length > 0 && (
                  <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
                    <h4
                      className="font-display"
                      style={{
                        margin: 0,
                        fontSize: 15,
                        fontWeight: 700,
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
                            borderRadius: 12,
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
                                fontSize: 14.5,
                                fontWeight: 700,
                                color: "var(--text-primary)",
                              }}
                            >
                              Proposed Action: {prop.proposal_type}
                            </span>
                            <Badge tone={proposalStatusTone(prop.status)}>{prop.status}</Badge>
                          </div>

                          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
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
                      height: 44,
                      padding: "0 14px",
                      borderRadius: 10,
                      border: "1px solid var(--border-strong)",
                      backgroundColor: "var(--bg-canvas)",
                      color: "var(--text-primary)",
                      fontSize: 14.5,
                    }}
                  />
                  <Button type="submit" variant="primary" size="md" loading={sending} disabled={!promptInput.trim()}>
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
