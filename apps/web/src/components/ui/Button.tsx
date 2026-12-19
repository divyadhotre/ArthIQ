"use client";

import React, { type ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const sizeStyles: Record<ButtonSize, React.CSSProperties> = {
  sm: { height: 34, padding: "0 13px", fontSize: 13.5 },
  md: { height: 40, padding: "0 18px", fontSize: 14.5 },
  lg: { height: 46, padding: "0 22px", fontSize: 15 },
};

const variantStyles: Record<ButtonVariant, React.CSSProperties> = {
  primary: {
    backgroundColor: "var(--brand-primary)",
    color: "var(--brand-primary-text)",
    border: "1px solid transparent",
  },
  secondary: {
    backgroundColor: "var(--bg-surface)",
    color: "var(--text-primary)",
    border: "1px solid var(--border-strong)",
  },
  ghost: {
    backgroundColor: "transparent",
    color: "var(--text-secondary)",
    border: "1px solid transparent",
  },
  danger: {
    backgroundColor: "var(--status-error)",
    color: "var(--text-inverse)",
    border: "1px solid transparent",
  },
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className,
  style,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading}
      className={className ? `arthiq-btn ${className}` : "arthiq-btn"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 9,
        fontWeight: 600,
        letterSpacing: "-0.005em",
        cursor: isDisabled ? "not-allowed" : "pointer",
        opacity: isDisabled ? 0.58 : 1,
        whiteSpace: "nowrap",
        ...sizeStyles[size],
        ...variantStyles[variant],
        ...style,
      }}
      {...rest}
    >
      {loading ? "Working…" : children}
    </button>
  );
}
