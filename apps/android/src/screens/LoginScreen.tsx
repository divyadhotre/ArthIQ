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
          <View style={styles.brandRow}>
            <View style={styles.lotusContainer}>
              <View
                style={[
                  styles.lotusPetalSide,
                  { backgroundColor: t.brand.secondary, transform: [{ rotate: "-26deg" }] },
                ]}
              />
              <View
                style={[
                  styles.lotusPetalSide,
                  { backgroundColor: t.brand.secondary, transform: [{ rotate: "26deg" }] },
                ]}
              />
              <View style={[styles.lotusPetalCenter, { backgroundColor: t.brand.primary }]} />
            </View>
            <Text style={[styles.brand, { color: t.text.primary }]}>
              Arth<Text style={{ color: t.brand.primary }}>IQ</Text>
            </Text>
          </View>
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
    gap: 6,
    marginBottom: 10,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  lotusContainer: {
    width: 36,
    height: 32,
    alignItems: "center",
    justifyContent: "flex-end",
    position: "relative",
  },
  lotusPetalSide: {
    position: "absolute",
    bottom: 2,
    width: 14,
    height: 22,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    opacity: 0.78,
  },
  lotusPetalCenter: {
    width: 14,
    height: 28,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  brand: {
    fontSize: 32,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.8,
  },
  tagline: {
    fontSize: 15,
  },
});
