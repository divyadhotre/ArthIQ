"use client";

import React from "react";

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export interface TabsProps {
  items: readonly TabItem[];
  activeId: string;
  onChange: (id: string) => void;
}

export function Tabs({ items, activeId, onChange }: TabsProps) {
  return (
    <div
      role="tablist"
      style={{
        display: "inline-flex",
        gap: 4,
        padding: 3,
        borderRadius: 8,
        backgroundColor: "var(--bg-elevated)",
        border: "1px solid var(--border-default)",
        flexWrap: "wrap",
      }}
    >
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={selected}
            onClick={() => onChange(item.id)}
            style={{
              height: 30,
              padding: "0 12px",
              borderRadius: 6,
              border: "none",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: selected ? 600 : 500,
              backgroundColor: selected ? "var(--bg-surface)" : "transparent",
              color: selected ? "var(--text-primary)" : "var(--text-secondary)",
              boxShadow: selected ? "var(--shadow-level1)" : "none",
            }}
          >
            {item.label}
            {typeof item.count === "number" && (
              <span className="tnum" style={{ marginLeft: 6, color: "var(--text-muted)" }}>
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
