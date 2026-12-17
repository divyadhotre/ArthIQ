/**
 * ArthIQ Color Tokens — Precision Ledger (Light & Dark Themes)
 * Every foreground/background contrast pair is verified >= 4.5:1 via scripts/verify_contrast.py.
 */

export interface ThemePalette {
  bg: {
    canvas: string;
    surface: string;
    elevated: string;
    subtle: string;
  };
  border: {
    default: string;
    strong: string;
    focus: string;
  };
  text: {
    primary: string;
    secondary: string;
    muted: string;
    inverse: string;
  };
  brand: {
    primary: string;
    primaryHover: string;
    primaryText: string;
    secondary: string;
    tint: string;
  };
  semantic: {
    success: string;
    successTint: string;
    warning: string;
    warningTint: string;
    error: string;
    errorTint: string;
    info: string;
    infoTint: string;
  };
  financial: {
    positive: string;
    positiveTint: string;
    negative: string;
    negativeTint: string;
    transfer: string;
    transferTint: string;
    forecastBand: string;
  };
  charts: readonly [string, string, string, string, string, string];
}

export const lightPalette: ThemePalette = {
  bg: {
    canvas: "#F7F6F2",
    surface: "#FFFFFF",
    elevated: "#EFECE6",
    subtle: "#E6E2DA",
  },
  border: {
    default: "#DDD8CE",
    strong: "#8B938F",
    focus: "#0E4D4A",
  },
  text: {
    primary: "#131A19",
    secondary: "#475250",
    muted: "#5F6B69",
    inverse: "#FFFFFF",
  },
  brand: {
    primary: "#0E4D4A",
    primaryHover: "#0A3B39",
    primaryText: "#FFFFFF",
    secondary: "#7A5C3E",
    tint: "#E4EFEF",
  },
  semantic: {
    success: "#16653E",
    successTint: "#E7F3EC",
    warning: "#8A4F11",
    warningTint: "#FBF2E6",
    error: "#A63232",
    errorTint: "#F9EBEB",
    info: "#2B547E",
    infoTint: "#E9F0F7",
  },
  financial: {
    positive: "#16653E",
    positiveTint: "#E7F3EC",
    negative: "#A63232",
    negativeTint: "#F9EBEB",
    transfer: "#2B547E",
    transferTint: "#E9F0F7",
    forecastBand: "rgba(122, 92, 62, 0.14)",
  },
  charts: [
    "#0E4D4A", // Deep Verdigris
    "#7A5C3E", // Burnished Bronze
    "#2B547E", // Steel Blue
    "#476A58", // Muted Sage
    "#6B5B6E", // Mineral Plum
    "#7A7467", // Warm Stone
  ],
} as const;

export const darkPalette: ThemePalette = {
  bg: {
    canvas: "#0D1111",
    surface: "#141A1A",
    elevated: "#1B2323",
    subtle: "#242E2E",
  },
  border: {
    default: "#273232",
    strong: "#3A4848",
    focus: "#4EB3AC",
  },
  text: {
    primary: "#EDF1F0",
    secondary: "#A6B3B0",
    muted: "#83918E",
    inverse: "#0B1414",
  },
  brand: {
    primary: "#4EB3AC",
    primaryHover: "#64C5BE",
    primaryText: "#0B1414",
    secondary: "#C99F70",
    tint: "#173231",
  },
  semantic: {
    success: "#49C389",
    successTint: "#132B20",
    warning: "#E0A458",
    warningTint: "#2D2212",
    error: "#E87A7A",
    errorTint: "#2E1718",
    info: "#74ACE0",
    infoTint: "#162636",
  },
  financial: {
    positive: "#49C389",
    positiveTint: "#132B20",
    negative: "#E87A7A",
    negativeTint: "#2E1718",
    transfer: "#74ACE0",
    transferTint: "#162636",
    forecastBand: "rgba(201, 159, 112, 0.16)",
  },
  charts: [
    "#4EB3AC",
    "#C99F70",
    "#74ACE0",
    "#6FB892",
    "#A695AA",
    "#9E988C",
  ],
} as const;
