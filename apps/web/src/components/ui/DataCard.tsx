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

const padMap = { sm: 16, md: 22, lg: 26 };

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
      className={
        className
          ? `arthiq-card-interactive arthiq-fade-in ${className}`
          : "arthiq-card-interactive arthiq-fade-in"
      }
      style={{
        backgroundColor: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        borderRadius: 14,
        padding: padMap[padding],
        minWidth: 0,
      }}
    >
      {(title || action) && (
        <header
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div style={{ flex: "1 1 200px", minWidth: 0 }}>
            {title && (
              <h3
                className="font-display"
                style={{
                  margin: 0,
                  fontSize: 17.5,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                  letterSpacing: "-0.02em",
                  overflowWrap: "anywhere",
                }}
              >
                {title}
              </h3>
            )}
            {subtitle && (
              <p
                style={{
                  margin: "3px 0 0",
                  fontSize: 13.5,
                  color: "var(--text-muted)",
                  overflowWrap: "anywhere",
                }}
              >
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
