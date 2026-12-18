"""Synthetic dataset generators for reproducible ML training and evaluation."""

from ml.datasets.synthetic_indian_ledger import (
    SYNTHETIC_CATEGORY_SPECS,
    SyntheticTransactionRecord,
    generate_synthetic_ledger_dataset,
)

__all__ = [
    "SYNTHETIC_CATEGORY_SPECS",
    "SyntheticTransactionRecord",
    "generate_synthetic_ledger_dataset",
]
