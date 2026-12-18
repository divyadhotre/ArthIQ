"""Merchant normalisation and resolution with strict collision safeguards."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from difflib import SequenceMatcher

from ml.preprocessing.text_normalizer import clean_narration, normalize_merchant_key

# Curated Indian merchants: (regex_pattern, canonical_display_name, canonical_key)
CANONICAL_INDIAN_MERCHANTS: tuple[tuple[str, str, str], ...] = (
    (r"\bSWIGGY\b|SWIGGY\*|SWGY", "Swiggy", "swiggy"),
    (r"\bINSTAMART\b", "Swiggy Instamart", "swiggy instamart"),
    (r"\bZOMATO\b|ZMT", "Zomato", "zomato"),
    (r"\bBLINKIT\b|BLKT|GROFERS", "Blinkit", "blinkit"),
    (r"\bZEPTO\b", "Zepto", "zepto"),
    (r"\bBIG\s*BASKET\b|BIGBASKET", "BigBasket", "bigbasket"),
    (r"\bDMART\b|AVENUE\s*SUPERMARTS", "DMart", "dmart"),
    (r"\bAMAZON\s*PRIME\b", "Amazon Prime", "amazon prime"),
    (r"\bAMAZON\b|AMZN", "Amazon", "amazon"),
    (r"\bFLIPKART\b", "Flipkart", "flipkart"),
    (r"\bMYNTRA\b", "Myntra", "myntra"),
    (r"\bUBER\b", "Uber", "uber"),
    (r"\bOLA\b|ANI\s*TECH", "Ola Cabs", "ola"),
    (r"\bIRCTC\b|INDIAN\s*RAILWAY", "IRCTC", "irctc"),
    (r"\bDMRC\b|DELHI\s*METRO", "Delhi Metro", "delhi metro"),
    (r"\bBMRCL\b|NAMMA\s*METRO|BANGALORE\s*METRO", "Namma Metro", "bangalore metro"),
    (r"\bNETFLIX\b|NFLX", "Netflix", "netflix"),
    (r"\bSPOTIFY\b", "Spotify", "spotify"),
    (r"\bAIRTEL\b", "Airtel", "airtel"),
    (r"\bJIO\b", "Jio", "jio"),
    (r"\bBESCOM\b", "BESCOM", "bescom"),
    (r"\bMSEDCL\b", "MSEDCL", "msedcl"),
    (r"\bAPOLLO\b", "Apollo Pharmacy", "apollo"),
    (r"\bPHARMEASY\b", "PharmEasy", "pharmeasy"),
    (r"\b1MG\b", "Tata 1mg", "tata 1mg"),
    (r"\bNYKAA\b", "Nykaa", "nykaa"),
    (r"\bCROMA\b", "Croma", "croma"),
)

# Pairs that look lexically close but are distinct brands — never merge across these!
_FORBIDDEN_MERGE_GROUPS: tuple[frozenset[str], ...] = (
    frozenset({"amazon", "amex"}),
    frozenset({"airtel", "airbnb"}),
    frozenset({"ola", "oya", "oyo", "oma"}),
    frozenset({"swiggy", "swiggy instamart"}),
    frozenset({"amazon", "amazon prime"}),
)


@dataclass(frozen=True)
class CandidateMerchant:
    """Known user or system merchant record for resolution matching."""

    merchant_id: uuid.UUID | None
    display_name: str
    normalized_name: str
    aliases: tuple[str, ...] = ()


@dataclass(frozen=True)
class MerchantResolutionResult:
    """Resolved merchant identity with confidence and provenance."""

    canonical_name: str | None
    normalized_key: str
    matched_merchant_id: uuid.UUID | None
    confidence: float
    match_source: str  # user_alias | canonical_dictionary | fuzzy_similarity | cleaned_tokens
    explanation: str


def _is_forbidden_merge(key_a: str, key_b: str) -> bool:
    toks_a = set(key_a.split())
    toks_b = set(key_b.split())
    for group in _FORBIDDEN_MERGE_GROUPS:
        in_a = any(item in key_a or item in toks_a for item in group)
        in_b = any(item in key_b or item in toks_b for item in group)
        if in_a and in_b and key_a != key_b:
            return True
    return False


def _token_safe_similarity(query_key: str, candidate_key: str) -> float:
    """Conservative lexical similarity requiring minimum length & non-colliding leading tokens."""
    if not query_key or not candidate_key:
        return 0.0
    if query_key == candidate_key:
        return 1.0
    if _is_forbidden_merge(query_key, candidate_key):
        return 0.0

    # Prevent merging very short 2-3 char tokens like "ola" and "oyo" via fuzzy edit distance
    q_first = query_key.split()[0]
    c_first = candidate_key.split()[0]
    if min(len(q_first), len(c_first)) <= 3 and q_first != c_first:
        return 0.0

    seq_ratio = SequenceMatcher(None, query_key, candidate_key).ratio()
    q_toks = set(query_key.split())
    c_toks = set(candidate_key.split())
    union = q_toks | c_toks
    jaccard = len(q_toks & c_toks) / len(union) if union else 0.0
    return 0.65 * seq_ratio + 0.35 * jaccard


def resolve_merchant(
    raw_text: str,
    *,
    candidates: list[CandidateMerchant] | None = None,
    min_similarity: float = 0.80,
) -> MerchantResolutionResult:
    """Resolve raw bank/UPI narration or merchant hint into a canonical merchant safely."""
    raw = (raw_text or "").strip()
    cleaned_key = normalize_merchant_key(raw)
    cleaned_full = clean_narration(raw)

    # 1. Exact/alias match against user's existing Merchants first
    if candidates:
        lowered_raw = raw.lower()
        for cand in candidates:
            if cand.normalized_name and cand.normalized_name == cleaned_key:
                return MerchantResolutionResult(
                    canonical_name=cand.display_name,
                    normalized_key=cand.normalized_name,
                    matched_merchant_id=cand.merchant_id,
                    confidence=0.98,
                    match_source="user_alias",
                    explanation=(
                        f"Exact normalized match with existing merchant '{cand.display_name}'."
                    ),
                )
            for alias in cand.aliases:
                alias_clean = alias.strip().lower()
                if alias_clean and (alias_clean in lowered_raw or alias_clean == cleaned_key):
                    return MerchantResolutionResult(
                        canonical_name=cand.display_name,
                        normalized_key=cand.normalized_name,
                        matched_merchant_id=cand.merchant_id,
                        confidence=0.96,
                        match_source="user_alias",
                        explanation=(f"Matched saved alias '{alias}' -> '{cand.display_name}'."),
                    )

    # 2. Curated Indian canonical dictionary (check longest / specific patterns first via ordering)
    combined = f"{raw} {cleaned_full}"
    for pattern, display_name, canon_key in CANONICAL_INDIAN_MERCHANTS:
        if re.search(pattern, combined, re.IGNORECASE):
            matched_id = None
            if candidates:
                for cand in candidates:
                    if cand.normalized_name == canon_key:
                        matched_id = cand.merchant_id
                        display_name = cand.display_name
                        break
            return MerchantResolutionResult(
                canonical_name=display_name,
                normalized_key=canon_key,
                matched_merchant_id=matched_id,
                confidence=0.93,
                match_source="canonical_dictionary",
                explanation=f"Resolved Indian merchant pattern to '{display_name}'.",
            )

    # 3. Conservative similarity matching across known user merchants
    if candidates and cleaned_key:
        best_cand: CandidateMerchant | None = None
        best_score = 0.0
        for cand in candidates:
            score = _token_safe_similarity(cleaned_key, cand.normalized_name)
            if score > best_score:
                best_score = score
                best_cand = cand
        if best_cand is not None and best_score >= min_similarity:
            return MerchantResolutionResult(
                canonical_name=best_cand.display_name,
                normalized_key=best_cand.normalized_name,
                matched_merchant_id=best_cand.merchant_id,
                confidence=round(best_score, 4),
                match_source="fuzzy_similarity",
                explanation=(
                    f"Matched normalized key '{cleaned_key}' to existing merchant "
                    f"'{best_cand.display_name}' (similarity {best_score:.2f})."
                ),
            )

    # 4. Cleaned fallback token title (when text is cleanable)
    if cleaned_key:
        title = " ".join(tok.capitalize() for tok in cleaned_key.split()[:3])
        return MerchantResolutionResult(
            canonical_name=title,
            normalized_key=cleaned_key,
            matched_merchant_id=None,
            confidence=0.58,
            match_source="cleaned_tokens",
            explanation=(f"Derived provisional merchant label '{title}' from cleaned tokens."),
        )

    return MerchantResolutionResult(
        canonical_name=None,
        normalized_key="",
        matched_merchant_id=None,
        confidence=0.0,
        match_source="unresolved",
        explanation="No reliable merchant token found after removing banking/UPI noise.",
    )
