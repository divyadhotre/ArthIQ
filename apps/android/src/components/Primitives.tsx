import React from "react";
import { Pressable, StyleSheet, Text, View, type ReactNode } from "react-native";
import { getAndroidTheme, androidMetrics, type AndroidThemeMode } from "../theme/theme";

export function ArthIQCard({
  title,
  subtitle,
  mode = "light",
  children,
}: {
  title?: string;
  subtitle?: string;
  mode?: AndroidThemeMode;
  children: ReactNode;
}) {
  const t = getAndroidTheme(mode);
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: t.bg.surface,
          borderColor: t.border.default,
        },
      ]}
    >
      {title && <Text style={[styles.title, { color: t.text.primary }]}>{title}</Text>}
      {subtitle && <Text style={[styles.subtitle, { color: t.text.muted }]}>{subtitle}</Text>}
      {children}
    </View>
  );
}

export function ArthIQButton({
  label,
  onPress,
  variant = "primary",
  mode = "light",
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  mode?: AndroidThemeMode;
}) {
  const t = getAndroidTheme(mode);
  const isPrimary = variant === "primary";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: isPrimary ? t.brand.primary : t.bg.surface,
          borderColor: isPrimary ? t.brand.primary : t.border.default,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.buttonLabel,
          { color: isPrimary ? t.brand.primaryText : t.text.primary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: androidMetrics.cardRadius,
    padding: 16,
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 12,
  },
  button: {
    minHeight: androidMetrics.touchTargetMin,
    borderRadius: androidMetrics.buttonRadius,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  buttonLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
});
