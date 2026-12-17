/**
 * Centralized ArthIQ Design Tokens entry point.
 */

export * from "./colors";
export * from "./typography";
export * from "./layout";
export * from "./motion";

import { darkPalette, lightPalette } from "./colors";
import { borders, grid, iconSizes, radii, shadows, spacing, zIndex } from "./layout";
import { durations, easing } from "./motion";
import { fontFamilies, fontWeights, typeScale } from "./typography";

export const tokens = {
  themes: {
    light: lightPalette,
    dark: darkPalette,
  },
  typography: {
    families: fontFamilies,
    weights: fontWeights,
    scale: typeScale,
  },
  spacing,
  grid,
  radii,
  borders,
  shadows,
  zIndex,
  iconSizes,
  motion: {
    durations,
    easing,
  },
} as const;

/** Backward-compatible flat light color exports used in Phase 01 scaffolds. */
export const colors = {
  brandPrimary: lightPalette.brand.primary,
  brandAccent: lightPalette.brand.secondary,
  surfaceBg: lightPalette.bg.canvas,
  surfaceCard: lightPalette.bg.surface,
  textPrimary: lightPalette.text.primary,
  textSecondary: lightPalette.text.secondary,
  borderSubtle: lightPalette.border.default,
  semanticSuccess: lightPalette.semantic.success,
  semanticWarning: lightPalette.semantic.warning,
  semanticDanger: lightPalette.semantic.error,
  semanticInfo: lightPalette.semantic.info,
} as const;
