import crypto from 'node:crypto';
import type {
  AlertCategory,
  AlertItem,
  AlertStatus,
  AnomalyModelMetrics,
  AnomalyRecord,
  AuditLogEntry,
  ClassificationMetrics,
  DashboardSummary,
  DemandForecastSummary,
  InspectionRecommendation,
  LeakagePrediction,
  Pipeline,
  PipelineMaterial,
  PipelineStatus,
  Sensor,
  SensorReading,
  ShortageZoneAnalysis,
  SimulatorStatus,
  SystemThresholds,
  UserRole,
  Zone,
} from '../types/domain.ts';
import {
  createDefaultPipelines,
  createDefaultZones,
  diurnalMultiplier,
  generateSyntheticDataset,
  MATERIAL_RISK_INDEX,
} from '../ml/syntheticDataset.ts';
import { RandomForestLeakClassifier, classifyRiskCategory } from '../ml/randomForest.ts';
import { IsolationForestDetector } from '../ml/isolationForest.ts';
import { DemandForecastingEngine } from '../ml/demandForecaster.ts';
import {
  computeAreaShortageAnalysis,
  computeInspectionRecommendations,
} from '../ml/shortageAndInspection.ts';

function sanitizeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  // Prevent CSV formula injection
  const guarded = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (guarded.includes(',') || guarded.includes('"') || guarded.includes('\n')) {
    return `"${guarded.replaceAll('"', '""')}"`;
  }
  return guarded;
}

export class WaterNetworkStore {
  public zones: Zone[];
  public pipelines: Pipeline[];
  public sensors: Sensor[];
  public sensorReadings: SensorReading[] = [];
  public leakagePredictions: LeakagePrediction[] = [];
  public anomalies: AnomalyRecord[] = [];
  public alerts: AlertItem[] = [];
  public auditLogs: AuditLogEntry[] = [];
  public contactMessages: Array<{
    id: string;
    name: string;
    email: string;
    organization: string;
    message: string;
    submittedAt: string;
  }> = [];

  public thresholds: SystemThresholds = {
    leakHighThreshold: 0.65,
    leakCriticalThreshold: 0.85,
    anomalyThreshold: 0.62,
    minPressureBar: 2.8,
    shortageDeficitPercent: 5,
    updatedAt: new Date().toISOString(),
    updatedBy: 'System Initialization',
  };

  public simulator: SimulatorStatus = {
    running: true,
    tickCount: 0,
    intervalMs: 4000,
    activeLeakPipelineId: 'pipe-202',
    activeFaultPipelineId: null,
    dataSourceLabel: 'Simulated Sensor Stream (Reproducible Synthetic Telemetry)',
    lastTickAt: new Date().toISOString(),
  };

  public readonly datasetLabel: string;
  public readonly randomForest: RandomForestLeakClassifier;
  public readonly isolationForest: IsolationForestDetector;
  public readonly demandForecaster: DemandForecastingEngine;

  private simTimer: ReturnType<typeof setInterval> | null = null;
  private noisePhase = 0;

  constructor(autoStartSimulator = true) {
    const dataset = generateSyntheticDataset(20261209);
    this.datasetLabel = dataset.datasetLabel;
    this.zones = createDefaultZones();
    this.pipelines = createDefaultPipelines(this.zones);
    this.sensors = this.buildDefaultSensors(this.pipelines);

    // Train all real ML models chronologically on synthetic dataset
    this.randomForest = new RandomForestLeakClassifier(dataset.hydraulicSamples, dataset.datasetLabel);
    this.isolationForest = new IsolationForestDetector(dataset.hydraulicSamples, dataset.datasetLabel);
    this.demandForecaster = new DemandForecastingEngine(
      this.zones,
      dataset.zoneDemandSeries,
      dataset.datasetLabel,
    );

    this.seedInitialOperationalHistory();

    if (autoStartSimulator) {
      this.startSimulator();
    }
  }

  private buildDefaultSensors(pipelines: Pipeline[]): Sensor[] {
    const now = new Date().toISOString();
    return pipelines.map((p, idx) => ({
      id: `sen-${p.code.toLowerCase()}`,
      code: `SN-${201 + idx}`,
      pipelineId: p.id,
      pipelineCode: p.code,
      zoneId: p.zoneId,
      zoneName: p.zoneName,
      sensorType:
        idx % 3 === 0 ? 'Flow & Pressure' : idx % 3 === 1 ? 'Acoustic & Pressure' : 'District Meter',
      status: p.simulatedSensorFault ? 'Fault' : 'Active',
      batteryPct: 84 + ((idx * 7) % 15),
      lastReadingAt: now,
      dataSource: 'SIMULATED_SENSOR',
    }));
  }

  private seedInitialOperationalHistory(): void {
    const now = Date.now();
    // Seed 24 recent hourly readings across pipelines for rich historical monitoring & dashboard trends
    for (let h = 23; h >= 0; h--) {
      const ts = new Date(now - h * 3600_000);
      const hour = ts.getUTCHours();
      const mult = diurnalMultiplier(hour, ts.getUTCDay() === 0 || ts.getUTCDay() === 6);

      for (const pipe of this.pipelines) {
        const leakFactor = pipe.simulatedLeakActive ? 0.14 : pipe.riskCategory === 'High' ? 0.08 : 0.015;
        const inlet = Number((pipe.nominalFlowM3h * mult * (1 + leakFactor * 0.6)).toFixed(2));
        const loss = Number((inlet * leakFactor).toFixed(2));
        const outlet = Number(Math.max(10, inlet - loss).toFixed(2));
        const consumption = Number(Math.max(8, outlet * 0.96).toFixed(2));
        const pressure = Number(
          Math.max(1.2, pipe.nominalPressureBar - leakFactor * 8.2 - (mult - 0.9) * 0.35).toFixed(2),
        );
        const pVar = Number((0.12 + leakFactor * 6.5).toFixed(2));
        const fVar = Number((3.4 + leakFactor * 165).toFixed(2));

        this.sensorReadings.push({
          id: `rd-${pipe.code}-${h}`,
          timestamp: ts.toISOString(),
          pipelineId: pipe.id,
          pipelineCode: pipe.code,
          zoneId: pipe.zoneId,
          zoneName: pipe.zoneName,
          pressureBar: pressure,
          flowRateM3h: Number(((inlet + outlet) / 2).toFixed(2)),
          inletFlowM3h: inlet,
          outletFlowM3h: outlet,
          consumptionM3h: consumption,
          pressureVariationBar: pVar,
          flowVariationM3h: fVar,
          estimatedLossM3h: loss,
          sensorStatus: pipe.simulatedSensorFault ? 'Fault' : 'Active',
          dataSource: 'SIMULATED_SENSOR',
        });
      }
    }

    // Run real Random Forest & Isolation Forest inference across every pipeline for initial live state
    for (const pipe of this.pipelines) {
      this.evaluatePipelineWithModels(pipe, new Date().toISOString(), true);
    }

    // Add initial audit log
    this.recordAudit(
      'system@aquasentinel.local',
      'Administrator',
      'MODEL_TRAINING_COMPLETE',
      'ML Pipeline Suite',
      'Trained Random Forest, Isolation Forest, XGBoost GBDT, and Holt-Winters models on 30-day chronological synthetic dataset.',
    );
  }

  private evaluatePipelineWithModels(
    pipe: Pipeline,
    timestamp: string,
    createInitialEvents = false,
  ): void {
    const rfRes = this.randomForest.predictDetailed(
      {
        pressureBar: pipe.currentPressureBar,
        flowRateM3h: pipe.currentFlowM3h,
        inletFlowM3h: pipe.inletFlowM3h,
        outletFlowM3h: pipe.outletFlowM3h,
        consumptionM3h: pipe.consumptionM3h,
        pressureVariationBar: pipe.pressureVariationBar,
        flowVariationM3h: pipe.flowVariationM3h,
        pipelineAgeYears: 2026 - pipe.installYear,
        materialRiskIndex: MATERIAL_RISK_INDEX[pipe.material],
      },
      {
        high: this.thresholds.leakHighThreshold,
        critical: this.thresholds.leakCriticalThreshold,
      },
    );

    pipe.leakProbability = rfRes.leakProbability;
    pipe.riskCategory = rfRes.riskCategory;
    pipe.status = this.statusFromRisk(rfRes.riskCategory, pipe.simulatedLeakActive, pipe.simulatedSensorFault);

    if (createInitialEvents || rfRes.riskCategory === 'High' || rfRes.riskCategory === 'Critical') {
      const pred: LeakagePrediction = {
        id: `pred-${crypto.randomUUID().slice(0, 8)}`,
        pipelineId: pipe.id,
        pipelineCode: pipe.code,
        pipelineName: pipe.name,
        zoneId: pipe.zoneId,
        zoneName: pipe.zoneName,
        leakProbability: rfRes.leakProbability,
        riskCategory: rfRes.riskCategory,
        detectedAt: timestamp,
        pressureBar: pipe.currentPressureBar,
        flowRateM3h: pipe.currentFlowM3h,
        inletFlowM3h: pipe.inletFlowM3h,
        outletFlowM3h: pipe.outletFlowM3h,
        consumptionM3h: pipe.consumptionM3h,
        contributingFeatures: rfRes.contributingFeatures,
        modelName: this.randomForest.metrics.modelName,
        dataSource: 'SIMULATED_SENSOR',
      };
      this.leakagePredictions.unshift(pred);
      if (this.leakagePredictions.length > 80) this.leakagePredictions.length = 80;
    }

    const isoRes = this.isolationForest.diagnose(
      {
        pressureBar: pipe.currentPressureBar,
        flowRateM3h: pipe.currentFlowM3h,
        inletFlowM3h: pipe.inletFlowM3h,
        outletFlowM3h: pipe.outletFlowM3h,
        consumptionM3h: pipe.consumptionM3h,
        pressureVariationBar: pipe.pressureVariationBar,
        flowVariationM3h: pipe.flowVariationM3h,
        hourOfDay: new Date(timestamp).getUTCHours(),
      },
      this.thresholds.anomalyThreshold,
    );

    if (isoRes.isAnomalous || (createInitialEvents && pipe.riskCategory !== 'Low')) {
      const existingRecent = this.anomalies.find(
        (a) => a.pipelineId === pipe.id && a.reviewStatus === 'New',
      );
      if (!existingRecent) {
        const anomaly: AnomalyRecord = {
          id: `anom-${crypto.randomUUID().slice(0, 8)}`,
          detectedAt: timestamp,
          zoneId: pipe.zoneId,
          zoneName: pipe.zoneName,
          pipelineId: pipe.id,
          pipelineCode: pipe.code,
          anomalyScore: isoRes.anomalyScore,
          severity: isoRes.severity,
          anomalyType: pipe.simulatedSensorFault ? 'Sensor Abnormality' : isoRes.anomalyType,
          explanation: pipe.simulatedSensorFault
            ? `Simulated sensor fault on ${pipe.code}: abrupt telemetry excursion detected.`
            : isoRes.explanation,
          reviewStatus: 'New',
          metricsSnapshot: {
            pressureBar: pipe.currentPressureBar,
            flowRateM3h: pipe.currentFlowM3h,
            consumptionM3h: pipe.consumptionM3h,
            inletOutletDeltaM3h: Number(Math.max(0, pipe.inletFlowM3h - pipe.outletFlowM3h).toFixed(2)),
          },
        };
        this.anomalies.unshift(anomaly);
        if (this.anomalies.length > 60) this.anomalies.length = 60;
      }
    }

    // Create operational alerts if risk or pressure violates threshold
    if (rfRes.riskCategory === 'Critical' || rfRes.riskCategory === 'High') {
      this.ensureOpenAlert({
        category: 'Leakage',
        severity: rfRes.riskCategory,
        pipeline: pipe,
        title: `${rfRes.riskCategory} Leakage Risk on ${pipe.code}`,
        description: `Random Forest estimated ${(rfRes.leakProbability * 100).toFixed(1)}% leak probability (inlet ${pipe.inletFlowM3h.toFixed(1)} vs outlet ${pipe.outletFlowM3h.toFixed(1)} m³/h, pressure ${pipe.currentPressureBar.toFixed(2)} bar).`,
      });
    }
    if (pipe.currentPressureBar < this.thresholds.minPressureBar) {
      this.ensureOpenAlert({
        category: 'Pipeline Risk',
        severity: pipe.currentPressureBar < this.thresholds.minPressureBar - 0.6 ? 'Critical' : 'High',
        pipeline: pipe,
        title: `Low Operating Pressure on ${pipe.code}`,
        description: `Operating pressure dropped to ${pipe.currentPressureBar.toFixed(2)} bar (below ${this.thresholds.minPressureBar.toFixed(1)} bar minimum threshold).`,
      });
    }
  }

  private ensureOpenAlert(params: {
    category: AlertCategory;
    severity: AlertItem['severity'];
    pipeline: Pipeline;
    title: string;
    description: string;
  }): void {
    const duplicate = this.alerts.find(
      (a) =>
        a.pipelineId === params.pipeline.id &&
        a.category === params.category &&
        (a.status === 'New' || a.status === 'Under Investigation'),
    );
    if (duplicate) return;

    const now = new Date().toISOString();
    this.alerts.unshift({
      id: `alt-${crypto.randomUUID().slice(0, 8)}`,
      code: `AL-${String(1000 + this.alerts.length + 1)}`,
      category: params.category,
      severity: params.severity,
      status: 'New',
      pipelineId: params.pipeline.id,
      pipelineCode: params.pipeline.code,
      zoneId: params.pipeline.zoneId,
      zoneName: params.pipeline.zoneName,
      title: params.title,
      description: params.description,
      createdAt: now,
      updatedAt: now,
    });
    if (this.alerts.length > 80) this.alerts.length = 80;
  }

  private statusFromRisk(
    risk: Pipeline['riskCategory'],
    leakActive: boolean,
    sensorFault: boolean,
  ): PipelineStatus {
    if (risk === 'Critical' || (leakActive && risk === 'High')) return 'Critical';
    if (risk === 'High' || sensorFault) return 'At Risk';
    if (risk === 'Medium') return 'Watch';
    return 'Healthy';
  }

  public stepSimulation(): void {
    this.noisePhase += 0.35;
    this.simulator.tickCount += 1;
    const now = new Date().toISOString();
    this.simulator.lastTickAt = now;

    for (let i = 0; i < this.pipelines.length; i++) {
      const p = this.pipelines[i];
      const wave = Math.sin(this.noisePhase + i * 0.7) * 0.035;
      const leakBoost = p.simulatedLeakActive ? 0.16 : 0;
      const faultBoost = p.simulatedSensorFault ? 1 : 0;

      const inlet = Number((p.nominalFlowM3h * (1.02 + wave + leakBoost * 0.7)).toFixed(2));
      const lossRatio = p.simulatedLeakActive
        ? 0.145 + Math.abs(wave) * 0.4
        : p.historicalConditionScore < 60
          ? 0.085
          : 0.018;
      const outlet = Number(Math.max(15, inlet * (1 - lossRatio)).toFixed(2));
      const consumption = Number(Math.max(10, outlet * (0.955 + wave * 0.3)).toFixed(2));

      let pressure = p.nominalPressureBar - lossRatio * 8.5 + wave * 2.2;
      let pVar = 0.12 + lossRatio * 6.8 + Math.abs(wave) * 1.4;
      let fVar = 3.2 + lossRatio * 170 + Math.abs(wave) * 28;

      if (faultBoost) {
        pressure = Number((p.nominalPressureBar * (this.simulator.tickCount % 2 === 0 ? 0.32 : 1.52)).toFixed(2));
        pVar = 1.68;
      }

      p.inletFlowM3h = inlet;
      p.outletFlowM3h = outlet;
      p.currentFlowM3h = Number(((inlet + outlet) / 2).toFixed(2));
      p.consumptionM3h = consumption;
      p.currentPressureBar = Number(Math.max(0.4, pressure).toFixed(2));
      p.pressureVariationBar = Number(pVar.toFixed(2));
      p.flowVariationM3h = Number(fVar.toFixed(2));

      const sensor = this.sensors.find((s) => s.pipelineId === p.id);
      if (sensor) {
        sensor.status = p.simulatedSensorFault ? 'Fault' : 'Active';
        sensor.lastReadingAt = now;
      }

      this.sensorReadings.push({
        id: `rd-${p.code}-${this.simulator.tickCount}`,
        timestamp: now,
        pipelineId: p.id,
        pipelineCode: p.code,
        zoneId: p.zoneId,
        zoneName: p.zoneName,
        pressureBar: p.currentPressureBar,
        flowRateM3h: p.currentFlowM3h,
        inletFlowM3h: p.inletFlowM3h,
        outletFlowM3h: p.outletFlowM3h,
        consumptionM3h: p.consumptionM3h,
        pressureVariationBar: p.pressureVariationBar,
        flowVariationM3h: p.flowVariationM3h,
        estimatedLossM3h: Number(Math.max(0, p.inletFlowM3h - p.outletFlowM3h).toFixed(2)),
        sensorStatus: p.simulatedSensorFault ? 'Fault' : 'Active',
        dataSource: 'SIMULATED_SENSOR',
      });

      this.evaluatePipelineWithModels(p, now, false);
    }

    // Cap reading ring buffer cleanly
    if (this.sensorReadings.length > 600) {
      this.sensorReadings = this.sensorReadings.slice(-600);
    }
  }

  public startSimulator(): SimulatorStatus {
    this.simulator.running = true;
    if (!this.simTimer) {
      this.simTimer = setInterval(() => {
        if (this.simulator.running) {
          this.stepSimulation();
        }
      }, this.simulator.intervalMs);
      this.simTimer.unref?.();
    }
    return this.simulator;
  }

  public stopSimulator(): SimulatorStatus {
    this.simulator.running = false;
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    return this.simulator;
  }

  public resetSimulator(): SimulatorStatus {
    this.stopSimulator();
    this.zones = createDefaultZones();
    this.pipelines = createDefaultPipelines(this.zones);
    this.sensors = this.buildDefaultSensors(this.pipelines);
    this.sensorReadings = [];
    this.leakagePredictions = [];
    this.anomalies = [];
    this.alerts = [];
    this.simulator.tickCount = 0;
    this.simulator.activeLeakPipelineId = 'pipe-202';
    this.simulator.activeFaultPipelineId = null;
    this.seedInitialOperationalHistory();
    this.startSimulator();
    return this.simulator;
  }

  public toggleSimulatedLeak(pipelineId: string, active: boolean): Pipeline {
    const pipe = this.pipelines.find((p) => p.id === pipelineId);
    if (!pipe) throw new Error('Pipeline not found.');
    pipe.simulatedLeakActive = active;
    if (active) {
      this.simulator.activeLeakPipelineId = pipelineId;
      pipe.currentPressureBar = Number(Math.max(1.4, pipe.nominalPressureBar - 1.55).toFixed(2));
      pipe.inletFlowM3h = Number((pipe.nominalFlowM3h * 1.18).toFixed(2));
      pipe.outletFlowM3h = Number((pipe.nominalFlowM3h * 0.94).toFixed(2));
      pipe.currentFlowM3h = Number(((pipe.inletFlowM3h + pipe.outletFlowM3h) / 2).toFixed(2));
      pipe.pressureVariationBar = 1.28;
      pipe.flowVariationM3h = 33.4;
    } else {
      if (this.simulator.activeLeakPipelineId === pipelineId) {
        this.simulator.activeLeakPipelineId = null;
      }
      pipe.currentPressureBar = pipe.nominalPressureBar;
      pipe.inletFlowM3h = Number((pipe.nominalFlowM3h * 1.02).toFixed(2));
      pipe.outletFlowM3h = Number((pipe.nominalFlowM3h * 0.995).toFixed(2));
      pipe.currentFlowM3h = pipe.nominalFlowM3h;
      pipe.pressureVariationBar = 0.14;
      pipe.flowVariationM3h = 4.2;
    }
    this.evaluatePipelineWithModels(pipe, new Date().toISOString(), true);
    return pipe;
  }

  public toggleSensorFault(pipelineId: string, active: boolean): Pipeline {
    const pipe = this.pipelines.find((p) => p.id === pipelineId);
    if (!pipe) throw new Error('Pipeline not found.');
    pipe.simulatedSensorFault = active;
    this.simulator.activeFaultPipelineId = active ? pipelineId : null;
    if (active) {
      pipe.currentPressureBar = 1.1;
      pipe.pressureVariationBar = 1.72;
    } else {
      pipe.currentPressureBar = pipe.nominalPressureBar;
      pipe.pressureVariationBar = 0.15;
    }
    const sensor = this.sensors.find((s) => s.pipelineId === pipe.id);
    if (sensor) sensor.status = active ? 'Fault' : 'Active';
    this.evaluatePipelineWithModels(pipe, new Date().toISOString(), true);
    return pipe;
  }

  public getDashboardSummary(filters?: { zoneId?: string; pipelineId?: string }): DashboardSummary {
    let targetPipes = this.pipelines;
    if (filters?.zoneId && filters.zoneId !== 'all') {
      targetPipes = targetPipes.filter((p) => p.zoneId === filters.zoneId);
    }
    if (filters?.pipelineId && filters.pipelineId !== 'all') {
      targetPipes = targetPipes.filter((p) => p.id === filters.pipelineId);
    }

    // Aggregate 24h totals from current pipeline rates
    const totalSuppliedM3 = Number(
      targetPipes.reduce((s, p) => s + p.inletFlowM3h * 24, 0).toFixed(1),
    );
    const totalConsumptionM3 = Number(
      targetPipes.reduce((s, p) => s + p.consumptionM3h * 24, 0).toFixed(1),
    );
    const estimatedLossM3 = Number(
      targetPipes.reduce((s, p) => s + Math.max(0, p.inletFlowM3h - p.outletFlowM3h) * 24, 0).toFixed(1),
    );
    const waterLossPct = Number(
      ((estimatedLossM3 / Math.max(1, totalSuppliedM3)) * 100).toFixed(1),
    );

    const activeLeakageAlerts = this.alerts.filter(
      (a) =>
        (a.status === 'New' || a.status === 'Under Investigation') &&
        (!filters?.zoneId || filters.zoneId === 'all' || a.zoneId === filters.zoneId) &&
        (!filters?.pipelineId || filters.pipelineId === 'all' || a.pipelineId === filters.pipelineId),
    ).length;

    const healthyPipelines = targetPipes.filter((p) => p.status === 'Healthy').length;
    const watchPipelines = targetPipes.filter((p) => p.status === 'Watch').length;
    const atRiskPipelines = targetPipes.filter((p) => p.status === 'At Risk').length;
    const criticalPipelines = targetPipes.filter((p) => p.status === 'Critical').length;

    const zoneTotals = this.demandForecaster.getAllZone24hTotals();
    const next24hDemandForecastM3 = Number(
      Object.entries(zoneTotals)
        .filter(([zId]) => !filters?.zoneId || filters.zoneId === 'all' || zId === filters.zoneId)
        .reduce((sum, [, val]) => sum + val, 0)
        .toFixed(1),
    );

    const zoneConsumption = this.zones
      .filter((z) => !filters?.zoneId || filters.zoneId === 'all' || z.id === filters.zoneId)
      .map((z) => {
        const zPipes = targetPipes.filter((p) => p.zoneId === z.id);
        const suppliedM3 = Number(zPipes.reduce((s, p) => s + p.inletFlowM3h * 24, 0).toFixed(1));
        const consumedM3 = Number(zPipes.reduce((s, p) => s + p.consumptionM3h * 24, 0).toFixed(1));
        const lossM3 = Number(
          zPipes.reduce((s, p) => s + Math.max(0, p.inletFlowM3h - p.outletFlowM3h) * 24, 0).toFixed(1),
        );
        const avgPressureBar =
          zPipes.length > 0
            ? Number((zPipes.reduce((s, p) => s + p.currentPressureBar, 0) / zPipes.length).toFixed(2))
            : 0;
        return {
          zoneId: z.id,
          zoneCode: z.code,
          zoneName: z.name,
          suppliedM3,
          consumedM3,
          lossM3,
          avgPressureBar,
        };
      });

    // Aggregate last 16 timestamps into usage trend series
    const filteredReadings = this.sensorReadings.filter(
      (r) =>
        (!filters?.zoneId || filters.zoneId === 'all' || r.zoneId === filters.zoneId) &&
        (!filters?.pipelineId || filters.pipelineId === 'all' || r.pipelineId === filters.pipelineId),
    );
    const byHour = new Map<
      string,
      { supplied: number; consumed: number; loss: number; pSum: number; count: number }
    >();
    for (const r of filteredReadings) {
      const dt = new Date(r.timestamp);
      const bucket = `${String(dt.getUTCHours()).padStart(2, '0')}:00`;
      const prev = byHour.get(bucket) ?? { supplied: 0, consumed: 0, loss: 0, pSum: 0, count: 0 };
      prev.supplied += r.inletFlowM3h;
      prev.consumed += r.consumptionM3h;
      prev.loss += r.estimatedLossM3h;
      prev.pSum += r.pressureBar;
      prev.count += 1;
      byHour.set(bucket, prev);
    }

    const usageTrends = Array.from(byHour.entries())
      .slice(-16)
      .map(([timeLabel, v]) => ({
        timeLabel,
        suppliedM3h: Number((v.supplied / Math.max(1, v.count) * Math.max(1, targetPipes.length)).toFixed(1)),
        consumedM3h: Number((v.consumed / Math.max(1, v.count) * Math.max(1, targetPipes.length)).toFixed(1)),
        lossM3h: Number((v.loss / Math.max(1, v.count) * Math.max(1, targetPipes.length)).toFixed(1)),
        avgPressureBar: Number((v.pSum / Math.max(1, v.count)).toFixed(2)),
      }));

    return {
      totalWaterSuppliedM3: totalSuppliedM3,
      totalConsumptionM3,
      estimatedWaterLossM3: estimatedLossM3,
      waterLossPct,
      activeLeakageAlerts,
      healthyPipelines,
      watchPipelines,
      atRiskPipelines,
      criticalPipelines,
      next24hDemandForecastM3,
      zoneConsumption,
      usageTrends,
      pipelineHealthDistribution: [
        { status: 'Healthy', count: healthyPipelines },
        { status: 'Watch', count: watchPipelines },
        { status: 'At Risk', count: atRiskPipelines },
        { status: 'Critical', count: criticalPipelines },
      ],
      recentAlerts: this.alerts
        .filter(
          (a) =>
            (!filters?.zoneId || filters.zoneId === 'all' || a.zoneId === filters.zoneId) &&
            (!filters?.pipelineId || filters.pipelineId === 'all' || a.pipelineId === filters.pipelineId),
        )
        .slice(0, 6),
      dataSourceLabel: this.simulator.dataSourceLabel,
      lastUpdatedAt: this.simulator.lastTickAt,
    };
  }

  public addPipeline(input: {
    code: string;
    name: string;
    zoneId: string;
    material: PipelineMaterial;
    lengthMeters: number;
    diameterMm: number;
    installYear: number;
    criticality: number;
    nominalPressureBar: number;
    nominalFlowM3h: number;
  }): Pipeline {
    const zone = this.zones.find((z) => z.id === input.zoneId);
    if (!zone) throw new Error('Selected zone does not exist.');
    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(code)) throw new Error('Pipeline ID must use letters, digits, and hyphens.');
    if (this.pipelines.some((p) => p.code === code)) {
      throw new Error(`Pipeline ${code} already exists.`);
    }

    const offset = this.pipelines.length % 6;
    const x = zone.coordinates.x;
    const z = zone.coordinates.z;

    const pipe: Pipeline = {
      id: `pipe-${crypto.randomUUID().slice(0, 6)}`,
      code,
      name: input.name.trim().slice(0, 120),
      zoneId: zone.id,
      zoneName: zone.name,
      material: input.material,
      lengthMeters: Number(input.lengthMeters),
      diameterMm: Number(input.diameterMm),
      installYear: Number(input.installYear),
      criticality: Math.max(1, Math.min(5, Number(input.criticality) || 3)),
      nominalPressureBar: Number(input.nominalPressureBar),
      nominalFlowM3h: Number(input.nominalFlowM3h),
      currentPressureBar: Number(input.nominalPressureBar),
      currentFlowM3h: Number(input.nominalFlowM3h),
      inletFlowM3h: Number((input.nominalFlowM3h * 1.02).toFixed(2)),
      outletFlowM3h: Number((input.nominalFlowM3h * 0.995).toFixed(2)),
      consumptionM3h: Number((input.nominalFlowM3h * 0.96).toFixed(2)),
      pressureVariationBar: 0.14,
      flowVariationM3h: 4.0,
      status: 'Healthy',
      leakProbability: 0.12,
      riskCategory: 'Low',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: new Date().toISOString().slice(0, 10),
      historicalConditionScore: Math.max(40, Math.min(98, 100 - (2026 - Number(input.installYear)) * 1.1)),
      geometry3D: {
        start: [x - 4, -2.2, z - 2],
        mid: [x, -2.3, z + offset * 0.6],
        end: [x + 4, -2.2, z + 2],
        valvePosition: [x, -2.3, z + offset * 0.6],
        depthM: 2.3,
      },
    };

    this.pipelines.push(pipe);
    this.sensors.push({
      id: `sen-${pipe.code.toLowerCase()}`,
      code: `SN-${201 + this.sensors.length}`,
      pipelineId: pipe.id,
      pipelineCode: pipe.code,
      zoneId: zone.id,
      zoneName: zone.name,
      sensorType: 'Flow & Pressure',
      status: 'Active',
      batteryPct: 98,
      lastReadingAt: new Date().toISOString(),
      dataSource: 'SIMULATED_SENSOR',
    });

    this.evaluatePipelineWithModels(pipe, new Date().toISOString(), true);
    return pipe;
  }

  public updatePipeline(
    id: string,
    updates: Partial<{
      name: string;
      zoneId: string;
      material: PipelineMaterial;
      lengthMeters: number;
      diameterMm: number;
      installYear: number;
      criticality: number;
      nominalPressureBar: number;
      nominalFlowM3h: number;
      status: PipelineStatus;
    }>,
  ): Pipeline {
    const pipe = this.pipelines.find((p) => p.id === id);
    if (!pipe) throw new Error('Pipeline not found.');
    if (updates.zoneId) {
      const z = this.zones.find((item) => item.id === updates.zoneId);
      if (!z) throw new Error('Target zone not found.');
      pipe.zoneId = z.id;
      pipe.zoneName = z.name;
    }
    if (updates.name !== undefined) pipe.name = updates.name.trim().slice(0, 120);
    if (updates.material !== undefined) pipe.material = updates.material;
    if (updates.lengthMeters !== undefined) pipe.lengthMeters = Number(updates.lengthMeters);
    if (updates.diameterMm !== undefined) pipe.diameterMm = Number(updates.diameterMm);
    if (updates.installYear !== undefined) pipe.installYear = Number(updates.installYear);
    if (updates.criticality !== undefined) pipe.criticality = Number(updates.criticality);
    if (updates.nominalPressureBar !== undefined) {
      pipe.nominalPressureBar = Number(updates.nominalPressureBar);
      pipe.currentPressureBar = pipe.nominalPressureBar;
    }
    if (updates.nominalFlowM3h !== undefined) {
      pipe.nominalFlowM3h = Number(updates.nominalFlowM3h);
      pipe.currentFlowM3h = pipe.nominalFlowM3h;
    }
    if (updates.status !== undefined) pipe.status = updates.status;

    this.evaluatePipelineWithModels(pipe, new Date().toISOString(), false);
    return pipe;
  }

  public deletePipeline(id: string): void {
    const idx = this.pipelines.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Pipeline not found.');
    this.pipelines.splice(idx, 1);
    this.sensors = this.sensors.filter((s) => s.pipelineId !== id);
  }

  public runCustomLeakagePrediction(input: {
    pipelineId: string;
    pressureBar: number;
    flowRateM3h: number;
    inletFlowM3h: number;
    outletFlowM3h: number;
    consumptionM3h: number;
    pressureVariationBar: number;
    flowVariationM3h: number;
  }): LeakagePrediction {
    const pipe = this.pipelines.find((p) => p.id === input.pipelineId) ?? this.pipelines[0];
    const age = 2026 - pipe.installYear;
    const result = this.randomForest.predictDetailed(
      {
        pressureBar: Number(input.pressureBar),
        flowRateM3h: Number(input.flowRateM3h),
        inletFlowM3h: Number(input.inletFlowM3h),
        outletFlowM3h: Number(input.outletFlowM3h),
        consumptionM3h: Number(input.consumptionM3h),
        pressureVariationBar: Number(input.pressureVariationBar),
        flowVariationM3h: Number(input.flowVariationM3h),
        pipelineAgeYears: age,
        materialRiskIndex: MATERIAL_RISK_INDEX[pipe.material],
      },
      {
        high: this.thresholds.leakHighThreshold,
        critical: this.thresholds.leakCriticalThreshold,
      },
    );

    const pred: LeakagePrediction = {
      id: `pred-${crypto.randomUUID().slice(0, 8)}`,
      pipelineId: pipe.id,
      pipelineCode: pipe.code,
      pipelineName: pipe.name,
      zoneId: pipe.zoneId,
      zoneName: pipe.zoneName,
      leakProbability: result.leakProbability,
      riskCategory: result.riskCategory,
      detectedAt: new Date().toISOString(),
      pressureBar: Number(input.pressureBar),
      flowRateM3h: Number(input.flowRateM3h),
      inletFlowM3h: Number(input.inletFlowM3h),
      outletFlowM3h: Number(input.outletFlowM3h),
      consumptionM3h: Number(input.consumptionM3h),
      contributingFeatures: result.contributingFeatures,
      modelName: this.randomForest.metrics.modelName,
      dataSource: 'SIMULATED_SENSOR',
    };

    this.leakagePredictions.unshift(pred);
    if (this.leakagePredictions.length > 80) this.leakagePredictions.length = 80;
    return pred;
  }

  public updateAnomalyStatus(id: string, reviewStatus: AlertStatus): AnomalyRecord {
    const record = this.anomalies.find((a) => a.id === id);
    if (!record) throw new Error('Anomaly record not found.');
    record.reviewStatus = reviewStatus;
    return record;
  }

  public updateAlertStatus(id: string, status: AlertStatus, actorEmail: string): AlertItem {
    const alert = this.alerts.find((a) => a.id === id);
    if (!alert) throw new Error('Alert not found.');
    alert.status = status;
    alert.updatedAt = new Date().toISOString();
    alert.acknowledgedBy = actorEmail;
    return alert;
  }

  public getForecast(zoneId: string, horizon: '24h' | '7d'): DemandForecastSummary {
    return this.demandForecaster.forecastZone(zoneId, horizon);
  }

  public getShortageAnalysis(): ShortageZoneAnalysis[] {
    const totals = this.demandForecaster.getAllZone24hTotals();
    return computeAreaShortageAnalysis(
      this.zones,
      totals,
      this.pipelines,
      this.thresholds.shortageDeficitPercent,
    );
  }

  public getInspectionRecommendations(): InspectionRecommendation[] {
    return computeInspectionRecommendations(this.pipelines, this.anomalies, this.alerts);
  }

  public importCsvReadings(csvText: string): { importedCount: number; flaggedLeaks: number } {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      throw new Error('CSV must include a header row and at least one data row.');
    }
    if (lines.length > 501) {
      throw new Error('CSV upload limited to 500 rows per batch.');
    }

    const header = lines[0].toLowerCase().split(',').map((h) => h.trim());
    const idxPipe = header.findIndex((h) => h.includes('pipeline'));
    const idxPressure = header.findIndex((h) => h.includes('pressure'));
    const idxInlet = header.findIndex((h) => h.includes('inlet'));
    const idxOutlet = header.findIndex((h) => h.includes('outlet'));
    const idxCons = header.findIndex((h) => h.includes('consumption'));

    if (idxPressure === -1 || idxInlet === -1 || idxOutlet === -1) {
      throw new Error(
        'CSV headers must include pipeline_code, pressure_bar, inlet_flow_m3h, outlet_flow_m3h, and consumption_m3h.',
      );
    }

    let importedCount = 0;
    let flaggedLeaks = 0;
    const now = new Date().toISOString();

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const pipeCode = idxPipe >= 0 ? cols[idxPipe]?.toUpperCase() : this.pipelines[0].code;
      const pipe =
        this.pipelines.find((p) => p.code === pipeCode) ?? this.pipelines[i % this.pipelines.length];
      const pressureBar = Number(cols[idxPressure]);
      const inletFlowM3h = Number(cols[idxInlet]);
      const outletFlowM3h = Number(cols[idxOutlet]);
      const consumptionM3h = idxCons >= 0 ? Number(cols[idxCons]) : Number((outletFlowM3h * 0.95).toFixed(2));

      if (
        !Number.isFinite(pressureBar) ||
        !Number.isFinite(inletFlowM3h) ||
        !Number.isFinite(outletFlowM3h)
      ) {
        continue;
      }

      const flowRateM3h = Number(((inletFlowM3h + outletFlowM3h) / 2).toFixed(2));
      const reading: SensorReading = {
        id: `imp-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: now,
        pipelineId: pipe.id,
        pipelineCode: pipe.code,
        zoneId: pipe.zoneId,
        zoneName: pipe.zoneName,
        pressureBar,
        flowRateM3h,
        inletFlowM3h,
        outletFlowM3h,
        consumptionM3h: Number.isFinite(consumptionM3h) ? consumptionM3h : outletFlowM3h,
        pressureVariationBar: Number(Math.abs(pipe.nominalPressureBar - pressureBar).toFixed(2)),
        flowVariationM3h: Number(Math.abs(inletFlowM3h - outletFlowM3h).toFixed(2)),
        estimatedLossM3h: Number(Math.max(0, inletFlowM3h - outletFlowM3h).toFixed(2)),
        sensorStatus: 'Active',
        dataSource: 'IMPORTED_DATASET',
      };
      this.sensorReadings.push(reading);

      const rf = this.randomForest.predictDetailed({
        pressureBar,
        flowRateM3h,
        inletFlowM3h,
        outletFlowM3h,
        consumptionM3h: reading.consumptionM3h,
        pressureVariationBar: reading.pressureVariationBar,
        flowVariationM3h: reading.flowVariationM3h,
        pipelineAgeYears: 2026 - pipe.installYear,
        materialRiskIndex: MATERIAL_RISK_INDEX[pipe.material],
      });

      if (rf.riskCategory === 'High' || rf.riskCategory === 'Critical') {
        flaggedLeaks++;
      }

      this.leakagePredictions.unshift({
        id: `pred-imp-${crypto.randomUUID().slice(0, 6)}`,
        pipelineId: pipe.id,
        pipelineCode: pipe.code,
        pipelineName: pipe.name,
        zoneId: pipe.zoneId,
        zoneName: pipe.zoneName,
        leakProbability: rf.leakProbability,
        riskCategory: rf.riskCategory,
        detectedAt: now,
        pressureBar,
        flowRateM3h,
        inletFlowM3h,
        outletFlowM3h,
        consumptionM3h: reading.consumptionM3h,
        contributingFeatures: rf.contributingFeatures,
        modelName: this.randomForest.metrics.modelName,
        dataSource: 'IMPORTED_DATASET',
      });
      importedCount++;
    }

    if (importedCount === 0) {
      throw new Error('No valid numeric rows were found in the CSV payload.');
    }

    return { importedCount, flaggedLeaks };
  }

  public updateThresholds(
    next: Partial<SystemThresholds>,
    actorEmail: string,
  ): SystemThresholds {
    const merged: SystemThresholds = {
      leakHighThreshold: Number(next.leakHighThreshold ?? this.thresholds.leakHighThreshold),
      leakCriticalThreshold: Number(
        next.leakCriticalThreshold ?? this.thresholds.leakCriticalThreshold,
      ),
      anomalyThreshold: Number(next.anomalyThreshold ?? this.thresholds.anomalyThreshold),
      minPressureBar: Number(next.minPressureBar ?? this.thresholds.minPressureBar),
      shortageDeficitPercent: Number(
        next.shortageDeficitPercent ?? this.thresholds.shortageDeficitPercent,
      ),
      updatedAt: new Date().toISOString(),
      updatedBy: actorEmail,
    };

    if (merged.leakHighThreshold >= merged.leakCriticalThreshold) {
      throw new Error('High risk threshold must be lower than Critical risk threshold.');
    }

    this.thresholds = merged;
    // Re-classify existing pipelines with updated thresholds
    for (const pipe of this.pipelines) {
      pipe.riskCategory = classifyRiskCategory(
        pipe.leakProbability,
        merged.leakHighThreshold,
        merged.leakCriticalThreshold,
      );
      pipe.status = this.statusFromRisk(pipe.riskCategory, pipe.simulatedLeakActive, pipe.simulatedSensorFault);
    }
    return this.thresholds;
  }

  public recordAudit(
    actorEmail: string,
    actorRole: UserRole,
    action: string,
    target: string,
    detail: string,
  ): void {
    this.auditLogs.unshift({
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      actorEmail,
      actorRole,
      action,
      target,
      detail,
    });
    if (this.auditLogs.length > 120) this.auditLogs.length = 120;
  }

  public buildCsvReport(reportType: string): { filename: string; csv: string } {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (reportType === 'pipelines') {
      const headers = [
        'Pipeline Code',
        'Name',
        'Zone',
        'Material',
        'Length (m)',
        'Diameter (mm)',
        'Install Year',
        'Pressure (bar)',
        'Flow (m3/h)',
        'Status',
        'Leak Probability',
        'Risk Category',
      ];
      const rows = this.pipelines.map((p) =>
        [
          p.code,
          p.name,
          p.zoneName,
          p.material,
          p.lengthMeters,
          p.diameterMm,
          p.installYear,
          p.currentPressureBar,
          p.currentFlowM3h,
          p.status,
          p.leakProbability,
          p.riskCategory,
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );
      return {
        filename: `aquasentinel-pipeline-health-${dateStamp}.csv`,
        csv: [headers.join(','), ...rows].join('\n'),
      };
    }

    if (reportType === 'leakage') {
      const headers = [
        'Detected At',
        'Pipeline Code',
        'Zone',
        'Leak Probability',
        'Risk Category',
        'Pressure (bar)',
        'Inlet (m3/h)',
        'Outlet (m3/h)',
        'Model',
        'Data Source',
      ];
      const rows = this.leakagePredictions.map((p) =>
        [
          p.detectedAt,
          p.pipelineCode,
          p.zoneName,
          p.leakProbability,
          p.riskCategory,
          p.pressureBar,
          p.inletFlowM3h,
          p.outletFlowM3h,
          p.modelName,
          p.dataSource,
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );
      return {
        filename: `aquasentinel-leakage-risk-${dateStamp}.csv`,
        csv: [headers.join(','), ...rows].join('\n'),
      };
    }

    if (reportType === 'anomalies') {
      const headers = [
        'Detected At',
        'Zone',
        'Pipeline',
        'Anomaly Type',
        'Score',
        'Severity',
        'Review Status',
        'Explanation',
      ];
      const rows = this.anomalies.map((a) =>
        [
          a.detectedAt,
          a.zoneName,
          a.pipelineCode,
          a.anomalyType,
          a.anomalyScore,
          a.severity,
          a.reviewStatus,
          a.explanation,
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );
      return {
        filename: `aquasentinel-anomalies-${dateStamp}.csv`,
        csv: [headers.join(','), ...rows].join('\n'),
      };
    }

    if (reportType === 'demand') {
      const headers = [
        'Zone',
        'District Type',
        'Predicted 24h Demand (m3)',
        'Available Supply (m3/day)',
        'Estimated Deficit (m3/day)',
        'Shortage Probability',
        'Risk Category',
      ];
      const shortage = this.getShortageAnalysis();
      const rows = shortage.map((s) =>
        [
          s.zoneName,
          s.districtType,
          s.predictedDailyDemandM3,
          s.availableSupplyM3Day,
          s.estimatedDeficitM3Day,
          s.shortageProbability,
          s.riskCategory,
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );
      return {
        filename: `aquasentinel-demand-shortage-${dateStamp}.csv`,
        csv: [headers.join(','), ...rows].join('\n'),
      };
    }

    // Default: consumption summary (daily/weekly/monthly)
    const mult = reportType === 'monthly' ? 30 : reportType === 'weekly' ? 7 : 1;
    const summary = this.getDashboardSummary();
    const headers = [
      'Zone Code',
      'Zone Name',
      `Supplied (${reportType} m3)`,
      `Consumed (${reportType} m3)`,
      `Estimated Loss (${reportType} m3)`,
      'Avg Pressure (bar)',
      'Data Source',
    ];
    const rows = summary.zoneConsumption.map((z) =>
      [
        z.zoneCode,
        z.zoneName,
        Number((z.suppliedM3 * mult).toFixed(1)),
        Number((z.consumedM3 * mult).toFixed(1)),
        Number((z.lossM3 * mult).toFixed(1)),
        z.avgPressureBar,
        'SIMULATED_TELEMETRY',
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
    return {
      filename: `aquasentinel-consumption-${reportType}-${dateStamp}.csv`,
      csv: [headers.join(','), ...rows].join('\n'),
    };
  }

  public getModelEvaluationOverview(): {
    classification: ClassificationMetrics;
    anomaly: AnomalyModelMetrics;
    forecasting: {
      zoneName: string;
      xgboost: DemandForecastSummary['xgboostMetrics'];
      baseline: DemandForecastSummary['baselineMetrics'];
    };
  } {
    const centralForecast = this.demandForecaster.forecastZone('zone-central', '24h');
    return {
      classification: this.randomForest.metrics,
      anomaly: this.isolationForest.metrics,
      forecasting: {
        zoneName: centralForecast.zoneName,
        xgboost: centralForecast.xgboostMetrics,
        baseline: centralForecast.baselineMetrics,
      },
    };
  }
}
