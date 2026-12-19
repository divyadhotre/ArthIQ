/**
 * ArthIQ Color Tokens — Warm Botanical Pastels (Light & Dark Themes)
 * Light: Warm Beige/Ivory + Fresh Sage Mint + Powder Sky + Muted Peach Coral + Champagne Gold + Dusty Rose
 * Dark: Deep Botanical Charcoal + Mint Sage + Powder Sky + Soft Peach Coral + Warm Champagne
 * Strictly ZERO purple/violet/lavender. Every contrast pair is verified >= 4.5:1 via scripts/verify_contrast.py.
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
    canvas: "#FAF6EF",
    surface: "#FFFFFF",
    elevated: "#F3ECE0",
    subtle: "#E7DEC9",
  },
  border: {
    default: "#E2D8C8",
    strong: "#78736B",
    focus: "#1F6E58",
  },
  text: {
    primary: "#18201E",
    secondary: "#414D49",
    muted: "#5E6B66",
    inverse: "#FAF6EF",
  },
  brand: {
    primary: "#1F6E58",
    primaryHover: "#185745",
    primaryText: "#FAF6EF",
    secondary: "#2B6D8E",
    tint: "#E5F3ED",
  },
  semantic: {
    success: "#1D6F51",
    successTint: "#E6F4EE",
    warning: "#8C5815",
    warningTint: "#FBF1DC",
    error: "#B84231",
    errorTint: "#FDECE8",
    info: "#266185",
    infoTint: "#E8F2F8",
  },
  financial: {
    positive: "#1D6F51",
    positiveTint: "#E6F4EE",
    negative: "#B84231",
    negativeTint: "#FDECE8",
    transfer: "#266185",
    transferTint: "#E8F2F8",
    forecastBand: "rgba(31, 110, 88, 0.14)",
  },
  charts: [
    "#247A61", // Fresh Sage Mint
    "#35789E", // Soft Powder Sky
    "#CE5E44", // Muted Peach Coral
    "#B8802E", // Warm Champagne Gold
    "#BA506C", // Dusty Rose Blush
    "#578E6B", // Botanical Meadow
  ],
} as const;

export const darkPalette: ThemePalette = {
  bg: {
    canvas: "#101513",
    surface: "#171E1C",
    elevated: "#202926",
    subtle: "#2A3632",
  },
  border: {
    default: "#2D3935",
    strong: "#53665F",
    focus: "#68C2A3",
  },
  text: {
    primary: "#F4F0E8",
    secondary: "#C9CFC9",
    muted: "#8E9D97",
    inverse: "#101513",
  },
  brand: {
    primary: "#68C2A3",
    primaryHover: "#82D1B6",
    primaryText: "#101513",
    secondary: "#7AB8DF",
    tint: "#1A312A",
  },
  semantic: {
    success: "#68C2A3",
    successTint: "#152B23",
    warning: "#E0B465",
    warningTint: "#2C2314",
    error: "#EB8B73",
    errorTint: "#2E1D19",
    info: "#7AB8DF",
    infoTint: "#172633",
  },
  financial: {
    positive: "#68C2A3",
    positiveTint: "#152B23",
    negative: "#EB8B73",
    negativeTint: "#2E1D19",
    transfer: "#7AB8DF",
    transferTint: "#172633",
    forecastBand: "rgba(104, 194, 163, 0.18)",
  },
  charts: [
    "#68C2A3", // Fresh Mint Sage
    "#7AB8DF", // Powder Sky Blue
    "#EB8B73", // Muted Peach Coral
    "#E0B465", // Warm Champagne Gold
    "#DF8CA2", // Dusty Rose Blush
    "#89C298", // Soft Meadow Mint
  ],
} as const;
