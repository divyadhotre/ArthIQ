"""Scoped, tenant-isolated retrieval (RAG) over ArthIQ concepts and user documents."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from ai.guardrails.safety import sanitize_untrusted_text

MIN_RETRIEVAL_SCORE = 0.20


@dataclass(frozen=True)
class KnowledgeChunk:
    """Single retrievable chunk with strict tenant visibility tagging."""

    chunk_id: str
    reference_type: str  # "product_concept" | "user_document" | "transaction_note"
    label: str
    text: str
    owner_user_id: uuid.UUID | None  # None = public ArthIQ documentation only


@dataclass(frozen=True)
class RetrievedContextItem:
    """Verified, sanitized context chunk cleared for explanation grounding."""

    reference_type: str
    reference_id: str
    label: str
    excerpt: str
    score: float


@dataclass(frozen=True)
class RetrievalResult:
    """Bounded retrieval output with explicit abstention flag."""

    items: list[RetrievedContextItem]
    abstained: bool
    message: str


CURATED_PRODUCT_CONCEPTS: tuple[KnowledgeChunk, ...] = (
    KnowledgeChunk(
        chunk_id="concept:transfers-and-refunds",
        reference_type="product_concept",
        label="Transfer Neutrality & Refund Netting",
        owner_user_id=None,
        text=(
            "Internal transfers move money between your own ArthIQ accounts using paired debit and "
            "credit legs linked by a transfer_group_id. Transfers are excluded from gross income "
            "and expenses so self-transfers never inflate spending totals. Refunds offset expenses "
            "to compute net expense."
        ),
    ),
    KnowledgeChunk(
        chunk_id="concept:balances-breakdown",
        reference_type="product_concept",
        label="Ledger vs Available vs Reconciled Balance",
        owner_user_id=None,
        text=(
            "ArthIQ separates three balance views: Ledger balance reflects opening balance plus "
            "all posted and reconciled entries. Available balance subtracts pending outflows. "
            "Reconciled balance includes opening balance plus reconciled transactions."
        ),
    ),
    KnowledgeChunk(
        chunk_id="concept:ml-forecast-uncertainty",
        reference_type="product_concept",
        label="Forecast Intervals & Data Sufficiency",
        owner_user_id=None,
        text=(
            "Expense forecasts use historical daily outflows and detected multi-cycle recurring "
            "bills to estimate a median p50 trajectory bounded by p10 and p90 bands. "
            "If fewer than 14 days or 5 active expense days exist, ArthIQ enters "
            "insufficient_history and withholds regression extrapolation."
        ),
    ),
    KnowledgeChunk(
        chunk_id="concept:import-review-gate",
        reference_type="product_concept",
        label="Statement & Receipt Confirmation Workflow",
        owner_user_id=None,
        text=(
            "CSV statements, PDF statements, and receipt OCR uploads are always staged into "
            "review_required first with duplicate detection and validation errors. Imported rows "
            "only enter your ledger after explicit user confirmation."
        ),
    ),
    KnowledgeChunk(
        chunk_id="concept:ml-recurring-anomalies",
        reference_type="product_concept",
        label="Recurring Commitments & Unusual Activity",
        owner_user_id=None,
        text=(
            "Recurring detection requires at least two observed cycles with stable intervals and "
            "amounts and never marks a single transaction as recurring. Anomaly detection flags "
            "unusual spending spikes, novel categories, or 24h bursts using spending_anomaly "
            "labels rather than claiming confirmed fraud."
        ),
    ),
)


def retrieve_relevant_context(
    query: str,
    *,
    trusted_user_id: uuid.UUID,
    user_chunks: list[KnowledgeChunk] | None = None,
    top_k: int = 3,
    min_score: float = MIN_RETRIEVAL_SCORE,
) -> RetrievalResult:
    """Retrieve matching public concepts + strictly tenant-scoped user chunks safely."""
    clean_query = sanitize_untrusted_text(query, max_len=400)
    if len(clean_query) < 3:
        return RetrievalResult(
            items=[],
            abstained=True,
            message="Query too brief for reliable context retrieval.",
        )

    # Enforce hard tenant filter BEFORE vectorization so cross-user chunks never enter matrix
    scoped_chunks: list[KnowledgeChunk] = list(CURATED_PRODUCT_CONCEPTS)
    for chunk in user_chunks or []:
        if chunk.owner_user_id is not None and chunk.owner_user_id != trusted_user_id:
            continue
        scoped_chunks.append(chunk)

    if not scoped_chunks:
        return RetrievalResult(
            items=[],
            abstained=True,
            message="No authorized documents available for retrieval.",
        )

    corpus = [
        (
            f"{sanitize_untrusted_text(c.label, max_len=120)} "
            f"{sanitize_untrusted_text(c.text, max_len=500)}"
        )
        for c in scoped_chunks
    ]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
    doc_matrix = vectorizer.fit_transform(corpus)
    query_vec = vectorizer.transform([clean_query])
    scores = np.asarray(cosine_similarity(query_vec, doc_matrix)[0], dtype=float)

    ranked_indices = np.argsort(scores)[::-1][:top_k]
    hits: list[RetrievedContextItem] = []
    for idx in ranked_indices:
        score = float(scores[idx])
        if score < min_score:
            continue
        chunk = scoped_chunks[int(idx)]
        hits.append(
            RetrievedContextItem(
                reference_type=chunk.reference_type,
                reference_id=chunk.chunk_id,
                label=sanitize_untrusted_text(chunk.label, max_len=120),
                excerpt=sanitize_untrusted_text(chunk.text, max_len=280),
                score=round(score, 4),
            )
        )

    if not hits:
        return RetrievalResult(
            items=[],
            abstained=True,
            message=(
                "No matching concept guide or user document exceeded retrieval confidence."
            ),
        )
    return RetrievalResult(
        items=hits,
        abstained=False,
        message=f"Retrieved {len(hits)} verified context snippet(s).",
    )
