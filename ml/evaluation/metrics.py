"""Reproducible offline evaluation metrics for ArthIQ ML pipelines."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.metrics import accuracy_score, f1_score, log_loss
from sklearn.pipeline import Pipeline

from ml.datasets.synthetic_indian_ledger import SyntheticTransactionRecord
from ml.features.transaction_features import build_categorizer_text


@dataclass(frozen=True)
class CategorizerEvaluationReport:
    """Verified offline holdout metrics for transaction categorisation."""

    sample_count: int
    class_count: int
    accuracy: float
    macro_f1: float
    weighted_f1: float
    top2_accuracy: float
    holdout_log_loss: float
    mean_confidence: float

    def to_dict(self) -> dict[str, object]:
        return {
            "sample_count": self.sample_count,
            "class_count": self.class_count,
            "accuracy": round(self.accuracy, 4),
            "macro_f1": round(self.macro_f1, 4),
            "weighted_f1": round(self.weighted_f1, 4),
            "top2_accuracy": round(self.top2_accuracy, 4),
            "holdout_log_loss": round(self.holdout_log_loss, 4),
            "mean_confidence": round(self.mean_confidence, 4),
        }


def evaluate_categorizer_holdout(
    pipeline: Pipeline,
    holdout_records: list[SyntheticTransactionRecord],
) -> CategorizerEvaluationReport:
    """Evaluate trained categorizer strictly on unseen holdout records."""
    texts = [
        build_categorizer_text(
            description=r.description,
            merchant_name=r.merchant_name or None,
            transaction_type=r.transaction_type,
            amount=r.amount,
        )
        for r in holdout_records
    ]
    y_true = [r.category_slug for r in holdout_records]
    probs = np.asarray(pipeline.predict_proba(texts), dtype=float)
    classes: list[str] = [str(c) for c in pipeline.classes_]
    top_indices = np.argmax(probs, axis=1)
    y_pred = [classes[int(i)] for i in top_indices]

    # Compute genuine top-2 accuracy across class indices
    top2_hits = 0
    for row_idx, actual_label in enumerate(y_true):
        top2 = np.argsort(probs[row_idx])[::-1][:2]
        if actual_label in {classes[int(c)] for c in top2}:
            top2_hits += 1

    acc = float(accuracy_score(y_true, y_pred))
    macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_true, y_pred, average="weighted", zero_division=0))
    loss = float(log_loss(y_true, probs, labels=classes))
    mean_conf = float(np.mean(np.max(probs, axis=1)))

    return CategorizerEvaluationReport(
        sample_count=len(y_true),
        class_count=len(classes),
        accuracy=acc,
        macro_f1=macro_f1,
        weighted_f1=weighted_f1,
        top2_accuracy=top2_hits / max(len(y_true), 1),
        holdout_log_loss=loss,
        mean_confidence=mean_conf,
    )
