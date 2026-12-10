import type { DemandForecastSummary, ForecastPoint, Zone } from '../types/domain.ts';
import type { ZoneHourlyDemandRow } from './syntheticDataset.ts';

interface RegressionTreeNode {
  leaf: boolean;
  value?: number;
  featureIndex?: number;
  threshold?: number;
  left?: RegressionTreeNode;
  right?: RegressionTreeNode;
}

function buildRegTree(
  X: number[][],
  residuals: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  regLambda: number,
): RegressionTreeNode {
  const n = indices.length;
  const sumR = indices.reduce((s, i) => s + residuals[i], 0);
  // XGBoost L2 regularized leaf weight: sum(g) / (n + lambda)
  const leafWeight = sumR / (n + regLambda);

  if (depth >= maxDepth || n < 12) {
    return { leaf: true, value: leafWeight };
  }

  const parentScore = (sumR * sumR) / (n + regLambda);
  const numFeatures = X[0].length;
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;

  for (let f = 0; f < numFeatures; f++) {
    const vals = indices.map((i) => X[i][f]).sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(vals.length / 8));
    for (let s = step; s < vals.length - step; s += step) {
      const thresh = (vals[s - 1] + vals[s]) * 0.5;
      let leftSum = 0;
      let leftCount = 0;
      for (let i = 0; i < n; i++) {
        const idx = indices[i];
        if (X[idx][f] <= thresh) {
          leftSum += residuals[idx];
          leftCount++;
        }
      }
      const rightCount = n - leftCount;
      if (leftCount < 5 || rightCount < 5) continue;
      const rightSum = sumR - leftSum;
      const gain =
        (leftSum * leftSum) / (leftCount + regLambda) +
        (rightSum * rightSum) / (rightCount + regLambda) -
        parentScore;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = thresh;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-4) {
    return { leaf: true, value: leafWeight };
  }

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const idx = indices[i];
    if (X[idx][bestFeature] <= bestThreshold) leftIdx.push(idx);
    else rightIdx.push(idx);
  }

  return {
    leaf: false,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildRegTree(X, residuals, leftIdx, depth + 1, maxDepth, regLambda),
    right: buildRegTree(X, residuals, rightIdx, depth + 1, maxDepth, regLambda),
  };
}

function predictRegTree(node: RegressionTreeNode, x: number[]): number {
  let curr = node;
  while (!curr.leaf) {
    curr = x[curr.featureIndex!] <= curr.threshold! ? curr.left! : curr.right!;
  }
  return curr.value ?? 0;
}

function computeRegressionMetrics(actuals: number[], preds: number[]) {
  const n = Math.max(1, actuals.length);
  let absErr = 0;
  let sqErr = 0;
  let pctErr = 0;
  for (let i = 0; i < actuals.length; i++) {
    const diff = actuals[i] - preds[i];
    absErr += Math.abs(diff);
    sqErr += diff * diff;
    pctErr += Math.abs(diff) / Math.max(1, Math.abs(actuals[i]));
  }
  return {
    mae: Number((absErr / n).toFixed(2)),
    rmse: Number(Math.sqrt(sqErr / n).toFixed(2)),
    mapePct: Number(((pctErr / n) * 100).toFixed(2)),
  };
}

function buildLagFeatures(series: ZoneHourlyDemandRow[], idx: number): number[] {
  const row = series[idx];
  const lag1 = series[Math.max(0, idx - 1)].demandM3h;
  const lag24 = series[Math.max(0, idx - 24)].demandM3h;
  const lag48 = series[Math.max(0, idx - 48)].demandM3h;
  let roll6 = 0;
  for (let k = 1; k <= 6; k++) {
    roll6 += series[Math.max(0, idx - k)].demandM3h;
  }
  roll6 /= 6;
  const rad = (row.hourOfDay / 24) * Math.PI * 2;
  return [
    Math.sin(rad),
    Math.cos(rad),
    row.isWeekend,
    row.tempC,
    lag1,
    lag24,
    lag48,
    roll6,
  ];
}

interface TrainedZoneForecaster {
  zone: Zone;
  basePrediction: number;
  learningRate: number;
  trees: RegressionTreeNode[];
  hwLevel: number;
  hwTrend: number;
  hwSeasonals: number[];
  xgboostMetrics: { modelName: string; mae: number; rmse: number; mapePct: number };
  baselineMetrics: { modelName: string; mae: number; rmse: number; mapePct: number };
  historicalValidation: ForecastPoint[];
  lastSeries: ZoneHourlyDemandRow[];
  residualStd: number;
}

export class DemandForecastingEngine {
  private zoneModels = new Map<string, TrainedZoneForecaster>();
  private datasetLabel: string;

  constructor(
    zones: Zone[],
    zoneDemandSeries: Record<string, ZoneHourlyDemandRow[]>,
    datasetLabel: string,
  ) {
    this.datasetLabel = datasetLabel;
    for (const zone of zones) {
      const series = zoneDemandSeries[zone.id] ?? [];
      if (series.length >= 72) {
        this.zoneModels.set(zone.id, this.trainZoneModel(zone, series));
      }
    }
  }

  private trainZoneModel(zone: Zone, series: ZoneHourlyDemandRow[]): TrainedZoneForecaster {
    // Chronological split: start at index 48 for valid 48h lag features; first 75% train, final 25% held-out test
    const startIdx = 48;
    const totalUsable = series.length - startIdx;
    const splitOffset = Math.floor(totalUsable * 0.75);
    const splitIdx = startIdx + splitOffset;

    const XTrain: number[][] = [];
    const yTrain: number[] = [];
    for (let i = startIdx; i < splitIdx; i++) {
      XTrain.push(buildLagFeatures(series, i));
      yTrain.push(series[i].demandM3h);
    }

    // 1. Train XGBoost-style L2 Regularized Gradient Boosted Trees
    const basePrediction = yTrain.reduce((a, b) => a + b, 0) / yTrain.length;
    const learningRate = 0.14;
    const nEstimators = 32;
    const regLambda = 1.5;
    const predsTrain = new Array(yTrain.length).fill(basePrediction);
    const allIndices = Array.from({ length: yTrain.length }, (_, i) => i);
    const trees: RegressionTreeNode[] = [];

    for (let m = 0; m < nEstimators; m++) {
      const residuals = yTrain.map((y, i) => y - predsTrain[i]);
      const tree = buildRegTree(XTrain, residuals, allIndices, 0, 3, regLambda);
      trees.push(tree);
      for (let i = 0; i < yTrain.length; i++) {
        predsTrain[i] += learningRate * predictRegTree(tree, XTrain[i]);
      }
    }

    // 2. Train Holt-Winters Additive Seasonal Time-Series Baseline (period = 24h)
    const period = 24;
    const alpha = 0.25;
    const beta = 0.04;
    const gamma = 0.25;
    let level = series.slice(0, period).reduce((s, r) => s + r.demandM3h, 0) / period;
    let trend = 0;
    const seasonals = new Array(period).fill(0);
    for (let h = 0; h < period; h++) {
      seasonals[h] = series[h].demandM3h - level;
    }

    for (let i = period; i < splitIdx; i++) {
      const obs = series[i].demandM3h;
      const sIdx = i % period;
      const prevLevel = level;
      level = alpha * (obs - seasonals[sIdx]) + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
      seasonals[sIdx] = gamma * (obs - level) + (1 - gamma) * seasonals[sIdx];
    }

    // Evaluate both models on chronologically held-out test set
    const actualTest: number[] = [];
    const xgbTestPreds: number[] = [];
    const hwTestPreds: number[] = [];
    const validationPoints: ForecastPoint[] = [];

    let evalLevel = level;
    let evalTrend = trend;
    const evalSeasonals = [...seasonals];

    for (let i = splitIdx; i < series.length; i++) {
      const x = buildLagFeatures(series, i);
      let xgbPred = basePrediction;
      for (const tree of trees) {
        xgbPred += learningRate * predictRegTree(tree, x);
      }
      xgbPred = Math.max(20, xgbPred);

      const sIdx = i % period;
      const hwPred = Math.max(20, evalLevel + evalTrend + evalSeasonals[sIdx]);

      // One-step-ahead update for held-out evaluation
      const obs = series[i].demandM3h;
      const prevL = evalLevel;
      evalLevel = alpha * (obs - evalSeasonals[sIdx]) + (1 - alpha) * (evalLevel + evalTrend);
      evalTrend = beta * (evalLevel - prevL) + (1 - beta) * evalTrend;
      evalSeasonals[sIdx] = gamma * (obs - evalLevel) + (1 - gamma) * evalSeasonals[sIdx];

      actualTest.push(obs);
      xgbTestPreds.push(Number(xgbPred.toFixed(2)));
      hwTestPreds.push(Number(hwPred.toFixed(2)));

      // Keep last 48 hours of held-out validation for actual-vs-predicted graph
      if (i >= series.length - 48) {
        const dt = new Date(series[i].timestamp);
        validationPoints.push({
          timestamp: series[i].timestamp,
          label: `${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${String(dt.getUTCDate()).padStart(2, '0')} ${String(dt.getUTCHours()).padStart(2, '0')}:00`,
          actualM3h: obs,
          xgboostPredictedM3h: Number(xgbPred.toFixed(2)),
          timeSeriesBaselineM3h: Number(hwPred.toFixed(2)),
          lowerBoundM3h: Number((xgbPred * 0.94).toFixed(2)),
          upperBoundM3h: Number((xgbPred * 1.06).toFixed(2)),
        });
      }
    }

    const xgbErr = computeRegressionMetrics(actualTest, xgbTestPreds);
    const hwErr = computeRegressionMetrics(actualTest, hwTestPreds);

    return {
      zone,
      basePrediction,
      learningRate,
      trees,
      hwLevel: evalLevel,
      hwTrend: evalTrend,
      hwSeasonals: evalSeasonals,
      xgboostMetrics: {
        modelName: 'XGBoost L2-Regularized GBDT (32 Trees, depth=3)',
        ...xgbErr,
      },
      baselineMetrics: {
        modelName: 'Holt-Winters Additive Seasonal Smoothing (24h period)',
        ...hwErr,
      },
      historicalValidation: validationPoints,
      lastSeries: series.slice(-72),
      residualStd: Math.max(6, xgbErr.rmse),
    };
  }

  public forecastZone(zoneId: string, horizon: '24h' | '7d' = '24h'): DemandForecastSummary {
    if (zoneId === 'ALL') {
      const allModels = Array.from(this.zoneModels.keys()).map((id) =>
        this.forecastZone(id, horizon),
      );
      const first = allModels[0];
      const aggForecast: ForecastPoint[] = first.forecastPoints.map((pt, idx) => {
        const xgb = allModels.reduce((s, m) => s + (m.forecastPoints[idx]?.xgboostPredictedM3h ?? 0), 0);
        const hw = allModels.reduce((s, m) => s + (m.forecastPoints[idx]?.timeSeriesBaselineM3h ?? 0), 0);
        const lo = allModels.reduce((s, m) => s + (m.forecastPoints[idx]?.lowerBoundM3h ?? 0), 0);
        const hi = allModels.reduce((s, m) => s + (m.forecastPoints[idx]?.upperBoundM3h ?? 0), 0);
        return {
          timestamp: pt.timestamp,
          label: pt.label,
          xgboostPredictedM3h: Number(xgb.toFixed(2)),
          timeSeriesBaselineM3h: Number(hw.toFixed(2)),
          lowerBoundM3h: Number(lo.toFixed(2)),
          upperBoundM3h: Number(hi.toFixed(2)),
        };
      });
      const aggHist: ForecastPoint[] = first.historicalValidation.map((pt, idx) => {
        const act = allModels.reduce((s, m) => s + (m.historicalValidation[idx]?.actualM3h ?? 0), 0);
        const xgb = allModels.reduce((s, m) => s + (m.historicalValidation[idx]?.xgboostPredictedM3h ?? 0), 0);
        const hw = allModels.reduce((s, m) => s + (m.historicalValidation[idx]?.timeSeriesBaselineM3h ?? 0), 0);
        const lo = allModels.reduce((s, m) => s + (m.historicalValidation[idx]?.lowerBoundM3h ?? 0), 0);
        const hi = allModels.reduce((s, m) => s + (m.historicalValidation[idx]?.upperBoundM3h ?? 0), 0);
        return {
          timestamp: pt.timestamp,
          label: pt.label,
          actualM3h: Number(act.toFixed(2)),
          xgboostPredictedM3h: Number(xgb.toFixed(2)),
          timeSeriesBaselineM3h: Number(hw.toFixed(2)),
          lowerBoundM3h: Number(lo.toFixed(2)),
          upperBoundM3h: Number(hi.toFixed(2)),
        };
      });

      const actualVec = aggHist.map((p) => p.actualM3h ?? 0);
      const xgbErr = computeRegressionMetrics(actualVec, aggHist.map((p) => p.xgboostPredictedM3h));
      const hwErr = computeRegressionMetrics(actualVec, aggHist.map((p) => p.timeSeriesBaselineM3h));

      return {
        zoneId: 'ALL',
        zoneName: 'All Distribution Zones (Network Total)',
        horizon,
        dataPeriodLabel: first.dataPeriodLabel,
        xgboostMetrics: {
          modelName: first.xgboostMetrics.modelName,
          ...xgbErr,
        },
        baselineMetrics: {
          modelName: first.baselineMetrics.modelName,
          ...hwErr,
        },
        historicalValidation: aggHist,
        forecastPoints: aggForecast,
        totalPredictedDemandM3: Number(
          allModels.reduce((s, m) => s + m.totalPredictedDemandM3, 0).toFixed(1),
        ),
        peakDemandM3h: Number(
          Math.max(...aggForecast.map((p) => p.xgboostPredictedM3h)).toFixed(2),
        ),
        datasetLabel: first.datasetLabel,
      };
    }

    const model = this.zoneModels.get(zoneId) ?? Array.from(this.zoneModels.values())[0];
    const hoursAhead = horizon === '24h' ? 24 : 168;
    const buffer: ZoneHourlyDemandRow[] = model.lastSeries.map((r) => ({ ...r }));
    const lastRow = buffer[buffer.length - 1];
    const lastEpoch = new Date(lastRow.timestamp).getTime();

    const hourlyForecasts: ForecastPoint[] = [];
    let totalDemand = 0;
    let peakDemand = 0;

    for (let step = 1; step <= hoursAhead; step++) {
      const ts = new Date(lastEpoch + step * 3600_000);
      const hourOfDay = ts.getUTCHours();
      const dayOfWeek = ts.getUTCDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6 ? 1 : 0;
      const tempC = Number(
        (17.5 + 5.2 * Math.sin(((hourOfDay - 9) / 24) * Math.PI * 2)).toFixed(1),
      );

      // Push placeholder row so buildLagFeatures reads recursive lags cleanly
      const nextIdx = buffer.length;
      buffer.push({
        timestamp: ts.toISOString(),
        hourIndex: lastRow.hourIndex + step,
        hourOfDay,
        dayOfWeek,
        isWeekend,
        tempC,
        zoneId: model.zone.id,
        demandM3h: 0,
        supplyM3h: 0,
      });

      const x = buildLagFeatures(buffer, nextIdx);
      let xgbPred = model.basePrediction;
      for (const tree of model.trees) {
        xgbPred += model.learningRate * predictRegTree(tree, x);
      }
      xgbPred = Number(Math.max(30, xgbPred).toFixed(2));
      buffer[nextIdx].demandM3h = xgbPred;

      const sIdx = (lastRow.hourIndex + step) % 24;
      const hwPred = Number(
        Math.max(30, model.hwLevel + model.hwTrend * step + model.hwSeasonals[sIdx]).toFixed(2),
      );

      const band = model.residualStd * (1.28 + (step / hoursAhead) * 0.45);
      totalDemand += xgbPred;
      if (xgbPred > peakDemand) peakDemand = xgbPred;

      hourlyForecasts.push({
        timestamp: ts.toISOString(),
        label:
          horizon === '24h'
            ? `${String(hourOfDay).padStart(2, '0')}:00`
            : `Day ${Math.ceil(step / 24)} ${String(hourOfDay).padStart(2, '0')}:00`,
        xgboostPredictedM3h: xgbPred,
        timeSeriesBaselineM3h: hwPred,
        lowerBoundM3h: Number(Math.max(15, xgbPred - band).toFixed(2)),
        upperBoundM3h: Number((xgbPred + band).toFixed(2)),
      });
    }

    // Aggregate 7-day forecast into 7 daily summaries (m³/day) for clean visualization
    let forecastPoints = hourlyForecasts;
    if (horizon === '7d') {
      const dailyPoints: ForecastPoint[] = [];
      for (let d = 0; d < 7; d++) {
        const slice = hourlyForecasts.slice(d * 24, (d + 1) * 24);
        const dt = new Date(slice[0].timestamp);
        const sumXgb = slice.reduce((s, p) => s + p.xgboostPredictedM3h, 0);
        const sumHw = slice.reduce((s, p) => s + p.timeSeriesBaselineM3h, 0);
        const sumLow = slice.reduce((s, p) => s + p.lowerBoundM3h, 0);
        const sumHigh = slice.reduce((s, p) => s + p.upperBoundM3h, 0);
        dailyPoints.push({
          timestamp: slice[0].timestamp,
          label: dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }),
          xgboostPredictedM3h: Number(sumXgb.toFixed(1)),
          timeSeriesBaselineM3h: Number(sumHw.toFixed(1)),
          lowerBoundM3h: Number(sumLow.toFixed(1)),
          upperBoundM3h: Number(sumHigh.toFixed(1)),
        });
      }
      forecastPoints = dailyPoints;
    }

    return {
      zoneId: model.zone.id,
      zoneName: model.zone.name,
      horizon,
      dataPeriodLabel: '30-Day Chronological Synthetic History (Nov 9 – Dec 8, 2026)',
      xgboostMetrics: model.xgboostMetrics,
      baselineMetrics: model.baselineMetrics,
      historicalValidation: model.historicalValidation,
      forecastPoints,
      totalPredictedDemandM3: Number(totalDemand.toFixed(1)),
      peakDemandM3h: Number(peakDemand.toFixed(1)),
      datasetLabel: this.datasetLabel,
    };
  }

  public getAllZone24hTotals(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const zoneId of this.zoneModels.keys()) {
      out[zoneId] = this.forecastZone(zoneId, '24h').totalPredictedDemandM3;
    }
    return out;
  }
}
