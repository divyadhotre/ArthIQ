"""Verify WCAG 2.1 contrast ratios for ArthIQ light and dark color tokens."""

from __future__ import annotations

import sys


def hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    cleaned = hex_color.lstrip("#")
    return (
        int(cleaned[0:2], 16),
        int(cleaned[2:4], 16),
        int(cleaned[4:6], 16),
    )


def relative_luminance(hex_color: str) -> float:
    def channel(c: int) -> float:
        s = c / 255.0
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4

    r, g, b = hex_to_rgb(hex_color)
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)


def contrast_ratio(fg: str, bg: str) -> float:
    l1 = relative_luminance(fg)
    l2 = relative_luminance(bg)
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


PAIRS: list[tuple[str, str, str, float]] = [
    # Light Mode
    ("Light: text.primary on bg.canvas", "#131A19", "#F7F6F2", 4.5),
    ("Light: text.primary on bg.surface", "#131A19", "#FFFFFF", 4.5),
    ("Light: text.secondary on bg.canvas", "#475250", "#F7F6F2", 4.5),
    ("Light: text.secondary on bg.surface", "#475250", "#FFFFFF", 4.5),
    ("Light: text.muted on bg.surface", "#5F6B69", "#FFFFFF", 4.5),
    ("Light: text.muted on bg.canvas", "#5F6B69", "#F7F6F2", 4.5),
    ("Light: white text on brand.primary", "#FFFFFF", "#0E4D4A", 4.5),
    ("Light: brand.primary on bg.surface", "#0E4D4A", "#FFFFFF", 4.5),
    ("Light: brand.secondary on bg.surface", "#7A5C3E", "#FFFFFF", 4.5),
    ("Light: positive on bg.surface", "#16653E", "#FFFFFF", 4.5),
    ("Light: positive on positiveTint", "#16653E", "#E7F3EC", 4.5),
    ("Light: negative on bg.surface", "#A63232", "#FFFFFF", 4.5),
    ("Light: negative on negativeTint", "#A63232", "#F9EBEB", 4.5),
    ("Light: warning on bg.surface", "#8A4F11", "#FFFFFF", 4.5),
    ("Light: warning on warningTint", "#8A4F11", "#FBF2E6", 4.5),
    ("Light: info on bg.surface", "#2B547E", "#FFFFFF", 4.5),
    ("Light: border.strong on bg.surface (UI 3:1)", "#8B938F", "#FFFFFF", 3.0),
    # Dark Mode
    ("Dark: text.primary on bg.canvas", "#EDF1F0", "#0D1111", 4.5),
    ("Dark: text.primary on bg.surface", "#EDF1F0", "#141A1A", 4.5),
    ("Dark: text.secondary on bg.canvas", "#A6B3B0", "#0D1111", 4.5),
    ("Dark: text.secondary on bg.surface", "#A6B3B0", "#141A1A", 4.5),
    ("Dark: text.muted on bg.surface", "#83918E", "#141A1A", 4.5),
    ("Dark: text.muted on bg.canvas", "#83918E", "#0D1111", 4.5),
    ("Dark: dark ink on brand.primary", "#0B1414", "#4EB3AC", 4.5),
    ("Dark: brand.primary on bg.surface", "#4EB3AC", "#141A1A", 4.5),
    ("Dark: brand.secondary on bg.surface", "#C99F70", "#141A1A", 4.5),
    ("Dark: positive on bg.surface", "#49C389", "#141A1A", 4.5),
    ("Dark: negative on bg.surface", "#E87A7A", "#141A1A", 4.5),
    ("Dark: warning on bg.surface", "#E0A458", "#141A1A", 4.5),
    ("Dark: info on bg.surface", "#74ACE0", "#141A1A", 4.5),
]


def main() -> int:
    failed = False
    for label, fg, bg, minimum in PAIRS:
        ratio = contrast_ratio(fg, bg)
        status = "PASS" if ratio >= minimum else "FAIL"
        if ratio < minimum:
            failed = True
        print(f"[{status}] {label:44s} {fg} / {bg} -> {ratio:5.2f}:1 (min {minimum:.1f}:1)")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
