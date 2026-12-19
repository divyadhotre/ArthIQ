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
    # Light Mode (Warm Ivory + Sage Mint + Powder Sky + Peach Coral + Champagne + Dusty Rose)
    ("Light: text.primary on bg.canvas", "#18201E", "#FAF6EF", 4.5),
    ("Light: text.primary on bg.surface", "#18201E", "#FFFFFF", 4.5),
    ("Light: text.secondary on bg.canvas", "#414D49", "#FAF6EF", 4.5),
    ("Light: text.secondary on bg.surface", "#414D49", "#FFFFFF", 4.5),
    ("Light: text.muted on bg.surface", "#5E6B66", "#FFFFFF", 4.5),
    ("Light: text.muted on bg.canvas", "#5E6B66", "#FAF6EF", 4.5),
    ("Light: ivory text on brand.primary", "#FAF6EF", "#1F6E58", 4.5),
    ("Light: brand.primary on bg.surface", "#1F6E58", "#FFFFFF", 4.5),
    ("Light: brand.primary on brand.tint", "#1F6E58", "#E5F3ED", 4.5),
    ("Light: brand.secondary on bg.surface", "#2B6D8E", "#FFFFFF", 4.5),
    ("Light: positive on bg.surface", "#1D6F51", "#FFFFFF", 4.5),
    ("Light: positive on positiveTint", "#1D6F51", "#E6F4EE", 4.5),
    ("Light: negative on bg.surface", "#B84231", "#FFFFFF", 4.5),
    ("Light: negative on negativeTint", "#B84231", "#FDECE8", 4.5),
    ("Light: warning on bg.surface", "#8C5815", "#FFFFFF", 4.5),
    ("Light: warning on warningTint", "#8C5815", "#FBF1DC", 4.5),
    ("Light: info on bg.surface", "#266185", "#FFFFFF", 4.5),
    ("Light: border.strong on bg.surface (UI 3:1)", "#78736B", "#FFFFFF", 3.0),
    # Dark Mode (Botanical Pine Charcoal + Mint Sage + Powder Sky + Peach Coral + Champagne)
    ("Dark: text.primary on bg.canvas", "#F4F0E8", "#101513", 4.5),
    ("Dark: text.primary on bg.surface", "#F4F0E8", "#171E1C", 4.5),
    ("Dark: text.secondary on bg.canvas", "#C9CFC9", "#101513", 4.5),
    ("Dark: text.secondary on bg.surface", "#C9CFC9", "#171E1C", 4.5),
    ("Dark: text.muted on bg.surface", "#8E9D97", "#171E1C", 4.5),
    ("Dark: text.muted on bg.canvas", "#8E9D97", "#101513", 4.5),
    ("Dark: dark ink on brand.primary", "#101513", "#68C2A3", 4.5),
    ("Dark: brand.primary on bg.surface", "#68C2A3", "#171E1C", 4.5),
    ("Dark: brand.primary on brand.tint", "#68C2A3", "#1A312A", 4.5),
    ("Dark: brand.secondary on bg.surface", "#7AB8DF", "#171E1C", 4.5),
    ("Dark: positive on bg.surface", "#68C2A3", "#171E1C", 4.5),
    ("Dark: negative on bg.surface", "#EB8B73", "#171E1C", 4.5),
    ("Dark: warning on bg.surface", "#E0B465", "#171E1C", 4.5),
    ("Dark: info on bg.surface", "#7AB8DF", "#171E1C", 4.5),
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
