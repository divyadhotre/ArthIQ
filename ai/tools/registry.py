"""Authorised, user-isolated backend tools exposed to LangGraph Copilot."""

from __future__ import annotations

import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any, Literal

from app.models.documents import ExtractedField, ExtractionJob, UploadedDocument
from app.models.transactions import Transaction
from app.services.account_service import AccountService
from app.services.budget_service import BudgetService
from app.services.goal_service import GoalService
from app.services.ml_service import MLIntelligenceService
from app.services.transaction_service import TransactionService
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ai.guardrails.safety import sanitize_untrusted_text
from ai.retrieval.knowledge_retriever import KnowledgeChunk, retrieve_relevant_context


class _StrictToolInput(BaseModel):
    """Base input disallowing extra/untrusted arguments such as user_id."""

    model_config = ConfigDict(extra="forbid")


class EmptyToolInput(_StrictToolInput):
    pass


class CashflowSummaryInput(_StrictToolInput):
    days: int = Field(default=30, ge=1, le=365)
    mode: Literal["rolling", "calendar_month"] = "rolling"


class SearchTransactionsInput(_StrictToolInput):
    query: str = Field(default="", max_length=120)
    limit: int = Field(default=10, ge=1, le=20)
    transaction_type: str | None = Field(default=None, max_length=24)


class ExpenseForecastInput(_StrictToolInput):
    horizon_days: int = Field(default=30, ge=7, le=90)


class SearchContextInput(_StrictToolInput):
    query: str = Field(min_length=1, max_length=300)


@dataclass(frozen=True)
class ToolExecutionContext:
    """Trusted runtime context injected solely by authenticated FastAPI handlers."""

    trusted_user_id: uuid.UUID
    db: Session
    currency: str = "INR"


@dataclass(frozen=True)
class ToolExecutionOutcome:
    """Structured tool return + timing metadata for audit logs & evidence cards."""

    tool_name: str
    sanitized_args: dict[str, object]
    result: dict[str, object]
    evidence: list[dict[str, str]]
    duration_ms: int
    status: str  # "success" | "error"


def _tool_get_account_balances(
    ctx: ToolExecutionContext, _args: EmptyToolInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    acct_list = AccountService(ctx.db).list_accounts(ctx.trusted_user_id, include_archived=False)
    total = sum((Decimal(a.balances.ledger_balance) for a in acct_list.items), Decimal("0.0000"))
    accts_payload = [
        {
            "account_id": str(a.id),
            "name": sanitize_untrusted_text(a.name, max_len=120),
            "account_type": a.account_type_label,
            "currency": a.currency,
            "ledger_balance": str(a.balances.ledger_balance),
            "available_balance": str(a.balances.available_balance),
            "reconciled_balance": str(a.balances.reconciled_balance),
        }
        for a in acct_list.items
    ]
    evidence = [
        {
            "reference_type": "account_summary",
            "reference_id": str(a.id),
            "label": (
                f"{sanitize_untrusted_text(a.name, max_len=80)} "
                f"({a.currency} {a.balances.ledger_balance})"
            ),
        }
        for a in acct_list.items[:5]
    ]
    return (
        {
            "currency": ctx.currency,
            "account_count": acct_list.total,
            "total_ledger_balance": str(total),
            "accounts": accts_payload,
        },
        evidence,
    )


def _tool_get_cashflow_summary(
    ctx: ToolExecutionContext, args: CashflowSummaryInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    now = datetime.now(UTC)
    if args.mode == "calendar_month":
        start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        window_label = f"this month ({start.strftime('%b %Y')})"
        ref_id = f"month_{start.strftime('%Y_%m')}"
    else:
        start = now - timedelta(days=args.days)
        window_label = f"last {args.days} days"
        ref_id = f"last_{args.days}d"

    tx_svc = TransactionService(ctx.db)
    summary = tx_svc.get_summary(
        ctx.trusted_user_id,
        date_from=start,
        date_to=now,
    )
    cats = {c.id: c.name for c in tx_svc.list_categories(ctx.trusted_user_id)}
    window_txs = tx_svc.list_transactions(
        ctx.trusted_user_id,
        date_from=start,
        date_to=now,
        sort_by="amount",
        sort_order="desc",
        limit=100,
        offset=0,
    ).items

    cat_totals: dict[str, Decimal] = {}
    top_expenses: list[dict[str, object]] = []
    for tx in window_txs:
        if tx.status == "voided":
            continue
        cat_name = cats.get(tx.category_id, "Uncategorized") if tx.category_id else "Uncategorized"
        if tx.transaction_type == "expense":
            cat_totals[cat_name] = cat_totals.get(cat_name, Decimal("0.00")) + Decimal(tx.amount)
            if len(top_expenses) < 5:
                top_expenses.append(
                    {
                        "description": sanitize_untrusted_text(
                            tx.merchant_name or tx.description, max_len=100
                        ),
                        "category": cat_name,
                        "amount": str(tx.amount),
                        "currency": tx.currency,
                        "date": tx.transaction_date.date().isoformat(),
                    }
                )
        elif tx.transaction_type == "refund" and cat_name in cat_totals:
            cat_totals[cat_name] = max(Decimal("0.00"), cat_totals[cat_name] - Decimal(tx.amount))

    net_total = sum(cat_totals.values(), Decimal("0.00"))
    sorted_cats = sorted(cat_totals.items(), key=lambda kv: kv[1], reverse=True)
    category_breakdown = [
        {
            "category_name": cname,
            "amount": str(amt.quantize(Decimal("0.01"))),
            "share_pct": (
                str(((amt / net_total) * Decimal("100")).quantize(Decimal("0.1")))
                if net_total > Decimal("0")
                else "0.0"
            ),
        }
        for cname, amt in sorted_cats[:6]
        if amt > Decimal("0")
    ]

    payload: dict[str, object] = {
        "window_days": args.days,
        "window_mode": args.mode,
        "window_label": window_label,
        "currency": summary.currency,
        "gross_income": str(summary.gross_income),
        "gross_expense": str(summary.gross_expense),
        "total_refunds": str(summary.total_refunds),
        "net_expense": str(summary.net_expense),
        "internal_transfer_volume": str(summary.internal_transfer_volume),
        "net_cash_flow": str(summary.net_cash_flow),
        "savings_rate_pct": str(summary.savings_rate_pct),
        "transaction_count": summary.transaction_count,
        "category_breakdown": category_breakdown,
        "top_expenses": top_expenses,
    }
    evidence = [
        {
            "reference_type": "cashflow_summary",
            "reference_id": ref_id,
            "label": f"{window_label} cash flow ({summary.transaction_count} entries)",
        }
    ]
    return payload, evidence


def _tool_search_transactions(
    ctx: ToolExecutionContext, args: SearchTransactionsInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    res = TransactionService(ctx.db).list_transactions(
        ctx.trusted_user_id,
        search_query=args.query.strip() or None,
        transaction_type=args.transaction_type,
        limit=args.limit,
        offset=0,
    )
    outflow_sum = Decimal("0.0000")
    items: list[dict[str, object]] = []
    evidence: list[dict[str, str]] = []
    for tx in res.items:
        if tx.status != "voided" and tx.transaction_type == "expense":
            outflow_sum += Decimal(tx.amount)
        elif tx.status != "voided" and tx.transaction_type == "refund":
            outflow_sum = max(Decimal("0.0000"), outflow_sum - Decimal(tx.amount))
        safe_desc = sanitize_untrusted_text(tx.merchant_name or tx.description, max_len=140)
        items.append(
            {
                "id": str(tx.id),
                "date": tx.transaction_date.date().isoformat(),
                "type": tx.transaction_type,
                "amount": str(tx.amount),
                "currency": tx.currency,
                "description": safe_desc,
                "status": tx.status,
            }
        )
        if len(evidence) < 5:
            evidence.append(
                {
                    "reference_type": "transaction",
                    "reference_id": str(tx.id),
                    "label": f"{safe_desc} ({tx.currency} {tx.amount})",
                }
            )
    return (
        {
            "currency": ctx.currency,
            "total_matching": res.total,
            "matched_expense_total": str(outflow_sum),
            "items": items,
        },
        evidence,
    )


def _tool_get_budgets_and_overruns(
    ctx: ToolExecutionContext, _args: EmptyToolInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    budgets = BudgetService(ctx.db).list_budgets(ctx.trusted_user_id, include_inactive=False)
    overruns = MLIntelligenceService(ctx.db).predict_budget_overruns(ctx.trusted_user_id)
    ov_by_id = {o.budget_id: o for o in overruns.items}

    items: list[dict[str, object]] = []
    evidence: list[dict[str, str]] = []
    for b in budgets.items:
        ov = ov_by_id.get(b.id)
        safe_name = sanitize_untrusted_text(b.name, max_len=100)
        items.append(
            {
                "budget_id": str(b.id),
                "budget_name": safe_name,
                "currency": b.currency,
                "limit_amount": str(b.limit_amount),
                "actual_spent": str(b.spent_amount),
                "utilization_pct": str(b.utilization_pct),
                "projected_total_spend": str(ov.projected_total_spend)
                if ov
                else str(b.spent_amount),
                "overrun_probability": ov.overrun_probability if ov else 0.0,
                "risk_level": ov.risk_level
                if ov
                else ("exceeded" if b.is_exceeded else "on_track"),
            }
        )
        evidence.append(
            {
                "reference_type": "budget",
                "reference_id": str(b.id),
                "label": f"Budget '{safe_name}' ({b.utilization_pct}% utilized)",
            }
        )
    return {"budgets": items, "total": budgets.total}, evidence


def _tool_get_recurring_patterns(
    ctx: ToolExecutionContext, _args: EmptyToolInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    res = MLIntelligenceService(ctx.db).list_recurring(ctx.trusted_user_id, currency=ctx.currency)
    patterns = [
        {
            "id": str(p.id),
            "label": sanitize_untrusted_text(p.label, max_len=120),
            "cadence": p.cadence,
            "expected_amount": str(p.expected_amount),
            "currency": p.currency,
            "next_expected_date": p.next_expected_date.isoformat()
            if p.next_expected_date
            else None,
            "confidence": p.confidence,
            "status": p.status,
        }
        for p in res.items
    ]
    evidence = [
        {
            "reference_type": "recurring_pattern",
            "reference_id": str(p.id),
            "label": f"{sanitize_untrusted_text(p.label, max_len=80)} ({p.cadence})",
        }
        for p in res.items[:5]
    ]
    return {"patterns": patterns, "total": res.total}, evidence


def _tool_get_anomalies(
    ctx: ToolExecutionContext, _args: EmptyToolInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    res = MLIntelligenceService(ctx.db).list_anomalies(ctx.trusted_user_id, currency=ctx.currency)
    anomalies = [
        {
            "id": str(a.id),
            "transaction_id": str(a.transaction_id),
            "description": sanitize_untrusted_text(a.merchant_name or a.description, max_len=120),
            "amount": str(a.amount),
            "currency": a.currency,
            "severity": a.severity,
            "reason_codes": a.reason_codes,
            "resolution_status": a.resolution_status,
            "explanation": sanitize_untrusted_text(a.explanation, max_len=240),
        }
        for a in res.items
    ]
    evidence = [
        {
            "reference_type": "spending_anomaly",
            "reference_id": str(a.id),
            "label": (
                f"{sanitize_untrusted_text(a.merchant_name or a.description, max_len=60)} "
                f"({a.severity})"
            ),
        }
        for a in res.items[:5]
    ]
    return (
        {
            "data_sufficiency": res.data_sufficiency,
            "analyzed_count": res.analyzed_count,
            "message": res.message,
            "anomalies": anomalies,
        },
        evidence,
    )


def _tool_get_expense_forecast(
    ctx: ToolExecutionContext, args: ExpenseForecastInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    res = MLIntelligenceService(ctx.db).get_expense_forecast(
        ctx.trusted_user_id, currency=ctx.currency, horizon_days=args.horizon_days
    )
    payload: dict[str, object] = {
        "currency": res.currency,
        "horizon_days": res.horizon_days,
        "data_sufficiency": res.data_sufficiency,
        "predicted_total_p10": str(res.predicted_total_p10),
        "predicted_total_p50": str(res.predicted_total_p50),
        "predicted_total_p90": str(res.predicted_total_p90),
        "warning": res.warning,
        "explanation": res.explanation,
    }
    evidence = [
        {
            "reference_type": "expense_forecast",
            "reference_id": f"{res.horizon_days}d",
            "label": f"{res.horizon_days}d forecast ({res.data_sufficiency})",
        }
    ]
    return payload, evidence


def _tool_get_spending_insights(
    ctx: ToolExecutionContext, _args: EmptyToolInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    res = MLIntelligenceService(ctx.db).get_spending_insights(
        ctx.trusted_user_id, currency=ctx.currency
    )
    payload: dict[str, object] = {
        "currency": res.currency,
        "data_sufficiency": res.data_sufficiency,
        "current_30d_expense": str(res.current_30d_expense),
        "previous_30d_expense": str(res.previous_30d_expense),
        "current_30d_income": str(res.current_30d_income),
        "recurring_commitment_total": str(res.recurring_commitment_total),
        "weekend_share_pct": str(res.weekend_share_pct),
        "top_categories": [
            {
                "category_slug": t.category_slug,
                "category_name": t.category_name,
                "current_window_spend": str(t.current_window_spend),
                "previous_window_spend": str(t.previous_window_spend),
                "share_of_expense_pct": str(t.share_of_expense_pct),
            }
            for t in res.category_trends[:5]
        ],
        "recommendations": [
            {"code": r.code, "title": r.title, "detail": r.detail} for r in res.recommendations[:3]
        ],
    }
    evidence = [
        {
            "reference_type": "spending_behaviour",
            "reference_id": "last_30d",
            "label": f"30d spending analysis ({res.data_sufficiency})",
        }
    ]
    return payload, evidence


def _tool_search_financial_context(
    ctx: ToolExecutionContext, args: SearchContextInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    # Fetch strictly user-owned documents & notes as RAG context chunks
    docs = list(
        ctx.db.scalars(
            select(UploadedDocument)
            .where(UploadedDocument.user_id == ctx.trusted_user_id)
            .order_by(UploadedDocument.created_at.desc())
            .limit(15)
        ).all()
    )
    fields = list(
        ctx.db.execute(
            select(ExtractedField, ExtractionJob.document_id)
            .join(ExtractionJob, ExtractedField.job_id == ExtractionJob.id)
            .where(ExtractedField.user_id == ctx.trusted_user_id)
            .limit(30)
        ).all()
    )
    field_by_doc: dict[uuid.UUID, list[str]] = {}
    for ef, doc_id in fields:
        field_by_doc.setdefault(doc_id, []).append(f"{ef.field_name}: {ef.field_value}")

    user_chunks: list[KnowledgeChunk] = []
    for doc in docs:
        summary_fields = ", ".join(field_by_doc.get(doc.id, []))
        user_chunks.append(
            KnowledgeChunk(
                chunk_id=f"doc:{doc.id}",
                reference_type="user_document",
                label=f"Uploaded {doc.document_kind}: {doc.original_filename}",
                text=(
                    f"Uploaded document {doc.original_filename} ({doc.document_kind}). "
                    f"{summary_fields}"
                ),
                owner_user_id=ctx.trusted_user_id,
            )
        )

    noted_txs = list(
        ctx.db.scalars(
            select(Transaction)
            .where(
                Transaction.user_id == ctx.trusted_user_id,
                Transaction.notes.is_not(None),
                Transaction.status != "voided",
            )
            .order_by(Transaction.transaction_date.desc())
            .limit(15)
        ).all()
    )
    for tx in noted_txs:
        user_chunks.append(
            KnowledgeChunk(
                chunk_id=f"txnote:{tx.id}",
                reference_type="transaction_note",
                label=f"Note on {tx.merchant_name or tx.description}",
                text=f"{tx.description} — {tx.notes or ''}",
                owner_user_id=ctx.trusted_user_id,
            )
        )

    retrieval = retrieve_relevant_context(
        args.query,
        trusted_user_id=ctx.trusted_user_id,
        user_chunks=user_chunks,
    )

    goals_notice: str | None = None
    if "simulation" in args.query.lower():
        goals_notice = (
            "Counterfactual Purchase Simulations are scheduled for a future milestone and are "
            "not yet active in the backend API."
        )

    snippets = [
        {
            "reference_type": item.reference_type,
            "reference_id": item.reference_id,
            "label": item.label,
            "excerpt": item.excerpt,
            "score": item.score,
        }
        for item in retrieval.items
    ]
    evidence = [
        {
            "reference_type": item.reference_type,
            "reference_id": item.reference_id,
            "label": item.label,
        }
        for item in retrieval.items
    ]
    return (
        {
            "abstained": retrieval.abstained,
            "message": retrieval.message,
            "goals_notice": goals_notice,
            "snippets": snippets,
        },
        evidence,
    )


def _tool_get_savings_goals(
    ctx: ToolExecutionContext, _args: EmptyToolInput
) -> tuple[dict[str, object], list[dict[str, str]]]:
    res = GoalService(ctx.db).list_goals(ctx.trusted_user_id, include_archived=False)
    items = [
        {
            "id": str(g.id),
            "name": sanitize_untrusted_text(g.name, max_len=120),
            "target_amount": str(g.target_amount),
            "contributed_amount": str(g.contributed_amount),
            "remaining_amount": str(g.remaining_amount),
            "progress_pct": str(g.progress_pct),
            "required_monthly_saving": str(g.required_monthly_saving),
            "target_date": g.target_date.isoformat(),
            "status": g.status,
            "currency": g.currency,
        }
        for g in res.items
    ]
    evidence = [
        {
            "reference_type": "savings_goal",
            "reference_id": str(g.id),
            "label": f"{sanitize_untrusted_text(g.name, max_len=60)} ({g.progress_pct}%)",
        }
        for g in res.items[:5]
    ]
    return (
        {
            "total_goals": res.total,
            "total_target_amount": str(res.total_target_amount),
            "total_contributed_amount": str(res.total_contributed_amount),
            "goals": items,
        },
        evidence,
    )


_ToolEntry = tuple[
    type[_StrictToolInput],
    Callable[[ToolExecutionContext, Any], tuple[dict[str, object], list[dict[str, str]]]],
]

AUTHORISED_READ_TOOLS: dict[str, _ToolEntry] = {
    "get_account_balances": (EmptyToolInput, _tool_get_account_balances),
    "get_cashflow_summary": (CashflowSummaryInput, _tool_get_cashflow_summary),
    "search_transactions": (SearchTransactionsInput, _tool_search_transactions),
    "get_budgets_and_overruns": (EmptyToolInput, _tool_get_budgets_and_overruns),
    "get_savings_goals": (EmptyToolInput, _tool_get_savings_goals),
    "get_recurring_patterns": (EmptyToolInput, _tool_get_recurring_patterns),
    "get_anomalies": (EmptyToolInput, _tool_get_anomalies),
    "get_expense_forecast": (ExpenseForecastInput, _tool_get_expense_forecast),
    "get_spending_insights": (EmptyToolInput, _tool_get_spending_insights),
    "search_financial_context": (SearchContextInput, _tool_search_financial_context),
}


def execute_registered_tool(
    ctx: ToolExecutionContext,
    tool_name: str,
    raw_arguments: dict[str, object],
) -> ToolExecutionOutcome:
    """Validate tool name and arguments strictly, inject trusted user_id, and measure timing."""
    start = time.perf_counter()
    entry = AUTHORISED_READ_TOOLS.get(tool_name)
    if entry is None:
        return ToolExecutionOutcome(
            tool_name=tool_name,
            sanitized_args={},
            result={"error": f"Unauthorized or unknown tool '{tool_name}'."},
            evidence=[],
            duration_ms=0,
            status="error",
        )

    schema_cls, handler = entry
    try:
        validated = schema_cls.model_validate(raw_arguments)
        sanitized_args: dict[str, object] = validated.model_dump()
        result, evidence = handler(ctx, validated)
        elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
        return ToolExecutionOutcome(
            tool_name=tool_name,
            sanitized_args=sanitized_args,
            result=result,
            evidence=evidence,
            duration_ms=elapsed_ms,
            status="success",
        )
    except Exception as exc:
        elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
        return ToolExecutionOutcome(
            tool_name=tool_name,
            sanitized_args={},
            result={"error": sanitize_untrusted_text(str(exc), max_len=200)},
            evidence=[],
            duration_ms=elapsed_ms,
            status="error",
        )
