"use client";

import React, { type ReactNode } from "react";

export interface DataCardProps {
  title?: string | undefined;
  subtitle?: string | undefined;
  action?: ReactNode | undefined;
  children: ReactNode;
  padding?: "sm" | "md" | "lg";
  className?: string | undefined;
}

const padMap = { sm: 14, md: 20, lg: 24 };

export function DataCard({
  title,
  subtitle,
  action,
  children,
  padding = "md",
  className,
}: DataCardProps) {
  return (
    <section
      className={className ? `arthiq-card-interactive arthiq-fade-in ${className}` : "arthiq-card-interactive arthiq-fade-in"}
      style={{
        backgroundColor: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        borderRadius: 12,
        padding: padMap[padding],
      }}
    >
      {(title || action) && (
        <header
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            {title && (
              <h3
                style={{
                  margin: 0,
                  fontSize: 16,
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  letterSpacing: "-0.015em",
                }}
              >
                {title}
              </h3>
            )}
            {subtitle && (
              <p style={{ margin: "3px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
                {subtitle}
              </p>
            )}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
