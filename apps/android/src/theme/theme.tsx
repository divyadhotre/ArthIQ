import React, { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { darkPalette, lightPalette, radii, spacing, type ThemePalette } from "@arthiq/design-tokens";

export type AndroidThemeMode = "light" | "dark";
export type ThemePreference = "system" | AndroidThemeMode;

export function getAndroidTheme(mode: AndroidThemeMode): ThemePalette {
  return mode === "dark" ? darkPalette : lightPalette;
}

export const androidMetrics = {
  touchTargetMin: 48,
  screenPadding: spacing.md,
  cardRadius: radii.lg,
  buttonRadius: radii.md,
  badgeRadius: radii.sm,
} as const;

interface ThemeContextValue {
  mode: AndroidThemeMode;
  preference: ThemePreference;
  palette: ThemePalette;
  setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function AndroidThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>("system");

  const mode: AndroidThemeMode =
    preference === "system" ? (systemScheme === "dark" ? "dark" : "light") : preference;
  const palette = useMemo(() => getAndroidTheme(mode), [mode]);

  const value = useMemo(
    () => ({ mode, preference, palette, setPreference }),
    [mode, preference, palette],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAndroidTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      mode: "light",
      preference: "system",
      palette: lightPalette,
      setPreference: () => undefined,
    };
  }
  return ctx;
}
