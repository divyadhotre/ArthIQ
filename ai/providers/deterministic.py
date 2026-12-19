"""Deterministic offline grounded provider requiring zero external API keys."""

from __future__ import annotations

import re
from decimal import Decimal
from typing import Any

from ai.providers.base import AgentPlan, PlannedToolCall


def _fmt_inr(val: object, currency: str = "INR") -> str:
    try:
        dec = Decimal(str(val))
    except Exception:
        return str(val)
    prefix = "₹" if currency == "INR" else f"{currency} "
    return f"{prefix}{dec:,.2f}"


class DeterministicGroundedProvider:
    """Produces verifiable plans and strictly tool-grounded explanations offline."""

    @property
    def provider_name(self) -> str:
        return "deterministic"

    @property
    def model_name(self) -> str:
        return "arthiq-grounded-router-1.0"

    @property
    def is_live_llm(self) -> bool:
        return False

    def plan(self, *, user_message: str, conversation_summary: str) -> AgentPlan:
        msg = user_message.lower()
        calls: list[PlannedToolCall] = []
        proposal: dict[str, object] | None = None

        # Write proposal intent parsing (budget creation/update or recategorization)
        budget_match = re.search(
            r"(?:create|set|propose|make)\s+(?:a\s+)?(?:monthly\s+|weekly\s+)?budget\s+(?:for\s+)?([a-z\s&-]{2,40}?)\s*(?:of|at|to|=|₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)",
            user_message,
            re.IGNORECASE,
        )
        if budget_match:
            name = budget_match.group(1).strip().title()
            amt = budget_match.group(2).replace(",", "")
            proposal = {
                "proposal_type": "create_budget",
                "name": f"{name} Budget" if "budget" not in name.lower() else name,
                "limit_amount": amt,
                "period_type": "weekly" if "week" in msg else "monthly",
                "category_hint": name,
            }
        else:
            adj_match = re.search(
                r"(?:create|set|propose|make)\s+(?:a\s+)?(?:monthly\s+|weekly\s+)?([a-z][a-z\s&-]{1,35}?)\s+budget\s*(?:of|at|to|=|for|₹|rs\.?|inr)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)",
                user_message,
                re.IGNORECASE,
            )
            if adj_match:
                name = adj_match.group(1).strip().title()
                amt = adj_match.group(2).replace(",", "")
                proposal = {
                    "proposal_type": "create_budget",
                    "name": f"{name} Budget" if "budget" not in name.lower() else name,
                    "limit_amount": amt,
                    "period_type": "weekly" if "week" in msg else "monthly",
                    "category_hint": name,
                }
            else:
                amt_first = re.search(
                    r"(?:create|set|propose|make)\s+(?:a\s+)?(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)\s+(?:monthly\s+|weekly\s+)?budget(?:\s+for\s+([a-z\s&-]{2,40}))?",
                    user_message,
                    re.IGNORECASE,
                )
                if amt_first:
                    amt = amt_first.group(1).replace(",", "")
                    name = (amt_first.group(2) or "Monthly Spend").strip().title()
                    proposal = {
                        "proposal_type": "create_budget",
                        "name": f"{name} Budget" if "budget" not in name.lower() else name,
                        "limit_amount": amt,
                        "period_type": "weekly" if "week" in msg else "monthly",
                        "category_hint": name,
                    }

        # Intent-based read tool selection (capped strictly <= 4 tools)
        if any(k in msg for k in ("balance", "account", "how much money", "net worth")):
            calls.append(PlannedToolCall("get_account_balances", {}))

        if any(
            k in msg
            for k in (
                "food",
                "swiggy",
                "zomato",
                "uber",
                "search",
                "find",
                "spent on",
                "merchant",
            )
        ):
            term = None
            for kw in (
                "swiggy",
                "zomato",
                "uber",
                "ola",
                "amazon",
                "blinkit",
                "metro",
                "food",
                "dining",
                "rent",
                "grocer",
            ):
                if kw in msg:
                    term = "dining" if kw == "food" else kw
                    break
            calls.append(
                PlannedToolCall(
                    "search_transactions",
                    {"query": term or "", "limit": 10},
                )
            )

        if any(
            k in msg
            for k in (
                "where did",
                "most of my money",
                "summary",
                "summarize",
                "summarise",
                "week",
                "month",
                "save",
                "compare",
                "increased",
                "changed",
                "spending",
                "income",
            )
        ):
            days = 7 if "week" in msg else 30
            mode = (
                "calendar_month" if ("this month" in msg or "current month" in msg) else "rolling"
            )
            calls.append(PlannedToolCall("get_cashflow_summary", {"days": days, "mode": mode}))
            if any(
                k in msg
                for k in (
                    "compare",
                    "previous",
                    "increased",
                    "changed",
                    "where did",
                    "most of",
                    "save",
                    "category",
                )
            ):
                calls.append(PlannedToolCall("get_spending_insights", {}))

        if any(k in msg for k in ("goal", "target", "save", "saving")):
            calls.append(PlannedToolCall("get_savings_goals", {}))

        if any(k in msg for k in ("budget", "overrun", "exceed")):
            calls.append(PlannedToolCall("get_budgets_and_overruns", {}))

        if any(k in msg for k in ("recurring", "subscription", "bill", "emi", "rent")):
            calls.append(PlannedToolCall("get_recurring_patterns", {}))

        if any(k in msg for k in ("unusual", "anomaly", "anomalies", "spike", "weird")):
            calls.append(PlannedToolCall("get_anomalies", {}))

        if any(k in msg for k in ("forecast", "predict", "next month", "upcoming", "horizon")):
            calls.append(PlannedToolCall("get_expense_forecast", {"horizon_days": 30}))

        if any(
            k in msg
            for k in (
                "what is",
                "how does",
                "transfer",
                "reconcil",
                "receipt",
                "explain",
                "simulation",
            )
        ):
            calls.append(PlannedToolCall("search_financial_context", {"query": user_message[:250]}))

        # Default fallback for general open questions -> balances + 30d cashflow + insights
        if not calls and proposal is None:
            calls = [
                PlannedToolCall("get_account_balances", {}),
                PlannedToolCall("get_cashflow_summary", {"days": 30}),
                PlannedToolCall("get_spending_insights", {}),
            ]

        # Deduplicate preserving order and enforce max 4 tool calls
        deduped: list[PlannedToolCall] = []
        seen: set[str] = set()
        for call in calls:
            if call.tool_name not in seen:
                seen.add(call.tool_name)
                deduped.append(call)
            if len(deduped) >= 4:
                break

        intent = "proposal" if proposal is not None else "financial_qa"
        return AgentPlan(intent=intent, tool_calls=deduped, proposal_requested=proposal)

    def synthesize(
        self,
        *,
        user_message: str,
        conversation_summary: str,
        tool_results: list[dict[str, object]],
        proposal: dict[str, object] | None,
    ) -> str:
        sections: list[str] = []

        for res in tool_results:
            name = str(res.get("tool_name", ""))
            data: Any = res.get("result") or {}
            if not isinstance(data, dict):
                continue

            if name == "get_account_balances":
                accts = data.get("accounts", [])
                total = data.get("total_ledger_balance", "0.00")
                cur = str(data.get("currency", "INR"))
                if not accts:
                    sections.append(
                        "**Accounts (Actual)**: No active financial accounts exist yet."
                    )
                else:
                    lines = [
                        f"- {a['name']} ({a['account_type']}): "
                        f"{_fmt_inr(a['ledger_balance'], a['currency'])}"
                        for a in accts[:5]
                    ]
                    sections.append(
                        "**Tracked Accounts (Actual)**: Total ledger balance is "
                        f"{_fmt_inr(total, cur)}.\n" + "\n".join(lines)
                    )

            elif name == "get_cashflow_summary":
                cur = str(data.get("currency", "INR"))
                window_lbl = str(
                    data.get("window_label", f"last {data.get('window_days', 30)} days")
                )
                tx_count = int(data.get("transaction_count", 0))
                cats = data.get("category_breakdown", [])
                top_exps = data.get("top_expenses", [])
                if tx_count == 0:
                    sections.append(
                        f"**No verified cash-flow activity recorded for {window_lbl}.**\n"
                        "Decision: Add or import transactions first to break down spending."
                    )
                else:
                    net_exp = data.get("net_expense")
                    income = data.get("gross_income")
                    net_cf = data.get("net_cash_flow")
                    rate_pct = data.get("savings_rate_pct")
                    xfer_vol = data.get("internal_transfer_volume")
                    lines = [
                        f"Income: {_fmt_inr(income, cur)} · "
                        f"Net Expense: {_fmt_inr(net_exp, cur)} · "
                        f"Net Cash Flow: {_fmt_inr(net_cf, cur)} (Savings rate: {rate_pct}%)."
                    ]
                    if cats:
                        lead = cats[0]
                        headline = (
                            f"**Your biggest expense in {window_lbl} is "
                            f"{lead['category_name']} ({lead['share_pct']}%).**"
                        )
                        cat_lines = [
                            f"- {c['category_name']}: "
                            f"{_fmt_inr(c['amount'], cur)} ({c['share_pct']}%)"
                            for c in cats[:4]
                        ]
                        lines = [headline, *cat_lines]
                        if top_exps:
                            top_tx = top_exps[0]
                            lines.append(
                                f"Largest entry: {_fmt_inr(top_tx['amount'], cur)} "
                                f"— {top_tx['description']}."
                            )
                        lines.append(
                            f"Cash flow ({window_lbl}): Income {_fmt_inr(income, cur)} · "
                            f"Net Expense {_fmt_inr(net_exp, cur)} · "
                            f"Transfers excluded: {_fmt_inr(xfer_vol, cur)}."
                        )
                        lines.append(
                            f"Decision: {lead['category_name']} drives {lead['share_pct']}% of "
                            f"outflows in {window_lbl}; consider tightening a category cap."
                        )
                    else:
                        lines.insert(0, f"**Cash Flow Summary ({window_lbl} · Actual Ledger):**")
                        lines.append(
                            f"Transfers excluded: {_fmt_inr(xfer_vol, cur)} · "
                            f"Refunds offset: {_fmt_inr(data.get('total_refunds'), cur)}."
                        )
                    sections.append("\n".join(lines))

            elif name == "get_savings_goals":
                items = data.get("goals", [])
                if not items:
                    sections.append(
                        "**Savings Goals**: You have no active savings goals yet.\n"
                        "Decision: Create a target goal on Savings Goals to track monthly pace."
                    )
                else:
                    lines = [
                        f"- {g['name']}: {_fmt_inr(g['contributed_amount'], g['currency'])} / "
                        f"{_fmt_inr(g['target_amount'], g['currency'])} "
                        f"({g['progress_pct']}%, target {g['target_date']})"
                        for g in items[:4]
                    ]
                    sections.append(
                        f"**Active Savings Goals ({data.get('total_goals', len(items))})**:\n"
                        + "\n".join(lines)
                    )

            elif name == "search_transactions":
                items = data.get("items", [])
                total = data.get("total_matching", len(items))
                spent = data.get("matched_expense_total", "0.00")
                cur = str(data.get("currency", "INR"))
                if not items:
                    sections.append(
                        "**Matching Transactions (Actual)**: "
                        "No posted transactions matched that filter."
                    )
                else:
                    top_lines = [
                        f"- {it['date']}: {it['description']} "
                        f"({_fmt_inr(it['amount'], it['currency'])})"
                        for it in items[:4]
                    ]
                    sections.append(
                        f"**Matching Transactions (Actual)**: Found {total} record(s) "
                        f"totalling {_fmt_inr(spent, cur)} in outflows.\n" + "\n".join(top_lines)
                    )

            elif name == "get_spending_insights":
                cur = str(data.get("currency", "INR"))
                cur_exp = data.get("current_30d_expense", "0.00")
                prev_exp = data.get("previous_30d_expense", "0.00")
                trends = data.get("top_categories", [])
                recs = data.get("recommendations", [])
                trend_txt = (
                    ", ".join(
                        f"{t['category_name']} ({_fmt_inr(t['current_window_spend'], cur)}, "
                        f"{t['share_of_expense_pct']}%)"
                        for t in trends[:3]
                    )
                    if trends
                    else "No category spending recorded in the last 30 days"
                )
                msg = (
                    "**Spending Behaviour (Actual 30d vs Prior 30d)**: "
                    f"Current 30-day expenses are {_fmt_inr(cur_exp, cur)} vs "
                    f"{_fmt_inr(prev_exp, cur)} in the prior 30 days. "
                    f"Top categories: {trend_txt}."
                )
                if recs:
                    msg += "\n" + "\n".join(f"- Observation: {r['detail']}" for r in recs[:2])
                sections.append(msg)

            elif name == "get_budgets_and_overruns":
                items = data.get("budgets", [])
                if not items:
                    sections.append("**Budgets**: No active budgets configured yet.")
                else:
                    lines = [
                        f"- {b['budget_name']}: Actual spent "
                        f"{_fmt_inr(b['actual_spent'], b['currency'])} / "
                        f"Limit {_fmt_inr(b['limit_amount'], b['currency'])} · "
                        "ML Predicted Total: "
                        f"{_fmt_inr(b['projected_total_spend'], b['currency'])} "
                        f"(Risk: {b['risk_level']}, "
                        f"{round(float(b['overrun_probability']) * 100)}% probability)"
                        for b in items[:4]
                    ]
                    sections.append(
                        "**Budget Status (Actual vs ML Overrun Estimate)**:\n" + "\n".join(lines)
                    )

            elif name == "get_recurring_patterns":
                items = data.get("patterns", [])
                if not items:
                    sections.append(
                        "**Recurring Commitments (ML Detection)**: No confirmed multi-cycle "
                        "recurring commitments detected yet (minimum 2 cycles required)."
                    )
                else:
                    lines = [
                        f"- {p['label']} ({p['cadence']}, "
                        f"{round(float(p['confidence']) * 100)}% confidence): "
                        f"{_fmt_inr(p['expected_amount'], p['currency'])}, "
                        f"next expected {p['next_expected_date']}"
                        for p in items[:5]
                    ]
                    sections.append("**Recurring Commitments (ML Estimate)**:\n" + "\n".join(lines))

            elif name == "get_anomalies":
                items = data.get("anomalies", [])
                if not items:
                    fallback_msg = data.get("message", "No unusual activity flagged.")
                    sections.append(f"**Unusual Spending Review (ML)**: {fallback_msg}")
                else:
                    lines = [
                        f"- {a['description']} ({_fmt_inr(a['amount'], a['currency'])}, "
                        f"severity={a['severity']}): {a['explanation']}"
                        for a in items[:4]
                    ]
                    sections.append(
                        "**Unusual Spending Activity (ML Flagged — review needed, "
                        "not confirmed fraud)**:\n" + "\n".join(lines)
                    )

            elif name == "get_expense_forecast":
                cur = str(data.get("currency", "INR"))
                suff = data.get("data_sufficiency", "insufficient_history")
                if suff == "insufficient_history":
                    sections.append(
                        "**30-Day Expense Forecast (ML — Insufficient History)**: "
                        f"{data.get('warning')}"
                    )
                else:
                    sections.append(
                        f"**30-Day Expense Forecast (ML Estimate — {suff})**: "
                        f"Median projected spend {_fmt_inr(data.get('predicted_total_p50'), cur)} "
                        "(uncertainty interval p10 "
                        f"{_fmt_inr(data.get('predicted_total_p10'), cur)} – "
                        f"p90 {_fmt_inr(data.get('predicted_total_p90'), cur)})."
                    )

            elif name == "search_financial_context":
                if data.get("goals_notice"):
                    sections.append(f"**Feature Availability**: {data['goals_notice']}")
                snippets = data.get("snippets", [])
                if snippets:
                    sections.append(
                        "**Relevant Context**:\n"
                        + "\n".join(f"- [{s['label']}]: {s['excerpt']}" for s in snippets[:2])
                    )

        if proposal is not None:
            sections.append(
                "**Pending Proposal (Confirmation Required)**: Prepared "
                f"`{proposal.get('proposal_type')}` for your explicit approval before "
                f"modifying any records — {proposal.get('rationale')}"
            )

        if not sections:
            return (
                "I checked your authorized ArthIQ ledger, but no matching records or sufficient "
                "history were available to answer that question reliably."
            )

        return "\n\n".join(sections)
