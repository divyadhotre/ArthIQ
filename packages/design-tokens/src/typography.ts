/**
 * ArthIQ Typography Tokens — Web and Android shared hierarchy.
 */

export const fontFamilies = {
  display: "'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, sans-serif",
  sans: "'Inter', system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
} as const;

export const fontWeights = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const;

export const typeScale = {
  display: { size: 32, lineHeight: 1.15, weight: "600", letterSpacing: "-0.025em" },
  h1: { size: 24, lineHeight: 1.25, weight: "600", letterSpacing: "-0.02em" },
  h2: { size: 18, lineHeight: 1.35, weight: "600", letterSpacing: "-0.015em" },
  h3: { size: 15, lineHeight: 1.4, weight: "600", letterSpacing: "-0.01em" },
  body: { size: 14, lineHeight: 1.55, weight: "400", letterSpacing: "0em" },
  label: { size: 13, lineHeight: 1.35, weight: "500", letterSpacing: "0.005em" },
  caption: { size: 12, lineHeight: 1.4, weight: "400", letterSpacing: "0.01em" },
  overline: { size: 11, lineHeight: 1.25, weight: "600", letterSpacing: "0.06em" },
} as const;
