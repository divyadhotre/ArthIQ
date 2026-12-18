"""Deterministic, explainable duplicate detection for staged import rows."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from app.models.transactions import Transaction


@dataclass(frozen=True)
class DuplicateMatchResult:
    """Explainable duplicate classification for a candidate import row."""

    status: str  # "none" | "exact_duplicate" | "possible_duplicate"
    matched_transaction_id: uuid.UUID | None = None
    reason: str | None = None


def _token_set(text: str) -> set[str]:
    cleaned = re.sub(r"[^a-z0-9]+", " ", (text or "").lower())
    return {tok for tok in cleaned.split() if len(tok) >= 2}


def detect_row_duplicate(
    *,
    tx_date: date | None,
    amount: Decimal,
    direction: str,
    raw_description: str,
    cleaned_description: str,
    merchant_name: str | None,
    external_ref: str | None,
    existing_transactions: list[Transaction],
    seen_batch_keys: dict[tuple[date, Decimal, str, str], int],
    row_index: int,
) -> DuplicateMatchResult:
    """Classify duplicate risk against existing ledger transactions and earlier batch rows.

    Rules avoid falsely collapsing two legitimate transactions with identical amounts
    (e.g., two ₹150 metro rides on different merchants/refs or different timestamps) unless
    date, amount, direction, and normalized description/merchant/reference align.
    """
    if tx_date is None or amount <= Decimal("0"):
        return DuplicateMatchResult(status="none")

    cand_tokens = _token_set(f"{raw_description} {cleaned_description} {merchant_name or ''}")
    cand_norm = re.sub(r"\s+", " ", cleaned_description.strip().lower())

    # 1. Check against already-posted transactions on this account
    for tx in existing_transactions:
        if tx.status == "voided":
            continue
        if Decimal(tx.amount) != amount or tx.direction != direction:
            continue

        tx_d = tx.transaction_date.date()
        day_diff = abs((tx_d - tx_date).days)
        if day_diff > 2:
            continue

        tx_desc_norm = re.sub(r"\s+", " ", tx.description.strip().lower())
        tx_tokens = _token_set(f"{tx.description} {tx.merchant_name or ''}")

        # Exact reference match (if present in notes or description)
        if (
            external_ref
            and external_ref.lower() in (tx.description + " " + (tx.notes or "")).lower()
        ):
            return DuplicateMatchResult(
                status="exact_duplicate",
                matched_transaction_id=tx.id,
                reason=(
                    f"Matches existing transaction {tx.id} by amount, "
                    f"direction, and reference {external_ref}"
                ),
            )

        if day_diff == 0 and (
            cand_norm == tx_desc_norm
            or (
                merchant_name
                and tx.merchant_name
                and merchant_name.lower() == tx.merchant_name.lower()
            )
        ):
            return DuplicateMatchResult(
                status="exact_duplicate",
                matched_transaction_id=tx.id,
                reason=(
                    f"Same date ({tx_date}), amount (₹{amount:.2f}), "
                    "and merchant/description as existing entry"
                ),
            )

        overlap = len(cand_tokens & tx_tokens)
        union = len(cand_tokens | tx_tokens)
        similarity = (overlap / union) if union else 0.0
        if day_diff <= 1 and similarity >= 0.45:
            return DuplicateMatchResult(
                status="possible_duplicate",
                matched_transaction_id=tx.id,
                reason=(
                    f"Similar amount (₹{amount:.2f}) and description "
                    f"within {day_diff} day(s) of existing entry"
                ),
            )

    # 2. Check intra-batch repeat (flag as possible_duplicate for user review, never auto-drop)
    batch_key = (tx_date, amount, direction, cand_norm)
    if batch_key in seen_batch_keys:
        first_row = seen_batch_keys[batch_key]
        return DuplicateMatchResult(
            status="possible_duplicate",
            matched_transaction_id=None,
            reason=(
                f"Matches row #{first_row} in this same upload; "
                "confirm if two separate purchases occurred"
            ),
        )
    seen_batch_keys[batch_key] = row_index

    return DuplicateMatchResult(status="none")
