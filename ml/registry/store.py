"""Versioned ML model registry storage, checksum verification, and artifact loading."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
from sklearn.pipeline import Pipeline

from ml.features.transaction_features import FEATURE_SCHEMA_VERSION

DEFAULT_REGISTRY_ROOT = Path(__file__).resolve().parent
ACTIVE_CATEGORIZER_NAME = "transaction_categorizer"
ACTIVE_CATEGORIZER_VERSION = "1.0.0"


@dataclass(frozen=True)
class ModelBundleManifest:
    """Immutable provenance metadata for a registered ML artifact."""

    model_name: str
    version: str
    trained_at: str
    dataset_manifest_hash: str
    feature_schema_version: str
    artifact_sha256: str
    artifact_relative_path: str
    metrics: dict[str, object]

    def to_dict(self) -> dict[str, object]:
        return {
            "model_name": self.model_name,
            "version": self.version,
            "trained_at": self.trained_at,
            "dataset_manifest_hash": self.dataset_manifest_hash,
            "feature_schema_version": self.feature_schema_version,
            "artifact_sha256": self.artifact_sha256,
            "artifact_relative_path": self.artifact_relative_path,
            "metrics": self.metrics,
        }


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(65536):
            digest.update(chunk)
    return digest.hexdigest()


def get_manifest_path(
    version: str = ACTIVE_CATEGORIZER_VERSION,
    registry_root: Path = DEFAULT_REGISTRY_ROOT,
) -> Path:
    return registry_root / f"categorizer_v{version}" / "manifest.json"


def get_artifact_path(
    version: str = ACTIVE_CATEGORIZER_VERSION,
    registry_root: Path = DEFAULT_REGISTRY_ROOT,
) -> Path:
    return registry_root / "artifacts" / f"transaction_categorizer_v{version}.joblib"


def save_categorizer_bundle(
    pipeline: Pipeline,
    *,
    dataset_manifest_hash: str,
    metrics: dict[str, object],
    version: str = ACTIVE_CATEGORIZER_VERSION,
    registry_root: Path = DEFAULT_REGISTRY_ROOT,
) -> ModelBundleManifest:
    """Persist joblib artifact (under gitignored artifacts/) and versioned manifest JSON."""
    artifact_path = get_artifact_path(version=version, registry_root=registry_root)
    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, artifact_path, compress=3)
    artifact_sha256 = _sha256_file(artifact_path)

    rel_artifact = artifact_path.relative_to(registry_root).as_posix()
    manifest = ModelBundleManifest(
        model_name=ACTIVE_CATEGORIZER_NAME,
        version=version,
        trained_at=datetime.now(UTC).isoformat(),
        dataset_manifest_hash=dataset_manifest_hash,
        feature_schema_version=FEATURE_SCHEMA_VERSION,
        artifact_sha256=artifact_sha256,
        artifact_relative_path=rel_artifact,
        metrics=metrics,
    )

    manifest_path = get_manifest_path(version=version, registry_root=registry_root)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest.to_dict(), indent=2), encoding="utf-8")
    return manifest


def load_categorizer_bundle(
    version: str = ACTIVE_CATEGORIZER_VERSION,
    registry_root: Path = DEFAULT_REGISTRY_ROOT,
) -> tuple[Pipeline, ModelBundleManifest] | None:
    """Load and verify checksum of persisted categorizer artifact if present."""
    manifest_path = get_manifest_path(version=version, registry_root=registry_root)
    if not manifest_path.is_file():
        return None

    raw: dict[str, Any] = json.loads(manifest_path.read_text(encoding="utf-8"))
    artifact_path = registry_root / str(raw["artifact_relative_path"])
    if not artifact_path.is_file():
        return None

    actual_sha = _sha256_file(artifact_path)
    expected_sha = str(raw["artifact_sha256"])
    if actual_sha != expected_sha:
        raise ValueError(
            f"Checksum mismatch for ML artifact {artifact_path.name}: "
            f"expected {expected_sha}, got {actual_sha}"
        )

    pipeline: Pipeline = joblib.load(artifact_path)
    manifest = ModelBundleManifest(
        model_name=str(raw["model_name"]),
        version=str(raw["version"]),
        trained_at=str(raw["trained_at"]),
        dataset_manifest_hash=str(raw["dataset_manifest_hash"]),
        feature_schema_version=str(raw["feature_schema_version"]),
        artifact_sha256=expected_sha,
        artifact_relative_path=str(raw["artifact_relative_path"]),
        metrics=dict(raw["metrics"]),
    )
    return pipeline, manifest
