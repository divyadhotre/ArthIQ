import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard } from "../components/Primitives";
import { EmptyView, ErrorView } from "../components/States";
import type { RootStackParamList } from "../navigation/types";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { formatIndianMoney, getErrorMessage } from "../utils/money";

type Props = NativeStackScreenProps<RootStackParamList, "TransactionDetail">;

export function TransactionDetailScreen({ route, navigation }: Props) {
  const { transactionId } = route.params;
  const { palette: t } = useAndroidTheme();
  const { client, withAuthRetry } = useAuth();
  const { isOnline, accounts, categories, transactions, refreshAll } = useLedger();

  const tx = transactions.find((item) => item.id === transactionId);
  const [saving, setSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!tx) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]}>
        <View style={styles.scroll}>
          <EmptyView
            title="Transaction not found"
            description="It may have been voided or not yet synced from another device."
            actionLabel="Back"
            onAction={() => navigation.goBack()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const acctName = accounts.find((a) => a.id === tx.account_id)?.name ?? "Account";
  const currentCat = categories.find((c) => c.id === tx.category_id);

  const handleCorrectCategory = async (categoryId: string) => {
    setSaving(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const res = await withAuthRetry(() =>
        client.submitCategoryFeedback({
          transaction_id: tx.id,
          corrected_category_id: categoryId,
          create_rule: true,
        }),
      );
      setFeedbackMsg(res.message);
      await refreshAll();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleVoid = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await withAuthRetry(() => client.voidTransaction(tx.id, "Voided via Android"));
      await refreshAll();
      navigation.goBack();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {errorMsg ? <ErrorView message={errorMsg} /> : null}
        {feedbackMsg ? <ArthIQBadge tone="success" label={feedbackMsg} /> : null}

        <ArthIQCard
          title={tx.merchant_name || tx.description}
          subtitle={`${acctName} · ${tx.transaction_type.toUpperCase()} · ${tx.status}`}
        >
          <Text style={[styles.heroAmt, { color: t.text.primary }]}>
            {formatIndianMoney(tx.amount, tx.currency)}
          </Text>
          <Text style={[styles.meta, { color: t.text.secondary }]}>
            Narration: {tx.description}
          </Text>
          <Text style={[styles.meta, { color: t.text.secondary }]}>
            Category: {currentCat?.name ?? "Uncategorized"}
          </Text>
          <Text style={[styles.meta, { color: t.text.muted }]}>
            Date: {new Date(tx.transaction_date).toLocaleString("en-IN")} · Source: {tx.source}
          </Text>
          {tx.notes ? (
            <Text style={[styles.meta, { color: t.text.secondary }]}>Notes: {tx.notes}</Text>
          ) : null}

          <View style={styles.btnRow}>
            <ArthIQButton
              label="Edit / Queue"
              onPress={() =>
                navigation.navigate("TransactionForm", { editTransactionId: tx.id })
              }
              variant="secondary"
              style={styles.flexOne}
            />
            {isOnline && tx.status !== "voided" ? (
              <ArthIQButton
                label="Void Entry"
                loading={saving}
                onPress={() => void handleVoid()}
                variant="danger"
                style={styles.flexOne}
              />
            ) : null}
          </View>
        </ArthIQCard>

        {isOnline && tx.transaction_type !== "transfer" ? (
          <ArthIQCard
            title="Correct Category & Teach ML"
            subtitle="Saves correction on transaction and stores a user rule for future categorizations"
          >
            <View style={styles.chipWrap}>
              {categories
                .filter((c) => c.kind !== "system" && c.kind !== "transfer")
                .map((cat) => {
                  const active = cat.id === tx.category_id;
                  return (
                    <Pressable
                      key={cat.id}
                      disabled={saving}
                      onPress={() => void handleCorrectCategory(cat.id)}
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
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          </ArthIQCard>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  heroAmt: { fontSize: 26, fontWeight: fontWeights.bold, fontVariant: ["tabular-nums"] },
  meta: { fontSize: 13 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 6 },
  flexOne: { flex: 1 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
});
