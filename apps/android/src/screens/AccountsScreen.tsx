import React, { useState } from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { EmptyView, ErrorView, LoadingView } from "../components/States";
import type { RootStackParamList } from "../navigation/types";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { formatIndianMoney, getErrorMessage, parseMoneyScaled } from "../utils/money";

const ACCOUNT_TYPES = [
  { code: "savings", label: "Savings" },
  { code: "cash", label: "Cash" },
  { code: "bank", label: "Bank" },
  { code: "wallet", label: "Wallet" },
  { code: "credit_card", label: "Credit Card" },
] as const;

export function AccountsScreen() {
  const { palette: t } = useAndroidTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { client, withAuthRetry } = useAuth();
  const { isOnline, loading, accounts, refreshAll } = useLedger();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [typeCode, setTypeCode] = useState("savings");
  const [openingBalance, setOpeningBalance] = useState("0.00");
  const [institution, setInstitution] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreateAccount = async () => {
    if (!name.trim()) {
      setFormError("Account name is required.");
      return;
    }
    if (parseMoneyScaled(openingBalance) < 0n) {
      setFormError("Opening balance cannot be negative.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await withAuthRetry(() =>
        client.createAccount({
          name: name.trim(),
          account_type_code: typeCode,
          currency: "INR",
          opening_balance: openingBalance.trim() || "0.00",
          institution_name: institution.trim() || null,
        }),
      );
      setCreateOpen(false);
      setName("");
      setOpeningBalance("0.00");
      setInstitution("");
      await refreshAll();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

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
            <Text style={[styles.heading, { color: t.text.primary }]}>Accounts</Text>
            <Text style={[styles.sub, { color: t.text.muted }]}>
              Ledger vs available vs reconciled balances
            </Text>
          </View>
          <ArthIQButton
            label="+ New account"
            disabled={!isOnline}
            onPress={() => setCreateOpen(true)}
            variant="primary"
            style={styles.smallBtn}
          />
        </View>

        {!isOnline ? (
          <ArthIQBadge tone="warning" label="Offline cached view · New accounts require connection" />
        ) : null}

        {loading && accounts.length === 0 ? (
          <LoadingView />
        ) : accounts.length === 0 ? (
          <EmptyView
            title="No financial accounts yet"
            description="Add a bank account, digital wallet, cash wallet, or credit card with an opening balance."
            actionLabel={isOnline ? "Create first account" : undefined}
            onAction={isOnline ? () => setCreateOpen(true) : undefined}
          />
        ) : (
          accounts.map((acct) => (
            <TouchableOpacity
              key={acct.id}
              accessibilityRole="button"
              onPress={() => navigation.navigate("AccountDetail", { accountId: acct.id })}
            >
              <ArthIQCard
                title={acct.name}
                subtitle={`${acct.account_type_label}${acct.institution_name ? ` · ${acct.institution_name}` : ""}`}
                rightAction={<ArthIQBadge tone="neutral" label={acct.currency} />}
              >
                <Text style={[styles.heroAmount, { color: t.text.primary }]}>
                  {formatIndianMoney(acct.balances.ledger_balance, acct.currency)}
                </Text>
                <View style={styles.balanceRow}>
                  <Text style={[styles.meta, { color: t.text.muted }]}>
                    Available: {formatIndianMoney(acct.balances.available_balance, acct.currency)}
                  </Text>
                  <Text style={[styles.meta, { color: t.text.muted }]}>
                    Reconciled: {formatIndianMoney(acct.balances.reconciled_balance, acct.currency)}
                  </Text>
                </View>
              </ArthIQCard>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <Text style={[styles.heading, { color: t.text.primary }]}>New Financial Account</Text>
              <ArthIQButton
                label="Close"
                onPress={() => setCreateOpen(false)}
                variant="ghost"
                style={styles.smallBtn}
              />
            </View>

            {formError ? <ErrorView message={formError} /> : null}

            <ArthIQCard>
              <ArthIQInput
                label="Account Name"
                value={name}
                onChangeText={setName}
                placeholder="HDFC Salary Account"
              />
              <Text style={[styles.label, { color: t.text.secondary }]}>Account Type</Text>
              <View style={styles.chipWrap}>
                {ACCOUNT_TYPES.map((item) => {
                  const active = typeCode === item.code;
                  return (
                    <Pressable
                      key={item.code}
                      onPress={() => setTypeCode(item.code)}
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
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <ArthIQInput
                label="Opening Balance (INR)"
                value={openingBalance}
                onChangeText={setOpeningBalance}
                keyboardType="decimal-pad"
                placeholder="10000.00"
              />
              <ArthIQInput
                label="Institution (optional)"
                value={institution}
                onChangeText={setInstitution}
                placeholder="HDFC Bank"
              />
              <ArthIQButton
                label="Create account"
                loading={submitting}
                onPress={() => void handleCreateAccount()}
                variant="primary"
              />
            </ArthIQCard>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  heading: { fontSize: 22, fontWeight: fontWeights.bold },
  sub: { fontSize: 12 },
  smallBtn: { minHeight: 38, paddingHorizontal: 12 },
  heroAmount: {
    fontSize: 24,
    fontWeight: fontWeights.bold,
    fontVariant: ["tabular-nums"],
  },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  meta: { fontSize: 12, fontVariant: ["tabular-nums"] },
  label: { fontSize: 13, fontWeight: fontWeights.medium },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
