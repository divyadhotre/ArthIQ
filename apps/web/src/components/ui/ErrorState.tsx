"use client";

import React from "react";
import { Button } from "./Button";

export interface ErrorStateProps {
  title?: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Unable to load financial records",
  message,
  requestId,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      style={{
        padding: 24,
        borderRadius: 12,
        border: "1px solid var(--status-error)",
        backgroundColor: "var(--status-error-tint)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "var(--status-error)" }}>
        {title}
      </h3>
      <p style={{ margin: 0, fontSize: 13, color: "var(--text-primary)" }}>{message}</p>
      {requestId && (
        <span className="font-mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
          Request ID: {requestId}
        </span>
      )}
      {onRetry && (
        <div style={{ marginTop: 6 }}>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Retry request
          </Button>
        </div>
      )}
    </div>
  );
}
