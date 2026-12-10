import type { AnomalyModelMetrics, RiskCategory } from '../types/domain.ts';
import { createSeededRng, type SyntheticHydraulicSample } from './syntheticDataset.ts';

export interface AnomalyFeatureInput {
  pressureBar: number;
  flowRateM3h: number;
  inletFlowM3h: number;
  outletFlowM3h: number;
  consumptionM3h: number;
  pressureVariationBar: number;
  flowVariationM3h: number;
  hourOfDay: number;
}

interface IsolationNode {
  leaf: boolean;
  size: number;
  splitFeature?: number;
  splitValue?: number;
  left?: IsolationNode;
  right?: IsolationNode;
}

function averagePathLength(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  const eulerMascheroni = 0.5772156649;
  const harmonic = Math.log(n - 1) + eulerMascheroni;
  return 2 * harmonic - (2 * (n - 1)) / n;
}

function toAnomalyVector(input: AnomalyFeatureInput): number[] {
  const safeInlet = Math.max(1, input.inletFlowM3h);
  const deltaRatio = (input.inletFlowM3h - input.outletFlowM3h) / safeInlet;
  const consumptionRatio = input.consumptionM3h / safeInlet;
  const isNight = input.hourOfDay >= 0 && input.hourOfDay <= 5 ? 1 : 0;
  return [
    Number.isFinite(input.pressureBar) ? input.pressureBar : 4.2,
    Number.isFinite(deltaRatio) ? deltaRatio : 0.03,
    Number.isFinite(consumptionRatio) ? consumptionRatio : 0.94,
    Number.isFinite(input.pressureVariationBar) ? input.pressureVariationBar : 0.15,
    Number.isFinite(input.flowVariationM3h) ? input.flowVariationM3h : 4.5,
    isNight * consumptionRatio,
  ];
}

function buildIsolationTree(
  X: number[][],
  indices: number[],
  currentDepth: number,
  heightLimit: number,
  rng: () => number,
): IsolationNode {
  if (currentDepth >= heightLimit || indices.length <= 1) {
    return { leaf: true, size: indices.length };
  }

  const numFeatures = X[0].length;
  const feature = Math.floor(rng() * numFeatures);
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let i = 0; i < indices.length; i++) {
    const v = X[indices[i]][feature];
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  if (maxVal - minVal <= 1e-9) {
    return { leaf: true, size: indices.length };
  }

  const splitValue = minVal + rng() * (maxVal - minVal);
  const left: number[] = [];
  const right: number[] = [];

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    if (X[idx][feature] < splitValue) {
      left.push(idx);
    } else {
      right.push(idx);
    }
  }

  return {
    leaf: false,
    size: indices.length,
    splitFeature: feature,
    splitValue,
    left: buildIsolationTree(X, left, currentDepth + 1, heightLimit, rng),
    right: buildIsolationTree(X, right, currentDepth + 1, heightLimit, rng),
  };
}

function pathLength(node: IsolationNode, x: number[], depth: number): number {
  if (node.leaf) {
    return depth + averagePathLength(node.size);
  }
  if (x[node.splitFeature!] < node.splitValue!) {
    return pathLength(node.left!, x, depth + 1);
  }
  return pathLength(node.right!, x, depth + 1);
}

export class IsolationForestDetector {
  private trees: IsolationNode[] = [];
  private subsampleSize: number;
  private featureMeans: number[] = [];
  private featureStds: number[] = [];
  public metrics: AnomalyModelMetrics;

  constructor(
    samples: SyntheticHydraulicSample[],
    datasetLabel: string,
    options: { nTrees?: number; subsampleSize?: number; threshold?: number; seed?: number } = {},
  ) {
    const nTrees = options.nTrees ?? 45;
    this.subsampleSize = Math.min(options.subsampleSize ?? 128, Math.max(32, samples.length));
    const threshold = options.threshold ?? 0.62;
    const rng = createSeededRng(options.seed ?? 9917);

    const sorted = [...samples].sort((a, b) => a.hourIndex - b.hourIndex);
    const splitIdx = Math.floor(sorted.length * 0.75);
    const trainSamples = sorted.slice(0, splitIdx);
    const evalSamples = sorted.slice(splitIdx);

    const rawTrain = trainSamples.map((s) => toAnomalyVector(s));
    const dim = rawTrain[0].length;
    this.featureMeans = new Array(dim).fill(0);
    this.featureStds = new Array(dim).fill(1);

    for (let d = 0; d < dim; d++) {
      const mean = rawTrain.reduce((acc, row) => acc + row[d], 0) / rawTrain.length;
      const variance =
        rawTrain.reduce((acc, row) => acc + Math.pow(row[d] - mean, 2), 0) / rawTrain.length;
      this.featureMeans[d] = mean;
      this.featureStds[d] = Math.sqrt(variance) || 1;
    }

    const scaledTrain = rawTrain.map((row) => this.scale(row));
    const heightLimit = Math.ceil(Math.log2(this.subsampleSize));

    for (let t = 0; t < nTrees; t++) {
      const subIndices: number[] = [];
      for (let i = 0; i < this.subsampleSize; i++) {
        subIndices.push(Math.floor(rng() * scaledTrain.length));
      }
      this.trees.push(buildIsolationTree(scaledTrain, subIndices, 0, heightLimit, rng));
    }

    // Evaluate against synthetic anomaly labels on held-out chronological split
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const s of evalSamples) {
      const score = this.score(s);
      const predicted = score >= threshold ? 1 : 0;
      if (predicted === 1 && s.isAnomaly === 1) tp++;
      else if (predicted === 1 && s.isAnomaly === 0) fp++;
      else if (predicted === 0 && s.isAnomaly === 1) fn++;
    }
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    this.metrics = {
      modelName: `Isolation Forest (${nTrees} Trees, ψ=${this.subsampleSize})`,
      datasetLabel,
      nTrees,
      subsampleSize: this.subsampleSize,
      threshold,
      evaluatedSamples: evalSamples.length,
      precisionOnSyntheticLabels: Number(precision.toFixed(4)),
      recallOnSyntheticLabels: Number(recall.toFixed(4)),
      f1OnSyntheticLabels: Number(f1.toFixed(4)),
      limitationsNote:
        'Isolation Forest is unsupervised; precision/recall reflect synthetic injected anomaly labels and require operator review to separate true faults from planned maintenance or seasonal demand shifts.',
      trainedAt: new Date().toISOString(),
    };
  }

  private scale(raw: number[]): number[] {
    return raw.map((v, idx) => (v - this.featureMeans[idx]) / this.featureStds[idx]);
  }

  public score(input: AnomalyFeatureInput): number {
    const x = this.scale(toAnomalyVector(input));
    let totalPath = 0;
    for (let i = 0; i < this.trees.length; i++) {
      totalPath += pathLength(this.trees[i], x, 0);
    }
    const meanPath = totalPath / this.trees.length;
    const c = averagePathLength(this.subsampleSize) || 1;
    const anomalyScore = Math.pow(2, -meanPath / c);
    return Number(Math.max(0.01, Math.min(0.99, anomalyScore)).toFixed(4));
  }

  public diagnose(
    input: AnomalyFeatureInput,
    threshold = 0.62,
  ): {
    anomalyScore: number;
    isAnomalous: boolean;
    severity: RiskCategory;
    anomalyType:
      | 'Unexpected Consumption'
      | 'Abnormal Pressure Drop'
      | 'Sudden Flow Variation'
      | 'Sensor Abnormality';
    explanation: string;
  } {
    const anomalyScore = this.score(input);
    const isAnomalous = anomalyScore >= threshold;
    const severity: RiskCategory =
      anomalyScore >= 0.78
        ? 'Critical'
        : anomalyScore >= 0.68
          ? 'High'
          : anomalyScore >= 0.56
            ? 'Medium'
            : 'Low';

    const imbalancePct =
      ((input.inletFlowM3h - input.outletFlowM3h) / Math.max(1, input.inletFlowM3h)) * 100;
    const consumptionRatio = input.consumptionM3h / Math.max(1, input.inletFlowM3h);

    if (input.pressureBar < 1.8 || input.pressureBar > 7.2 || input.pressureVariationBar > 1.35) {
      return {
        anomalyScore,
        isAnomalous,
        severity,
        anomalyType: 'Sensor Abnormality',
        explanation: `Pressure telemetry (${input.pressureBar.toFixed(2)} bar, ±${input.pressureVariationBar.toFixed(2)} bar variance) deviates sharply from physical operating envelope.`,
      };
    }

    if (input.pressureVariationBar >= 0.65 || imbalancePct >= 10) {
      return {
        anomalyScore,
        isAnomalous,
        severity,
        anomalyType: 'Abnormal Pressure Drop',
        explanation: `Inlet-outlet flow imbalance reached ${imbalancePct.toFixed(1)}% with ${input.pressureVariationBar.toFixed(2)} bar pressure fluctuation.`,
      };
    }

    if (consumptionRatio > 1.12) {
      return {
        anomalyScore,
        isAnomalous,
        severity,
        anomalyType: 'Unexpected Consumption',
        explanation: `Metered consumption (${input.consumptionM3h.toFixed(1)} m³/h) exceeded expected inlet allocation by ${((consumptionRatio - 1) * 100).toFixed(1)}%.`,
      };
    }

    return {
      anomalyScore,
      isAnomalous,
      severity,
      anomalyType: 'Sudden Flow Variation',
      explanation: `Flow volatility (${input.flowVariationM3h.toFixed(1)} m³/h) exceeded rolling hydraulic stability band for hour ${String(input.hourOfDay).padStart(2, '0')}:00.`,
    };
  }
}
