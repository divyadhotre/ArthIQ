# ArthIQ — Design System Specification

**Version**: 1.0 (Phase 02 Baseline)
**Token Source of Truth**: `packages/design-tokens/src/index.ts`

---

## 1. Color System & Verified WCAG 2.1 Contrast

All ratios below were verified programmatically via `scripts/verify_contrast.py`.

### 1.1 Light Theme (*Architectural Mineral*)

| Token | Hex | Role | Verified Contrast Pair |
| :--- | :--- | :--- | :--- |
| `bg.canvas` | `#F7F6F2` | Application background | `text.primary` → **16.33:1** (AAA) |
| `bg.surface` | `#FFFFFF` | Primary sheet / ledger surface | `text.primary` → **17.65:1** (AAA) |
| `bg.elevated` | `#EFECE6` | Table headers, grouped rows, secondary wells | — |
| `bg.subtle` | `#E6E2DA` | Subtle hover / active pill background | — |
| `border.default` | `#DDD8CE` | `1px` hairline dividers & card boundaries | — |
| `border.strong` | `#8B938F` | Input borders, focus boundaries | on `bg.surface` → **3.15:1** (AA UI) |
| `text.primary` | `#131A19` | Primary headings, amounts, body copy | on `bg.surface` → **17.65:1** |
| `text.secondary` | `#475250` | Subtitles, column headers, descriptions | on `bg.surface` → **8.11:1** |
| `text.muted` | `#5F6B69` | Captions, timestamps, helper text | on `bg.surface` → **5.54:1** (AA) |
| `brand.primary` | `#0E4D4A` | Primary actions, active nav, core series | white text → **9.64:1** (AAA) |
| `brand.primaryHover` | `#0A3B39` | Hover/pressed primary control | — |
| `brand.secondary` | `#7A5C3E` | Secondary accent, forecast/model marker | on `bg.surface` → **6.13:1** |
| `brand.tint` | `#E4EFEF` | Active tab/nav tint, selected row wash | — |
| `financial.positive` | `#16653E` | Income, surplus, verified match | on `bg.surface` → **7.08:1** / tint `#E7F3EC` → **6.22:1** |
| `financial.negative` | `#A63232` | Expense outflow, budget overrun, alert | on `bg.surface` → **6.72:1** / tint `#F9EBEB` → **5.80:1** |
| `status.warning` | `#8A4F11` | Review required, low-confidence flag | on `bg.surface` → **6.55:1** / tint `#FBF2E6` → **5.91:1** |
| `status.info` | `#2B547E` | Transfers, AI tool status, informational callout | on `bg.surface` → **7.86:1** |

### 1.2 Dark Theme (*Obsidian Ledger*)

| Token | Hex | Role | Verified Contrast Pair |
| :--- | :--- | :--- | :--- |
| `bg.canvas` | `#0D1111` | Application background | `text.primary` → **16.68:1** |
| `bg.surface` | `#141A1A` | Primary sheet / ledger surface | `text.primary` → **15.47:1** |
| `bg.elevated` | `#1B2323` | Table headers, grouped panels | — |
| `bg.subtle` | `#242E2E` | Interactive hover / subtle container | — |
| `border.default` | `#273232` | `1px` structural hairline | — |
| `border.strong` | `#3A4848` | Input outlines, focus borders | — |
| `text.primary` | `#EDF1F0` | Headings, monetary values, body | on `bg.surface` → **15.47:1** |
| `text.secondary` | `#A6B3B0` | Descriptions, labels | on `bg.surface` → **8.13:1** |
| `text.muted` | `#83918E` | Captions, metadata | on `bg.surface` → **5.37:1** |
| `brand.primary` | `#4EB3AC` | Primary action fill / dark-mode accent | `#0B1414` ink → **7.44:1** / on surface → **7.02:1** |
| `brand.secondary` | `#C99F70` | Forecast/AI highlight | on `bg.surface` → **7.28:1** |
| `financial.positive` | `#49C389` | Income / surplus | on `bg.surface` → **7.93:1** |
| `financial.negative` | `#E87A7A` | Outflow / overrun | on `bg.surface` → **6.29:1** |
| `status.warning` | `#E0A458` | Review required / caution | on `bg.surface` → **8.07:1** |
| `status.info` | `#74ACE0` | Transfers / neutral informational state | on `bg.surface` → **7.31:1** |

---

## 2. Typography System

- **Display & Headings**: `Plus Jakarta Sans`, fallback `system-ui, -apple-system, sans-serif` (clean geometric legibility).
- **UI Body & Financial Tables**: `Inter`, fallback `system-ui, sans-serif` with `font-variant-numeric: tabular-nums lining-nums` (`tnum`, `lnum`, `cv11`) enforced on every number, amount, and date column.
- **Technical / Audit Monospace**: `JetBrains Mono`, fallback `ui-monospace, monospace` (transaction IDs, SHA-256 hashes, masked account digits, API tool identifiers).

| Role | Size (Web) | Line Height | Weight | Tracking |
| :--- | :--- | :--- | :--- | :--- |
| `display` (Hero KPI) | `32px` (`2rem`) | `1.15` | `600` | `-0.025em` |
| `h1` (Page Title) | `24px` (`1.5rem`) | `1.25` | `600` | `-0.02em` |
| `h2` (Section Heading) | `18px` (`1.125rem`) | `1.35` | `600` | `-0.015em` |
| `h3` (Card / Panel Title) | `15px` (`0.9375rem`) | `1.40` | `600` | `-0.01em` |
| `body` | `14px` (`0.875rem`) | `1.55` | `400` | `0em` |
| `label` | `13px` (`0.8125rem`) | `1.35` | `500` | `0.005em` |
| `caption` | `12px` (`0.75rem`) | `1.40` | `400` | `0.01em` |
| `overline` | `11px` (`0.6875rem`) | `1.25` | `600` | `0.06em` (uppercase) |

---

## 3. Spacing, Grid, Radii, Elevation & Motion

- **Base Grid**: `4px` micro-unit (`4, 8, 12, 16, 20, 24, 32, 40, 48, 64`).
- **Layout Grid**: 12 columns on Desktop (`24px` gutter, `max-width: 1360px`); 8 columns Tablet (`20px` gutter); 4 columns Mobile (`16px` gutter).
- **Border Radius**: `sm: 6px` (inputs, tags), `md: 8px` (buttons, small cards), `lg: 12px` (panels, modals), `pill: 9999px` (status chips only).
- **Elevation**:
  - `level0`: Flat (`border: 1px solid border.default`, no shadow) — standard data cards & tables.
  - `level1`: `0 1px 2px rgba(15, 23, 22, 0.05)` — sticky headers / elevated controls.
  - `level2`: `0 12px 32px -8px rgba(15, 23, 22, 0.14)` — dialogs, drawers, popovers.
- **Focus Ring**: `2px solid brand.primary` with `2px` offset (`box-shadow: 0 0 0 2px bg.surface, 0 0 0 4px brand.primary`).
- **Motion**: `fast: 120ms`, `normal: 180ms`, `deliberate: 240ms`; easing `cubic-bezier(0.2, 0.8, 0.2, 1)`; disabled automatically under `prefers-reduced-motion: reduce`.
- **Iconography**: `1.5px` uniform stroke (`16px` inline, `20px` nav/buttons, `24px` section empty-state); semantic icons only, never decorative bloat.

---

## 4. Financial Data Visualization Design Language

Every chart lives inside `<ChartContainer />` enforcing:
1. **Explicit Question Title** (e.g., *"Are monthly inflows outpacing outflows across the current cycle?"*).
2. **Unit & Date Range Label** (`INR (₹) · 18 Nov – 17 Dec 2026`).
3. **Zero-Anchored Scales** for bar/area comparisons so visual proportions never exaggerate small deltas.
4. **Historical vs. Forecast Differentiation**: Historical series = solid stroke (`2px`); Forecasted series = dashed stroke (`6,4`) + translucent `p10–p90` confidence band (`14%` opacity).
5. **Restrained 6-Tone Category Palette** (low-saturation mineral slate, verdigris, bronze, muted sage, steel blue, warm stone) — never neon rainbows.
6. **Direct Labels & Accessible Tooltips**: Interactive keyboard-focusable data points + concise 1-line textual takeaway beneath or alongside the chart.

---

## 5. Component Inventory (`apps/web/src/components/ui/`)

All 17 required reusable components are implemented with strict TypeScript props, ARIA semantics, and light/dark token bindings:
`Button`, `Input`, `Select`, `Dialog`, `Drawer`, `Tooltip`, `DataTable`, `DataCard`, `ChartContainer`, `AppShell` (Navigation), `Toast`/`Banner` (Notifications), `Tabs`, `FilterBar`, `DateRangeSelector`, `LoadingState`, `EmptyState`, `ErrorState`, plus domain helpers `MoneyText` and `ArthIQLogo`.
