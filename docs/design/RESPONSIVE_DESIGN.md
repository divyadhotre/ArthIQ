# ArthIQ — Responsive Design & Cross-Platform Adaptation

**Version**: 1.0 (Phase 02 Design Baseline)

---

## 1. Breakpoint & Form-Factor Strategy

ArthIQ never simply shrinks desktop multi-column cards to mobile widths. Each breakpoint adapts navigation, density, tables, and charts intentionally.

| Form Factor | Viewport Width | Navigation Pattern | Grid Columns | Table & Chart Adaptation |
| :--- | :--- | :--- | :--- | :--- |
| **Large Desktop** | `>= 1440px` | Persistent `240px` left rail + top context bar (`max-width: 1360px` content) | 12 cols (`24px` gutter) | Full multi-column tables; `8 + 4` split charts; side-by-side Copilot + Evidence drawer |
| **Standard Desktop** | `1024px – 1439px` | Persistent `220px` (or collapsible `68px` icon rail) + top bar | 12 cols (`20px` gutter) | Compact table padding; `7 + 5` chart/budget split; slide-over detail drawer |
| **Tablet** | `768px – 1023px` | Collapsible rail drawer (`Menu` trigger) + sticky context bar | 8 cols (`16px` gutter) | 2×2 KPI grid; single-column stacked charts; horizontal scroll-safe tables |
| **Mobile Web** | `<= 767px` | Sticky `56px` header + fixed bottom 4-tab bar + "More" drawer | 4 cols (`16px` gutter) | Tables convert to stacked ledger rows (merchant/category left, tabular amount/status right); charts simplify axis ticks and tap-to-inspect tooltips |
| **Android (React Native / Expo)** | Native `dp` (`360dp+`) | Native bottom tab navigator (`Overview`, `Ledger`, `Budgets`, `Copilot`) + Stack screens + Android hardware back handling | Single column (`16dp` outer padding) | Minimum `48dp × 48dp` touch targets, `expo-secure-store`, platform-native date/document pickers, `tabular-nums` via `fontVariant: ['tabular-nums']` |

---

## 2. Mobile Overflow & Touch Target Guardrails

1. **Zero Horizontal Page Overflow**: Only explicitly wrapped data tables may scroll horizontally on tablet; mobile views convert multi-column transaction rows into structured two-line ledger list items.
2. **Minimum Touch Targets**: `44px × 44px` on Mobile Web; `48dp × 48dp` on Android.
3. **Chart Readability on Small Screens**: Reduce X-axis tick density to start/mid/end dates (`3` labels max on mobile), keep Y-axis units abbreviated in Indian notation (`₹20k`, `₹1.2L`), and replace hover-only tooltips with tap-focused summary readouts above the chart.
