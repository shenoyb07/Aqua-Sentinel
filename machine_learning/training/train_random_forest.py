"""
AquaSentinel Reference Training Script: Random Forest Leakage Classifier

Trains a Random Forest classifier on chronologically split synthetic water
distribution telemetry and reports Precision, Recall, F1, ROC-AUC, PR-AUC,
and Confusion Matrix metrics.
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)


def generate_synthetic_leakage_dataset(n_hours: int = 720, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows = []
    for hour in range(n_hours):
        diurnal = 0.72 + 0.35 * np.sin((hour % 24 - 6) * np.pi / 12) ** 2
        for pipe_idx in range(12):
            age_years = 8 + pipe_idx * 4
            nominal_pressure = 4.6 + (pipe_idx % 3) * 0.35
            nominal_flow = 90.0 + pipe_idx * 12.0
            is_leak = int((pipe_idx in (2, 5, 9) and 320 <= hour <= 680) or (rng.random() < 0.04))

            if is_leak:
                pressure = nominal_pressure * rng.uniform(0.58, 0.80)
                inlet = nominal_flow * diurnal * rng.uniform(1.12, 1.28)
                outlet = nominal_flow * diurnal * rng.uniform(0.80, 0.94)
                p_var = rng.uniform(0.45, 1.25)
                f_var = rng.uniform(14.0, 28.0)
            else:
                pressure = nominal_pressure * rng.uniform(0.94, 1.05)
                inlet = nominal_flow * diurnal * rng.uniform(0.97, 1.04)
                outlet = inlet * rng.uniform(0.95, 0.99)
                p_var = rng.uniform(0.05, 0.25)
                f_var = rng.uniform(1.5, 6.5)

            consumption = outlet * rng.uniform(0.94, 0.99)
            rows.append(
                {
                    "hour": hour,
                    "pressure_ratio": pressure / nominal_pressure,
                    "inlet_outlet_loss_ratio": max(0.0, (inlet - outlet) / max(inlet, 1.0)),
                    "unmetered_ratio": max(0.0, (inlet - consumption) / max(inlet, 1.0)),
                    "pressure_variation": p_var,
                    "flow_variation": f_var,
                    "pipe_age_years": age_years,
                    "leak_label": is_leak,
                }
            )
    return pd.DataFrame(rows)


def main() -> None:
    df = generate_synthetic_leakage_dataset()
    feature_cols = [
        "pressure_ratio",
        "inlet_outlet_loss_ratio",
        "unmetered_ratio",
        "pressure_variation",
        "flow_variation",
        "pipe_age_years",
    ]
    split_idx = int(len(df) * 0.75)
    train_df, test_df = df.iloc[:split_idx], df.iloc[split_idx:]

    clf = RandomForestClassifier(
        n_estimators=120,
        max_depth=8,
        min_samples_leaf=4,
        class_weight="balanced",
        random_state=42,
    )
    clf.fit(train_df[feature_cols], train_df["leak_label"])

    probs = clf.predict_proba(test_df[feature_cols])[:, 1]
    preds = (probs >= 0.5).astype(int)
    y_true = test_df["leak_label"].to_numpy()
    tn, fp, fn, tp = confusion_matrix(y_true, preds).ravel()

    report = {
        "model": "RandomForestClassifier",
        "split": "Chronological 75/25",
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, probs)), 4),
        "pr_auc": round(float(average_precision_score(y_true, probs)), 4),
        "confusion_matrix": {"tp": int(tp), "fp": int(fp), "tn": int(tn), "fn": int(fn)},
        "feature_importances": dict(zip(feature_cols, np.round(clf.feature_importances_, 4).tolist())),
    }

    out_dir = Path(__file__).resolve().parent.parent / "artifacts"
    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, out_dir / "random_forest_leakage.joblib")
    (out_dir / "random_forest_metrics.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
