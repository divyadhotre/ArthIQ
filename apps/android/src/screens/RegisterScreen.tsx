import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { ErrorView } from "../components/States";
import type { AuthStackParamList } from "../navigation/types";
import { useAuth } from "../state/AuthContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { getErrorMessage } from "../utils/money";

type Props = NativeStackScreenProps<AuthStackParamList, "Register">;

const PERSONAS = [
  { key: "student", label: "Student" },
  { key: "salaried", label: "Salaried" },
  { key: "individual", label: "Personal" },
] as const;

export function RegisterScreen({ navigation }: Props) {
  const { palette: t } = useAndroidTheme();
  const { register } = useAuth();

  const [fullName, setFullName] = useState("");
  const [persona, setPersona] = useState<string>("salaried");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRegister = async () => {
    if (!email.trim() || password.length < 12) {
      setErrorMsg("Enter a valid email and a password of at least 12 characters.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await register({
        email,
        password,
        full_name: fullName,
        persona_type: persona,
      });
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
        <Text style={[styles.heading, { color: t.text.primary }]}>Create your ArthIQ account</Text>
        <Text style={[styles.sub, { color: t.text.secondary }]}>
          India-first INR personal financial intelligence platform
        </Text>

        {errorMsg ? <ErrorView message={errorMsg} /> : null}

        <ArthIQCard title="Profile & Credentials">
          <ArthIQInput
            label="Full Name"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Priya Sharma"
          />

          <Text style={[styles.label, { color: t.text.secondary }]}>Financial Persona</Text>
          <View style={styles.personaRow}>
            {PERSONAS.map((item) => {
              const selected = persona === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setPersona(item.key)}
                  accessibilityRole="button"
                  style={[
                    styles.personaChip,
                    {
                      backgroundColor: selected ? t.brand.tint : t.bg.canvas,
                      borderColor: selected ? t.brand.primary : t.border.default,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: fontWeights.semibold,
                      color: selected ? t.brand.primary : t.text.secondary,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ArthIQInput
            label="Email address"
            value={email}
            onChangeText={setEmail}
            placeholder="priya@arthiq.in"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <ArthIQInput
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Minimum 12 characters"
            secureTextEntry
            autoCapitalize="none"
          />
          <ArthIQButton
            label="Create account"
            loading={submitting}
            onPress={() => void handleRegister()}
            variant="primary"
          />
          <ArthIQButton
            label="Already have an account? Sign in"
            onPress={() => navigation.navigate("Login")}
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
    gap: 14,
  },
  heading: {
    fontSize: 24,
    fontWeight: fontWeights.bold,
  },
  sub: {
    fontSize: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: fontWeights.medium,
  },
  personaRow: {
    flexDirection: "row",
    gap: 8,
  },
  personaChip: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: androidMetrics.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
  },
});
