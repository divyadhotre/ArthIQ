"use client";

import React, { useMemo, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterBar } from "@/components/ui/FilterBar";
import { MoneyText } from "@/components/ui/MoneyText";
import { Tabs } from "@/components/ui/Tabs";
import { NoticeBanner } from "@/components/ui/Toast";
import { SAMPLE_TRANSACTIONS, type SampleTransaction } from "@/data/samplePrototype";

export default function TransactionsPage() {
  const [tab, setTab] = useState("ledger");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [selected, setSelected] = useState<SampleTransaction | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SAMPLE_TRANSACTIONS.filter((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (!q) return true;
      return (
        t.merchant.toLowerCase().includes(q) ||
        t.narration.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [search, typeFilter]);

  const columns: readonly TableColumn<SampleTransaction>[] = [
    {
      key: "date",
      header: "Date",
      render: (r) => <span className="tnum">{r.date}</span>,
    },
    {
      key: "merchant",
      header: "Merchant & Narration",
      render: (r) => (
        <div>
          <div style={{ fontWeight: 500 }}>{r.merchant}</div>
          <div className="font-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            {r.narration}
          </div>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      hideOnMobile: true,
      render: (r) => r.category,
    },
    {
      key: "type",
      header: "Type",
      hideOnMobile: true,
      render: (r) => <Badge tone={r.type === "transfer" ? "info" : "neutral"}>{r.type}</Badge>,
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (r) => <MoneyText amount={r.amount} transactionType={r.type} />,
    },
  ];

  return (
    <AppShell
      pageTitle="Transactions & Reconciliation"
      pageSubtitle="Verified ledger entries, search, and staged bank statement review"
      headerActions={
        <Tabs
          activeId={tab}
          onChange={setTab}
          items={[
            { id: "ledger", label: "Verified Ledger", count: SAMPLE_TRANSACTIONS.length },
            { id: "imports", label: "Import Review", count: 2 },
          ]}
        />
      }
    >
      {tab === "ledger" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            typeValue={typeFilter}
            onTypeChange={setTypeFilter}
            typeOptions={[
              { value: "all", label: "All Types" },
              { value: "expense", label: "Expense" },
              { value: "income", label: "Income" },
              { value: "transfer", label: "Internal Transfer" },
              { value: "refund", label: "Refund" },
            ]}
            onReset={() => {
              setSearch("");
              setTypeFilter("all");
            }}
          />

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching transactions"
              description="Adjust your search query or transaction type filter to inspect verified ledger entries."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <DataCard>
              <DataTable
                columns={columns}
                rows={filtered}
                rowKey={(r) => r.id}
                onRowClick={setSelected}
              />
            </DataCard>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <NoticeBanner
            tone="warning"
            title="Staged Statement Import — Review Required Before Commit"
            description="Sample HDFC CSV (SHA-256: 9f4c...12a8). 1 duplicate row automatically skipped; 1 low-confidence category needs verification."
            action={
              <Button variant="primary" size="sm">
                Confirm & Commit (Preview)
              </Button>
            }
          />
          <DataCard title="Staged Rows Preview" subtitle="Nothing enters your ledger until confirmed">
            <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 13 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: 12,
                  borderRadius: 8,
                  backgroundColor: "var(--bg-elevated)",
                }}
              >
                <div>
                  <strong>UPI/88219/IRCTC-RAIL</strong> · <Badge tone="warning">Review Category (62%)</Badge>
                </div>
                <MoneyText amount="1245.0000" transactionType="expense" />
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: 12,
                  borderRadius: 8,
                  border: "1px solid var(--border-default)",
                  opacity: 0.7,
                }}
              >
                <div>
                  <strong>UPI/435219801/bigbasket@okicici</strong> ·{" "}
                  <Badge tone="neutral">Idempotent Duplicate Skipped</Badge>
                </div>
                <MoneyText amount="1420.0000" transactionType="expense" />
              </div>
            </div>
          </DataCard>
        </div>
      )}

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.merchant ?? "Detail"}
        subtitle={selected?.account}
      >
        {selected && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 13 }}>
            <MoneyText amount={selected.amount} transactionType={selected.type} size="hero" />
            <div>
              <strong>Provenance:</strong> {selected.provenance}
            </div>
            <div>
              <strong>Narration:</strong> <span className="font-mono">{selected.narration}</span>
            </div>
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
