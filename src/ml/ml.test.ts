import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultPipelines,
  createDefaultZones,
  generateSyntheticDataset,
  MATERIAL_RISK_INDEX,
} from './syntheticDataset';
import { RandomForestLeakClassifier } from './randomForest';
import { IsolationForestDetector } from './isolationForest';
import { DemandForecastingEngine } from './demandForecaster';
import {
  computeAreaShortageAnalysis,
  computeInspectionRecommendations,
} from './shortageAndInspection';
import { AuthStore, hashPassword, verifyPassword } from '../server/authStore';
import { WaterNetworkStore } from '../server/waterStore';

test('synthetic dataset is deterministic, chronologically ordered, and free of NaN values', () => {
  const ds1 = generateSyntheticDataset(20261209);
  const ds2 = generateSyntheticDataset(20261209);

  assert.equal(ds1.hydraulicSamples.length, ds2.hydraulicSamples.length);
  assert.ok(ds1.hydraulicSamples.length > 2000);
  assert.deepEqual(ds1.hydraulicSamples[0], ds2.hydraulicSamples[0]);

  for (let i = 1; i < ds1.hydraulicSamples.length; i++) {
    assert.ok(ds1.hydraulicSamples[i].hourIndex >= ds1.hydraulicSamples[i - 1].hourIndex);
    assert.ok(Number.isFinite(ds1.hydraulicSamples[i].pressureBar));
    assert.ok(Number.isFinite(ds1.hydraulicSamples[i].flowRateM3h));
  }
});

test('Random Forest trains chronologically and separates severe leak signals from healthy pipes', () => {
  const ds = generateSyntheticDataset(20261209);
  const rf = new RandomForestLeakClassifier(ds.hydraulicSamples, ds.datasetLabel);

  assert.ok(rf.metrics.precision >= 0.7, `Expected precision >= 0.7, got ${rf.metrics.precision}`);
  assert.ok(rf.metrics.recall >= 0.7, `Expected recall >= 0.7, got ${rf.metrics.recall}`);
  assert.ok(rf.metrics.rocAuc >= 0.85, `Expected ROC-AUC >= 0.85, got ${rf.metrics.rocAuc}`);
  assert.ok(rf.metrics.prAuc >= 0.75, `Expected PR-AUC >= 0.75, got ${rf.metrics.prAuc}`);

  const healthy = rf.predictDetailed({
    pressureBar: 4.9,
    flowRateM3h: 160,
    inletFlowM3h: 162,
    outletFlowM3h: 160,
    consumptionM3h: 156,
    pressureVariationBar: 0.11,
    flowVariationM3h: 3.1,
    pipelineAgeYears: 6,
    materialRiskIndex: MATERIAL_RISK_INDEX.HDPE,
  });

  const severeLeak = rf.predictDetailed({
    pressureBar: 2.35,
    flowRateM3h: 225,
    inletFlowM3h: 258,
    outletFlowM3h: 196,
    consumptionM3h: 188,
    pressureVariationBar: 1.38,
    flowVariationM3h: 34.5,
    pipelineAgeYears: 45,
    materialRiskIndex: MATERIAL_RISK_INDEX['Asbestos Cement'],
  });

  assert.ok(severeLeak.leakProbability > healthy.leakProbability + 0.45);
  assert.equal(healthy.riskCategory, 'Low');
  assert.ok(severeLeak.riskCategory === 'High' || severeLeak.riskCategory === 'Critical');
});

test('Isolation Forest scores abnormal telemetry significantly higher than nominal telemetry', () => {
  const ds = generateSyntheticDataset(20261209);
  const iso = new IsolationForestDetector(ds.hydraulicSamples, ds.datasetLabel);

  const nominal = iso.diagnose({
    pressureBar: 4.5,
    flowRateM3h: 175,
    inletFlowM3h: 178,
    outletFlowM3h: 174,
    consumptionM3h: 170,
    pressureVariationBar: 0.14,
    flowVariationM3h: 4.2,
    hourOfDay: 14,
  });

  const extremeFault = iso.diagnose({
    pressureBar: 0.9,
    flowRateM3h: 260,
    inletFlowM3h: 310,
    outletFlowM3h: 210,
    consumptionM3h: 350,
    pressureVariationBar: 1.85,
    flowVariationM3h: 48.0,
    hourOfDay: 3,
  });

  assert.ok(extremeFault.anomalyScore > nominal.anomalyScore);
  assert.equal(extremeFault.isAnomalous, true);
  assert.ok(iso.metrics.limitationsNote.length > 20);
});

test('XGBoost demand forecaster and Holt-Winters baseline produce 24h/7d forecasts with valid error metrics', () => {
  const zones = createDefaultZones();
  const ds = generateSyntheticDataset(20261209);
  const engine = new DemandForecastingEngine(zones, ds.zoneDemandSeries, ds.datasetLabel);

  const f24 = engine.forecastZone('zone-central', '24h');
  const f7d = engine.forecastZone('zone-central', '7d');

  assert.equal(f24.forecastPoints.length, 24);
  assert.equal(f7d.forecastPoints.length, 7);
  assert.ok(f24.xgboostMetrics.mapePct < 15, `Expected XGBoost MAPE < 15%, got ${f24.xgboostMetrics.mapePct}`);
  assert.ok(f24.baselineMetrics.mapePct < 20, `Expected Baseline MAPE < 20%, got ${f24.baselineMetrics.mapePct}`);
  assert.ok(f24.historicalValidation.length >= 24);
});

test('shortage analysis and inspection prioritisation rank higher-risk assets first', () => {
  const zones = createDefaultZones();
  const pipes = createDefaultPipelines(zones);
  const ds = generateSyntheticDataset(20261209);
  const engine = new DemandForecastingEngine(zones, ds.zoneDemandSeries, ds.datasetLabel);

  const shortage = computeAreaShortageAnalysis(zones, engine.getAllZone24hTotals(), pipes, 5);
  assert.equal(shortage.length, zones.length);
  assert.equal(shortage[0].rank, 1);

  const inspections = computeInspectionRecommendations(pipes, [], []);
  assert.equal(inspections.length, pipes.length);
  assert.ok(inspections[0].priorityScore >= inspections[inspections.length - 1].priorityScore);
  assert.equal(inspections[0].pipelineCode, 'PL-202');
});

test('scrypt password hashing, registration, login, and password reset work end-to-end', () => {
  const { hash, salt } = hashPassword('Hydraulic2026!');
  assert.equal(verifyPassword('Hydraulic2026!', hash, salt), true);
  assert.equal(verifyPassword('WrongPass', hash, salt), false);

  const auth = new AuthStore();
  const reg = auth.register({
    email: 'tester@municipal.gov',
    password: 'WaterPassword123!',
    displayName: 'Test Officer',
  });
  assert.equal(reg.user.role, 'Water Management Officer');
  assert.ok(auth.verifySession(reg.token));

  const reset = auth.requestPasswordReset('tester@municipal.gov');
  auth.completePasswordReset('tester@municipal.gov', reset.resetCode, 'NewPassword987!');
  const relogin = auth.login('tester@municipal.gov', 'NewPassword987!');
  assert.equal(relogin.user.email, 'tester@municipal.gov');
});

test('WaterNetworkStore CRUD, CSV import, and leak simulation update pipeline state cleanly', () => {
  const store = new WaterNetworkStore(false);
  const initialCount = store.pipelines.length;

  const created = store.addPipeline({
    code: 'PL-999',
    name: 'Test Emergency Main',
    zoneId: 'zone-north',
    material: 'HDPE',
    lengthMeters: 1200,
    diameterMm: 300,
    installYear: 2023,
    criticality: 4,
    nominalPressureBar: 4.5,
    nominalFlowM3h: 150,
  });
  assert.equal(store.pipelines.length, initialCount + 1);

  const leaked = store.toggleSimulatedLeak(created.id, true);
  assert.equal(leaked.simulatedLeakActive, true);
  assert.ok(leaked.leakProbability > 0.5);

  const csvRes = store.importCsvReadings(
    'pipeline_code,pressure_bar,inlet_flow_m3h,outlet_flow_m3h,consumption_m3h\nPL-999,2.4,240,185,178',
  );
  assert.equal(csvRes.importedCount, 1);

  store.deletePipeline(created.id);
  assert.equal(store.pipelines.length, initialCount);
});
