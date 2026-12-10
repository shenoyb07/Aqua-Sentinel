"""
AquaSentinel Reference Training Script: Isolation Forest Anomaly Detector

Fits an unsupervised Isolation Forest on normal operating telemetry and
evaluates score separation against synthetic hydraulic anomalies.
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.metrics import f1_score, precision_score, recall_score


def main() -> None:
    rng = np.random.default_rng(108)
    n_normal = 1200
    n_anomalous = 96

    normal = np.column_stack(
        [
            rng.normal(4.8, 0.22, n_normal),      # pressure_bar
            rng.normal(115.0, 14.0, n_normal),    # flow_m3h
            rng.normal(3.2, 1.1, n_normal),       # inlet_outlet_delta
            rng.normal(0.14, 0.05, n_normal),     # pressure_var
        ]
    )
    anomalies = np.column_stack(
        [
            rng.uniform(1.8, 3.3, n_anomalous),
            rng.uniform(155.0, 210.0, n_anomalous),
            rng.uniform(18.0, 42.0, n_anomalous),
            rng.uniform(0.65, 1.45, n_anomalous),
        ]
    )

    X = np.vstack([normal, anomalies])
    y_true = np.array([0] * n_normal + [1] * n_anomalous)

    model = IsolationForest(
        n_estimators=100,
        max_samples=128,
        contamination=0.075,
        random_state=42,
    )
    model.fit(normal)
    preds = (model.predict(X) == -1).astype(int)

    report = {
        "model": "IsolationForest",
        "n_estimators": 100,
        "precision_on_synthetic_labels": round(float(precision_score(y_true, preds)), 4),
        "recall_on_synthetic_labels": round(float(recall_score(y_true, preds)), 4),
        "f1_on_synthetic_labels": round(float(f1_score(y_true, preds)), 4),
        "limitations_note": (
            "Unsupervised anomaly detectors cannot verify true positives without operator "
            "or field audit feedback; scores above threshold flag statistical deviation."
        ),
    }

    out_dir = Path(__file__).resolve().parent.parent / "artifacts"
    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, out_dir / "isolation_forest_anomaly.joblib")
    (out_dir / "isolation_forest_metrics.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
