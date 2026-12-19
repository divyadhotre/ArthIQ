/**
 * ArthIQ Typography Tokens — Web and Android shared hierarchy.
 */

export const fontFamilies = {
  display: "'Sora', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
  sans: "'Plus Jakarta Sans', system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
} as const;

export const fontWeights = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const;

export const typeScale = {
  display: { size: 36, lineHeight: 1.14, weight: "700", letterSpacing: "-0.03em" },
  h1: { size: 27, lineHeight: 1.2, weight: "700", letterSpacing: "-0.025em" },
  h2: { size: 20, lineHeight: 1.3, weight: "600", letterSpacing: "-0.02em" },
  h3: { size: 17, lineHeight: 1.35, weight: "600", letterSpacing: "-0.015em" },
  body: { size: 15, lineHeight: 1.6, weight: "400", letterSpacing: "0em" },
  label: { size: 13.5, lineHeight: 1.4, weight: "600", letterSpacing: "0.005em" },
  caption: { size: 12.5, lineHeight: 1.45, weight: "500", letterSpacing: "0.01em" },
  overline: { size: 11.5, lineHeight: 1.25, weight: "700", letterSpacing: "0.07em" },
} as const;
