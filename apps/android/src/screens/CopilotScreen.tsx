import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArthIQApiError } from "@arthiq/api-client";
import { fontWeights } from "@arthiq/design-tokens";
import type {
  AIConversationDetailResponse,
  AIConversationSummaryResponse,
  AIProposalResponse,
} from "@arthiq/shared-types";
import { ArthIQBadge, ArthIQButton, ArthIQCard } from "../components/Primitives";
import { EmptyView, ErrorView, LoadingView } from "../components/States";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";

const SUGGESTED_QUESTIONS = [
  "Where did most of my money go this month?",
  "Am I likely to exceed my monthly budget?",
  "What recurring payments do I have?",
  "Propose a monthly Food budget of ₹8,000",
];

function proposalTone(status: AIProposalResponse["status"]): "warning" | "success" | "neutral" | "error" {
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

export function CopilotScreen() {
  const { client, withAuthRetry } = useAuth();
  const { isOnline, refreshAll } = useLedger();
  const { palette: t } = useAndroidTheme();

  const [conversations, setConversations] = useState<AIConversationSummaryResponse[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AIConversationDetailResponse | null>(null);
  const [promptInput, setPromptInput] = useState("");
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [decidingProposalId, setDecidingProposalId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [copilotDisabled, setCopilotDisabled] = useState(false);

  const loadConversations = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await withAuthRetry(() => client.listAIConversations());
      setConversations(list.items);
      const nextId = list.items[0]?.id ?? null;
      setSelectedId(nextId);
      if (nextId) {
        const thread = await withAuthRetry(() => client.getAIConversation(nextId));
        setDetail(thread);
      } else {
        setDetail(null);
      }
    } catch (err) {
      if (err instanceof ArthIQApiError && err.code === "AI_COPILOT_DISABLED") {
        setCopilotDisabled(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to load Copilot conversations.");
      }
    } finally {
      setLoading(false);
    }
  }, [client, isOnline, withAuthRetry]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const selectConversation = async (conversationId: string) => {
    if (!isOnline) return;
    setSelectedId(conversationId);
    setErrorMsg(null);
    try {
      const thread = await withAuthRetry(() => client.getAIConversation(conversationId));
      setDetail(thread);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load thread.");
    }
  };

  const handleNewConversation = async () => {
    if (!isOnline) return null;
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      const created = await withAuthRetry(() => client.createAIConversation("Mobile Copilot"));
      setConversations((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setDetail({ conversation: created, messages: [], proposals: [] });
      return created.id;
    } catch (err) {
      if (err instanceof ArthIQApiError && err.code === "AI_COPILOT_DISABLED") {
        setCopilotDisabled(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Unable to start conversation.");
      }
      return null;
    }
  };

  const handleSend = async (rawQuestion?: string) => {
    if (!isOnline) {
      setErrorMsg("Live AI analysis requires an active internet connection.");
      return;
    }
    const text = (rawQuestion ?? promptInput).trim();
    if (!text || sending) return;

    setSending(true);
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      let targetId = selectedId;
      if (!targetId) {
        targetId = await handleNewConversation();
        if (!targetId) {
          setSending(false);
          return;
        }
      }

      const finalId = targetId;
      const res = await withAuthRetry(() => client.sendAICopilotMessage(finalId, text));
      if (!rawQuestion) setPromptInput("");
      setProviderLabel(`${res.provider_name} · ${res.model_name}`);
      if (res.is_blocked) {
        setStatusBanner(
          `Blocked by safety guardrail (${res.block_reason_code ?? "POLICY_GUARD"}).`,
        );
      }
      const updated = await withAuthRetry(() => client.getAIConversation(finalId));
      setDetail(updated);
    } catch (err) {
      if (err instanceof ArthIQApiError && err.code === "AI_COPILOT_DISABLED") {
        setCopilotDisabled(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Copilot request failed.");
      }
    } finally {
      setSending(false);
    }
  };

  const handleProposalDecision = async (proposalId: string, action: "approve" | "reject") => {
    if (!isOnline) {
      setErrorMsg("Connectivity is required to confirm or reject AI proposals.");
      return;
    }
    setDecidingProposalId(proposalId);
    setErrorMsg(null);
    try {
      const result = await withAuthRetry(() =>
        action === "approve"
          ? client.approveAIProposal(proposalId)
          : client.rejectAIProposal(proposalId),
      );
      setStatusBanner(result.message);
      if (selectedId) {
        const updated = await withAuthRetry(() => client.getAIConversation(selectedId));
        setDetail(updated);
      }
      if (action === "approve") {
        await refreshAll();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Proposal decision failed.");
    } finally {
      setDecidingProposalId(null);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.root}>
        {!isOnline ? (
          <ArthIQCard
            title="Offline Mode Active"
            subtitle="Live AI Financial Copilot requires connectivity"
          >
            <Text style={[styles.bodyText, { color: t.text.secondary }]}>
              Live ledger intelligence and AI proposal execution cannot run offline. Offline
              transaction drafts continue saving safely on the Transactions tab.
            </Text>
          </ArthIQCard>
        ) : null}

        {copilotDisabled ? (
          <ArthIQCard title="AI Copilot Disabled" subtitle="Privacy preference enforcement">
            <Text style={[styles.bodyText, { color: t.text.secondary }]}>
              Your account currently has AI Copilot consent turned off in privacy settings.
            </Text>
          </ArthIQCard>
        ) : null}

        {errorMsg ? <ErrorView message={errorMsg} onRetry={() => void loadConversations()} /> : null}
        {statusBanner ? (
          <ArthIQCard title="Copilot Notice">
            <Text style={[styles.bodyText, { color: t.text.primary }]}>{statusBanner}</Text>
          </ArthIQCard>
        ) : null}

        {loading ? (
          <LoadingView />
        ) : (
          <>
            <ArthIQCard
              title="Conversations"
              subtitle={providerLabel ?? "Grounded in verified backend & ML tools"}
              rightAction={
                <ArthIQButton
                  label="+ New"
                  variant="secondary"
                  disabled={!isOnline}
                  onPress={() => void handleNewConversation()}
                />
              }
            >
              {conversations.length > 0 ? (
                <View style={styles.chipRow}>
                  {conversations.slice(0, 5).map((conv) => {
                    const active = conv.id === selectedId;
                    return (
                      <Pressable
                        key={conv.id}
                        onPress={() => void selectConversation(conv.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? t.brand.tint : t.bg.canvas,
                            borderColor: active ? t.brand.primary : t.border.default,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: fontWeights.semibold,
                            color: active ? t.brand.primary : t.text.secondary,
                          }}
                        >
                          {conv.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={[styles.caption, { color: t.text.muted }]}>
                  Tap a suggested prompt below to begin.
                </Text>
              )}
            </ArthIQCard>

            <ArthIQCard title="Suggested Questions">
              <View style={styles.stack}>
                {SUGGESTED_QUESTIONS.map((q) => (
                  <Pressable
                    key={q}
                    disabled={!isOnline || sending}
                    onPress={() => void handleSend(q)}
                    style={[
                      styles.suggestionItem,
                      {
                        backgroundColor: t.bg.canvas,
                        borderColor: t.border.default,
                        opacity: !isOnline ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13, color: t.text.primary }}>{q}</Text>
                  </Pressable>
                ))}
              </View>
            </ArthIQCard>

            <ArthIQCard
              title={detail?.conversation.title ?? "Copilot Thread"}
              subtitle="Verified numbers only · Explicit approval for write proposals"
            >
              {!detail || detail.messages.length === 0 ? (
                <EmptyView
                  title="No messages in this thread yet"
                  description="Ask about spending, budgets, recurring payments, anomalies, or draft a budget proposal."
                />
              ) : (
                <View style={styles.stack}>
                  {detail.messages.map((msg) => (
                    <View
                      key={msg.id}
                      style={[
                        styles.msgBox,
                        {
                          backgroundColor: msg.role === "user" ? t.bg.canvas : t.bg.elevated,
                          borderColor: t.border.default,
                        },
                      ]}
                    >
                      <ArthIQBadge
                        tone={msg.role === "user" ? "neutral" : "info"}
                        label={msg.role === "user" ? "You" : "ArthIQ Copilot"}
                      />
                      <Text style={[styles.bodyText, { color: t.text.primary, marginTop: 6 }]}>
                        {msg.content.split(/(\*\*[^*\n]+?\*\*)/g).map((segment, segIdx) =>
                          segment.startsWith("**") && segment.endsWith("**") ? (
                            <Text key={segIdx} style={{ fontWeight: fontWeights.bold }}>
                              {segment.slice(2, -2)}
                            </Text>
                          ) : (
                            segment
                          ),
                        )}
                      </Text>
                      {msg.tool_activity.length > 0 ? (
                        <View style={[styles.chipRow, { marginTop: 8 }]}>
                          {msg.tool_activity.map((tool, i) => (
                            <ArthIQBadge
                              key={`${msg.id}-t-${i}`}
                              tone={tool.status === "ok" ? "info" : "warning"}
                              label={`${tool.tool_name} (${tool.duration_ms}ms)`}
                            />
                          ))}
                        </View>
                      ) : null}
                      {msg.evidence.length > 0 ? (
                        <View style={[styles.chipRow, { marginTop: 6 }]}>
                          {msg.evidence.map((ev, i) => (
                            <ArthIQBadge key={`${msg.id}-e-${i}`} tone="neutral" label={ev.label} />
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}

              {detail && detail.proposals.length > 0 ? (
                <View style={[styles.stack, { marginTop: 12 }]}>
                  <Text style={[styles.sectionTitle, { color: t.text.primary }]}>
                    Proposed Actions (Confirmation Required)
                  </Text>
                  {detail.proposals.map((prop) => {
                    const busy = decidingProposalId === prop.id;
                    return (
                      <View
                        key={prop.id}
                        style={[
                          styles.msgBox,
                          { backgroundColor: t.bg.canvas, borderColor: t.border.default },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <Text style={[styles.sectionTitle, { color: t.text.primary }]}>
                            {prop.proposal_type}
                          </Text>
                          <ArthIQBadge tone={proposalTone(prop.status)} label={prop.status} />
                        </View>
                        <Text style={[styles.caption, { color: t.text.secondary, marginTop: 4 }]}>
                          {prop.rationale}
                        </Text>
                        <Text style={[styles.monoText, { color: t.text.primary, marginTop: 6 }]}>
                          {JSON.stringify(prop.diff_payload)}
                        </Text>
                        {prop.status === "pending_confirmation" ? (
                          <View style={[styles.chipRow, { marginTop: 8 }]}>
                            <ArthIQButton
                              label="Confirm & Execute"
                              variant="primary"
                              disabled={!isOnline || busy}
                              loading={busy}
                              onPress={() => void handleProposalDecision(prop.id, "approve")}
                            />
                            <ArthIQButton
                              label="Reject"
                              variant="secondary"
                              disabled={!isOnline || busy}
                              onPress={() => void handleProposalDecision(prop.id, "reject")}
                            />
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <View style={[styles.composer, { borderTopColor: t.border.default }]}>
                <TextInput
                  value={promptInput}
                  onChangeText={setPromptInput}
                  placeholder="Ask ArthIQ Copilot…"
                  placeholderTextColor={t.text.muted}
                  editable={isOnline && !sending && !copilotDisabled}
                  maxLength={2000}
                  style={[
                    styles.input,
                    {
                      backgroundColor: t.bg.canvas,
                      borderColor: t.border.default,
                      color: t.text.primary,
                    },
                  ]}
                />
                <ArthIQButton
                  label="Send"
                  variant="primary"
                  loading={sending}
                  disabled={!isOnline || !promptInput.trim() || copilotDisabled}
                  onPress={() => void handleSend()}
                />
              </View>
            </ArthIQCard>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  root: {
    padding: androidMetrics.screenPadding,
    gap: 12,
    paddingBottom: 32,
  },
  stack: {
    gap: 8,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  suggestionItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  msgBox: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: fontWeights.semibold,
  },
  bodyText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  caption: {
    fontSize: 12,
    lineHeight: 17,
  },
  monoText: {
    fontSize: 12,
    fontFamily: "monospace",
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
});
