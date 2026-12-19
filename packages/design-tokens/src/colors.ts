/**
 * ArthIQ Color Tokens — Midnight Ledger (Light & Dark Themes)
 * Teal-Blue / Electric Cyan primary identity on cool slate & midnight navy surfaces.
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
    canvas: "#F4F7FA",
    surface: "#FFFFFF",
    elevated: "#EAF0F6",
    subtle: "#DCE5EE",
  },
  border: {
    default: "#D1DCE7",
    strong: "#6E7E91",
    focus: "#0B6985",
  },
  text: {
    primary: "#0F172A",
    secondary: "#334155",
    muted: "#526071",
    inverse: "#FFFFFF",
  },
  brand: {
    primary: "#0B6985",
    primaryHover: "#095268",
    primaryText: "#FFFFFF",
    secondary: "#0369A1",
    tint: "#E0F2FE",
  },
  semantic: {
    success: "#047857",
    successTint: "#E6F6F0",
    warning: "#9A4506",
    warningTint: "#FEF5E7",
    error: "#BE123C",
    errorTint: "#FDF2F4",
    info: "#1D4ED8",
    infoTint: "#EFF6FF",
  },
  financial: {
    positive: "#047857",
    positiveTint: "#E6F6F0",
    negative: "#BE123C",
    negativeTint: "#FDF2F4",
    transfer: "#1D4ED8",
    transferTint: "#EFF6FF",
    forecastBand: "rgba(11, 105, 133, 0.14)",
  },
  charts: [
    "#0B6985", // Teal-Blue
    "#2563EB", // Royal Blue
    "#7C3AED", // Violet
    "#B45309", // Amber
    "#047857", // Emerald
    "#0284C7", // Electric Cyan-Blue
  ],
} as const;

export const darkPalette: ThemePalette = {
  bg: {
    canvas: "#090E17",
    surface: "#111927",
    elevated: "#182334",
    subtle: "#223047",
  },
  border: {
    default: "#233146",
    strong: "#3A4E6C",
    focus: "#22B8CF",
  },
  text: {
    primary: "#F1F5F9",
    secondary: "#B0BEC5",
    muted: "#8294AC",
    inverse: "#07131D",
  },
  brand: {
    primary: "#22B8CF",
    primaryHover: "#3BC9DB",
    primaryText: "#07131D",
    secondary: "#38BDF8",
    tint: "#102A3A",
  },
  semantic: {
    success: "#34D399",
    successTint: "#0D2B22",
    warning: "#FBBF24",
    warningTint: "#2C200B",
    error: "#FB7185",
    errorTint: "#2E121B",
    info: "#60A5FA",
    infoTint: "#132542",
  },
  financial: {
    positive: "#34D399",
    positiveTint: "#0D2B22",
    negative: "#FB7185",
    negativeTint: "#2E121B",
    transfer: "#60A5FA",
    transferTint: "#132542",
    forecastBand: "rgba(34, 184, 207, 0.18)",
  },
  charts: [
    "#22B8CF", // Teal-Blue
    "#60A5FA", // Cobalt Blue
    "#A78BFA", // Soft Violet
    "#FBBF24", // Warm Amber
    "#34D399", // Emerald
    "#38BDF8", // Electric Cyan
  ],
} as const;
