import type {
  AlertItem,
  AnomalyRecord,
  InspectionRecommendation,
  Pipeline,
  RiskCategory,
  ShortageZoneAnalysis,
  Zone,
} from '../types/domain.ts';

export function computeAreaShortageAnalysis(
  zones: Zone[],
  zone24hForecastM3: Record<string, number>,
  pipelines: Pipeline[],
  shortageDeficitThresholdPct = 5,
): ShortageZoneAnalysis[] {
  const analyses: ShortageZoneAnalysis[] = zones.map((zone) => {
    const baseForecast = zone24hForecastM3[zone.id] ?? zone.baseDemandM3h * 24;
    // Account for estimated active leakage losses reducing net deliverable supply in this zone
    const zonePipes = pipelines.filter((p) => p.zoneId === zone.id);
    const activeLossM3Day = zonePipes.reduce(
      (sum, p) => sum + Math.max(0, p.inletFlowM3h - p.outletFlowM3h) * 24,
      0,
    );
    const netAvailableSupply = Math.max(
      100,
      Number((zone.currentSupplyM3Day - activeLossM3Day * 0.45).toFixed(1)),
    );
    const predictedDailyDemandM3 = Number(baseForecast.toFixed(1));
    const estimatedDeficitM3Day = Number(
      Math.max(0, predictedDailyDemandM3 - netAvailableSupply).toFixed(1),
    );
    const utilizationRatio = predictedDailyDemandM3 / Math.max(1, netAvailableSupply);
    const deficitPct = Number(
      Math.max(0, ((predictedDailyDemandM3 - netAvailableSupply) / Math.max(1, predictedDailyDemandM3)) * 100).toFixed(1),
    );

    // Calibrated probability based on demand-to-supply utilization ratio
    const shortageProbability = Number(
      Math.max(0.04, Math.min(0.96, 1 / (1 + Math.exp(-(utilizationRatio - 0.96) * 14)))).toFixed(3),
    );

    let riskCategory: RiskCategory = 'Low';
    if (deficitPct >= shortageDeficitThresholdPct * 2 || shortageProbability >= 0.78) {
      riskCategory = 'Critical';
    } else if (deficitPct >= shortageDeficitThresholdPct || shortageProbability >= 0.58) {
      riskCategory = 'High';
    } else if (utilizationRatio >= 0.88 || shortageProbability >= 0.35) {
      riskCategory = 'Medium';
    }

    let recommendedAction = 'Maintain standard reservoir scheduling and periodic meter audits.';
    if (riskCategory === 'Critical') {
      recommendedAction =
        'Initiate pressure-zone balancing, open Westgate cross-tie interconnect, and prioritize leak repair on high-loss mains.';
    } else if (riskCategory === 'High') {
      recommendedAction =
        'Review peak-hour pumping allocation and inspect district metering valves before evening demand crest.';
    } else if (riskCategory === 'Medium') {
      recommendedAction =
        'Monitor reservoir storage buffers during 18:00–21:00 peak window and verify inlet flow meters.';
    }

    return {
      zoneId: zone.id,
      zoneCode: zone.code,
      zoneName: zone.name,
      districtType: zone.districtType,
      predictedDailyDemandM3,
      availableSupplyM3Day: netAvailableSupply,
      estimatedDeficitM3Day,
      deficitPct,
      shortageProbability,
      riskCategory,
      rank: 0,
      recommendedAction,
      supportingDataNote: `Derived from 24h XGBoost demand projection (${predictedDailyDemandM3.toFixed(0)} m³/d) vs. net deliverable capacity (${netAvailableSupply.toFixed(0)} m³/d after simulated distribution losses).`,
    };
  });

  return analyses
    .sort((a, b) => b.shortageProbability - a.shortageProbability || b.estimatedDeficitM3Day - a.estimatedDeficitM3Day)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export function computeInspectionRecommendations(
  pipelines: Pipeline[],
  anomalies: AnomalyRecord[],
  alerts: AlertItem[],
): InspectionRecommendation[] {
  const recs: InspectionRecommendation[] = pipelines.map((pipe) => {
    const pipeAnomalies = anomalies.filter(
      (a) => a.pipelineId === pipe.id && a.reviewStatus !== 'False Alarm' && a.reviewStatus !== 'Resolved',
    );
    const maxAnomaly = pipeAnomalies.reduce((max, a) => Math.max(max, a.anomalyScore), 0);
    const pipeAlertCount = alerts.filter(
      (al) => al.pipelineId === pipe.id && al.status !== 'False Alarm',
    ).length;

    const age = 2026 - pipe.installYear;
    const conditionRisk = Math.min(1, (100 - pipe.historicalConditionScore) / 100);
    const criticalityNorm = pipe.criticality / 5;
    const alertNorm = Math.min(1, pipeAlertCount / 5);

    // Weighted multi-factor prioritisation (0 - 100)
    const priorityScore = Number(
      Math.min(
        100,
        (pipe.leakProbability * 0.40 +
          maxAnomaly * 0.22 +
          conditionRisk * 0.16 +
          criticalityNorm * 0.12 +
          alertNorm * 0.10) *
          100,
      ).toFixed(1),
    );

    const priorityTier: RiskCategory =
      priorityScore >= 72
        ? 'Critical'
        : priorityScore >= 52
          ? 'High'
          : priorityScore >= 32
            ? 'Medium'
            : 'Low';

    const reasons: string[] = [];
    if (pipe.leakProbability >= 0.65) {
      reasons.push(
        `Random Forest leakage probability elevated at ${(pipe.leakProbability * 100).toFixed(1)}% (${pipe.riskCategory} risk).`,
      );
    }
    const flowDelta = Math.max(0, pipe.inletFlowM3h - pipe.outletFlowM3h);
    if (flowDelta > 10) {
      reasons.push(
        `Sustained inlet-to-outlet flow discrepancy of ${flowDelta.toFixed(1)} m³/h with ${pipe.pressureVariationBar.toFixed(2)} bar pressure variance.`,
      );
    }
    if (maxAnomaly >= 0.6) {
      reasons.push(
        `Isolation Forest flagged active anomaly score (${maxAnomaly.toFixed(2)}) across ${pipeAnomalies.length} open event(s).`,
      );
    }
    if (age >= 30 || pipe.historicalConditionScore <= 60) {
      reasons.push(
        `Aging ${pipe.material} asset (${age} years old, condition index ${pipe.historicalConditionScore}/100) increases structural failure likelihood.`,
      );
    }
    if (pipe.criticality >= 4) {
      reasons.push(`High asset criticality (Tier ${pipe.criticality}/5) serving ${pipe.zoneName}.`);
    }
    if (reasons.length === 0) {
      reasons.push(
        `Routine preventive inspection schedule; hydraulic telemetry remains within nominal bounds (${pipe.currentPressureBar.toFixed(2)} bar).`,
      );
    }

    const recommendedWindow =
      priorityTier === 'Critical'
        ? 'Immediate Dispatch (Within 12 Hours)'
        : priorityTier === 'High'
          ? 'Priority Field Audit (Within 48 Hours)'
          : priorityTier === 'Medium'
            ? 'Scheduled Inspection (Within 14 Days)'
            : 'Routine Quarterly Cycle';

    return {
      rank: 0,
      pipelineId: pipe.id,
      pipelineCode: pipe.code,
      pipelineName: pipe.name,
      zoneId: pipe.zoneId,
      zoneName: pipe.zoneName,
      priorityScore,
      priorityTier,
      leakRiskScore: Number((pipe.leakProbability * 100).toFixed(1)),
      anomalySeverityScore: Number((maxAnomaly * 100).toFixed(1)),
      conditionRiskScore: Number((conditionRisk * 100).toFixed(1)),
      assetCriticality: pipe.criticality,
      historicalAlertCount: pipeAlertCount,
      reasons,
      recommendedWindow,
      locationDisclaimer:
        'Segment-level risk prioritisation based on district meter & pressure telemetry; field acoustic correlation is required to pinpoint exact physical leak coordinates.',
    };
  });

  return recs
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .map((r, idx) => ({ ...r, rank: idx + 1 }));
}
