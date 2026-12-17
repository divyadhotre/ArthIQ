/**
 * ArthIQ Layout, Spacing, Breakpoints, Radii, Elevation, Borders & Z-Index Tokens.
 */

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  "2xl": 40,
  "3xl": 48,
  "4xl": 64,
} as const;

export const breakpoints = {
  mobileMax: 767,
  tabletMin: 768,
  tabletMax: 1023,
  desktopMin: 1024,
  largeDesktopMin: 1440,
} as const;

export const grid = {
  desktopColumns: 12,
  tabletColumns: 8,
  mobileColumns: 4,
  desktopGutter: 24,
  tabletGutter: 20,
  mobileGutter: 16,
  maxContentWidth: 1360,
  railWidth: 236,
  railCollapsedWidth: 68,
} as const;

export const radii = {
  none: 0,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 9999,
} as const;

export const borders = {
  hairline: 1,
  strong: 1.5,
  focusRingWidth: 2,
  focusRingOffset: 2,
} as const;

export const shadows = {
  none: "none",
  level1: "0 1px 2px rgba(15, 23, 22, 0.05)",
  level2: "0 12px 32px -8px rgba(15, 23, 22, 0.14)",
  darkLevel1: "0 1px 2px rgba(0, 0, 0, 0.28)",
  darkLevel2: "0 16px 36px -8px rgba(0, 0, 0, 0.45)",
} as const;

export const zIndex = {
  base: 0,
  sticky: 20,
  header: 30,
  drawer: 40,
  dialog: 50,
  tooltip: 60,
  toast: 70,
} as const;

export const iconSizes = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
  strokeWidth: 1.5,
} as const;
