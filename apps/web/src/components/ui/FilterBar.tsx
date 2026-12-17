"use client";

import React, { type ReactNode } from "react";
import { Input } from "./Input";
import { Select, type SelectOption } from "./Select";
import { Button } from "./Button";

export interface FilterBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  typeValue?: string;
  onTypeChange?: (value: string) => void;
  typeOptions?: readonly SelectOption[];
  extraActions?: ReactNode;
  onReset?: () => void;
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search merchant, narration, or note…",
  typeValue,
  onTypeChange,
  typeOptions,
  extraActions,
  onReset,
}: FilterBarProps) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-end",
        gap: 12,
        padding: 14,
        backgroundColor: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        borderRadius: 10,
      }}
    >
      <div style={{ flex: "1 1 240px" }}>
        <Input
          label="Search"
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
        />
      </div>
      {typeOptions && onTypeChange && (
        <div style={{ minWidth: 165 }}>
          <Select
            label="Transaction Type"
            value={typeValue ?? "all"}
            onChange={(e) => onTypeChange(e.target.value)}
            options={typeOptions}
          />
        </div>
      )}
      {extraActions}
      {onReset && (
        <Button variant="ghost" size="md" onClick={onReset}>
          Reset
        </Button>
      )}
    </div>
  );
}
