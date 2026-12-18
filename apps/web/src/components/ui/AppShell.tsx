"use client";

import React, { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/authContext";
import { ArthIQLogo } from "./ArthIQLogo";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Drawer } from "./Drawer";
import { useTheme } from "./ThemeProvider";

interface NavItem {
  href: string;
  label: string;
  group: "core" | "planning" | "account";
  shortLabel?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Overview", shortLabel: "Overview", group: "core" },
  { href: "/transactions", label: "Transactions", shortLabel: "Ledger", group: "core" },
  { href: "/accounts", label: "Accounts", shortLabel: "Accounts", group: "core" },
  { href: "/imports", label: "Import & Documents", shortLabel: "Import", group: "core" },
  { href: "/budgets", label: "Budgets", group: "planning" },
  { href: "/goals", label: "Savings Goals", group: "planning" },
  { href: "/insights", label: "Insights", group: "planning" },
  { href: "/copilot", label: "AI Copilot", group: "planning" },
  { href: "/reports", label: "Reports", group: "account" },
  { href: "/settings", label: "Settings", group: "account" },
];

export interface AppShellProps {
  pageTitle: string;
  pageSubtitle?: string | undefined;
  headerActions?: ReactNode | undefined;
  children: ReactNode;
}

export function AppShell({
  pageTitle,
  pageSubtitle,
  headerActions,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);

  const handleLogout = async () => {
    await logout(false);
    router.replace("/login");
  };

  const renderLinks = (items: readonly NavItem[], onNavigate?: () => void) =>
    items.map((item) => {
      const active = pathname === item.href;
      return (
        <Link
          key={item.href}
          href={item.href}
          {...(onNavigate ? { onClick: onNavigate } : {})}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 12px",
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
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ padding: "4px 8px" }}>
            <Link href="/" style={{ textDecoration: "none" }}>
              <ArthIQLogo variant="compact" size={26} />
            </Link>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: 3 }}>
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
              Ledger &amp; Ingestion
            </span>
            {renderLinks(NAV_ITEMS.filter((n) => n.group === "core"))}

            <span
              style={{
                padding: "14px 12px 6px",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
              }}
            >
              Planning &amp; Intelligence
            </span>
            {renderLinks(NAV_ITEMS.filter((n) => n.group === "planning"))}

            <span
              style={{
                padding: "14px 12px 6px",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
              }}
            >
              Workspace
            </span>
            {renderLinks(NAV_ITEMS.filter((n) => n.group === "account"))}
          </nav>
        </div>

        <div
          style={{
            borderTop: "1px solid var(--border-default)",
            paddingTop: 14,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {user && (
            <div style={{ fontSize: 12, color: "var(--text-secondary)", padding: "0 4px" }}>
              <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                {user.full_name || user.email}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}>
                {user.email}
              </div>
            </div>
          )}
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            {theme === "light" ? "Obsidian Dark" : "Mineral Light"}
          </Button>
          {user && (
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              Sign out
            </Button>
          )}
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
              <Badge tone="neutral">
                {user ? `${user.default_currency} · ${user.timezone}` : "INR · Asia/Kolkata"}
              </Badge>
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
        {NAV_ITEMS.filter((n) => n.group === "core").map((item) => {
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
        subtitle={user?.email}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <nav style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {renderLinks(NAV_ITEMS, () => setMoreOpen(false))}
          </nav>
          {user && (
            <Button variant="secondary" onClick={handleLogout}>
              Sign out
            </Button>
          )}
        </div>
      </Drawer>
    </div>
  );
}
