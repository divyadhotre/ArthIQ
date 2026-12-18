import React, { type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { fontWeights } from "@arthiq/design-tokens";
import { androidMetrics, getAndroidTheme, useAndroidTheme, type AndroidThemeMode } from "../theme/theme";

export function ArthIQCard({
  title,
  subtitle,
  rightAction,
  mode,
  style,
  children,
}: {
  title?: string;
  subtitle?: string;
  rightAction?: ReactNode;
  mode?: AndroidThemeMode;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const ctx = useAndroidTheme();
  const t = mode ? getAndroidTheme(mode) : ctx.palette;
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: t.bg.surface,
          borderColor: t.border.default,
        },
        style,
      ]}
    >
      {(title || subtitle || rightAction) && (
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleGroup}>
            {title && <Text style={[styles.title, { color: t.text.primary }]}>{title}</Text>}
            {subtitle && (
              <Text style={[styles.subtitle, { color: t.text.muted }]}>{subtitle}</Text>
            )}
          </View>
          {rightAction}
        </View>
      )}
      {children}
    </View>
  );
}

export function ArthIQButton({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  mode,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  loading?: boolean;
  mode?: AndroidThemeMode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const ctx = useAndroidTheme();
  const t = mode ? getAndroidTheme(mode) : ctx.palette;
  const isDisabled = disabled || loading;

  const bg =
    variant === "primary"
      ? t.brand.primary
      : variant === "danger"
        ? t.semantic.error
        : variant === "secondary"
          ? t.bg.surface
          : "transparent";
  const border =
    variant === "primary"
      ? t.brand.primary
      : variant === "danger"
        ? t.semantic.error
        : variant === "secondary"
          ? t.border.strong
          : "transparent";
  const fg =
    variant === "primary"
      ? t.brand.primaryText
      : variant === "danger"
        ? t.text.inverse
        : t.text.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: isDisabled ? 0.5 : pressed ? 0.82 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Text style={[styles.buttonLabel, { color: fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function ArthIQInput({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  keyboardType = "default",
  autoCapitalize = "sentences",
  editable = true,
  error,
  multiline = false,
  testID,
}: {
  label: string;
  value: string;
  onChangeText: (val: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  editable?: boolean;
  error?: string | null;
  multiline?: boolean;
  testID?: string;
}) {
  const { palette: t } = useAndroidTheme();
  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.inputLabel, { color: t.text.secondary }]}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.text.muted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        editable={editable}
        multiline={multiline}
        style={[
          styles.input,
          multiline ? styles.inputMultiline : null,
          {
            backgroundColor: editable ? t.bg.canvas : t.bg.subtle,
            borderColor: error ? t.semantic.error : t.border.strong,
            color: t.text.primary,
          },
        ]}
      />
      {error ? <Text style={[styles.errorText, { color: t.semantic.error }]}>{error}</Text> : null}
    </View>
  );
}

export type BadgeTone = "neutral" | "success" | "warning" | "error" | "info";

export function ArthIQBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: BadgeTone;
}) {
  const { palette: t } = useAndroidTheme();
  const paletteMap: Record<BadgeTone, { bg: string; fg: string; prefix: string }> = {
    neutral: { bg: t.bg.subtle, fg: t.text.secondary, prefix: "•" },
    success: { bg: t.semantic.successTint, fg: t.semantic.success, prefix: "✓" },
    warning: { bg: t.semantic.warningTint, fg: t.semantic.warning, prefix: "!" },
    error: { bg: t.semantic.errorTint, fg: t.semantic.error, prefix: "✕" },
    info: { bg: t.semantic.infoTint, fg: t.semantic.info, prefix: "ℹ" },
  };
  const cfg = paletteMap[tone];

  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg }]}>
      <Text style={[styles.badgeText, { color: cfg.fg }]}>
        {cfg.prefix} {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: androidMetrics.cardRadius,
    padding: 16,
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  cardTitleGroup: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: fontWeights.semibold,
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
    fontWeight: fontWeights.semibold,
  },
  fieldGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: fontWeights.medium,
  },
  input: {
    minHeight: androidMetrics.touchTargetMin,
    borderWidth: 1,
    borderRadius: androidMetrics.buttonRadius,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputMultiline: {
    minHeight: 84,
    textAlignVertical: "top",
  },
  errorText: {
    fontSize: 12,
    fontWeight: fontWeights.medium,
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: androidMetrics.badgeRadius,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: fontWeights.semibold,
  },
});
