# ArthIQ — Design Decisions & Visual Exploration

**Version**: 1.0 (Phase 02 Design Baseline)

---

## 1. Visual Exploration: Three Distinct FinTech Directions

Before locking tokens and components, three distinct visual directions were explored and scored against ArthIQ's product needs (students, salaried professionals, individuals in India managing INR finances across Web and Android).

### Direction A: *Precision Ledger* (Selected)
- **Brand Personality**: Calm, architectural, ledger-accurate, editorial clarity without coldness.
- **Typography**: `Plus Jakarta Sans` (headings/display) + `Inter` with tabular numerals (`tnum`, `cv11`) for dense ledger tables + `JetBrains Mono` for hashes/account masks/audit IDs.
- **Color Philosophy**: Warm mineral stone (`#F7F6F2`) and crisp white sheets in light mode; obsidian slate (`#0D1111`) in dark mode; deep verdigris teal (`#0E4D4A` / `#4EB3AC`) paired with muted burnished bronze (`#7A5C3E` / `#C99F70`).
- **Layout & Surfaces**: `1px` hairline structural borders (`#DDD8CE` / `#273232`) and whitespace hierarchy instead of stacked drop-shadow cards.
- **Data Visualization**: Low-saturation semantic lines, dashed/hatched forecast regions with `p10–p90` confidence bands, direct inline value labels, zero 3D/rainbow clutter.
- **Navigation**: Task-weighted left rail (Desktop) + bottom primary bar with "More" sheet (Mobile/Android) keeping daily tasks one tap away.
- **Mobile Behaviour**: Stacked headline metrics, horizontal bar breakdowns instead of wide multi-series tables, swipe/sheet transaction detail.

### Direction B: *Obsidian Quant Desk*
- **Brand Personality**: High-density dark-mode analytical terminal.
- **Typography**: Monospace-heavy (`IBM Plex Mono` + `IBM Plex Sans`).
- **Color Philosophy**: Near-black `#080A0C`, steel-blue accents, high grid density.
- **Trade-offs**: Strong for power traders, but feels intimidating and fatiguing for students or casual weekly check-ins in bright daylight on Android phones.

### Direction C: *Editorial Wealth Folio*
- **Brand Personality**: Print-magazine private wealth journal.
- **Typography**: High-contrast serif (`Newsreader`) paired with sans-serif body.
- **Color Philosophy**: Cream paper, charcoal ink, terracotta highlights.
- **Trade-offs**: Elegant for narrative insights and annual reports, but serif display hierarchy weakens legibility in compact reconciliation tables, import previews, and small Android viewports.

---

## 2. Evaluation Matrix

| Criterion | Direction A (*Precision Ledger*) | Direction B (*Obsidian Quant*) | Direction C (*Editorial Folio*) |
| :--- | :---: | :---: | :---: |
| **Financial Trust** | **5 / 5** | 4 / 5 | 4 / 5 |
| **Brand Recognition** | **5 / 5** | 3 / 5 | 4 / 5 |
| **Table & Number Readability** | **5 / 5** | 5 / 5 | 3 / 5 |
| **WCAG Accessibility (Light + Dark)** | **5 / 5** | 4 / 5 (weak daylight) | 4 / 5 |
| **Web & Android Scalability** | **5 / 5** | 3 / 5 | 4 / 5 |
| **Long-Term Visual Relevance** | **5 / 5** | 4 / 5 | 4 / 5 |
| **Total** | **30 / 30** | **23 / 30** | **23 / 30** |

**Decision**: Adopt **Direction A — Precision Ledger** across Web, Android, and exported PDF reports.

---

## 3. Key UX & Systems Decisions

1. **Hairline Architecture Over Floating Cards**: Reduce nested box borders and drop shadows (`box-shadow` reserved strictly for popovers, dialogs, and drawers). This preserves visual calm on data-dense financial screens.
2. **Non-Color Redundancy for Money**: Positive inflows carry `+` prefix and upward/check semantics; outflows carry `−` prefix; internal transfers carry `⇄` neutral styling so color-vision-deficient users never confuse spending, income, and self-transfers.
3. **Indian Numbering Format (`en-IN`)**: Display `₹1,24,500.00` (lakhs/crores grouping) with `font-variant-numeric: tabular-nums` so decimal points and columns align vertically in every table.
4. **Restrained Motion (`120ms–220ms`)**: Subtle transitions (`cubic-bezier(0.2, 0.8, 0.2, 1)`) strictly honor `@media (prefers-reduced-motion: reduce)` and never block rapid transaction entry.
5. **Distinguish Historical vs. Forecasted Data**: Historical lines render solid; forecasted medians render dashed with shaded `p10–p90` confidence bands and explicit sample-size/confidence captions.
