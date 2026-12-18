import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { EmptyView, ErrorView } from "../components/States";
import type { RootStackParamList } from "../navigation/types";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { formatIndianMoney, getErrorMessage } from "../utils/money";

type Props = NativeStackScreenProps<RootStackParamList, "AccountDetail">;

export function AccountDetailScreen({ route, navigation }: Props) {
  const { accountId } = route.params;
  const { palette: t } = useAndroidTheme();
  const { client, withAuthRetry } = useAuth();
  const { isOnline, accounts, transactions, refreshAll } = useLedger();

  const account = accounts.find((a) => a.id === accountId);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account?.name ?? "");
  const [institution, setInstitution] = useState(account?.institution_name ?? "");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!account) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]}>
        <View style={styles.scroll}>
          <EmptyView
            title="Account unavailable"
            description="This account may have been archived or removed."
            actionLabel="Back"
            onAction={() => navigation.goBack()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const acctTxs = transactions.filter(
    (tx) => tx.account_id === account.id || tx.counterparty_account_id === account.id,
  );

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await withAuthRetry(() =>
        client.updateAccount(account.id, {
          name: name.trim() || account.name,
          institution_name: institution.trim() || null,
        }),
      );
      await refreshAll();
      setEditing(false);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await withAuthRetry(() => client.archiveAccount(account.id));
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

        <ArthIQCard
          title={account.name}
          subtitle={`${account.account_type_label} · ${account.currency}`}
          rightAction={<ArthIQBadge tone="neutral" label={account.normal_balance} />}
        >
          <Text style={[styles.heroAmount, { color: t.text.primary }]}>
            {formatIndianMoney(account.balances.ledger_balance, account.currency)}
          </Text>
          <Text style={[styles.meta, { color: t.text.secondary }]}>
            Available: {formatIndianMoney(account.balances.available_balance, account.currency)} ·
            Reconciled: {formatIndianMoney(account.balances.reconciled_balance, account.currency)}
          </Text>
          <Text style={[styles.meta, { color: t.text.muted }]}>
            Opening balance: {formatIndianMoney(account.opening_balance, account.currency)} (
            {account.opening_balance_date})
          </Text>

          {isOnline ? (
            <View style={styles.btnRow}>
              <ArthIQButton
                label={editing ? "Cancel edit" : "Edit metadata"}
                onPress={() => setEditing((v) => !v)}
                variant="secondary"
                style={styles.flexOne}
              />
              <ArthIQButton
                label="Archive"
                loading={saving}
                onPress={() => void handleArchive()}
                variant="danger"
                style={styles.flexOne}
              />
            </View>
          ) : null}
        </ArthIQCard>

        {editing ? (
          <ArthIQCard title="Edit account metadata">
            <ArthIQInput label="Account Name" value={name} onChangeText={setName} />
            <ArthIQInput
              label="Institution"
              value={institution}
              onChangeText={setInstitution}
              placeholder="Optional bank/institution"
            />
            <ArthIQButton
              label="Save changes"
              loading={saving}
              onPress={() => void handleSave()}
              variant="primary"
            />
          </ArthIQCard>
        ) : null}

        <ArthIQCard
          title="Account History"
          subtitle={`${acctTxs.length} recent transaction(s)`}
        >
          {acctTxs.length === 0 ? (
            <Text style={[styles.meta, { color: t.text.muted }]}>
              No transactions posted on this account yet.
            </Text>
          ) : (
            acctTxs.map((tx) => (
              <TouchableOpacity
                key={tx.id}
                onPress={() => navigation.navigate("TransactionDetail", { transactionId: tx.id })}
                style={[styles.txRow, { borderTopColor: t.border.default }]}
              >
                <View style={styles.flexOne}>
                  <Text style={[styles.txTitle, { color: t.text.primary }]}>
                    {tx.merchant_name || tx.description}
                  </Text>
                  <Text style={[styles.meta, { color: t.text.muted }]}>
                    {tx.transaction_type.toUpperCase()} ·{" "}
                    {new Date(tx.transaction_date).toLocaleDateString("en-IN")}
                  </Text>
                </View>
                <Text style={[styles.txAmt, { color: t.text.primary }]}>
                  {formatIndianMoney(tx.amount, tx.currency)}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </ArthIQCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  heroAmount: { fontSize: 26, fontWeight: fontWeights.bold, fontVariant: ["tabular-nums"] },
  meta: { fontSize: 12 },
  btnRow: { flexDirection: "row", gap: 10 },
  flexOne: { flex: 1 },
  txRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  txTitle: { fontSize: 14, fontWeight: fontWeights.medium },
  txAmt: { fontSize: 14, fontWeight: fontWeights.semibold, fontVariant: ["tabular-nums"] },
});
