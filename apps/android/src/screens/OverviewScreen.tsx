import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import type { BudgetOverrunItemResponse } from "@arthiq/shared-types";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard } from "../components/Primitives";
import { ConnectivityAndSyncBanner, EmptyView, ErrorView, LoadingView } from "../components/States";
import type { RootStackParamList } from "../navigation/types";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { formatIndianMoney, sumDecimalStrings } from "../utils/money";

export function OverviewScreen() {
  const { palette: t } = useAndroidTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, client, withAuthRetry } = useAuth();
  const {
    isOnline,
    loading,
    syncing,
    error,
    accounts,
    transactions,
    budgets,
    summary,
    pendingCount,
    conflictCount,
    refreshAll,
    syncNow,
  } = useLedger();

  const [overruns, setOverruns] = useState<BudgetOverrunItemResponse[]>([]);

  const loadOverruns = useCallback(async () => {
    if (!isOnline || budgets.length === 0) {
      setOverruns([]);
      return;
    }
    try {
      const res = await withAuthRetry(() => client.getBudgetOverruns());
      setOverruns(res.items);
    } catch {
      // Non-blocking intelligence overlay
    }
  }, [budgets.length, client, isOnline, withAuthRetry]);

  useEffect(() => {
    void loadOverruns();
  }, [loadOverruns]);

  const trackedBalance = sumDecimalStrings(accounts.map((a) => a.balances.ledger_balance));
  const recentTx = transactions.slice(0, 5);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => {
              void refreshAll();
              void loadOverruns();
            }}
          />
        }
      >
        <View style={styles.topHeader}>
          <View>
            <Text style={[styles.brand, { color: t.text.primary }]}>Financial Overview</Text>
            <Text style={[styles.caption, { color: t.text.muted }]}>
              {user?.full_name || user?.email} · {summary?.currency ?? "INR"} Ledger
            </Text>
          </View>
          <ArthIQButton
            label="+ Log"
            onPress={() => navigation.navigate("TransactionForm", {})}
            variant="primary"
            style={styles.quickBtn}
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

        {loading && accounts.length === 0 ? (
          <LoadingView />
        ) : accounts.length === 0 ? (
          <EmptyView
            title="Welcome to ArthIQ — Add your first account"
            description="Create a savings, bank, cash, or credit card account to begin tracking balances, importing statements, and unlocking ML insights."
            actionLabel="Go to Accounts"
            onAction={() => navigation.navigate("MainTabs", { screen: "Accounts" })}
          />
        ) : (
          <>
            <ArthIQCard
              title="Tracked Ledger Balance"
              subtitle={`Across ${accounts.length} active account(s) · Transfers excluded from spend`}
            >
              <Text style={[styles.heroAmount, { color: t.text.primary }]}>
                {formatIndianMoney(trackedBalance, summary?.currency ?? "INR")}
              </Text>
              <View style={styles.kpiGrid}>
                <View style={styles.kpiCell}>
                  <Text style={[styles.kpiLabel, { color: t.text.muted }]}>Income</Text>
                  <Text style={[styles.kpiValue, { color: t.financial.positive }]}>
                    {formatIndianMoney(summary?.gross_income ?? "0", summary?.currency ?? "INR", {
                      showDecimals: false,
                      showSign: true,
                    })}
                  </Text>
                </View>
                <View style={styles.kpiCell}>
                  <Text style={[styles.kpiLabel, { color: t.text.muted }]}>Net Expense</Text>
                  <Text style={[styles.kpiValue, { color: t.financial.negative }]}>
                    {formatIndianMoney(summary?.net_expense ?? "0", summary?.currency ?? "INR", {
                      showDecimals: false,
                    })}
                  </Text>
                </View>
                <View style={styles.kpiCell}>
                  <Text style={[styles.kpiLabel, { color: t.text.muted }]}>Net Cash Flow</Text>
                  <Text style={[styles.kpiValue, { color: t.text.primary }]}>
                    {formatIndianMoney(summary?.net_cash_flow ?? "0", summary?.currency ?? "INR", {
                      showDecimals: false,
                    })}
                  </Text>
                </View>
              </View>
              <ArthIQBadge
                tone="info"
                label={`Transfers excluded: ${formatIndianMoney(
                  summary?.internal_transfer_volume ?? "0",
                  summary?.currency ?? "INR",
                  { showDecimals: false },
                )}`}
              />
            </ArthIQCard>

            <ArthIQCard
              title="AI Financial Copilot"
              subtitle="Grounded ledger Q&A, forecast insights & confirmed proposals"
              rightAction={
                <ArthIQButton
                  label="Ask Copilot"
                  onPress={() => navigation.navigate("Copilot")}
                  variant="secondary"
                  style={styles.smallBtn}
                />
              }
            >
              <Text style={[styles.bodyText, { color: t.text.secondary }]}>
                Query verified spending trends, recurring bills, and draft monthly budgets requiring
                your explicit confirmation.
              </Text>
            </ArthIQCard>

            <ArthIQCard
              title="Budgets & Overrun Intelligence"
              subtitle={
                budgets.length > 0
                  ? `${budgets.length} active cycle budget(s)`
                  : "No active budgets yet"
              }
              rightAction={
                <ArthIQButton
                  label="Open Intelligence"
                  onPress={() => navigation.navigate("BudgetsAndInsights")}
                  variant="secondary"
                  style={styles.smallBtn}
                />
              }
            >
              {budgets.length === 0 ? (
                <Text style={[styles.bodyText, { color: t.text.secondary }]}>
                  Create category caps in Budgets & Intelligence to monitor spending pace and
                  predicted overrun probability.
                </Text>
              ) : (
                <View style={styles.listStack}>
                  {budgets.slice(0, 3).map((b) => {
                    const overrun = overruns.find((o) => o.budget_id === b.id);
                    const tone = b.is_exceeded
                      ? "error"
                      : b.is_alert_triggered
                        ? "warning"
                        : "success";
                    return (
                      <View
                        key={b.id}
                        style={[styles.rowBetween, { borderTopColor: t.border.default }]}
                      >
                        <View style={styles.flexOne}>
                          <Text style={[styles.rowTitle, { color: t.text.primary }]}>{b.name}</Text>
                          <Text style={[styles.caption, { color: t.text.muted }]}>
                            Spent {formatIndianMoney(b.spent_amount, b.currency, { showDecimals: false })} of{" "}
                            {formatIndianMoney(b.limit_amount, b.currency, { showDecimals: false })} ({b.utilization_pct}%)
                          </Text>
                          {overrun ? (
                            <Text style={[styles.caption, { color: t.text.secondary }]}>
                              Projected total:{" "}
                              {formatIndianMoney(overrun.projected_total_spend, overrun.currency, {
                                showDecimals: false,
                              })}{" "}
                              ({Math.round(overrun.overrun_probability * 100)}% risk)
                            </Text>
                          ) : null}
                        </View>
                        <ArthIQBadge
                          tone={tone}
                          label={b.is_exceeded ? "Exceeded" : b.is_alert_triggered ? "Alert" : "On Track"}
                        />
                      </View>
                    );
                  })}
                </View>
              )}
            </ArthIQCard>

            <ArthIQCard
              title="Recent Transactions"
              subtitle="Verified entries sorted chronologically"
              rightAction={
                <ArthIQButton
                  label="View All"
                  onPress={() => navigation.navigate("MainTabs", { screen: "Transactions" })}
                  variant="ghost"
                  style={styles.smallBtn}
                />
              }
            >
              {recentTx.length === 0 ? (
                <Text style={[styles.bodyText, { color: t.text.secondary }]}>
                  No transactions recorded yet. Tap + Log to record income, expenses, or transfers.
                </Text>
              ) : (
                <View style={styles.listStack}>
                  {recentTx.map((tx) => {
                    const color =
                      tx.transaction_type === "transfer"
                        ? t.financial.transfer
                        : tx.direction === "credit"
                          ? t.financial.positive
                          : t.financial.negative;
                    return (
                      <TouchableOpacity
                        key={tx.id}
                        accessibilityRole="button"
                        onPress={() =>
                          navigation.navigate("TransactionDetail", { transactionId: tx.id })
                        }
                        style={[styles.rowBetween, { borderTopColor: t.border.default }]}
                      >
                        <View style={styles.flexOne}>
                          <Text
                            numberOfLines={1}
                            style={[styles.rowTitle, { color: t.text.primary }]}
                          >
                            {tx.merchant_name || tx.description}
                          </Text>
                          <Text style={[styles.caption, { color: t.text.muted }]}>
                            {tx.transaction_type.toUpperCase()} ·{" "}
                            {new Date(tx.transaction_date).toLocaleDateString("en-IN")}
                          </Text>
                        </View>
                        <Text style={[styles.rowAmount, { color }]}>
                          {formatIndianMoney(tx.amount, tx.currency, {
                            showSign: tx.transaction_type !== "transfer",
                          })}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </ArthIQCard>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: androidMetrics.screenPadding,
    gap: 14,
  },
  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  brand: { fontSize: 22, fontWeight: fontWeights.bold },
  caption: { fontSize: 12 },
  quickBtn: { minHeight: 40, paddingHorizontal: 14 },
  smallBtn: { minHeight: 36, paddingHorizontal: 10 },
  heroAmount: {
    fontSize: 28,
    fontWeight: fontWeights.bold,
    fontVariant: ["tabular-nums"],
  },
  kpiGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  kpiCell: { flex: 1, gap: 2 },
  kpiLabel: { fontSize: 11 },
  kpiValue: {
    fontSize: 15,
    fontWeight: fontWeights.semibold,
    fontVariant: ["tabular-nums"],
  },
  bodyText: { fontSize: 14, lineHeight: 20 },
  listStack: { gap: 10 },
  rowBetween: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  flexOne: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: fontWeights.medium },
  rowAmount: {
    fontSize: 14,
    fontWeight: fontWeights.semibold,
    fontVariant: ["tabular-nums"],
  },
});
