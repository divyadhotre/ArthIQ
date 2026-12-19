"use client";

import React, { useId, type InputHTMLAttributes } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string | undefined;
  helperText?: string | undefined;
  error?: string | undefined;
  monospace?: boolean | undefined;
}

export function Input({
  label,
  helperText,
  error,
  monospace = false,
  id,
  style,
  ...rest
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {label && (
        <label
          htmlFor={inputId}
          style={{
            fontSize: 13.5,
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        className={monospace ? "font-mono tnum" : "tnum"}
        style={{
          height: 40,
          padding: "0 13px",
          borderRadius: 8,
          border: `1px solid ${error ? "var(--status-error)" : "var(--border-strong)"}`,
          backgroundColor: "var(--bg-surface)",
          color: "var(--text-primary)",
          fontSize: 14.5,
          width: "100%",
          ...style,
        }}
        {...rest}
      />
      {error ? (
        <span role="alert" style={{ fontSize: 12.5, color: "var(--status-error)" }}>
          {error}
        </span>
      ) : (
        helperText && (
          <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{helperText}</span>
        )
      )}
    </div>
  );
}
