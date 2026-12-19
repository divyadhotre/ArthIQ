"use client";

import React, { type ReactNode } from "react";

const INLINE_TOKEN_RE = /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|`[^`\n]+?`|\*[^*\n]+?\*)/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  INLINE_TOKEN_RE.lastIndex = 0;
  let tokenIdx = 0;

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-t-${tokenIdx++}`;

    if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      nodes.push(
        <strong key={key} style={{ fontWeight: 700, color: "var(--text-primary)" }}>
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="font-mono"
          style={{
            padding: "1px 6px",
            borderRadius: 5,
            backgroundColor: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
            fontSize: "0.9em",
            color: "var(--brand-primary)",
          }}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key} style={{ fontStyle: "italic" }}>
          {token.slice(1, -1)}
        </em>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

/**
 * XSS-safe React Markdown renderer (zero innerHTML).
 * Supports headings (#/##/###), bold, italic, inline code, bullet lists,
 * numbered lists, and crisp paragraph spacing while preserving currency formatting.
 */
export function SafeMarkdown({ content }: { content: string }) {
  const lines = (content || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const headingText = headingMatch[2]!;
      const fontSize = level === 1 ? 18 : level === 2 ? 16.5 : 15.5;
      blocks.push(
        <div
          key={`h-${i}`}
          className="font-display"
          style={{
            fontSize,
            fontWeight: 700,
            color: "var(--text-primary)",
            lineHeight: 1.35,
            marginTop: blocks.length > 0 ? 8 : 0,
            marginBottom: 2,
          }}
        >
          {renderInline(headingText, `h-${i}`)}
        </div>,
      );
      i += 1;
      continue;
    }

    // Bullet list (- item or * item)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = (lines[i] ?? "").trim();
        const m = /^[-*•]\s+(.+)$/.exec(cur);
        if (!m) break;
        items.push(m[1]!);
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          style={{
            margin: "2px 0",
            paddingLeft: 20,
            display: "grid",
            gap: 4,
            lineHeight: 1.6,
          }}
        >
          {items.map((item, idx) => (
            <li key={`uli-${i}-${idx}`}>{renderInline(item, `uli-${i}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1. item)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = (lines[i] ?? "").trim();
        const m = /^\d+\.\s+(.+)$/.exec(cur);
        if (!m) break;
        items.push(m[1]!);
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          style={{
            margin: "2px 0",
            paddingLeft: 22,
            display: "grid",
            gap: 4,
            lineHeight: 1.6,
          }}
        >
          {items.map((item, idx) => (
            <li key={`oli-${i}-${idx}`}>{renderInline(item, `oli-${i}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Normal paragraph block (group consecutive non-list/non-heading lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? "").trim();
      if (!cur || /^(#{1,3})\s+/.test(cur) || /^[-*•]\s+/.test(cur) || /^\d+\.\s+/.test(cur)) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }

    blocks.push(
      <p key={`p-${i}`} style={{ margin: 0, lineHeight: 1.62 }}>
        {paraLines.map((ln, idx) => (
          <React.Fragment key={`pl-${i}-${idx}`}>
            {idx > 0 && <br />}
            {renderInline(ln, `pl-${i}-${idx}`)}
          </React.Fragment>
        ))}
      </p>,
    );
  }

  return (
    <div
      style={{
        display: "grid",
        gap: 8,
        fontSize: 15,
        color: "var(--text-primary)",
        overflowWrap: "anywhere",
      }}
    >
      {blocks}
    </div>
  );
}
