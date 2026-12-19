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

type NavKey =
  | "overview"
  | "workspace"
  | "transactions"
  | "accounts"
  | "imports"
  | "planning"
  | "budgets"
  | "goals"
  | "intelligence"
  | "copilot"
  | "reports"
  | "settings";

interface NavItem {
  key: NavKey;
  href: string;
  label: string;
  group: "core" | "planning" | "intelligence" | "records";
  shortLabel?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { key: "overview", href: "/", label: "Overview", shortLabel: "Overview", group: "core" },
  { key: "workspace", href: "/workspace", label: "Workspace", shortLabel: "Workspace", group: "core" },
  { key: "transactions", href: "/transactions", label: "Transactions", shortLabel: "Ledger", group: "core" },
  { key: "accounts", href: "/accounts", label: "Accounts", shortLabel: "Accounts", group: "core" },
  { key: "imports", href: "/imports", label: "Import & Documents", shortLabel: "Import", group: "core" },
  { key: "planning", href: "/planning", label: "Planning", group: "planning" },
  { key: "budgets", href: "/budgets", label: "Budgets", group: "planning" },
  { key: "goals", href: "/goals", label: "Savings Goals", group: "planning" },
  { key: "intelligence", href: "/intelligence", label: "Intelligence", group: "intelligence" },
  { key: "copilot", href: "/copilot", label: "AI Copilot", group: "intelligence" },
  { key: "reports", href: "/reports", label: "Reports", group: "records" },
  { key: "settings", href: "/settings", label: "Settings", group: "records" },
];

function NavIcon({ navKey, active }: { navKey: NavKey; active: boolean }) {
  const stroke = active ? "var(--brand-primary)" : "var(--text-muted)";
  const props = {
    width: 17,
    height: 17,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke,
    strokeWidth: active ? 2.2 : 1.85,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (navKey) {
    case "overview":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="5" rx="2" />
          <rect x="13" y="10" width="8" height="11" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
        </svg>
      );
    case "workspace":
      return (
        <svg {...props}>
          <path d="M4 7h16M4 12h10M4 17h7" />
          <circle cx="18" cy="15.5" r="3.5" />
        </svg>
      );
    case "transactions":
      return (
        <svg {...props}>
          <path d="M7 7h12M16 4l3 3-3 3M17 17H5M8 14l-3 3 3 3" />
        </svg>
      );
    case "accounts":
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M3 10h18M16 15h2" />
        </svg>
      );
    case "imports":
      return (
        <svg {...props}>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M12 17v-5M9.5 14.5 12 12l2.5 2.5" />
        </svg>
      );
    case "planning":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="17" rx="2.5" />
          <path d="M8 2v4M16 2v4M3 10h18M8 15h4M8 18h7" />
        </svg>
      );
    case "budgets":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3v9l6.5 3.5" />
        </svg>
      );
    case "goals":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="12" cy="12" r="1.2" fill={stroke} />
        </svg>
      );
    case "intelligence":
      return (
        <svg {...props}>
          <path d="M4 18 9 13l4 3 7-9" />
          <path d="M16 7h4v4" />
        </svg>
      );
    case "copilot":
      return (
        <svg {...props}>
          <rect x="5" y="7" width="14" height="10" rx="4" />
          <path d="M12 3v4M9 12h.01M15 12h.01M8 20h8" />
        </svg>
      );
    case "reports":
      return (
        <svg {...props}>
          <path d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
          <path d="M9 13h6M9 17h4" />
        </svg>
      );
    case "settings":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
        </svg>
      );
  }
}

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

  const isRouteActive = (href: string) =>
    pathname === href || (href === "/intelligence" && pathname === "/insights");

  const renderLinks = (items: readonly NavItem[], onNavigate?: () => void) =>
    items.map((item) => {
      const active = isRouteActive(item.href);
      return (
        <Link
          key={item.href}
          href={item.href}
          className="arthiq-nav-link"
          {...(onNavigate ? { onClick: onNavigate } : {})}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "9px 12px",
            borderRadius: 10,
            textDecoration: "none",
            fontSize: 14.5,
            fontWeight: active ? 700 : 600,
            backgroundColor: active ? "var(--brand-tint)" : "transparent",
            color: active ? "var(--brand-primary)" : "var(--text-secondary)",
            borderLeft: active ? "3px solid var(--brand-primary)" : "3px solid transparent",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <NavIcon navKey={item.key} active={active} />
            <span>{item.label}</span>
          </span>
          {active && (
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: 9999,
                backgroundColor: "var(--brand-secondary)",
              }}
            />
          )}
        </Link>
      );
    });

  const groupHeadingStyle: React.CSSProperties = {
    padding: "14px 12px 5px",
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
  };

  return (
    <div className="arthiq-shell">
      <aside className="arthiq-rail" aria-label="Primary navigation">
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ padding: "4px 6px" }}>
            <Link href="/" style={{ textDecoration: "none" }}>
              <ArthIQLogo variant="compact" size={30} />
            </Link>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ ...groupHeadingStyle, paddingTop: 0 }}>Core Command</span>
            {renderLinks(NAV_ITEMS.filter((n) => n.group === "core"))}

            <span style={groupHeadingStyle}>Planning</span>
            {renderLinks(NAV_ITEMS.filter((n) => n.group === "planning"))}

            <span style={groupHeadingStyle}>Intelligence &amp; AI</span>
            {renderLinks(NAV_ITEMS.filter((n) => n.group === "intelligence"))}

            <span style={groupHeadingStyle}>Records</span>
            {renderLinks(NAV_ITEMS.filter((n) => n.group === "records"))}
          </nav>
        </div>

        <div
          style={{
            borderTop: "1px solid var(--border-default)",
            paddingTop: 14,
            marginTop: 14,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {user && (
            <div style={{ fontSize: 12.5, color: "var(--text-secondary)", padding: "0 4px" }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--text-primary)" }}>
                {user.full_name || user.email}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {user.email}
              </div>
            </div>
          )}
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            {theme === "light" ? "Botanical Dark" : "Warm Ivory"}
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
                className="font-display"
                style={{
                  margin: 0,
                  fontSize: 27,
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  lineHeight: 1.15,
                  color: "var(--text-primary)",
                }}
              >
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p
                  className="arthiq-hide-mobile"
                  style={{ margin: "3px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}
                >
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="arthiq-hide-tablet">
              <Badge tone="brand">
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
              {theme === "light" ? "Dark Mode" : "Light Mode"}
            </Button>
          </div>
        </header>

        <main className="arthiq-content">{children}</main>
      </div>

      {/* Mobile Bottom Primary Navigation */}
      <nav className="arthiq-mobile-nav" aria-label="Mobile bottom navigation">
        {NAV_ITEMS.filter((n) => n.group === "core").map((item) => {
          const active = isRouteActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              style={{
                padding: "8px 8px",
                borderRadius: 9,
                textDecoration: "none",
                fontSize: 12,
                fontWeight: active ? 700 : 600,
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
