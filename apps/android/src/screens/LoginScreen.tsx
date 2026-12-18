import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { ErrorView } from "../components/States";
import type { AuthStackParamList } from "../navigation/types";
import { useAuth } from "../state/AuthContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { getErrorMessage } from "../utils/money";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;

export function LoginScreen({ navigation }: Props) {
  const { palette: t } = useAndroidTheme();
  const { login, sessionExpiredMessage, clearExpiredNotice } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    clearExpiredNotice();
    if (!email.trim() || !password) {
      setErrorMsg("Enter both email address and password.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await login(email, password);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brandBlock}>
          <Text style={[styles.brand, { color: t.brand.primary }]}>ArthIQ</Text>
          <Text style={[styles.tagline, { color: t.text.secondary }]}>
            Understand Money. Master Decisions.
          </Text>
        </View>

        {sessionExpiredMessage ? <ErrorView message={sessionExpiredMessage} /> : null}
        {errorMsg ? <ErrorView message={errorMsg} /> : null}

        <ArthIQCard
          title="Sign in to your ledger"
          subtitle="Encrypted Android Keystore tokens · Authoritative PostgreSQL sync"
        >
          <ArthIQInput
            label="Email address"
            value={email}
            onChangeText={setEmail}
            placeholder="priya@arthiq.in"
            keyboardType="email-address"
            autoCapitalize="none"
            testID="login-email-input"
          />
          <ArthIQInput
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Minimum 12 characters"
            secureTextEntry
            autoCapitalize="none"
            testID="login-password-input"
          />
          <ArthIQButton
            label="Sign in"
            loading={submitting}
            onPress={() => void handleLogin()}
            variant="primary"
          />
          <ArthIQButton
            label="New to ArthIQ? Create an account"
            onPress={() => navigation.navigate("Register")}
            variant="ghost"
          />
        </ArthIQCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    padding: androidMetrics.screenPadding,
    gap: 16,
  },
  brandBlock: {
    gap: 4,
    marginBottom: 8,
  },
  brand: {
    fontSize: 30,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.6,
  },
  tagline: {
    fontSize: 14,
  },
});
