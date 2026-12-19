"use client";

import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  AccountResponse,
  CategoryResponse,
  ImportBatchDetailResponse,
  ImportJobSummaryResponse,
  ImportRowResponse,
  TransactionType,
} from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function ImportsPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [history, setHistory] = useState<ImportJobSummaryResponse[]>([]);
  const [activeBatch, setActiveBatch] = useState<ImportBatchDetailResponse | null>(null);

  const [uploadKind, setUploadKind] = useState<"csv" | "pdf" | "receipt">("csv");
  const [accountId, setAccountId] = useState("");
  const [closingBalance, setClosingBalance] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showCsvMapping, setShowCsvMapping] = useState(false);
  const [colDate, setColDate] = useState("");
  const [colDescription, setColDescription] = useState("");
  const [colDebit, setColDebit] = useState("");
  const [colCredit, setColCredit] = useState("");
  const [colAmount, setColAmount] = useState("");

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [ackDiscrepancy, setAckDiscrepancy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Row editor modal
  const [editingRow, setEditingRow] = useState<ImportRowResponse | null>(null);
  const [rowDate, setRowDate] = useState("");
  const [rowAmount, setRowAmount] = useState("");
  const [rowType, setRowType] = useState<TransactionType>("expense");
  const [rowDirection, setRowDirection] = useState<"debit" | "credit">("debit");
  const [rowMerchant, setRowMerchant] = useState("");
  const [rowDesc, setRowDesc] = useState("");
  const [rowCatId, setRowCatId] = useState("");
  const [rowCounterpartyId, setRowCounterpartyId] = useState("");
  const [savingRow, setSavingRow] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [acctRes, catRes, histRes] = await Promise.all([
        client.listAccounts(false),
        client.listCategories(),
        client.listImports(30, 0),
      ]);
      setAccounts(acctRes.items);
      setCategories(catRes);
      setHistory(histRes.items);
      if (acctRes.items[0] && !accountId) {
        setAccountId(acctRes.items[0].id);
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [accountId, client, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadWorkspace();
    }
  }, [authLoading, user, loadWorkspace]);

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusBanner(null);
    if (!accountId) {
      setErrorMsg("Select a target account first.");
      return;
    }
    if (!selectedFile) {
      setErrorMsg("Choose a CSV, PDF, or receipt image file to upload.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("account_id", accountId);
      formData.append("file", selectedFile);
      if (closingBalance.trim() && uploadKind !== "receipt") {
        formData.append("stated_closing_balance", closingBalance.trim());
      }
      if (uploadKind === "csv") {
        const mapping: Record<string, string> = {};
        if (colDate.trim()) mapping.date = colDate.trim();
        if (colDescription.trim()) mapping.description = colDescription.trim();
        if (colDebit.trim()) mapping.debit = colDebit.trim();
        if (colCredit.trim()) mapping.credit = colCredit.trim();
        if (colAmount.trim()) mapping.amount = colAmount.trim();
        if (Object.keys(mapping).length > 0) {
          formData.append("column_mapping", JSON.stringify(mapping));
        }
      }
      const batch = await client.uploadImport(uploadKind, formData);
      setActiveBatch(batch);
      setAckDiscrepancy(false);
      setSelectedFile(null);
      setStatusBanner(
        `Parsed ${batch.import_job.total_rows} candidate row(s) (${batch.import_job.duplicate_rows} duplicate flag(s), ${batch.import_job.invalid_rows} invalid). Review before confirming.`,
      );
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const openBatch = async (importId: string) => {
    setErrorMsg(null);
    try {
      const detail = await client.getImportDetail(importId);
      setActiveBatch(detail);
      setAckDiscrepancy(false);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const toggleExcludeRow = async (row: ImportRowResponse) => {
    if (!activeBatch) return;
    try {
      await client.updateImportRow(activeBatch.import_job.id, row.id, {
        is_excluded: !row.is_excluded,
      });
      await openBatch(activeBatch.import_job.id);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const openRowEditor = (row: ImportRowResponse) => {
    setEditingRow(row);
    setRowDate(row.parsed_date ?? "");
    setRowAmount(row.parsed_amount);
    setRowType(row.transaction_type);
    setRowDirection(row.direction);
    setRowMerchant(row.merchant_name ?? "");
    setRowDesc(row.normalized_description || row.parsed_description);
    setRowCatId(row.suggested_category_id ?? "");
    setRowCounterpartyId(row.counterparty_account_id ?? "");
  };

  const handleSaveRowEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBatch || !editingRow) return;
    setSavingRow(true);
    setErrorMsg(null);
    try {
      await client.updateImportRow(activeBatch.import_job.id, editingRow.id, {
        parsed_date: rowDate || null,
        parsed_amount: rowAmount.trim() || null,
        transaction_type: rowType,
        direction: rowDirection,
        merchant_name: rowMerchant.trim() || null,
        normalized_description: rowDesc.trim() || null,
        suggested_category_id: rowCatId || null,
        counterparty_account_id: rowType === "transfer" ? rowCounterpartyId || null : null,
      });
      setEditingRow(null);
      await openBatch(activeBatch.import_job.id);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSavingRow(false);
    }
  };

  const handleConfirm = async () => {
    if (!activeBatch) return;
    setCommitting(true);
    setErrorMsg(null);
    try {
      const res = await client.confirmImport(activeBatch.import_job.id, {
        acknowledge_reconciliation_discrepancy: ackDiscrepancy,
        reviewer_notes: "Confirmed via ArthIQ Web Review",
      });
      setStatusBanner(
        `Committed ${res.committed_transaction_ids.length} verified transaction(s) into ledger (${res.skipped_count} excluded).`,
      );
      await openBatch(activeBatch.import_job.id);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setCommitting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeBatch) return;
    setCommitting(true);
    setErrorMsg(null);
    try {
      await client.cancelImport(activeBatch.import_job.id);
      setStatusBanner("Import batch cancelled. Zero transactions were written to your ledger.");
      await openBatch(activeBatch.import_job.id);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setCommitting(false);
    }
  };

  const handleDownloadDocument = async (docId: string, filename: string) => {
    try {
      const blob = await client.fetchDocumentBlob(docId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <AppShell
      pageTitle="Import & Documents"
      pageSubtitle="Evidence-first ingestion: upload, inspect duplicates/OCR, correct, and confirm"
    >
      <div className="arthiq-grid-12">
        <div className="arthiq-col-12">
          {errorMsg && (
            <NoticeBanner
              tone="error"
              title="Ingestion Error"
              description={errorMsg}
              action={
                uploadKind === "pdf" ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setUploadKind("csv");
                      setErrorMsg(null);
                    }}
                  >
                    Try CSV Statement
                  </Button>
                ) : undefined
              }
            />
          )}
          {statusBanner && (
            <div style={{ marginTop: errorMsg ? 10 : 0 }}>
              <NoticeBanner tone="success" title={statusBanner} />
            </div>
          )}
        </div>

        <div className="arthiq-col-4" style={{ minWidth: 0 }}>
          <DataCard
            title="Upload Statement or Receipt"
            subtitle="Stored privately; nothing enters ledger until confirmed"
          >
            {loading ? (
              <LoadingState rows={3} />
            ) : accounts.length === 0 ? (
              <EmptyState
                title="Create an account first"
                description="Imports attach to a target account so balances and duplicates verify accurately."
              />
            ) : (
              <form onSubmit={handleUpload} style={{ display: "grid", gap: 12 }}>
                <Select
                  label="Upload Type"
                  value={uploadKind}
                  onChange={(e) => setUploadKind(e.target.value as "csv" | "pdf" | "receipt")}
                  options={[
                    { value: "csv", label: "CSV Bank Statement" },
                    { value: "pdf", label: "PDF Bank Statement (Text or Scanned)" },
                    { value: "receipt", label: "Receipt Image (PNG / JPEG OCR)" },
                  ]}
                />
                <Select
                  label="Target Account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  options={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))}
                />
                {uploadKind !== "receipt" && (
                  <Input
                    label="Stated Closing Balance (optional)"
                    value={closingBalance}
                    onChange={(e) => setClosingBalance(e.target.value)}
                    placeholder="e.g., 48250.00"
                    monospace
                  />
                )}
                {uploadKind === "csv" && (
                  <div
                    style={{
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 12px",
                      background: "var(--surface-sunken)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowCsvMapping((prev) => !prev)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        color: "var(--text-secondary)",
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "flex",
                        width: "100%",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <span>Custom CSV Column Mapping (optional)</span>
                      <span>{showCsvMapping ? "Hide" : "Configure"}</span>
                    </button>
                    {showCsvMapping && (
                      <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                        <Input
                          label="Date Column Header"
                          value={colDate}
                          onChange={(e) => setColDate(e.target.value)}
                          placeholder="e.g., Txn Date"
                        />
                        <Input
                          label="Description / Narration Column"
                          value={colDescription}
                          onChange={(e) => setColDescription(e.target.value)}
                          placeholder="e.g., Particulars"
                        />
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          <Input
                            label="Debit Column"
                            value={colDebit}
                            onChange={(e) => setColDebit(e.target.value)}
                            placeholder="Withdrawal Amt."
                          />
                          <Input
                            label="Credit Column"
                            value={colCredit}
                            onChange={(e) => setColCredit(e.target.value)}
                            placeholder="Deposit Amt."
                          />
                        </div>
                        <Input
                          label="Single Signed Amount Column (if no Debit/Credit)"
                          value={colAmount}
                          onChange={(e) => setColAmount(e.target.value)}
                          placeholder="e.g., Amount"
                        />
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label htmlFor="import-file-input" style={{ fontSize: 13, fontWeight: 500 }}>
                    Select File
                  </label>
                  <input
                    id="import-file-input"
                    type="file"
                    style={{ width: "100%", maxWidth: "100%" }}
                    accept={
                      uploadKind === "csv"
                        ? ".csv,.txt"
                        : uploadKind === "pdf"
                          ? ".pdf"
                          : ".png,.jpg,.jpeg"
                    }
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <Button type="submit" variant="primary" loading={uploading}>
                  Upload &amp; Extract
                </Button>
              </form>
            )}
          </DataCard>

          <div style={{ marginTop: 20, minWidth: 0 }}>
            <DataCard title="Import History" subtitle="Click a batch to review or inspect">
              {history.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                  No imports uploaded yet.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                  {history.map((item) => {
                    const filename = String(
                      item.metadata_json?.filename ?? item.source_format.toUpperCase(),
                    );
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void openBatch(item.id)}
                        style={{
                          width: "100%",
                          minWidth: 0,
                          boxSizing: "border-box",
                          overflow: "hidden",
                          textAlign: "left",
                          padding: "10px 12px",
                          borderRadius: 8,
                          border: `1px solid ${activeBatch?.import_job.id === item.id ? "var(--brand-primary)" : "var(--border-default)"}`,
                          backgroundColor: "var(--bg-canvas)",
                          cursor: "pointer",
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <div style={{ flex: "1 1 120px", minWidth: 0 }}>
                          <div
                            title={filename}
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: "var(--text-primary)",
                              lineHeight: 1.35,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {filename}
                          </div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: "var(--text-muted)",
                              marginTop: 2,
                              lineHeight: 1.35,
                            }}
                          >
                            {item.total_rows} rows · {item.committed_rows} committed
                          </div>
                        </div>
                        <div style={{ flexShrink: 0, maxWidth: "100%" }}>
                          <Badge
                            compact
                            tone={
                              item.status === "committed"
                                ? "success"
                                : item.status === "cancelled"
                                  ? "error"
                                  : "warning"
                            }
                          >
                            {item.status}
                          </Badge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </DataCard>
          </div>
        </div>

        <div className="arthiq-col-8" style={{ minWidth: 0 }}>
          {!activeBatch ? (
            <EmptyState
              title="Select or upload a document to review"
              description="Extracted transactions, OCR confidence scores, duplicate flags, and reconciliation checks appear here prior to ledger commit."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <DataCard
                title={`Review Batch · ${String(activeBatch.import_job.metadata_json?.filename ?? activeBatch.import_job.source_format)}`}
                subtitle={`Processor: ${String(activeBatch.import_job.metadata_json?.processor ?? activeBatch.import_job.source_format)} · SHA-256: ${activeBatch.import_job.file_sha256.slice(0, 12)}…`}
                action={
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {activeBatch.import_job.document_id && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          void handleDownloadDocument(
                            activeBatch.import_job.document_id!,
                            String(activeBatch.import_job.metadata_json?.filename ?? "document"),
                          )
                        }
                      >
                        Download original
                      </Button>
                    )}
                    {activeBatch.import_job.status === "review_required" && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleCancel()}
                          disabled={committing}
                        >
                          Cancel import
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void handleConfirm()}
                          loading={committing}
                        >
                          Confirm &amp; Commit
                        </Button>
                      </>
                    )}
                  </div>
                }
              >
                {activeBatch.import_job.reconciliation_status === "discrepancy" && (
                  <div style={{ marginBottom: 14 }}>
                    <NoticeBanner
                      tone="warning"
                      title={`Reconciliation Discrepancy Detected (${activeBatch.import_job.reconciliation_diff})`}
                      description="Stated closing balance differs from current ledger balance + non-excluded rows. Review staged items or acknowledge below before committing."
                    />
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        marginTop: 8,
                        fontSize: 13,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={ackDiscrepancy}
                        onChange={(e) => setAckDiscrepancy(e.target.checked)}
                      />
                      Acknowledge reconciliation discrepancy and allow commit
                    </label>
                  </div>
                )}

                {activeBatch.extracted_fields.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 10,
                      marginBottom: 14,
                      padding: 10,
                      borderRadius: 8,
                      backgroundColor: "var(--bg-elevated)",
                      fontSize: 12,
                    }}
                  >
                    {activeBatch.extracted_fields.map((f) => (
                      <Badge key={`${f.field_name}-${f.field_value}`} tone="neutral">
                        {f.field_name}: {f.field_value} ({Math.round(Number(f.confidence) * 100)}%)
                      </Badge>
                    ))}
                  </div>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {activeBatch.rows.map((row) => (
                    <div
                      key={row.id}
                      style={{
                        padding: 12,
                        borderRadius: 8,
                        border: "1px solid var(--border-default)",
                        backgroundColor: row.is_excluded
                          ? "var(--bg-elevated)"
                          : "var(--bg-surface)",
                        opacity: row.is_excluded ? 0.72 : 1,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                            #{row.row_index} · {row.merchant_name || row.normalized_description || row.parsed_description}
                          </div>
                          <div className="font-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            Raw: {row.parsed_description}
                          </div>
                        </div>
                        <MoneyText
                          amount={row.parsed_amount}
                          currency={row.parsed_currency}
                          transactionType={row.transaction_type}
                          size="md"
                        />
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                        <Badge tone="neutral">{row.parsed_date ?? "Missing date"}</Badge>
                        <Badge tone="brand">{row.transaction_type}</Badge>
                        <Badge tone="neutral">
                          {(row.suggested_category_id && catMap.get(row.suggested_category_id)) ||
                            "Uncategorized"}
                        </Badge>
                        {row.duplicate_status !== "none" && (
                          <Badge tone="warning">{row.duplicate_status}</Badge>
                        )}
                        {row.validation_errors.length > 0 && (
                          <Badge tone="error">{row.validation_errors.join("; ")}</Badge>
                        )}
                        {row.is_excluded && <Badge tone="neutral">Excluded</Badge>}
                        {row.committed_transaction_id && <Badge tone="success">Committed</Badge>}
                      </div>

                      {activeBatch.import_job.status === "review_required" && (
                        <div style={{ display: "flex", gap: 8 }}>
                          <Button variant="secondary" size="sm" onClick={() => openRowEditor(row)}>
                            Edit row
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void toggleExcludeRow(row)}
                          >
                            {row.is_excluded ? "Include row" : "Exclude row"}
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </DataCard>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={`Correct Staged Row #${editingRow?.row_index ?? ""}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingRow(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-import-row-form" variant="primary" loading={savingRow}>
              Save correction
            </Button>
          </>
        }
      >
        <form id="edit-import-row-form" onSubmit={handleSaveRowEdit} style={{ display: "grid", gap: 10 }}>
          <Input label="Date" type="date" value={rowDate} onChange={(e) => setRowDate(e.target.value)} required />
          <Input
            label="Amount (INR)"
            value={rowAmount}
            onChange={(e) => setRowAmount(e.target.value)}
            monospace
            required
          />
          <Select
            label="Transaction Type"
            value={rowType}
            onChange={(e) => setRowType(e.target.value as TransactionType)}
            options={[
              { value: "expense", label: "Expense" },
              { value: "income", label: "Income" },
              { value: "transfer", label: "Internal Transfer" },
              { value: "refund", label: "Refund" },
              { value: "reversal", label: "Reversal" },
              { value: "adjustment", label: "Adjustment" },
            ]}
          />
          <Select
            label="Direction"
            value={rowDirection}
            onChange={(e) => setRowDirection(e.target.value as "debit" | "credit")}
            options={[
              { value: "debit", label: "Debit (Outflow)" },
              { value: "credit", label: "Credit (Inflow)" },
            ]}
          />
          {rowType === "transfer" && (
            <Select
              label="Counterparty Account"
              value={rowCounterpartyId}
              onChange={(e) => setRowCounterpartyId(e.target.value)}
              options={[
                { value: "", label: "Select counterparty account…" },
                ...accounts
                  .filter((a) => a.id !== activeBatch?.import_job.account_id)
                  .map((a) => ({ value: a.id, label: a.name })),
              ]}
            />
          )}
          <Input
            label="Merchant"
            value={rowMerchant}
            onChange={(e) => setRowMerchant(e.target.value)}
          />
          <Input
            label="Description"
            value={rowDesc}
            onChange={(e) => setRowDesc(e.target.value)}
            required
          />
          <Select
            label="Category"
            value={rowCatId}
            onChange={(e) => setRowCatId(e.target.value)}
            options={[
              { value: "", label: "Uncategorized" },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </form>
      </Dialog>
    </AppShell>
  );
}
