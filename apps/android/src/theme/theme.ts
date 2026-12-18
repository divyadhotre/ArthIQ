import { darkPalette, lightPalette, radii, spacing, type ThemePalette } from "@arthiq/design-tokens";

export type AndroidThemeMode = "light" | "dark";

export function getAndroidTheme(mode: AndroidThemeMode): ThemePalette {
  return mode === "dark" ? darkPalette : lightPalette;
}

export const androidMetrics = {
  touchTargetMin: 48,
  screenPadding: spacing.md,
  cardRadius: radii.lg,
  buttonRadius: radii.md,
} as const;
