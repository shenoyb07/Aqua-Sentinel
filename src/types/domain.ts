export type UserRole = 'Administrator' | 'Water Management Officer';

export type PipelineMaterial =
  | 'Ductile Iron'
  | 'HDPE'
  | 'PVC'
  | 'Cast Iron'
  | 'Steel'
  | 'Asbestos Cement';

export type PipelineStatus = 'Healthy' | 'Watch' | 'At Risk' | 'Critical';

export type RiskCategory = 'Low' | 'Medium' | 'High' | 'Critical';

export type AlertCategory = 'Leakage' | 'Anomaly' | 'Pipeline Risk' | 'Shortage';

export type AlertStatus = 'New' | 'Under Investigation' | 'Resolved' | 'False Alarm';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: string;
  authProvider: 'firebase' | 'local' | 'demo';
  createdAt: string;
}

export interface Zone {
  id: string;
  code: string;
  name: string;
  districtType: 'Residential' | 'Commercial' | 'Industrial' | 'Civic' | 'Mixed';
  populationServed: number;
  supplyCapacityM3Day: number;
  currentSupplyM3Day: number;
  baseDemandM3h: number;
  elevationM: number;
  coordinates: { x: number; z: number };
}

export interface Pipeline3DGeometry {
  start: [number, number, number];
  mid: [number, number, number];
  end: [number, number, number];
  valvePosition: [number, number, number];
  depthM: number;
}

export interface Pipeline {
  id: string;
  code: string;
  name: string;
  zoneId: string;
  zoneName: string;
  material: PipelineMaterial;
  lengthMeters: number;
  diameterMm: number;
  installYear: number;
  criticality: number; // 1 to 5
  nominalPressureBar: number;
  nominalFlowM3h: number;
  currentPressureBar: number;
  currentFlowM3h: number;
  inletFlowM3h: number;
  outletFlowM3h: number;
  consumptionM3h: number;
  pressureVariationBar: number;
  flowVariationM3h: number;
  status: PipelineStatus;
  leakProbability: number;
  riskCategory: RiskCategory;
  simulatedLeakActive: boolean;
  simulatedSensorFault: boolean;
  lastInspectionDate: string;
  historicalConditionScore: number; // 0 to 100
  geometry3D: Pipeline3DGeometry;
}

export interface Sensor {
  id: string;
  code: string;
  pipelineId: string;
  pipelineCode: string;
  zoneId: string;
  zoneName: string;
  sensorType: 'Flow & Pressure' | 'Acoustic & Pressure' | 'District Meter';
  status: 'Active' | 'Fault' | 'Calibrating';
  batteryPct: number;
  lastReadingAt: string;
  dataSource: 'SIMULATED_SENSOR' | 'IMPORTED_DATASET';
}

export interface SensorReading {
  id: string;
  timestamp: string;
  pipelineId: string;
  pipelineCode: string;
  zoneId: string;
  zoneName: string;
  pressureBar: number;
  flowRateM3h: number;
  inletFlowM3h: number;
  outletFlowM3h: number;
  consumptionM3h: number;
  pressureVariationBar: number;
  flowVariationM3h: number;
  estimatedLossM3h: number;
  sensorStatus: 'Active' | 'Fault';
  dataSource: 'SIMULATED_SENSOR' | 'IMPORTED_DATASET';
}

export interface FeatureContribution {
  feature: string;
  label: string;
  importance: number;
  value: number;
  unit: string;
}

export interface LeakagePrediction {
  id: string;
  pipelineId: string;
  pipelineCode: string;
  pipelineName: string;
  zoneId: string;
  zoneName: string;
  leakProbability: number;
  riskCategory: RiskCategory;
  detectedAt: string;
  pressureBar: number;
  flowRateM3h: number;
  inletFlowM3h: number;
  outletFlowM3h: number;
  consumptionM3h: number;
  contributingFeatures: FeatureContribution[];
  modelName: string;
  dataSource: 'SIMULATED_SENSOR' | 'IMPORTED_DATASET';
}

export interface ClassificationMetrics {
  modelName: string;
  datasetLabel: string;
  trainSamples: number;
  testSamples: number;
  splitStrategy: string;
  precision: number;
  recall: number;
  f1Score: number;
  rocAuc: number;
  prAuc: number;
  confusionMatrix: {
    tp: number;
    fp: number;
    tn: number;
    fn: number;
  };
  featureImportances: Array<{ feature: string; label: string; importance: number }>;
  trainedAt: string;
}

export interface AnomalyRecord {
  id: string;
  detectedAt: string;
  zoneId: string;
  zoneName: string;
  pipelineId: string;
  pipelineCode: string;
  anomalyScore: number; // 0 to 1 (Isolation Forest score)
  severity: RiskCategory;
  anomalyType:
    | 'Unexpected Consumption'
    | 'Abnormal Pressure Drop'
    | 'Sudden Flow Variation'
    | 'Sensor Abnormality';
  explanation: string;
  reviewStatus: AlertStatus;
  metricsSnapshot: {
    pressureBar: number;
    flowRateM3h: number;
    consumptionM3h: number;
    inletOutletDeltaM3h: number;
  };
}

export interface AnomalyModelMetrics {
  modelName: string;
  datasetLabel: string;
  nTrees: number;
  subsampleSize: number;
  threshold: number;
  evaluatedSamples: number;
  precisionOnSyntheticLabels: number;
  recallOnSyntheticLabels: number;
  f1OnSyntheticLabels: number;
  limitationsNote: string;
  trainedAt: string;
}

export interface ForecastPoint {
  timestamp: string;
  label: string;
  actualM3h?: number;
  xgboostPredictedM3h: number;
  timeSeriesBaselineM3h: number;
  lowerBoundM3h: number;
  upperBoundM3h: number;
}

export interface DemandForecastSummary {
  zoneId: string;
  zoneName: string;
  horizon: '24h' | '7d';
  dataPeriodLabel: string;
  xgboostMetrics: {
    modelName: string;
    mae: number;
    rmse: number;
    mapePct: number;
  };
  baselineMetrics: {
    modelName: string;
    mae: number;
    rmse: number;
    mapePct: number;
  };
  historicalValidation: ForecastPoint[];
  forecastPoints: ForecastPoint[];
  totalPredictedDemandM3: number;
  peakDemandM3h: number;
  datasetLabel: string;
}

export interface ShortageZoneAnalysis {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  districtType: string;
  predictedDailyDemandM3: number;
  availableSupplyM3Day: number;
  estimatedDeficitM3Day: number;
  deficitPct: number;
  shortageProbability: number;
  riskCategory: RiskCategory;
  rank: number;
  recommendedAction: string;
  supportingDataNote: string;
}

export interface AlertItem {
  id: string;
  code: string;
  category: AlertCategory;
  severity: RiskCategory;
  status: AlertStatus;
  pipelineId: string;
  pipelineCode: string;
  zoneId: string;
  zoneName: string;
  title: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  acknowledgedBy?: string;
}

export interface InspectionRecommendation {
  rank: number;
  pipelineId: string;
  pipelineCode: string;
  pipelineName: string;
  zoneId: string;
  zoneName: string;
  priorityScore: number; // 0 to 100
  priorityTier: RiskCategory;
  leakRiskScore: number;
  anomalySeverityScore: number;
  conditionRiskScore: number;
  assetCriticality: number;
  historicalAlertCount: number;
  reasons: string[];
  recommendedWindow: string;
  locationDisclaimer: string;
}

export interface SystemThresholds {
  leakHighThreshold: number;
  leakCriticalThreshold: number;
  anomalyThreshold: number;
  minPressureBar: number;
  shortageDeficitPercent: number;
  updatedAt: string;
  updatedBy: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  target: string;
  detail: string;
}

export interface SimulatorStatus {
  running: boolean;
  tickCount: number;
  intervalMs: number;
  activeLeakPipelineId: string | null;
  activeFaultPipelineId: string | null;
  dataSourceLabel: string;
  lastTickAt: string;
}

export interface DashboardSummary {
  totalWaterSuppliedM3: number;
  totalConsumptionM3: number;
  estimatedWaterLossM3: number;
  waterLossPct: number;
  activeLeakageAlerts: number;
  healthyPipelines: number;
  watchPipelines: number;
  atRiskPipelines: number;
  criticalPipelines: number;
  next24hDemandForecastM3: number;
  zoneConsumption: Array<{
    zoneId: string;
    zoneCode: string;
    zoneName: string;
    suppliedM3: number;
    consumedM3: number;
    lossM3: number;
    avgPressureBar: number;
  }>;
  usageTrends: Array<{
    timeLabel: string;
    suppliedM3h: number;
    consumedM3h: number;
    lossM3h: number;
    avgPressureBar: number;
  }>;
  pipelineHealthDistribution: Array<{
    status: PipelineStatus;
    count: number;
  }>;
  recentAlerts: AlertItem[];
  dataSourceLabel: string;
  lastUpdatedAt: string;
}
