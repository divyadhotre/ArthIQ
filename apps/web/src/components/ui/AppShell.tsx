"use client";

import React, { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArthIQLogo } from "./ArthIQLogo";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Drawer } from "./Drawer";
import { useTheme } from "./ThemeProvider";

interface NavItem {
  href: string;
  label: string;
  tier: "primary" | "secondary" | "utility";
  shortLabel?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Overview", shortLabel: "Home", tier: "primary" },
  { href: "/transactions", label: "Transactions", shortLabel: "Ledger", tier: "primary" },
  { href: "/planning", label: "Budgets & Goals", shortLabel: "Plan", tier: "primary" },
  { href: "/copilot", label: "Financial Copilot", shortLabel: "Copilot", tier: "primary" },
  { href: "/design-system", label: "Design System", tier: "secondary" },
  { href: "/login", label: "Auth & Onboarding", tier: "utility" },
];

export interface AppShellProps {
  pageTitle: string;
  pageSubtitle?: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  pageTitle,
  pageSubtitle,
  headerActions,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);

  const renderLinks = (items: readonly NavItem[], onNavigate?: () => void) =>
    items.map((item) => {
      const active = pathname === item.href;
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "9px 12px",
            borderRadius: 8,
            textDecoration: "none",
            fontSize: 13.5,
            fontWeight: active ? 600 : 500,
            backgroundColor: active ? "var(--brand-tint)" : "transparent",
            color: active ? "var(--brand-primary)" : "var(--text-secondary)",
          }}
        >
          <span>{item.label}</span>
          {active && (
            <span
              aria-hidden="true"
              style={{
                width: 6,
                height: 6,
                borderRadius: 9999,
                backgroundColor: "var(--brand-primary)",
              }}
            />
          )}
        </Link>
      );
    });

  return (
    <div className="arthiq-shell">
      <aside className="arthiq-rail" aria-label="Primary navigation">
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ padding: "4px 8px" }}>
            <Link href="/" style={{ textDecoration: "none" }}>
              <ArthIQLogo variant="compact" size={26} />
            </Link>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span
              style={{
                padding: "0 12px 6px",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
              }}
            >
              Daily Intelligence
            </span>
            {renderLinks(NAV_ITEMS.filter((n) => n.tier === "primary"))}

            <span
              style={{
                padding: "16px 12px 6px",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
              }}
            >
              Architecture & Auth
            </span>
            {renderLinks(NAV_ITEMS.filter((n) => n.tier !== "primary"))}
          </nav>
        </div>

        <div
          style={{
            borderTop: "1px solid var(--border-default)",
            paddingTop: 14,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <Badge tone="warning">Design Preview · Sample INR Data</Badge>
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            {theme === "light" ? "Switch to Obsidian Dark" : "Switch to Mineral Light"}
          </Button>
        </div>
      </aside>

      <div className="arthiq-main-wrap">
        <header className="arthiq-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <div className="arthiq-only-mobile">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setMoreOpen(true)}
                aria-label="Open navigation menu"
              >
                Menu
              </Button>
            </div>
            <div style={{ minWidth: 0 }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: 20,
                  fontWeight: 600,
                  letterSpacing: "-0.02em",
                  color: "var(--text-primary)",
                }}
              >
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p
                  className="arthiq-hide-mobile"
                  style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}
                >
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="arthiq-hide-tablet">
              <Badge tone="neutral">INR · Asia/Kolkata</Badge>
            </span>
            {headerActions}
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
            >
              {theme === "light" ? "Dark" : "Light"}
            </Button>
          </div>
        </header>

        <main className="arthiq-content">{children}</main>
      </div>

      {/* Mobile Bottom Primary Navigation */}
      <nav className="arthiq-mobile-nav" aria-label="Mobile bottom navigation">
        {NAV_ITEMS.filter((n) => n.tier === "primary").map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                textDecoration: "none",
                fontSize: 12,
                fontWeight: active ? 600 : 500,
                color: active ? "var(--brand-primary)" : "var(--text-secondary)",
                backgroundColor: active ? "var(--brand-tint)" : "transparent",
                minHeight: 40,
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              {item.shortLabel ?? item.label}
            </Link>
          );
        })}
      </nav>

      <Drawer
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="ArthIQ Navigation"
        subtitle="Phase 02 Design Prototype"
      >
        <nav style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {renderLinks(NAV_ITEMS, () => setMoreOpen(false))}
        </nav>
      </Drawer>
    </div>
  );
}
