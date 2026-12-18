"""Reproducible training pipeline for ArthIQ transaction categorizer."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from ml.datasets.synthetic_indian_ledger import generate_synthetic_ledger_dataset
from ml.evaluation.metrics import evaluate_categorizer_holdout
from ml.features.transaction_features import build_categorizer_text
from ml.models.categorizer import build_sklearn_categorizer_pipeline
from ml.registry.store import (
    ACTIVE_CATEGORIZER_VERSION,
    DEFAULT_REGISTRY_ROOT,
    ModelBundleManifest,
    save_categorizer_bundle,
)


def train_and_register_categorizer(
    *,
    samples_per_category: int = 50,
    seed: int = 20261218,
    version: str = ACTIVE_CATEGORIZER_VERSION,
    registry_root: Path = DEFAULT_REGISTRY_ROOT,
) -> tuple[Pipeline, ModelBundleManifest]:
    """Train, run stratified holdout evaluation cleanly, then save final versioned bundle."""
    records, dataset_hash = generate_synthetic_ledger_dataset(
        samples_per_category=samples_per_category, seed=seed
    )
    labels = [r.category_slug for r in records]
    train_records, holdout_records = train_test_split(
        records,
        test_size=0.20,
        random_state=seed,
        stratify=labels,
    )

    # 1. Fit strictly on training partition and evaluate honestly on holdout partition
    eval_pipe = build_sklearn_categorizer_pipeline()
    train_texts = [
        build_categorizer_text(
            description=r.description,
            merchant_name=r.merchant_name or None,
            transaction_type=r.transaction_type,
            amount=r.amount,
        )
        for r in train_records
    ]
    eval_pipe.fit(train_texts, [r.category_slug for r in train_records])
    eval_report = evaluate_categorizer_holdout(eval_pipe, holdout_records)

    # 2. Fit deployable pipeline on all synthetic labeled examples using same hyperparameters
    prod_pipe = build_sklearn_categorizer_pipeline()
    all_texts = [
        build_categorizer_text(
            description=r.description,
            merchant_name=r.merchant_name or None,
            transaction_type=r.transaction_type,
            amount=r.amount,
        )
        for r in records
    ]
    prod_pipe.fit(all_texts, labels)

    metrics_payload: dict[str, object] = {
        **eval_report.to_dict(),
        "train_samples": len(train_records),
        "holdout_samples": len(holdout_records),
        "seed": seed,
        "dataset_type": "synthetic_indian_ledger_benchmark",
    }
    manifest = save_categorizer_bundle(
        prod_pipe,
        dataset_manifest_hash=dataset_hash,
        metrics=metrics_payload,
        version=version,
        registry_root=registry_root,
    )
    return prod_pipe, manifest


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Train and evaluate ArthIQ transaction categorizer"
    )
    parser.add_argument("--samples-per-category", type=int, default=50)
    parser.add_argument("--seed", type=int, default=20261218)
    args = parser.parse_args()

    _pipe, manifest = train_and_register_categorizer(
        samples_per_category=args.samples_per_category,
        seed=args.seed,
    )
    print(json.dumps(manifest.to_dict(), indent=2))


if __name__ == "__main__":
    main()
