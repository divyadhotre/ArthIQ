"""Thread-safe ML inference adapter with artifact registry loading & monitoring metrics."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from decimal import Decimal
from threading import Lock

from sklearn.pipeline import Pipeline

from ml.models.categorizer import (
    LOW_CONFIDENCE_THRESHOLD,
    CategoryPrediction,
    predict_transaction_category,
)
from ml.registry.store import (
    ACTIVE_CATEGORIZER_VERSION,
    ModelBundleManifest,
    load_categorizer_bundle,
)
from ml.training.train_categorizer import train_and_register_categorizer

logger = logging.getLogger("arthiq.ml")


@dataclass
class MLMonitoringSnapshot:
    """In-process telemetry hooks tracking inference throughput and abstention rates."""

    model_name: str
    active_version: str | None
    total_categorizations: int = 0
    unknown_categorizations: int = 0
    rule_memory_hits: int = 0
    last_latency_ms: float = 0.0
    total_latency_ms: float = 0.0

    def to_dict(self) -> dict[str, object]:
        avg_ms = (
            self.total_latency_ms / self.total_categorizations
            if self.total_categorizations > 0
            else 0.0
        )
        return {
            "model_name": self.model_name,
            "active_version": self.active_version,
            "total_categorizations": self.total_categorizations,
            "unknown_categorizations": self.unknown_categorizations,
            "rule_memory_hits": self.rule_memory_hits,
            "last_latency_ms": round(self.last_latency_ms, 3),
            "avg_latency_ms": round(avg_ms, 3),
        }


class ArthIQMLInferenceEngine:
    """Coordinates registered artifact loading, safe fallback, and telemetry recording."""

    def __init__(self, *, auto_bootstrap_if_missing: bool = True) -> None:
        self._lock = Lock()
        self._pipeline: Pipeline | None = None
        self._manifest: ModelBundleManifest | None = None
        self._auto_bootstrap = auto_bootstrap_if_missing
        self._monitoring = MLMonitoringSnapshot(
            model_name="transaction_categorizer",
            active_version=None,
        )

    def ensure_loaded(self) -> tuple[Pipeline | None, ModelBundleManifest | None]:
        with self._lock:
            if self._pipeline is not None and self._manifest is not None:
                return self._pipeline, self._manifest

            loaded = load_categorizer_bundle(version=ACTIVE_CATEGORIZER_VERSION)
            if loaded is not None:
                self._pipeline, self._manifest = loaded
                self._monitoring.active_version = self._manifest.version
                return self._pipeline, self._manifest

            if self._auto_bootstrap:
                logger.info(
                    "Bootstrapping registered categorizer artifact v%s",
                    ACTIVE_CATEGORIZER_VERSION,
                )
                pipe, manifest = train_and_register_categorizer(version=ACTIVE_CATEGORIZER_VERSION)
                self._pipeline = pipe
                self._manifest = manifest
                self._monitoring.active_version = manifest.version
                return self._pipeline, self._manifest

            return None, None

    def categorize(
        self,
        *,
        description: str,
        merchant_name: str | None = None,
        transaction_type: str = "expense",
        amount: Decimal = Decimal("0"),
        user_rules: list[tuple[str, str]] | None = None,
        user_merchant_category_map: dict[str, str] | None = None,
        confidence_threshold: float = LOW_CONFIDENCE_THRESHOLD,
    ) -> CategoryPrediction:
        start = time.perf_counter()
        pipeline, manifest = self.ensure_loaded()
        version_label = f"{manifest.model_name}:{manifest.version}" if manifest else "rule-baseline"
        pred = predict_transaction_category(
            description=description,
            merchant_name=merchant_name,
            transaction_type=transaction_type,
            amount=amount,
            pipeline=pipeline,
            model_version=version_label,
            user_rules=user_rules,
            user_merchant_category_map=user_merchant_category_map,
            confidence_threshold=confidence_threshold,
        )
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        with self._lock:
            self._monitoring.total_categorizations += 1
            if pred.is_unknown:
                self._monitoring.unknown_categorizations += 1
            if pred.source == "user_rule_memory":
                self._monitoring.rule_memory_hits += 1
            self._monitoring.last_latency_ms = elapsed_ms
            self._monitoring.total_latency_ms += elapsed_ms
        return pred

    def get_monitoring_snapshot(self) -> dict[str, object]:
        self.ensure_loaded()
        with self._lock:
            return self._monitoring.to_dict()

    def get_manifest(self) -> ModelBundleManifest | None:
        _, manifest = self.ensure_loaded()
        return manifest


_default_engine = ArthIQMLInferenceEngine(auto_bootstrap_if_missing=True)


def get_ml_inference_engine() -> ArthIQMLInferenceEngine:
    return _default_engine
