# ArthIQ — Brand Guidelines

**Version**: 1.0 (Phase 02 Design Baseline)
**Selected Visual Direction**: *Precision Ledger* (Architectural Mineral Light & Obsidian Dark)

---

## 1. Brand Essence & Personality

ArthIQ is a personal financial intelligence platform built on verified arithmetic, explainable models, and calm decision support.

- **Brand Traits**: Intelligent, calm, precise, trustworthy, timeless, understated.
- **Anti-Patterns Explicitly Rejected**: Neon fintech hype, saturated rainbow charts, purple "AI magic" gradients, generic rupee-coin or cartoon-brain icons, cluttered floating-card dashboards.

---

## 2. Original Geometric Identity: *The Calibrated Prism*

### 2.1 Concept & Symbolism
The ArthIQ mark is an architectural geometric construct built on a strict `32 × 32` unit grid:
- **Left Ascending Plane**: A chamfered structural bar rising from baseline to apex, representing verified financial records building upward into clarity.
- **Right Calibrated Pillar**: A crisp vertical anchor column representing deterministic accounting stability (`NUMERIC(19,4)` rigor).
- **Bridge & Aperture Node**: A diagonal-to-horizontal precision bridge with an inset focal node (muted bronze `#7A5C3E` in light mode / `#C99F70` in dark mode) symbolizing connected intelligence and human-confirmed decision-making.

No rupee sign (`₹`), dollar sign, or brain silhouette is used.

### 2.2 Logo Variants & Asset Inventory

All master vector assets live in `packages/brand-assets/svg/`:

| Asset | File | Use Case |
| :--- | :--- | :--- |
| Primary Logo (Light) | `arthiq-logo-primary-light.svg` | Light headers, documentation, web marketing |
| Primary Logo (Dark) | `arthiq-logo-primary-dark.svg` | Dark mode headers, obsidian surfaces |
| Compact Lockup | `arthiq-logo-compact.svg` | App top bars, narrow sidebars, mobile headers |
| Symbol-Only Mark | `arthiq-mark-color.svg` | Collapsed sidebar rail, loading indicators, badges |
| Monochrome (Light Bg) | `arthiq-mark-mono-light.svg` | Exported PDF financial reports, print statements |
| Monochrome (Dark Bg) | `arthiq-mark-mono-dark.svg` | Dark embossed/watermarked surfaces |
| Favicon | `arthiq-favicon.svg` | Browser tabs (`16×16` to `32×32`, simplified stroke weight) |
| Android App Icon | `arthiq-android-icon.svg` | Adaptive launcher icon (`512×512` safe-zone compliant) |
| Social / Profile Mark | `arthiq-social-mark.svg` | GitHub, social profiles, store listings (`512×512`) |

---

## 3. Proportions, Clear Space & Minimum Sizing

- **Symbol Grid**: `32 × 32` master grid (`4px` stroke/limb thickness; `45°` structural chamfers).
- **Wordmark Pairing**: `Arth` in SemiBold (`600`), `IQ` in Medium (`500`) with `-0.025em` tracking—avoiding heavy all-caps shouting.
- **Clear Space (`x`)**: Minimum clear space around any logo lockup equals `0.5 ×` the height of the symbol mark (`x = 16px` when mark is `32px`). No text, rules, or edges may intrude into this buffer.
- **Minimum Sizes**:
  - Primary Horizontal Lockup: `112px` width (Web) / `104dp` (Android).
  - Symbol-Only Mark: `20px × 20px` (standard UI) / `16px × 16px` (using simplified `arthiq-favicon.svg`).

---

## 4. Incorrect Usage Rules

1. **Do not** recolor the mark with gradients, neon accents, or multi-color rainbow fills.
2. **Do not** stretch, skew, rotate, or add drop shadows/glows to the logo.
3. **Do not** place the dark-ink logo on dark surfaces or the light-ink logo on light surfaces.
4. **Do not** swap the wordmark font for decorative script, condensed display, or all-caps monospace.
5. **Do not** embed the mark inside arbitrary badges, shields, or circular frames other than the official `arthiq-android-icon.svg` / `arthiq-social-mark.svg` specifications.
