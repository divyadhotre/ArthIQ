/**
 * ArthIQ Motion & Interaction Tokens.
 * Restrained durations that never delay financial entry.
 */

export const durations = {
  instant: 0,
  fast: 120,
  normal: 180,
  deliberate: 240,
} as const;

export const easing = {
  standard: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  exit: "cubic-bezier(0.4, 0, 1, 1)",
  enter: "cubic-bezier(0, 0, 0.2, 1)",
} as const;
