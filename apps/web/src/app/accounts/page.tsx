"use client";

import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AccountResponse, TransactionResponse } from "@arthiq/shared-types";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataCard } from "@/components/ui/DataCard";
import { Dialog } from "@/components/ui/Dialog";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { MoneyText } from "@/components/ui/MoneyText";
import { Select } from "@/components/ui/Select";
import { NoticeBanner } from "@/components/ui/Toast";
import { useRequireAuth } from "@/lib/authContext";
import { getErrorMessage } from "@/lib/moneyHelpers";

export default function AccountsPage() {
  const { user, loading: authLoading, client } = useRequireAuth();

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [typeCode, setTypeCode] = useState("savings");
  const [openingBalance, setOpeningBalance] = useState("0.00");
  const [institution, setInstitution] = useState("");
  const [maskedNumber, setMaskedNumber] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editing, setEditing] = useState<AccountResponse | null>(null);
  const [editName, setEditName] = useState("");
  const [editInstitution, setEditInstitution] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const [detailAcct, setDetailAcct] = useState<AccountResponse | null>(null);
  const [detailTxns, setDetailTxns] = useState<TransactionResponse[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.listAccounts(includeArchived);
      setAccounts(res.items);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [client, includeArchived, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadAccounts();
    }
  }, [authLoading, user, loadAccounts]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError("Account name is required.");
      return;
    }
    if (!/^-?\d+(\.\d{1,4})?$/.test(openingBalance.trim())) {
      setFormError("Opening balance must be a valid decimal string.");
      return;
    }
    setSaving(true);
    try {
      await client.createAccount({
        name: name.trim(),
        account_type_code: typeCode,
        currency: "INR",
        opening_balance: openingBalance.trim(),
        institution_name: institution.trim() || null,
        masked_number: maskedNumber.trim() || null,
        credit_limit: typeCode === "credit_card" && creditLimit.trim() ? creditLimit.trim() : null,
      });
      setCreateOpen(false);
      setName("");
      setOpeningBalance("0.00");
      setInstitution("");
      setMaskedNumber("");
      setCreditLimit("");
      await loadAccounts();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await client.updateAccount(editing.id, {
        name: editName.trim() || null,
        institution_name: editInstitution.trim() || null,
        notes: editNotes.trim() || null,
      });
      setEditing(null);
      await loadAccounts();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (acct: AccountResponse) => {
    try {
      await client.archiveAccount(acct.id);
      setDetailAcct(null);
      await loadAccounts();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    }
  };

  const openDetail = async (acct: AccountResponse) => {
    setDetailAcct(acct);
    setDetailLoading(true);
    try {
      const res = await client.listTransactions(`account_id=${acct.id}&limit=25`);
      setDetailTxns(res.items);
    } catch {
      setDetailTxns([]);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <AppShell
      pageTitle="Financial Accounts"
      pageSubtitle="Separated ledger, available, and reconciled balances per account"
      headerActions={
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIncludeArchived((v) => !v)}
          >
            {includeArchived ? "Hide archived" : "Show archived"}
          </Button>
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            + New account
          </Button>
        </div>
      }
    >
      {loading ? (
        <LoadingState rows={4} />
      ) : errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void loadAccounts()} />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No financial accounts yet"
          description="Add your bank account, cash wallet, UPI wallet, or credit card to track verified balances and import statements."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              Add first account
            </Button>
          }
        />
      ) : (
        <div className="arthiq-grid-12">
          {accounts.map((acct) => (
            <div key={acct.id} className="arthiq-col-6">
              <DataCard
                title={acct.name}
                subtitle={`${acct.account_type_label}${acct.institution_name ? ` · ${acct.institution_name}` : ""}${acct.masked_number ? ` ••${acct.masked_number}` : ""}`}
                action={
                  <div style={{ display: "flex", gap: 6 }}>
                    <Badge tone={acct.is_archived ? "warning" : "brand"}>
                      {acct.is_archived ? "Archived" : acct.normal_balance}
                    </Badge>
                  </div>
                }
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Ledger Balance</div>
                    <MoneyText
                      amount={acct.balances.ledger_balance}
                      currency={acct.currency}
                      size="hero"
                    />
                  </div>
                  <div
                    className="tnum"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 10,
                      padding: 10,
                      borderRadius: 8,
                      backgroundColor: "var(--bg-elevated)",
                      fontSize: 12.5,
                    }}
                  >
                    <div>
                      <div style={{ color: "var(--text-muted)" }}>Available</div>
                      <MoneyText amount={acct.balances.available_balance} currency={acct.currency} size="sm" />
                    </div>
                    <div>
                      <div style={{ color: "var(--text-muted)" }}>Reconciled</div>
                      <MoneyText amount={acct.balances.reconciled_balance} currency={acct.currency} size="sm" />
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Button variant="secondary" size="sm" onClick={() => void openDetail(acct)}>
                      Inspect history
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditing(acct);
                        setEditName(acct.name);
                        setEditInstitution(acct.institution_name ?? "");
                        setEditNotes(acct.notes ?? "");
                        setFormError(null);
                      }}
                    >
                      Edit
                    </Button>
                    {!acct.is_archived && (
                      <Button variant="ghost" size="sm" onClick={() => void handleArchive(acct)}>
                        Archive
                      </Button>
                    )}
                  </div>
                </div>
              </DataCard>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Financial Account"
        description="Opening balance is recorded as an immutable ledger adjustment entry."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-acct-form" variant="primary" loading={saving}>
              Create account
            </Button>
          </>
        }
      >
        <form id="create-acct-form" onSubmit={handleCreate} style={{ display: "grid", gap: 14, paddingTop: 2 }}>
          {formError && <NoticeBanner tone="error" title="Error" description={formError} />}
          <Input
            id="create-account-name"
            label="Account Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter bank/account name (e.g., HDFC Salary Account)"
            required
          />
          <Select
            id="create-account-type"
            label="Account Type"
            value={typeCode}
            onChange={(e) => setTypeCode(e.target.value)}
            options={[
              { value: "savings", label: "Savings Bank Account" },
              { value: "bank", label: "Bank Account" },
              { value: "current", label: "Current Account" },
              { value: "cash", label: "Cash Wallet" },
              { value: "wallet", label: "Digital / UPI Wallet" },
              { value: "credit_card", label: "Credit Card" },
              { value: "other", label: "Other Financial Account" },
            ]}
          />
          <Input
            id="create-account-opening-balance"
            label="Opening Balance (INR)"
            value={openingBalance}
            onChange={(e) => setOpeningBalance(e.target.value)}
            monospace
            required
          />
          {typeCode === "credit_card" && (
            <Input
              id="create-account-credit-limit"
              label="Credit Limit (INR)"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
              placeholder="100000.00"
              monospace
            />
          )}
          <Input
            id="create-account-institution"
            label="Institution (optional)"
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            placeholder="HDFC Bank / SBI / Cash"
          />
          <Input
            id="create-account-masked-number"
            label="Masked Last 4 Digits (optional)"
            value={maskedNumber}
            onChange={(e) => setMaskedNumber(e.target.value)}
            placeholder="4812"
            maxLength={16}
          />
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit Account Metadata"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-acct-form" variant="primary" loading={saving}>
              Save changes
            </Button>
          </>
        }
      >
        <form id="edit-acct-form" onSubmit={handleEdit} style={{ display: "grid", gap: 12 }}>
          <Input label="Account Name" value={editName} onChange={(e) => setEditName(e.target.value)} required />
          <Input
            label="Institution"
            value={editInstitution}
            onChange={(e) => setEditInstitution(e.target.value)}
          />
          <Input label="Notes" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
        </form>
      </Dialog>

      <Drawer
        open={Boolean(detailAcct)}
        onClose={() => setDetailAcct(null)}
        title={detailAcct?.name ?? "Account History"}
        subtitle={detailAcct?.account_type_label}
      >
        {detailAcct && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <MoneyText amount={detailAcct.balances.ledger_balance} currency={detailAcct.currency} size="hero" />
            {detailLoading ? (
              <LoadingState rows={3} />
            ) : detailTxns.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--text-muted)" }}>No transactions on this account yet.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {detailTxns.map((tx) => (
                  <div
                    key={tx.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 12px",
                      borderRadius: 8,
                      border: "1px solid var(--border-default)",
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 500 }}>{tx.merchant_name || tx.description}</div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {new Date(tx.transaction_date).toLocaleDateString("en-IN")} · {tx.transaction_type}
                      </div>
                    </div>
                    <MoneyText amount={tx.amount} transactionType={tx.transaction_type} size="sm" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
