"use client";

import React, { type ReactNode } from "react";

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  hideOnMobile?: boolean;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  caption?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  caption,
}: DataTableProps<T>) {
  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: 13,
        }}
      >
        {caption && (
          <caption
            style={{
              textAlign: "left",
              fontSize: 12,
              color: "var(--text-muted)",
              paddingBottom: 8,
            }}
          >
            {caption}
          </caption>
        )}
        <thead>
          <tr style={{ borderBottom: "1px solid var(--border-default)" }}>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={col.hideOnMobile ? "arthiq-hide-mobile" : undefined}
                style={{
                  textAlign: col.align ?? "left",
                  padding: "10px 12px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--text-secondary)",
                  backgroundColor: "var(--bg-elevated)",
                  whiteSpace: "nowrap",
                }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
              style={{
                borderBottom: "1px solid var(--border-default)",
                cursor: onRowClick ? "pointer" : "default",
              }}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={col.hideOnMobile ? "arthiq-hide-mobile" : undefined}
                  style={{
                    textAlign: col.align ?? "left",
                    padding: "12px",
                    color: "var(--text-primary)",
                    verticalAlign: "middle",
                  }}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
