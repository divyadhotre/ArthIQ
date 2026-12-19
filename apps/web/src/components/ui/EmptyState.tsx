"use client";

import React, { type ReactNode } from "react";
import { ArthAIEmblem, type ArthAIState } from "./ArthAIEmblem";

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  emblemState?: ArthAIState;
}

export function EmptyState({ title, description, action, emblemState }: EmptyStateProps) {
  return (
    <div
      className="arthiq-fade-in"
      style={{
        padding: "36px 24px",
        textAlign: "center",
        border: "1px dashed var(--border-strong)",
        borderRadius: 14,
        backgroundColor: "var(--bg-surface)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      {emblemState ? (
        <ArthAIEmblem state={emblemState} size="md" />
      ) : (
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            backgroundColor: "var(--brand-tint)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--brand-primary)",
            fontWeight: 700,
            fontSize: 18,
          }}
          aria-hidden="true"
        >
          ✦
        </div>
      )}
      <h3 className="font-display" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
        {title}
      </h3>
      <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)", maxWidth: 460 }}>
        {description}
      </p>
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}
