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
    # Light Mode (Cool Slate + Teal-Blue + Electric Cyan)
    ("Light: text.primary on bg.canvas", "#0F172A", "#F4F7FA", 4.5),
    ("Light: text.primary on bg.surface", "#0F172A", "#FFFFFF", 4.5),
    ("Light: text.secondary on bg.canvas", "#334155", "#F4F7FA", 4.5),
    ("Light: text.secondary on bg.surface", "#334155", "#FFFFFF", 4.5),
    ("Light: text.muted on bg.surface", "#526071", "#FFFFFF", 4.5),
    ("Light: text.muted on bg.canvas", "#526071", "#F4F7FA", 4.5),
    ("Light: white text on brand.primary", "#FFFFFF", "#0B6985", 4.5),
    ("Light: brand.primary on bg.surface", "#0B6985", "#FFFFFF", 4.5),
    ("Light: brand.secondary on bg.surface", "#0369A1", "#FFFFFF", 4.5),
    ("Light: positive on bg.surface", "#047857", "#FFFFFF", 4.5),
    ("Light: positive on positiveTint", "#047857", "#E6F6F0", 4.5),
    ("Light: negative on bg.surface", "#BE123C", "#FFFFFF", 4.5),
    ("Light: negative on negativeTint", "#BE123C", "#FDF2F4", 4.5),
    ("Light: warning on bg.surface", "#9A4506", "#FFFFFF", 4.5),
    ("Light: warning on warningTint", "#9A4506", "#FEF5E7", 4.5),
    ("Light: info on bg.surface", "#1D4ED8", "#FFFFFF", 4.5),
    ("Light: border.strong on bg.surface (UI 3:1)", "#6E7E91", "#FFFFFF", 3.0),
    # Dark Mode (Midnight Navy + Teal-Blue + Electric Cyan)
    ("Dark: text.primary on bg.canvas", "#F1F5F9", "#090E17", 4.5),
    ("Dark: text.primary on bg.surface", "#F1F5F9", "#111927", 4.5),
    ("Dark: text.secondary on bg.canvas", "#B0BEC5", "#090E17", 4.5),
    ("Dark: text.secondary on bg.surface", "#B0BEC5", "#111927", 4.5),
    ("Dark: text.muted on bg.surface", "#8294AC", "#111927", 4.5),
    ("Dark: text.muted on bg.canvas", "#8294AC", "#090E17", 4.5),
    ("Dark: dark ink on brand.primary", "#07131D", "#22B8CF", 4.5),
    ("Dark: brand.primary on bg.surface", "#22B8CF", "#111927", 4.5),
    ("Dark: brand.secondary on bg.surface", "#38BDF8", "#111927", 4.5),
    ("Dark: positive on bg.surface", "#34D399", "#111927", 4.5),
    ("Dark: negative on bg.surface", "#FB7185", "#111927", 4.5),
    ("Dark: warning on bg.surface", "#FBBF24", "#111927", 4.5),
    ("Dark: info on bg.surface", "#60A5FA", "#111927", 4.5),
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
