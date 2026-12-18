# ArthIQ — Machine Learning Architecture

**Version**: 1.2 (Implemented ML Intelligence Engine)
**Scope**: Transaction Categorization, Merchant Resolution, Anomaly Detection, Recurring Obligation Detection, Expense Forecasting, Budget-Overrun Risk, and Spending Behaviour Intelligence

---

## 0. Verified Runtime Compatibility Note (Python 3.14 Windows)

- Verified native imports in `backend/.venv` (Python `3.14.4`): `numpy==2.5.5`, `pandas==2.3.3`, `scipy==1.17.1`, `scikit-learn==1.8.0`, `joblib==1.6.0`.
- `scikit-learn==1.10.0` (`_cyutility.pyd`) and `scipy==1.18.1` (`levyst.pyd`) were rejected by host Windows Application Control (`ImportError: An Application Control policy has blocked this file`); `1.8.0` + `1.17.1` load cleanly and are pinned in `backend/requirements.txt`.
- Holdout metrics saved in `ml/registry/categorizer_v1.0.0/manifest.json` (`110` stratified holdout samples, `dataset_type="synthetic_indian_ledger_benchmark"`) represent **synthetic seeded evaluation** only — never presented as live production accuracy.

---

## 1. Guiding Principles

1. **Deterministic Core First**: ML augments understanding and prediction; it never alters posted ledger amounts or replaces deterministic accounting math.
2. **Explainability & Uncertainty**: Every ML output includes a `model_version`, confidence/probability or prediction interval (`p10`/`p50`/`p90`), and human-readable contributing factors.
3. **No Fabricated Metrics**: No model is deployed or claimed accurate without documented training datasets, preprocessing steps, reproducible evaluation scripts, and measured offline holdout results.
4. **No Binary Float Leakage**: Monetary aggregations prior to ML feature scaling use `Decimal` cleanly; predicted cash-flow bands are rounded/converted back to `Decimal` strings (`NUMERIC(19,4)` compatible) at the API boundary.

---

## 2. Planned Models & Phased Rollout

| Model | Target Phase | Problem Type | Candidate Algorithms | Inputs | Output Contract |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Transaction Categorizer | Phase 06 | Multi-class classification + user-rule hybrid | TF-IDF (merchant/narration n-grams) + Logistic Regression / LinearSVC calibrated probabilities; per-user correction memory | Cleaned narration, merchant token, amount bucket, hour/day, txn type | `category_id`, `confidence` (`0.00–1.00`), `top_alternatives`, `explanation` |
| Recurring Expense Detector | Phase 06 | Time-series cadence clustering & rule validation | Normalized merchant/narration grouping + inter-arrival interval variance (`7d`, `14d`, `30d`, `90d`, `365d`) + amount stability | Historical user outflows (`>= 2` cycles) | `cadence`, `expected_amount_range`, `next_expected_date`, `confidence` |
| Anomaly Detector | Phase 06 | Unsupervised / per-category statistical outlier + duplicate detection | Robust Z-score / IQR per category + IsolationForest fallback + short-window duplicate check | Transaction amount, category baseline, merchant frequency, time delta | `is_anomaly`, `severity`, `reason_codes` (e.g., `amount_spike_3.2x`, `near_duplicate_10m`) |
| Cash-Flow Forecaster | Phase 07 | Horizon regression + quantile uncertainty + recurring schedule overlay | Deterministic recurring obligations + residual discretionary spend Ridge/GradientBoosting quantile models (`p10`, `p50`, `p90`) | Verified daily cash flows, known recurring calendar, day-of-cycle | Daily/weekly projected balance & net flow (`p10`, `p50`, `p90`), `data_sufficiency_status` |

---

## 3. Pipeline & Registry Structure (`ml/`)

- `ml/datasets/`: Dataset manifests and synthetic/public benchmark generators (never commit real user statements).
- `ml/preprocessing/`: Text normalization for Indian UPI/NEFT/IMPS narrations (e.g., stripping `UPI/123456789/merchant@okaxis` noise while preserving merchant signal).
- `ml/features/`: Deterministic feature extractors shared between training and online inference to prevent train/serve skew.
- `ml/models/` & `ml/training/`: Reproducible training scripts pinned with random seeds.
- `ml/evaluation/`: Metrics suite (Macro-F1, Top-k accuracy, ECE calibration for classification; MAE/MAPE/pinball loss for forecasting).
- `ml/registry/`: Immutable versioned model bundles containing `manifest.json` (`model_name`, `version`, `trained_at`, `dataset_hash`, `feature_schema_version`, `metrics`).
- `ml/inference/`: FastAPI-compatible adapter with graceful fallback to deterministic heuristics if no trained artifact is present or user history is below minimum threshold.

---

## 4. Cold-Start & Feedback Loop

- **Cold Start (< 30 days history)**: Categorizer falls back to deterministic Indian merchant/UPI keyword rules (`Swiggy/Zomato -> Food`, `IRCTC/Uber -> Transport`, etc.) clearly tagged `source=rule_baseline`; forecaster displays deterministic recurring schedule + historical average warning rather than pretending high statistical confidence.
- **Feedback Loop**: Every user category correction writes a `category_feedback` row used both for immediate deterministic user-merchant override and scheduled model retraining.
