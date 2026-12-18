import React, { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import {
  ConnectivityAndSyncBanner,
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineStatusBadge,
} from "../components/States";
import type { RootStackParamList } from "../navigation/types";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { formatIndianMoney } from "../utils/money";

const TYPE_FILTERS = ["all", "expense", "income", "transfer", "refund"] as const;

export function TransactionsScreen() {
  const { palette: t } = useAndroidTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {
    isOnline,
    loading,
    syncing,
    error,
    accounts,
    transactions,
    categories,
    offlineOps,
    pendingCount,
    conflictCount,
    refreshAll,
    syncNow,
    queueDraft,
    resolveConflictKeepServer,
    resolveConflictForceMine,
    discardOperation,
  } = useLedger();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_FILTERS)[number]>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");

  const accountNameById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts],
  );
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.transaction_type !== typeFilter) return false;
      if (accountFilter !== "all" && tx.account_id !== accountFilter) return false;
      if (q) {
        const hay = `${tx.description} ${tx.merchant_name ?? ""} ${tx.notes ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accountFilter, search, transactions, typeFilter]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void refreshAll()} />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.heading, { color: t.text.primary }]}>Transactions</Text>
            <Text style={[styles.sub, { color: t.text.muted }]}>
              {filteredTx.length} ledger entry(s) · Transfers excluded from spend
            </Text>
          </View>
          <ArthIQButton
            label="+ Add entry"
            onPress={() => navigation.navigate("TransactionForm", {})}
            variant="primary"
            style={styles.smallBtn}
          />
        </View>

        <ConnectivityAndSyncBanner
          isOnline={isOnline}
          pendingCount={pendingCount}
          conflictCount={conflictCount}
          syncing={syncing}
          onSyncNow={() => void syncNow()}
        />

        {error ? <ErrorView message={error} onRetry={() => void refreshAll()} /> : null}

        {offlineOps.length > 0 ? (
          <ArthIQCard
            title="Offline Drafts & Sync Queue"
            subtitle="Preserved on device with idempotency keys & optimistic conflict checks"
          >
            <View style={styles.stack}>
              {offlineOps.map((op) => {
                const label =
                  op.opType === "create_transaction"
                    ? op.createPayload?.merchant_name ||
                      op.createPayload?.description ||
                      "Draft Entry"
                    : op.updatePayload?.description ||
                      op.serverSnapshot?.description ||
                      "Pending Edit";
                const amt =
                  op.createPayload?.amount ?? op.serverSnapshot?.amount ?? "0.00";
                const currency =
                  op.createPayload?.currency ?? op.serverSnapshot?.currency ?? "INR";

                return (
                  <View
                    key={op.localId}
                    style={[styles.queueCard, { borderColor: t.border.default, backgroundColor: t.bg.canvas }]}
                  >
                    <View style={styles.header}>
                      <View style={styles.flexOne}>
                        <Text style={[styles.rowTitle, { color: t.text.primary }]}>{label}</Text>
                        <Text style={[styles.sub, { color: t.text.muted }]}>
                          {op.opType === "create_transaction" ? "New entry" : "Edit update"} ·{" "}
                          {formatIndianMoney(amt, currency)}
                        </Text>
                      </View>
                      <OfflineStatusBadge status={op.status} />
                    </View>

                    {op.errorMessage ? (
                      <Text style={[styles.errorText, { color: t.semantic.error }]}>
                        {op.errorMessage}
                      </Text>
                    ) : null}

                    {op.status === "conflict" && op.serverSnapshot ? (
                      <View style={[styles.conflictBox, { borderColor: t.semantic.error, backgroundColor: t.semantic.errorTint }]}>
                        <Text style={[styles.sub, { color: t.text.primary }]}>
                          Server value: "{op.serverSnapshot.description}" (updated{" "}
                          {new Date(op.serverSnapshot.updated_at).toLocaleString("en-IN")})
                        </Text>
                        {op.updatePayload?.description ? (
                          <Text style={[styles.sub, { color: t.text.secondary }]}>
                            Your edit: "{op.updatePayload.description}"
                          </Text>
                        ) : null}
                        <View style={styles.actionRow}>
                          <ArthIQButton
                            label="Keep Server"
                            onPress={() => void resolveConflictKeepServer(op.localId)}
                            variant="secondary"
                            style={styles.flexBtn}
                          />
                          <ArthIQButton
                            label="Use Mine"
                            onPress={() => void resolveConflictForceMine(op.localId)}
                            variant="primary"
                            style={styles.flexBtn}
                          />
                        </View>
                      </View>
                    ) : null}

                    {(op.status === "local_draft" || op.status === "sync_failed") && (
                      <View style={styles.actionRow}>
                        <ArthIQButton
                          label={op.status === "local_draft" ? "Queue for Sync" : "Retry Sync"}
                          onPress={() => void queueDraft(op.localId)}
                          variant="secondary"
                          style={styles.flexBtn}
                        />
                        <ArthIQButton
                          label="Discard"
                          onPress={() => void discardOperation(op.localId)}
                          variant="ghost"
                          style={styles.flexBtn}
                        />
                      </View>
                    )}

                    {op.status === "synced" ? (
                      <ArthIQButton
                        label="Clear synced notice"
                        onPress={() => void discardOperation(op.localId)}
                        variant="ghost"
                        style={styles.smallBtn}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </ArthIQCard>
        ) : null}

        <ArthIQCard title="Search & Filter">
          <ArthIQInput
            label="Search merchant, narration, or notes"
            value={search}
            onChangeText={setSearch}
            placeholder="e.g. Swiggy, Metro, Salary"
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
            <View style={styles.chipRow}>
              {TYPE_FILTERS.map((kind) => {
                const active = typeFilter === kind;
                return (
                  <Pressable
                    key={kind}
                    onPress={() => setTypeFilter(kind)}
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
                      {kind.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {accounts.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => setAccountFilter("all")}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: accountFilter === "all" ? t.brand.tint : t.bg.canvas,
                      borderColor: accountFilter === "all" ? t.brand.primary : t.border.default,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: accountFilter === "all" ? t.brand.primary : t.text.secondary,
                    }}
                  >
                    All accounts
                  </Text>
                </Pressable>
                {accounts.map((a) => {
                  const active = accountFilter === a.id;
                  return (
                    <Pressable
                      key={a.id}
                      onPress={() => setAccountFilter(a.id)}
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
                          color: active ? t.brand.primary : t.text.secondary,
                        }}
                      >
                        {a.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          ) : null}
        </ArthIQCard>

        {loading && transactions.length === 0 ? (
          <LoadingView />
        ) : filteredTx.length === 0 ? (
          <EmptyView
            title="No matching transactions"
            description="Adjust your search/filters or add a new transaction (even offline as a local draft)."
            actionLabel="Add Transaction"
            onAction={() => navigation.navigate("TransactionForm", {})}
          />
        ) : (
          <ArthIQCard title="Verified Ledger">
            <View style={styles.stack}>
              {filteredTx.map((tx) => {
                const color =
                  tx.transaction_type === "transfer"
                    ? t.financial.transfer
                    : tx.direction === "credit"
                      ? t.financial.positive
                      : t.financial.negative;
                const catName = tx.category_id ? categoryNameById.get(tx.category_id) : null;
                const acctName = accountNameById.get(tx.account_id) ?? "Account";
                return (
                  <TouchableOpacity
                    key={tx.id}
                    accessibilityRole="button"
                    onPress={() =>
                      navigation.navigate("TransactionDetail", { transactionId: tx.id })
                    }
                    style={[styles.txRow, { borderTopColor: t.border.default }]}
                  >
                    <View style={styles.flexOne}>
                      <Text numberOfLines={1} style={[styles.rowTitle, { color: t.text.primary }]}>
                        {tx.merchant_name || tx.description}
                      </Text>
                      <Text numberOfLines={1} style={[styles.sub, { color: t.text.muted }]}>
                        {acctName} · {catName ?? "Uncategorized"} ·{" "}
                        {new Date(tx.transaction_date).toLocaleDateString("en-IN")}
                      </Text>
                      {tx.transaction_type === "transfer" ? (
                        <ArthIQBadge tone="info" label="Internal transfer" />
                      ) : null}
                    </View>
                    <Text style={[styles.rowAmt, { color }]}>
                      {formatIndianMoney(tx.amount, tx.currency, {
                        showSign: tx.transaction_type !== "transfer",
                      })}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ArthIQCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  heading: { fontSize: 22, fontWeight: fontWeights.bold },
  sub: { fontSize: 12 },
  smallBtn: { minHeight: 38, paddingHorizontal: 12 },
  stack: { gap: 10 },
  queueCard: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 8 },
  conflictBox: { borderWidth: 1, borderRadius: 8, padding: 10, gap: 8 },
  actionRow: { flexDirection: "row", gap: 8 },
  flexBtn: { flex: 1, minHeight: 40 },
  flexOne: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: fontWeights.medium },
  rowAmt: { fontSize: 14, fontWeight: fontWeights.semibold, fontVariant: ["tabular-nums"] },
  errorText: { fontSize: 12 },
  chipScroll: { marginVertical: 2 },
  chipRow: { flexDirection: "row", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  txRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
});
