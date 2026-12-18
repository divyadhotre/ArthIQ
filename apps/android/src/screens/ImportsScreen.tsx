import React, { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import type {
  ImportBatchDetailResponse,
  ImportJobSummaryResponse,
  ImportRowResponse,
} from "@arthiq/shared-types";
import { fontWeights } from "@arthiq/design-tokens";
import { ArthIQBadge, ArthIQButton, ArthIQCard, ArthIQInput } from "../components/Primitives";
import { EmptyView, ErrorView, LoadingView } from "../components/States";
import { useAuth } from "../state/AuthContext";
import { useLedger } from "../state/LedgerContext";
import { androidMetrics, useAndroidTheme } from "../theme/theme";
import { formatIndianMoney, getErrorMessage } from "../utils/money";

export function ImportsScreen() {
  const { palette: t } = useAndroidTheme();
  const { client, withAuthRetry } = useAuth();
  const { isOnline, accounts, refreshAll } = useLedger();

  const [selectedAcctId, setSelectedAcctId] = useState(accounts[0]?.id ?? "");
  const [jobs, setJobs] = useState<ImportJobSummaryResponse[]>([]);
  const [activeBatch, setActiveBatch] = useState<ImportBatchDetailResponse | null>(null);
  const [editingRow, setEditingRow] = useState<ImportRowResponse | null>(null);
  const [editMerchant, setEditMerchant] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [ackDiscrepancy, setAckDiscrepancy] = useState(false);

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const accountId = selectedAcctId || accounts[0]?.id || "";

  const loadHistory = useCallback(async () => {
    if (!isOnline) return;
    setLoading(true);
    try {
      const res = await withAuthRetry(() => client.listImports(20, 0));
      setJobs(res.items);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, isOnline, withAuthRetry]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const uploadMultipart = async (
    kind: "csv" | "pdf" | "receipt",
    fileUri: string,
    fileName: string,
    mimeType: string,
  ) => {
    if (!accountId) {
      setErrorMsg("Create and select an account before uploading documents.");
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      const formData = new FormData();
      formData.append("account_id", accountId);
      formData.append("file", {
        uri: fileUri,
        name: fileName,
        type: mimeType,
      } as unknown as Blob);
      const batch = await withAuthRetry(() => client.uploadImport(kind, formData));
      setActiveBatch(batch);
      setAckDiscrepancy(false);
      setBannerMsg(
        `Extracted ${batch.rows.length} staged row(s). Review carefully before confirming.`,
      );
      await loadHistory();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handlePickDocument = async (kind: "csv" | "pdf") => {
    if (!isOnline) {
      setErrorMsg("Uploading statements requires an active connection.");
      return;
    }
    const result = await DocumentPicker.getDocumentAsync({
      type: kind === "csv" ? ["text/csv", "text/comma-separated-values", "*/*"] : ["application/pdf"],
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    await uploadMultipart(
      kind,
      asset.uri,
      asset.name || `statement.${kind}`,
      asset.mimeType || (kind === "csv" ? "text/csv" : "application/pdf"),
    );
  };

  const handlePickReceipt = async () => {
    if (!isOnline) {
      setErrorMsg("Uploading receipts for OCR requires an active connection.");
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg("Photo library permission is needed to upload a receipt.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    await uploadMultipart(
      "receipt",
      asset.uri,
      asset.fileName || "receipt.jpg",
      asset.mimeType || "image/jpeg",
    );
  };

  const openBatch = async (importId: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const detail = await withAuthRetry(() => client.getImportDetail(importId));
      setActiveBatch(detail);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleToggleExclude = async (row: ImportRowResponse) => {
    if (!activeBatch) return;
    try {
      await withAuthRetry(() =>
        client.updateImportRow(activeBatch.import_job.id, row.id, {
          is_excluded: !row.is_excluded,
        }),
      );
      await openBatch(activeBatch.import_job.id);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const handleSaveRowEdit = async () => {
    if (!activeBatch || !editingRow) return;
    try {
      await withAuthRetry(() =>
        client.updateImportRow(activeBatch.import_job.id, editingRow.id, {
          merchant_name: editMerchant.trim() || null,
          normalized_description: editDesc.trim(),
          parsed_amount: editAmount.trim(),
        }),
      );
      setEditingRow(null);
      await openBatch(activeBatch.import_job.id);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const handleConfirmImport = async () => {
    if (!activeBatch) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const res = await withAuthRetry(() =>
        client.confirmImport(activeBatch.import_job.id, {
          acknowledge_reconciliation_discrepancy: ackDiscrepancy,
        }),
      );
      setBannerMsg(
        `Committed ${res.committed_transaction_ids.length} verified transaction(s) into ledger.`,
      );
      await openBatch(activeBatch.import_job.id);
      await loadHistory();
      await refreshAll();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleCancelImport = async () => {
    if (!activeBatch) return;
    setUploading(true);
    try {
      await withAuthRetry(() => client.cancelImport(activeBatch.import_job.id));
      setBannerMsg("Staged import cancelled; ledger untouched.");
      await openBatch(activeBatch.import_job.id);
      await loadHistory();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.bg.canvas }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadHistory()} />
        }
      >
        <Text style={[styles.heading, { color: t.text.primary }]}>Import & Review</Text>
        <Text style={[styles.sub, { color: t.text.muted }]}>
          Upload CSV statements, PDFs, or receipt images · Nothing commits without confirmation
        </Text>

        {!isOnline ? (
          <ArthIQBadge tone="warning" label="Offline: statement/receipt upload paused until online" />
        ) : null}
        {errorMsg ? <ErrorView message={errorMsg} /> : null}
        {bannerMsg ? <ArthIQBadge tone="success" label={bannerMsg} /> : null}

        {accounts.length === 0 ? (
          <EmptyView
            title="Account required"
            description="Create a financial account before importing statements or receipts."
          />
        ) : (
          <ArthIQCard title="1. Select Account & Source">
            <View style={styles.chipWrap}>
              {accounts.map((a) => {
                const active = accountId === a.id;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => setSelectedAcctId(a.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? t.brand.tint : t.bg.canvas,
                        borderColor: active ? t.brand.primary : t.border.default,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        color: active ? t.brand.primary : t.text.secondary,
                      }}
                    >
                      {a.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.uploadRow}>
              <ArthIQButton
                label="Upload CSV"
                disabled={!isOnline || uploading}
                loading={uploading}
                onPress={() => void handlePickDocument("csv")}
                variant="primary"
                style={styles.flexOne}
              />
              <ArthIQButton
                label="Upload PDF"
                disabled={!isOnline || uploading}
                onPress={() => void handlePickDocument("pdf")}
                variant="secondary"
                style={styles.flexOne}
              />
              <ArthIQButton
                label="Receipt OCR"
                disabled={!isOnline || uploading}
                onPress={() => void handlePickReceipt()}
                variant="secondary"
                style={styles.flexOne}
              />
            </View>
          </ArthIQCard>
        )}

        {activeBatch ? (
          <ArthIQCard
            title={`Review Batch (${activeBatch.import_job.source_format.toUpperCase()})`}
            subtitle={`Status: ${activeBatch.import_job.status} · ${activeBatch.import_job.total_rows} rows (${activeBatch.import_job.duplicate_rows} duplicates)`}
          >
            {activeBatch.import_job.reconciliation_status === "discrepancy" ? (
              <View style={styles.stack}>
                <ArthIQBadge
                  tone="warning"
                  label={`Reconciliation diff: ${activeBatch.import_job.reconciliation_diff ?? "check"}`}
                />
                <ArthIQButton
                  label={
                    ackDiscrepancy
                      ? "✓ Discrepancy Acknowledged"
                      : "Acknowledge Reconciliation Discrepancy"
                  }
                  onPress={() => setAckDiscrepancy((v) => !v)}
                  variant="secondary"
                />
              </View>
            ) : null}

            <View style={styles.stack}>
              {activeBatch.rows.map((row) => (
                <View
                  key={row.id}
                  style={[styles.rowCard, { borderColor: t.border.default, backgroundColor: t.bg.canvas }]}
                >
                  <View style={styles.rowTop}>
                    <View style={styles.flexOne}>
                      <Text style={[styles.rowTitle, { color: t.text.primary }]}>
                        #{row.row_index} · {row.merchant_name || row.normalized_description || row.parsed_description}
                      </Text>
                      <Text style={[styles.sub, { color: t.text.muted }]}>
                        Raw: {row.parsed_description} · {row.parsed_date ?? "Missing date"}
                      </Text>
                    </View>
                    <Text style={[styles.rowAmt, { color: t.text.primary }]}>
                      {formatIndianMoney(row.parsed_amount, row.parsed_currency)}
                    </Text>
                  </View>

                  <View style={styles.badgeWrap}>
                    <ArthIQBadge tone="info" label={row.transaction_type} />
                    {row.duplicate_status !== "none" ? (
                      <ArthIQBadge tone="warning" label={row.duplicate_status} />
                    ) : null}
                    {row.validation_errors.length > 0 ? (
                      <ArthIQBadge tone="error" label={row.validation_errors.join("; ")} />
                    ) : null}
                    {row.is_excluded ? <ArthIQBadge tone="neutral" label="Excluded" /> : null}
                    {row.committed_transaction_id ? (
                      <ArthIQBadge tone="success" label="Committed" />
                    ) : null}
                  </View>

                  {activeBatch.import_job.status === "review_required" ? (
                    <View style={styles.uploadRow}>
                      <ArthIQButton
                        label="Edit row"
                        onPress={() => {
                          setEditingRow(row);
                          setEditMerchant(row.merchant_name ?? "");
                          setEditDesc(row.normalized_description || row.parsed_description);
                          setEditAmount(row.parsed_amount);
                        }}
                        variant="secondary"
                        style={styles.flexOne}
                      />
                      <ArthIQButton
                        label={row.is_excluded ? "Include" : "Exclude"}
                        onPress={() => void handleToggleExclude(row)}
                        variant="ghost"
                        style={styles.flexOne}
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>

            {editingRow ? (
              <ArthIQCard title={`Correct Row #${editingRow.row_index}`}>
                <ArthIQInput
                  label="Merchant"
                  value={editMerchant}
                  onChangeText={setEditMerchant}
                />
                <ArthIQInput
                  label="Description"
                  value={editDesc}
                  onChangeText={setEditDesc}
                />
                <ArthIQInput
                  label="Amount"
                  value={editAmount}
                  onChangeText={setEditAmount}
                  keyboardType="decimal-pad"
                />
                <View style={styles.uploadRow}>
                  <ArthIQButton
                    label="Cancel"
                    onPress={() => setEditingRow(null)}
                    variant="ghost"
                    style={styles.flexOne}
                  />
                  <ArthIQButton
                    label="Save Row"
                    onPress={() => void handleSaveRowEdit()}
                    variant="primary"
                    style={styles.flexOne}
                  />
                </View>
              </ArthIQCard>
            ) : null}

            {activeBatch.import_job.status === "review_required" ? (
              <View style={styles.uploadRow}>
                <ArthIQButton
                  label="Cancel Import"
                  disabled={uploading}
                  onPress={() => void handleCancelImport()}
                  variant="danger"
                  style={styles.flexOne}
                />
                <ArthIQButton
                  label="Confirm & Commit"
                  loading={uploading}
                  onPress={() => void handleConfirmImport()}
                  variant="primary"
                  style={styles.flexOne}
                />
              </View>
            ) : null}
          </ArthIQCard>
        ) : null}

        <ArthIQCard title="Import History" subtitle={`${jobs.length} recent batch(es)`}>
          {loading && jobs.length === 0 ? (
            <LoadingView />
          ) : jobs.length === 0 ? (
            <Text style={[styles.sub, { color: t.text.muted }]}>
              No statement or receipt imports uploaded yet.
            </Text>
          ) : (
            <View style={styles.stack}>
              {jobs.map((job) => (
                <Pressable
                  key={job.id}
                  onPress={() => void openBatch(job.id)}
                  style={[styles.historyRow, { borderTopColor: t.border.default }]}
                >
                  <View style={styles.flexOne}>
                    <Text style={[styles.rowTitle, { color: t.text.primary }]}>
                      {job.source_format.toUpperCase()} · {job.total_rows} rows ({job.committed_rows}{" "}
                      committed)
                    </Text>
                    <Text style={[styles.sub, { color: t.text.muted }]}>
                      {new Date(job.created_at).toLocaleString("en-IN")}
                    </Text>
                  </View>
                  <ArthIQBadge
                    tone={job.status === "committed" ? "success" : job.status === "cancelled" ? "neutral" : "info"}
                    label={job.status}
                  />
                </Pressable>
              ))}
            </View>
          )}
        </ArthIQCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: androidMetrics.screenPadding, gap: 14 },
  heading: { fontSize: 22, fontWeight: fontWeights.bold },
  sub: { fontSize: 12 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  uploadRow: { flexDirection: "row", gap: 8 },
  flexOne: { flex: 1, gap: 2 },
  stack: { gap: 10 },
  rowCard: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 8 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  rowTitle: { fontSize: 14, fontWeight: fontWeights.medium },
  rowAmt: { fontSize: 14, fontWeight: fontWeights.semibold, fontVariant: ["tabular-nums"] },
  badgeWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  historyRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
});
