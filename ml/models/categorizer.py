"""Transaction categorisation pipeline with Scikit-learn TF-IDF + LogisticRegression."""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion, Pipeline

from ml.features.transaction_features import build_categorizer_text
from ml.preprocessing.text_normalizer import clean_narration

LOW_CONFIDENCE_THRESHOLD = 0.42

# Deterministic cold-start keyword priors (used only if artifact unavailable or for rule fallback)
COLD_START_KEYWORD_RULES: tuple[tuple[str, str, float], ...] = (
    (r"\b(SALARY|PAYROLL|STIPEND)\b", "salary-income", 0.90),
    (r"\b(ALLOWANCE|POCKET\s*MONEY|PARENTS)\b", "allowance-family", 0.86),
    (r"\b(FREELANCE|CONSULTING|RAZORPAYX)\b", "freelance-other-income", 0.82),
    (r"\b(RENT|HOSTEL|BESCOM|AIRTEL|JIO|BROADBAND|MSEDCL)\b", "rent-utilities", 0.85),
    (
        r"\b(BLINKIT|ZEPTO|BIGBASKET|DMART|INSTAMART|KIRANA|MESS)\b",
        "groceries-mess",
        0.86,
    ),
    (
        r"\b(SWIGGY|ZOMATO|CAFE|CANTEEN|STARBUCKS|HALDIRAM|CHAI)\b",
        "dining-delivery",
        0.86,
    ),
    (r"\b(UBER|OLA|METRO|DMRC|BMRCL|IRCTC|PETROL|FASTAG|HPCL)\b", "transit-fuel", 0.87),
    (r"\b(TUITION|SEMESTER|COURSERA|UDEMY|EXAM|LOAN\s*EMI)\b", "education-fees", 0.84),
    (
        r"\b(APOLLO|PHARMEASY|1MG|MEDPLUS|HOSPITAL|MEDICAL)\b",
        "healthcare-medical",
        0.87,
    ),
    (
        r"\b(NETFLIX|SPOTIFY|ICLOUD|GOOGLE\s*ONE|YOUTUBE\s*PREMIUM|PRIME)\b",
        "subscriptions-digital",
        0.88,
    ),
    (r"\b(AMAZON|FLIPKART|MYNTRA|CROMA|DECATHLON|NYKAA)\b", "shopping-personal", 0.82),
)


@dataclass(frozen=True)
class CategoryAlternative:
    """Ranked candidate category probability."""

    category_slug: str
    confidence: float


@dataclass(frozen=True)
class CategoryPrediction:
    """Result of hybrid user-memory + ML categorization inference."""

    predicted_category_slug: str | None
    confidence: float
    is_unknown: bool
    source: str  # "user_rule_memory" | "ml_classifier" | "rule_baseline" | "system_transfer"
    normalized_text: str
    top_alternatives: list[CategoryAlternative]
    explanation: str
    model_version: str


def build_sklearn_categorizer_pipeline() -> Pipeline:
    """Construct reproducible word + char_wb TF-IDF + LogisticRegression classifier."""
    features = FeatureUnion(
        transformer_list=[
            (
                "word_tfidf",
                TfidfVectorizer(
                    ngram_range=(1, 2),
                    min_df=1,
                    max_features=3500,
                    sublinear_tf=True,
                ),
            ),
            (
                "char_tfidf",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(3, 5),
                    min_df=2,
                    max_features=4500,
                    sublinear_tf=True,
                ),
            ),
        ]
    )
    clf = LogisticRegression(
        C=2.5,
        max_iter=600,
        random_state=42,
    )
    return Pipeline(steps=[("features", features), ("classifier", clf)])


def _match_cold_start_rules(text: str) -> tuple[str, float] | None:
    for pattern, slug, conf in COLD_START_KEYWORD_RULES:
        if re.search(pattern, text, re.IGNORECASE):
            return slug, conf
    return None


def predict_transaction_category(
    *,
    description: str,
    merchant_name: str | None = None,
    transaction_type: str = "expense",
    amount: Decimal = Decimal("0"),
    pipeline: Pipeline | None = None,
    model_version: str = "categorizer-baseline-1.0.0",
    user_rules: list[tuple[str, str]] | None = None,
    user_merchant_category_map: dict[str, str] | None = None,
    confidence_threshold: float = LOW_CONFIDENCE_THRESHOLD,
) -> CategoryPrediction:
    """Predict transaction category cleanly with user memory priority and unknown handling."""
    cleaned = clean_narration(f"{description} {merchant_name or ''}".strip())

    # 1. Explicit internal transfers always map to internal-transfer
    if transaction_type.strip().lower() == "transfer":
        return CategoryPrediction(
            predicted_category_slug="internal-transfer",
            confidence=1.0,
            is_unknown=False,
            source="system_transfer",
            normalized_text=cleaned,
            top_alternatives=[CategoryAlternative("internal-transfer", 1.0)],
            explanation=(
                "Internal transfer transactions route directly to "
                "the internal-transfer category."
            ),
            model_version=model_version,
        )

    # 2. User-specific correction rules / learned feedback overrides
    combined_raw = f"{description} {merchant_name or ''}".lower()
    if user_merchant_category_map and merchant_name:
        norm_m = clean_narration(merchant_name)
        if norm_m and norm_m in user_merchant_category_map:
            slug = user_merchant_category_map[norm_m]
            return CategoryPrediction(
                predicted_category_slug=slug,
                confidence=0.96,
                is_unknown=False,
                source="user_rule_memory",
                normalized_text=cleaned,
                top_alternatives=[CategoryAlternative(slug, 0.96)],
                explanation=f"Matched your previous category correction for merchant '{norm_m}'.",
                model_version=model_version,
            )

    if user_rules:
        for pattern, slug in user_rules:
            pat_clean = pattern.strip().lower()
            if pat_clean and (pat_clean in combined_raw or (cleaned and pat_clean in cleaned)):
                return CategoryPrediction(
                    predicted_category_slug=slug,
                    confidence=0.95,
                    is_unknown=False,
                    source="user_rule_memory",
                    normalized_text=cleaned,
                    top_alternatives=[CategoryAlternative(slug, 0.95)],
                    explanation=f"Matched user category rule pattern '{pattern}'.",
                    model_version=model_version,
                )

    # 3. Empty/uninformative text check -> abstain cleanly as unknown
    if len(cleaned.replace(" ", "")) < 3:
        return CategoryPrediction(
            predicted_category_slug=None,
            confidence=0.0,
            is_unknown=True,
            source="ml_classifier" if pipeline is not None else "rule_baseline",
            normalized_text=cleaned,
            top_alternatives=[],
            explanation=(
                "Description contains insufficient recognizable tokens to "
                "predict a reliable category."
            ),
            model_version=model_version,
        )

    feature_text = build_categorizer_text(
        description=description,
        merchant_name=merchant_name,
        transaction_type=transaction_type,
        amount=amount,
    )

    # 4. Trained Scikit-learn pipeline inference
    if pipeline is not None and feature_text:
        probs = np.asarray(pipeline.predict_proba([feature_text])[0], dtype=float)
        classes: Any = pipeline.classes_
        order = np.argsort(probs)[::-1]
        top_alts = [
            CategoryAlternative(
                category_slug=str(classes[idx]),
                confidence=round(float(probs[idx]), 4),
            )
            for idx in order[:3]
        ]
        best = top_alts[0]
        if best.confidence < confidence_threshold:
            return CategoryPrediction(
                predicted_category_slug=None,
                confidence=best.confidence,
                is_unknown=True,
                source="ml_classifier",
                normalized_text=cleaned,
                top_alternatives=top_alts,
                explanation=(
                    f"Low model confidence ({best.confidence:.2f} < {confidence_threshold:.2f}); "
                    "marked unknown for manual review."
                ),
                model_version=model_version,
            )
        return CategoryPrediction(
            predicted_category_slug=best.category_slug,
            confidence=best.confidence,
            is_unknown=False,
            source="ml_classifier",
            normalized_text=cleaned,
            top_alternatives=top_alts,
            explanation=(
                f"Predicted '{best.category_slug}' with {best.confidence * 100:.1f}% calibrated "
                f"confidence from normalized tokens '{cleaned}'."
            ),
            model_version=model_version,
        )

    # 5. Deterministic rule fallback if ML artifact is absent
    rule_hit = _match_cold_start_rules(f"{description} {merchant_name or ''} {cleaned}")
    if rule_hit is not None:
        slug, conf = rule_hit
        return CategoryPrediction(
            predicted_category_slug=slug,
            confidence=conf,
            is_unknown=False,
            source="rule_baseline",
            normalized_text=cleaned,
            top_alternatives=[CategoryAlternative(slug, conf)],
            explanation=(
                "Matched deterministic Indian merchant keyword baseline "
                "(no model artifact loaded)."
            ),
            model_version="rule-baseline",
        )

    return CategoryPrediction(
        predicted_category_slug=None,
        confidence=0.0,
        is_unknown=True,
        source="rule_baseline",
        normalized_text=cleaned,
        top_alternatives=[],
        explanation="No confident rule or model match; marked unknown for manual categorization.",
        model_version="rule-baseline",
    )
