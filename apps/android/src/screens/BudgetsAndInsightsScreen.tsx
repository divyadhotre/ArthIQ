import React, { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type {
  AnomalyListResponse,
  BudgetOverrunResponse,
  ExpenseForecastResponse,
  RecurringListResponse,
  SpendingBehaviourResponse,
} from "@arthiq/shared-types";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { ErrorView, LoadingView } from "../components/States";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { formatIndianMoney, getErrorMessage, isValidDecimalInput } from "../utils/money";

export function BudgetsAndInsightsScreen() {
  const { palette: t } = useAndroidTheme();
  const { client, withAuthRetry } = useAuth();
  const { isOnline, budgets, categories, refreshAll } = useLedger();

  const [newName, setNewName] = useState("");
  const [newLimit, setNewLimit] = useState("");
  const [selectedCatId, setSelectedCatId] = useState("");
  const [creating, setCreating] = useState(false);

  const [loadingML, setLoadingML] = useState(false);
  const [overruns, setOverruns] = useState<BudgetOverrunResponse | null>(null);
  const [forecast, setForecast] = useState<ExpenseForecastResponse | null>(null);
  const [recurring, setRecurring] = useState<RecurringListResponse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyListResponse | null>(null);
  const [insights, setInsights] = useState<SpendingBehaviourResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadIntelligence = useCallback(async () => {
    if (!isOnline) return;
    setLoadingML(true);
    setErrorMsg(null);
    try {
      const [ov, fc, rec, anom, ins] = await withAuthRetry(() =>
        Promise.all([
          client.getBudgetOverruns(),
          client.getExpenseForecast("INR", 30),
          client.listRecurring("INR"),
          client.listAnomalies("INR", 90),
          client.getSpendingInsights("INR"),
        ]),
      );
      setOverruns(ov);
      setForecast(fc);
      setRecurring(rec);
      setAnomalies(anom);
      setInsights(ins);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoadingML(false);
    }
  }, [client, isOnline, withAuthRetry]);

  useEffect(() => {
    void loadIntelligence();
  }, [loadIntelligence]);

  const handleCreateBudget = async () => {
    if (!newName.trim() || !isValidDecimalInput(newLimit)) {
      setErrorMsg("Enter a valid budget name and positive INR limit.");
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    try {
      await withAuthRetry(() =>
        client.createBudget({
          name: newName.trim(),
          limit_amount: newLimit.trim(),
          currency: "INR",
          period_type: "monthly",
          alert_threshold_pct: 80,
          category_ids: selectedCatId ? [selectedCatId] : [],
        }),
      );
      setNewName("");
      setNewLimit("");
      setSelectedCatId("");
      await refreshAll();
      await loadIntelligence();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loadingML} onRefresh={() => void loadIntelligence()} />
        }
      >
        {!isOnline ? (
          <ArthIQBadge tone="warning" label="Offline: ML forecasts & budget creation require connectivity" />
        ) : null}
        {errorMsg ? <ErrorView message={errorMsg} onRetry={() => void loadIntelligence()} /> : null}

        <ArthIQCard title="Create Category Budget" subtitle="Active-cycle spend excludes internal transfers">
          <ArthIQInput
            label="Budget Name"
            value={newName}
            onChangeText={setNewName}
            placeholder="Dining & Delivery Cap"
          />
          <ArthIQInput
            label="Monthly Limit (INR)"
            value={newLimit}
            onChangeText={setNewLimit}
            keyboardType="decimal-pad"
            placeholder="6000.00"
          />
          <View style={styles.chipWrap}>
            <Pressable
              onPress={() => setSelectedCatId("")}
              style={[
                styles.chip,
                {
                  backgroundColor: selectedCatId === "" ? t.brand.tint : t.bg.canvas,
                  borderColor: selectedCatId === "" ? t.brand.primary : t.border.default,
                },
              ]}
            >
              <Text style={{ fontSize: 12, color: t.text.secondary }}>All Expenses</Text>
            </Pressable>
            {categories
              .filter((c) => c.kind === "expense")
              .slice(0, 8)
              .map((cat) => {
                const active = selectedCatId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setSelectedCatId(cat.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? t.brand.tint : t.bg.canvas,
                        borderColor: active ? t.brand.primary : t.border.default,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, color: active ? t.brand.primary : t.text.secondary }}>
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
          </View>
          <ArthIQButton
            label="Create Budget"
            disabled={!isOnline}
            loading={creating}
            onPress={() => void handleCreateBudget()}
            variant="primary"
          />
        </ArthIQCard>

        {overruns && overruns.items.length > 0 ? (
          <ArthIQCard
            title="Budget Overrun Prediction"
            subtitle="Strictly separates actual cycle spending from predicted remaining spend"
          >
            <View style={styles.stack}>
              {overruns.items.map((item) => (
                <View
                  key={item.budget_id}
                  style={[styles.subCard, { borderColor: t.border.default, backgroundColor: t.bg.canvas }]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[styles.rowTitle, { color: t.text.primary }]}>{item.budget_name}</Text>
                    <ArthIQBadge
                      tone={
                        item.risk_level === "exceeded" || item.risk_level === "high_risk"
                          ? "error"
                          : item.risk_level === "watch"
                            ? "warning"
                            : "success"
                      }
                      label={`${item.risk_level} (${Math.round(item.overrun_probability * 100)}%)`}
                    />
                  </View>
                  <Text style={[styles.meta, { color: t.text.secondary }]}>
                    Actual spent: {formatIndianMoney(item.actual_spent_to_date, item.currency)} · Limit:{" "}
                    {formatIndianMoney(item.limit_amount, item.currency)}
                  </Text>
                  <Text style={[styles.meta, { color: t.text.muted }]}>{item.explanation}</Text>
                </View>
              ))}
            </View>
          </ArthIQCard>
        ) : budgets.length === 0 ? (
          <ArthIQBadge tone="neutral" label="Create a budget above to inspect overrun probability." />
        ) : null}

        {loadingML && !forecast ? (
          <LoadingView label="Running ML intelligence modules…" />
        ) : null}

        {forecast ? (
          <ArthIQCard
            title="30-Day Expense Forecast"
            subtitle={`Sufficiency: ${forecast.data_sufficiency} · ${forecast.active_expense_days} active days`}
          >
            {forecast.warning ? <ArthIQBadge tone="warning" label={forecast.warning} /> : null}
            <Text style={[styles.heroAmt, { color: t.text.primary }]}>
              {formatIndianMoney(forecast.predicted_total_p50, forecast.currency)} (median p50)
            </Text>
            <Text style={[styles.meta, { color: t.text.secondary }]}>
              Uncertainty band: {formatIndianMoney(forecast.predicted_total_p10, forecast.currency)} (p10) –{" "}
              {formatIndianMoney(forecast.predicted_total_p90, forecast.currency)} (p90)
            </Text>
            <Text style={[styles.meta, { color: t.text.muted }]}>{forecast.explanation}</Text>
          </ArthIQCard>
        ) : null}

        {recurring ? (
          <ArthIQCard
            title="Recurring Commitments"
            subtitle={`${recurring.total} multi-cycle pattern(s) detected`}
          >
            {recurring.items.length === 0 ? (
              <Text style={[styles.meta, { color: t.text.muted }]}>
                Requires at least 2 repeated cycles; single charges are never classified as subscriptions.
              </Text>
            ) : (
              <View style={styles.stack}>
                {recurring.items.map((pat) => (
                  <View
                    key={pat.id}
                    style={[styles.subCard, { borderColor: t.border.default, backgroundColor: t.bg.canvas }]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.rowTitle, { color: t.text.primary }]}>{pat.label}</Text>
                      <ArthIQBadge
                        tone={pat.status === "confirmed" ? "success" : "info"}
                        label={`${pat.cadence} · ${Math.round(pat.confidence * 100)}%`}
                      />
                    </View>
                    <Text style={[styles.meta, { color: t.text.secondary }]}>
                      {formatIndianMoney(pat.expected_amount, pat.currency)} · Next expected:{" "}
                      {pat.next_expected_date ?? "TBD"}
                    </Text>
                    <View style={styles.btnRow}>
                      <ArthIQButton
                        label="Confirm"
                        onPress={() =>
                          void client
                            .confirmRecurring(pat.id, "confirmed")
                            .then(() => loadIntelligence())
                        }
                        variant="secondary"
                        style={styles.flexOne}
                      />
                      <ArthIQButton
                        label="Dismiss"
                        onPress={() =>
                          void client
                            .confirmRecurring(pat.id, "dismissed")
                            .then(() => loadIntelligence())
                        }
                        variant="ghost"
                        style={styles.flexOne}
                      />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </ArthIQCard>
        ) : null}

        {anomalies ? (
          <ArthIQCard
            title="Unusual Spending Activity"
            subtitle={anomalies.message}
          >
            {anomalies.items.length === 0 ? (
              <Text style={[styles.meta, { color: t.text.muted }]}>
                No unusual spending deviations flagged in your recent window.
              </Text>
            ) : (
              <View style={styles.stack}>
                {anomalies.items.map((anom) => (
                  <View
                    key={anom.id}
                    style={[styles.subCard, { borderColor: t.border.default, backgroundColor: t.bg.canvas }]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.rowTitle, { color: t.text.primary }]}>
                        {anom.merchant_name || anom.description}
                      </Text>
                      <ArthIQBadge
                        tone={anom.severity === "high" ? "error" : "warning"}
                        label={`${anom.severity} (${anom.resolution_status})`}
                      />
                    </View>
                    <Text style={[styles.meta, { color: t.text.secondary }]}>
                      {formatIndianMoney(anom.amount, anom.currency)} · {anom.explanation}
                    </Text>
                    <View style={styles.btnRow}>
                      <ArthIQButton
                        label="Expected"
                        onPress={() =>
                          void client
                            .resolveAnomaly(anom.id, "dismissed")
                            .then(() => loadIntelligence())
                        }
                        variant="secondary"
                        style={styles.flexOne}
                      />
                      <ArthIQButton
                        label="Confirm Unusual"
                        onPress={() =>
                          void client
                            .resolveAnomaly(anom.id, "confirmed_unusual")
                            .then(() => loadIntelligence())
                        }
                        variant="ghost"
                        style={styles.flexOne}
                      />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </ArthIQCard>
        ) : null}

        {insights ? (
          <ArthIQCard
            title="Spending Behaviour Intelligence"
            subtitle={`30d expenses: ${formatIndianMoney(insights.current_30d_expense, insights.currency)} vs prior ${formatIndianMoney(insights.previous_30d_expense, insights.currency)}`}
          >
            <Text style={[styles.meta, { color: t.text.secondary }]}>
              Weekend spend share: {insights.weekend_share_pct}% · Recurring burden share:{" "}
              {insights.recurring_share_of_expense_pct}%
            </Text>
            {insights.recommendations.map((rec) => (
              <View
                key={rec.code + rec.title}
                style={[styles.subCard, { borderColor: t.border.default, backgroundColor: t.bg.canvas }]}
              >
                <Text style={[styles.rowTitle, { color: t.text.primary }]}>{rec.title}</Text>
                <Text style={[styles.meta, { color: t.text.secondary }]}>{rec.detail}</Text>
              </View>
            ))}
          </ArthIQCard>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  stack: { gap: 10 },
  subCard: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 6 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  rowTitle: { fontSize: 14, fontWeight: fontWeights.semibold, flex: 1 },
  heroAmt: { fontSize: 22, fontWeight: fontWeights.bold, fontVariant: ["tabular-nums"] },
  meta: { fontSize: 12, lineHeight: 18 },
  btnRow: { flexDirection: "row", gap: 8 },
  flexOne: { flex: 1, minHeight: 38 },
});
