import type {
  ClassificationMetrics,
  FeatureContribution,
  RiskCategory,
} from '../types/domain.ts';
import { createSeededRng, type SyntheticHydraulicSample } from './syntheticDataset.ts';

export interface LeakageFeatureInput {
  pressureBar: number;
  flowRateM3h: number;
  inletFlowM3h: number;
  outletFlowM3h: number;
  consumptionM3h: number;
  pressureVariationBar: number;
  flowVariationM3h: number;
  pipelineAgeYears: number;
  materialRiskIndex: number;
}

const FEATURE_META: Array<{
  key: keyof LeakageFeatureVector;
  label: string;
  unit: string;
}> = [
  { key: 'pressureBar', label: 'Operating Pressure', unit: 'bar' },
  { key: 'flowRateM3h', label: 'Mean Flow Rate', unit: 'm³/h' },
  { key: 'inletFlowM3h', label: 'Inlet Flow', unit: 'm³/h' },
  { key: 'outletFlowM3h', label: 'Outlet Flow', unit: 'm³/h' },
  { key: 'flowImbalanceRatio', label: 'Inlet-Outlet Flow Imbalance', unit: 'ratio' },
  { key: 'consumptionM3h', label: 'Metered Consumption', unit: 'm³/h' },
  { key: 'pressureVariationBar', label: 'Pressure Variation', unit: 'bar' },
  { key: 'flowVariationM3h', label: 'Flow Variation', unit: 'm³/h' },
  { key: 'pipelineAgeYears', label: 'Pipeline Age', unit: 'yrs' },
  { key: 'materialRiskIndex', label: 'Material Degradation Index', unit: 'idx' },
];

interface LeakageFeatureVector extends LeakageFeatureInput {
  flowImbalanceRatio: number;
}

function toVector(input: LeakageFeatureInput): number[] {
  const safeInlet = Math.max(1, input.inletFlowM3h);
  const imbalance = Math.max(0, (input.inletFlowM3h - input.outletFlowM3h) / safeInlet);
  return [
    Number.isFinite(input.pressureBar) ? input.pressureBar : 4.2,
    Number.isFinite(input.flowRateM3h) ? input.flowRateM3h : 160,
    Number.isFinite(input.inletFlowM3h) ? input.inletFlowM3h : 165,
    Number.isFinite(input.outletFlowM3h) ? input.outletFlowM3h : 158,
    Number.isFinite(imbalance) ? imbalance : 0.03,
    Number.isFinite(input.consumptionM3h) ? input.consumptionM3h : 155,
    Number.isFinite(input.pressureVariationBar) ? input.pressureVariationBar : 0.2,
    Number.isFinite(input.flowVariationM3h) ? input.flowVariationM3h : 5.0,
    Number.isFinite(input.pipelineAgeYears) ? input.pipelineAgeYears : 20,
    Number.isFinite(input.materialRiskIndex) ? input.materialRiskIndex : 0.35,
  ];
}

interface DecisionTreeNode {
  leaf: boolean;
  prob?: number;
  featureIndex?: number;
  threshold?: number;
  left?: DecisionTreeNode;
  right?: DecisionTreeNode;
}

function giniImpurity(pos: number, total: number): number {
  if (total === 0) return 0;
  const p = pos / total;
  return 1 - p * p - (1 - p) * (1 - p);
}

function buildCartTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minLeaf: number,
  rng: () => number,
  importanceAccumulator: number[],
): DecisionTreeNode {
  const n = indices.length;
  let posCount = 0;
  for (let i = 0; i < n; i++) {
    posCount += y[indices[i]];
  }
  const prob = n > 0 ? posCount / n : 0;

  if (depth >= maxDepth || n < minLeaf * 2 || posCount === 0 || posCount === n) {
    return { leaf: true, prob };
  }

  const numFeatures = X[0].length;
  const maxTryFeatures = Math.max(2, Math.floor(Math.sqrt(numFeatures)));
  const featureOrder = Array.from({ length: numFeatures }, (_, i) => i);
  for (let i = featureOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [featureOrder[i], featureOrder[j]] = [featureOrder[j], featureOrder[i]];
  }
  const candidateFeatures = featureOrder.slice(0, maxTryFeatures);

  const parentGini = giniImpurity(posCount, n);
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;

  for (const f of candidateFeatures) {
    // Sample candidate split thresholds using quantiles for O(N log N) speed
    const vals = indices.map((idx) => X[idx][f]).sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(vals.length / 10));
    for (let s = step; s < vals.length - step; s += step) {
      const thresh = (vals[s - 1] + vals[s]) * 0.5;
      let leftTotal = 0;
      let leftPos = 0;
      for (let i = 0; i < n; i++) {
        const idx = indices[i];
        if (X[idx][f] <= thresh) {
          leftTotal++;
          leftPos += y[idx];
        }
      }
      const rightTotal = n - leftTotal;
      if (leftTotal < minLeaf || rightTotal < minLeaf) continue;
      const rightPos = posCount - leftPos;
      const weightedGini =
        (leftTotal / n) * giniImpurity(leftPos, leftTotal) +
        (rightTotal / n) * giniImpurity(rightPos, rightTotal);
      const gain = parentGini - weightedGini;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = thresh;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-6) {
    return { leaf: true, prob };
  }

  importanceAccumulator[bestFeature] += bestGain * n;

  const leftIndices: number[] = [];
  const rightIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    const idx = indices[i];
    if (X[idx][bestFeature] <= bestThreshold) {
      leftIndices.push(idx);
    } else {
      rightIndices.push(idx);
    }
  }

  return {
    leaf: false,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildCartTree(X, y, leftIndices, depth + 1, maxDepth, minLeaf, rng, importanceAccumulator),
    right: buildCartTree(X, y, rightIndices, depth + 1, maxDepth, minLeaf, rng, importanceAccumulator),
  };
}

function predictTree(node: DecisionTreeNode, x: number[]): number {
  let curr = node;
  while (!curr.leaf) {
    if (x[curr.featureIndex!] <= curr.threshold!) {
      curr = curr.left!;
    } else {
      curr = curr.right!;
    }
  }
  return curr.prob ?? 0;
}

function computeRocAuc(probs: number[], labels: number[]): number {
  const pairs = probs.map((p, i) => ({ p, y: labels[i] })).sort((a, b) => b.p - a.p);
  const totalPos = labels.reduce((s, y) => s + y, 0);
  const totalNeg = labels.length - totalPos;
  if (totalPos === 0 || totalNeg === 0) return 0.5;

  let tp = 0;
  let fp = 0;
  let prevTpr = 0;
  let prevFpr = 0;
  let auc = 0;
  for (const item of pairs) {
    if (item.y === 1) tp++;
    else fp++;
    const tpr = tp / totalPos;
    const fpr = fp / totalNeg;
    auc += ((fpr - prevFpr) * (tpr + prevTpr)) / 2;
    prevTpr = tpr;
    prevFpr = fpr;
  }
  return Number(Math.max(0, Math.min(1, auc)).toFixed(4));
}

function computePrAuc(probs: number[], labels: number[]): number {
  const pairs = probs.map((p, i) => ({ p, y: labels[i] })).sort((a, b) => b.p - a.p);
  const totalPos = labels.reduce((s, y) => s + y, 0);
  if (totalPos === 0) return 0;

  let tp = 0;
  let fp = 0;
  let prevRecall = 0;
  let prAuc = 0;
  for (const item of pairs) {
    if (item.y === 1) tp++;
    else fp++;
    const recall = tp / totalPos;
    const precision = tp / (tp + fp);
    prAuc += (recall - prevRecall) * precision;
    prevRecall = recall;
  }
  return Number(Math.max(0, Math.min(1, prAuc)).toFixed(4));
}

export function classifyRiskCategory(
  probability: number,
  highThreshold = 0.65,
  criticalThreshold = 0.85,
): RiskCategory {
  if (probability >= criticalThreshold) return 'Critical';
  if (probability >= highThreshold) return 'High';
  if (probability >= 0.35) return 'Medium';
  return 'Low';
}

export class RandomForestLeakClassifier {
  private trees: DecisionTreeNode[] = [];
  private normalizedImportances: number[] = [];
  public metrics: ClassificationMetrics;

  constructor(
    samples: SyntheticHydraulicSample[],
    datasetLabel: string,
    options: { nTrees?: number; maxDepth?: number; seed?: number } = {},
  ) {
    const nTrees = options.nTrees ?? 28;
    const maxDepth = options.maxDepth ?? 6;
    const rng = createSeededRng(options.seed ?? 4201);

    // Chronological split (first 75% train, last 25% held-out test) to prevent data leakage
    const sorted = [...samples].sort((a, b) => a.hourIndex - b.hourIndex);
    const splitIdx = Math.floor(sorted.length * 0.75);
    const trainSamples = sorted.slice(0, splitIdx);
    const testSamples = sorted.slice(splitIdx);

    const XTrain = trainSamples.map((s) => toVector(s));
    const yTrain = trainSamples.map((s) => s.isLeak);

    const importanceAccum = new Array(FEATURE_META.length).fill(0);

    for (let t = 0; t < nTrees; t++) {
      // Bootstrap sample
      const bootIndices: number[] = [];
      for (let i = 0; i < trainSamples.length; i++) {
        bootIndices.push(Math.floor(rng() * trainSamples.length));
      }
      const tree = buildCartTree(
        XTrain,
        yTrain,
        bootIndices,
        0,
        maxDepth,
        4,
        rng,
        importanceAccum,
      );
      this.trees.push(tree);
    }

    const totalImp = importanceAccum.reduce((a, b) => a + b, 0) || 1;
    this.normalizedImportances = importanceAccum.map((v) => Number((v / totalImp).toFixed(4)));

    // Evaluate on chronologically held-out test set
    const testProbs = testSamples.map((s) => this.predictProbability(s));
    const testLabels = testSamples.map((s) => s.isLeak);

    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;
    for (let i = 0; i < testSamples.length; i++) {
      const pred = testProbs[i] >= 0.5 ? 1 : 0;
      const actual = testLabels[i];
      if (pred === 1 && actual === 1) tp++;
      else if (pred === 1 && actual === 0) fp++;
      else if (pred === 0 && actual === 0) tn++;
      else fn++;
    }

    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    this.metrics = {
      modelName: `Random Forest Classifier (${nTrees} CART Trees, maxDepth=${maxDepth})`,
      datasetLabel,
      trainSamples: trainSamples.length,
      testSamples: testSamples.length,
      splitStrategy: 'Chronological 75% Train / 25% Held-Out Test (Zero Leakage)',
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1Score: Number(f1Score.toFixed(4)),
      rocAuc: computeRocAuc(testProbs, testLabels),
      prAuc: computePrAuc(testProbs, testLabels),
      confusionMatrix: { tp, fp, tn, fn },
      featureImportances: FEATURE_META.map((meta, idx) => ({
        feature: meta.key,
        label: meta.label,
        importance: this.normalizedImportances[idx],
      })).sort((a, b) => b.importance - a.importance),
      trainedAt: new Date().toISOString(),
    };
  }

  public predictProbability(input: LeakageFeatureInput): number {
    const vec = toVector(input);
    let sum = 0;
    for (let i = 0; i < this.trees.length; i++) {
      sum += predictTree(this.trees[i], vec);
    }
    return Number(Math.max(0.01, Math.min(0.99, sum / this.trees.length)).toFixed(4));
  }

  public predictDetailed(
    input: LeakageFeatureInput,
    thresholds = { high: 0.65, critical: 0.85 },
  ): {
    leakProbability: number;
    riskCategory: RiskCategory;
    contributingFeatures: FeatureContribution[];
  } {
    const vec = toVector(input);
    const leakProbability = this.predictProbability(input);
    const riskCategory = classifyRiskCategory(
      leakProbability,
      thresholds.high,
      thresholds.critical,
    );

    const contributingFeatures: FeatureContribution[] = FEATURE_META.map((meta, idx) => ({
      feature: meta.key,
      label: meta.label,
      importance: this.normalizedImportances[idx],
      value: Number(vec[idx].toFixed(meta.key === 'flowImbalanceRatio' ? 3 : 2)),
      unit: meta.unit,
    }))
      .sort((a, b) => b.importance - a.importance)
      .slice(0, 5);

    return {
      leakProbability,
      riskCategory,
      contributingFeatures,
    };
  }
}
