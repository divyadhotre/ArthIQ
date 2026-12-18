import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import type { TransactionType } from "@arthiq/shared-types";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { EmptyView, ErrorView } from "../components/States";
import type { RootStackParamList } from "../navigation/types";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { getErrorMessage, isValidDecimalInput } from "../utils/money";

type Props = NativeStackScreenProps<RootStackParamList, "TransactionForm">;

const TX_TYPES: TransactionType[] = ["expense", "income", "transfer", "refund", "reversal"];

export function TransactionFormModal({ route, navigation }: Props) {
  const { editTransactionId } = route.params ?? {};
  const { palette: t } = useAndroidTheme();
  const { client, withAuthRetry } = useAuth();
  const { isOnline, accounts, categories, transactions, submitTransaction, submitTransactionEdit } =
    useLedger();

  const existingTx = editTransactionId
    ? transactions.find((tx) => tx.id === editTransactionId)
    : undefined;
  const isEdit = Boolean(existingTx);

  const [txType, setTxType] = useState<TransactionType>(
    existingTx?.transaction_type ?? "expense",
  );
  const [accountId, setAccountId] = useState<string>(
    existingTx?.account_id ?? accounts[0]?.id ?? "",
  );
  const [destAccountId, setDestAccountId] = useState<string>(
    existingTx?.counterparty_account_id ?? accounts[1]?.id ?? "",
  );
  const [amount, setAmount] = useState(existingTx?.amount ?? "");
  const [description, setDescription] = useState(existingTx?.description ?? "");
  const [merchantName, setMerchantName] = useState(existingTx?.merchant_name ?? "");
  const [categoryId, setCategoryId] = useState<string>(existingTx?.category_id ?? "");
  const [dateStr, setDateStr] = useState(
    existingTx
      ? existingTx.transaction_date.slice(0, 10)
      : new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState(existingTx?.notes ?? "");
  const [mlHint, setMlHint] = useState<string | null>(null);
  const [predicting, setPredicting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (accounts.length === 0) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]}>
        <View style={styles.scroll}>
          <EmptyView
            title="Create an account first"
            description="Every ledger entry belongs to a verified financial account."
            actionLabel="Go Back"
            onAction={() => navigation.goBack()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const handlePredictCategory = async () => {
    if (!description.trim()) {
      setErrorMsg("Enter a description first before running ML prediction.");
      return;
    }
    if (!isOnline) {
      setMlHint("Offline: ML categorization runs automatically once online.");
      return;
    }
    setPredicting(true);
    setErrorMsg(null);
    try {
      const res = await withAuthRetry(() =>
        client.categorizeTransactions({
          items: [
            {
              description: description.trim(),
              merchant_name: merchantName.trim() || null,
              transaction_type: txType,
              amount: isValidDecimalInput(amount) ? amount.trim() : "0.00",
            },
          ],
        }),
      );
      const pred = res.predictions[0];
      if (!pred) return;
      if (pred.is_unknown || !pred.predicted_category_id) {
        setMlHint(`Unknown / low confidence (${(pred.confidence * 100).toFixed(0)}%): ${pred.explanation}`);
      } else {
        setCategoryId(pred.predicted_category_id);
        setMlHint(
          `Suggested "${pred.predicted_category_name}" (${(pred.confidence * 100).toFixed(0)}% via ${pred.source})`,
        );
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setPredicting(false);
    }
  };

  const handleSubmit = async (saveAsDraftOnly: boolean) => {
    setErrorMsg(null);
    if (!description.trim()) {
      setErrorMsg("Description is required.");
      return;
    }
    if (isEdit && existingTx) {
      setSubmitting(true);
      try {
        await submitTransactionEdit(
          existingTx,
          {
            description: description.trim(),
            merchant_name: merchantName.trim() || null,
            category_id: categoryId || null,
            notes: notes.trim() || null,
            reason: "android_edit",
          },
          { saveAsDraftOnly },
        );
        navigation.goBack();
      } catch (err) {
        setErrorMsg(getErrorMessage(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!accountId) {
      setErrorMsg("Select a primary account.");
      return;
    }
    if (!isValidDecimalInput(amount)) {
      setErrorMsg("Enter a valid positive INR decimal amount (e.g. 450.00).");
      return;
    }
    if (txType === "transfer" && (!destAccountId || destAccountId === accountId)) {
      setErrorMsg("Select a distinct destination account for internal transfers.");
      return;
    }

    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
      ? `${dateStr.trim()}T12:00:00Z`
      : new Date().toISOString();

    setSubmitting(true);
    try {
      await submitTransaction(
        {
          account_id: accountId,
          counterparty_account_id: txType === "transfer" ? destAccountId : null,
          amount: amount.trim(),
          currency: accounts.find((a) => a.id === accountId)?.currency ?? "INR",
          transaction_type: txType,
          description: description.trim(),
          merchant_name: merchantName.trim() || null,
          category_id: categoryId || null,
          transaction_date: parsedDate,
          notes: notes.trim() || null,
        },
        { saveAsDraftOnly },
      );
      navigation.goBack();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {errorMsg ? <ErrorView message={errorMsg} /> : null}

        <ArthIQCard title={isEdit ? "Edit Transaction" : "New Ledger Transaction"}>
          {!isEdit ? (
            <>
              <Text style={[styles.label, { color: t.text.secondary }]}>Transaction Type</Text>
              <View style={styles.chipWrap}>
                {TX_TYPES.map((item) => {
                  const active = txType === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setTxType(item)}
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
                        {item.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.label, { color: t.text.secondary }]}>
                {txType === "transfer" ? "Source Account" : "Account"}
              </Text>
              <View style={styles.chipWrap}>
                {accounts.map((a) => {
                  const active = accountId === a.id;
                  return (
                    <Pressable
                      key={a.id}
                      onPress={() => setAccountId(a.id)}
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

              {txType === "transfer" ? (
                <>
                  <Text style={[styles.label, { color: t.text.secondary }]}>
                    Destination Account
                  </Text>
                  <View style={styles.chipWrap}>
                    {accounts
                      .filter((a) => a.id !== accountId)
                      .map((a) => {
                        const active = destAccountId === a.id;
                        return (
                          <Pressable
                            key={a.id}
                            onPress={() => setDestAccountId(a.id)}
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
                </>
              ) : null}

              <ArthIQInput
                label="Amount (INR)"
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="450.00"
              />
              <ArthIQInput
                label="Date (YYYY-MM-DD)"
                value={dateStr}
                onChangeText={setDateStr}
                placeholder="2026-12-18"
              />
            </>
          ) : null}

          <ArthIQInput
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="UPI/DR/SWIGGY/ORDER"
          />
          <ArthIQInput
            label="Merchant (optional)"
            value={merchantName}
            onChangeText={setMerchantName}
            placeholder="Swiggy"
          />

          <View style={styles.catHeader}>
            <Text style={[styles.label, { color: t.text.secondary }]}>Category</Text>
            <ArthIQButton
              label={predicting ? "Predicting…" : "Predict Category (ML)"}
              loading={predicting}
              onPress={() => void handlePredictCategory()}
              variant="secondary"
              style={styles.mlBtn}
            />
          </View>
          {mlHint ? <ArthIQBadge tone="info" label={mlHint} /> : null}

          <View style={styles.chipWrap}>
            {categories.slice(0, 12).map((cat) => {
              const active = categoryId === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategoryId(cat.id)}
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

          <ArthIQInput
            label="Notes (optional)"
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="Optional context"
          />

          <View style={styles.actionStack}>
            <ArthIQButton
              label={isOnline ? (isEdit ? "Save Changes" : "Commit Transaction") : "Queue for Sync"}
              loading={submitting}
              onPress={() => void handleSubmit(false)}
              variant="primary"
            />
            <ArthIQButton
              label="Save as Local Draft"
              disabled={submitting}
              onPress={() => void handleSubmit(true)}
              variant="secondary"
            />
          </View>
        </ArthIQCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  label: { fontSize: 13, fontWeight: fontWeights.medium },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  catHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  mlBtn: { minHeight: 36, paddingHorizontal: 10 },
  actionStack: { gap: 10, marginTop: 6 },
});
