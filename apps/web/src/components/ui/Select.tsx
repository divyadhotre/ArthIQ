"use client";

import React, { useId, type SelectHTMLAttributes } from "react";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: readonly SelectOption[];
  error?: string;
}

export function Select({ label, options, error, id, style, ...rest }: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {label && (
        <label
          htmlFor={selectId}
          style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text-primary)" }}
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={Boolean(error)}
        style={{
          height: 40,
          padding: "0 12px",
          borderRadius: 8,
          border: `1px solid ${error ? "var(--status-error)" : "var(--border-strong)"}`,
          backgroundColor: "var(--bg-surface)",
          color: "var(--text-primary)",
          fontSize: 14.5,
          ...style,
        }}
        {...rest}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" style={{ fontSize: 12.5, color: "var(--status-error)" }}>
          {error}
        </span>
      )}
    </div>
  );
}
