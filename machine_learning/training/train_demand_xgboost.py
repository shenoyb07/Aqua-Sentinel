"""
AquaSentinel Reference Training Script: XGBoost & Seasonal Time-Series Demand Forecaster

Trains an XGBoost regressor on lagged hourly demand features and compares
MAE, RMSE, and MAPE against an additive seasonal Holt-Winters baseline.
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from xgboost import XGBRegressor


def build_hourly_series(n_hours: int = 720, seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    idx = pd.date_range("2025-01-01", periods=n_hours, freq="h")
    hours = np.arange(n_hours)
    diurnal = 38.0 * np.sin((hours % 24 - 6) * np.pi / 12) + 18.0 * np.cos((hours % 24) * np.pi / 6)
    weekly = 12.0 * np.sin(hours * 2 * np.pi / 168)
    demand = 210.0 + diurnal + weekly + rng.normal(0.0, 5.5, n_hours)

    df = pd.DataFrame({"timestamp": idx, "demand_m3h": np.clip(demand, 60.0, None)})
    df["hour_of_day"] = df["timestamp"].dt.hour
    df["day_of_week"] = df["timestamp"].dt.dayofweek
    df["lag_1"] = df["demand_m3h"].shift(1)
    df["lag_24"] = df["demand_m3h"].shift(24)
    df["lag_168"] = df["demand_m3h"].shift(168)
    df["roll_mean_24"] = df["demand_m3h"].shift(1).rolling(24).mean()
    return df.dropna().reset_index(drop=True)


def mape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return float(np.mean(np.abs((y_true - y_pred) / np.maximum(y_true, 1e-6))) * 100.0)


def main() -> None:
    df = build_hourly_series()
    features = ["hour_of_day", "day_of_week", "lag_1", "lag_24", "lag_168", "roll_mean_24"]
    split = len(df) - 48
    train_df, test_df = df.iloc[:split], df.iloc[split:]

    xgb = XGBRegressor(
        n_estimators=140,
        max_depth=4,
        learning_rate=0.06,
        reg_lambda=1.5,
        random_state=42,
    )
    xgb.fit(train_df[features], train_df["demand_m3h"])
    xgb_pred = xgb.predict(test_df[features])

    hw = ExponentialSmoothing(
        train_df["demand_m3h"],
        seasonal_periods=24,
        trend="add",
        seasonal="add",
    ).fit(optimized=True)
    hw_pred = hw.forecast(len(test_df)).to_numpy()

    y_true = test_df["demand_m3h"].to_numpy()
    report = {
        "horizon_validation_hours": 48,
        "xgboost": {
            "mae": round(float(mean_absolute_error(y_true, xgb_pred)), 3),
            "rmse": round(float(root_mean_squared_error(y_true, xgb_pred)), 3),
            "mape_pct": round(mape(y_true, xgb_pred), 2),
        },
        "holt_winters_baseline": {
            "mae": round(float(mean_absolute_error(y_true, hw_pred)), 3),
            "rmse": round(float(root_mean_squared_error(y_true, hw_pred)), 3),
            "mape_pct": round(mape(y_true, hw_pred), 2),
        },
    }

    out_dir = Path(__file__).resolve().parent.parent / "artifacts"
    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(xgb, out_dir / "xgboost_demand_forecaster.joblib")
    (out_dir / "demand_forecast_metrics.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
