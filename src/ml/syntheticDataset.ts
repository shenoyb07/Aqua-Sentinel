import type { Pipeline, PipelineMaterial, Zone } from '../types/domain.ts';

export const MATERIAL_RISK_INDEX: Record<PipelineMaterial, number> = {
  HDPE: 0.18,
  PVC: 0.25,
  'Ductile Iron': 0.35,
  Steel: 0.42,
  'Cast Iron': 0.72,
  'Asbestos Cement': 0.85,
};

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDefaultZones(): Zone[] {
  return [
    {
      id: 'zone-north',
      code: 'Z-01',
      name: 'North Ridge Residential',
      districtType: 'Residential',
      populationServed: 48200,
      supplyCapacityM3Day: 8400,
      currentSupplyM3Day: 8150,
      baseDemandM3h: 318,
      elevationM: 64,
      coordinates: { x: -12, z: -10 },
    },
    {
      id: 'zone-central',
      code: 'Z-02',
      name: 'Central Commercial Basin',
      districtType: 'Commercial',
      populationServed: 62500,
      supplyCapacityM3Day: 11200,
      currentSupplyM3Day: 10900,
      baseDemandM3h: 448,
      elevationM: 28,
      coordinates: { x: 0, z: -2 },
    },
    {
      id: 'zone-harbor',
      code: 'Z-03',
      name: 'Harbor Industrial Port',
      districtType: 'Industrial',
      populationServed: 19400,
      supplyCapacityM3Day: 9600,
      currentSupplyM3Day: 9100,
      baseDemandM3h: 392,
      elevationM: 8,
      coordinates: { x: 13, z: 7 },
    },
    {
      id: 'zone-east',
      code: 'Z-04',
      name: 'Eastside Civic District',
      districtType: 'Civic',
      populationServed: 36800,
      supplyCapacityM3Day: 6900,
      currentSupplyM3Day: 6600,
      baseDemandM3h: 256,
      elevationM: 34,
      coordinates: { x: 11, z: -9 },
    },
    {
      id: 'zone-south',
      code: 'Z-05',
      name: 'South Valley Estates',
      districtType: 'Residential',
      populationServed: 54100,
      supplyCapacityM3Day: 8100,
      currentSupplyM3Day: 7650,
      baseDemandM3h: 334,
      elevationM: 19,
      coordinates: { x: -6, z: 11 },
    },
    {
      id: 'zone-west',
      code: 'Z-06',
      name: 'Westgate Treatment Corridor',
      districtType: 'Mixed',
      populationServed: 28900,
      supplyCapacityM3Day: 7800,
      currentSupplyM3Day: 7550,
      baseDemandM3h: 268,
      elevationM: 42,
      coordinates: { x: -14, z: 3 },
    },
  ];
}

export function createDefaultPipelines(zones: Zone[]): Pipeline[] {
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const zName = (id: string) => zoneById.get(id)?.name ?? id;

  return [
    {
      id: 'pipe-101',
      code: 'PL-101',
      name: 'North Main Trunk Feeder',
      zoneId: 'zone-north',
      zoneName: zName('zone-north'),
      material: 'Ductile Iron',
      lengthMeters: 2450,
      diameterMm: 600,
      installYear: 2004,
      criticality: 5,
      nominalPressureBar: 4.8,
      nominalFlowM3h: 185,
      currentPressureBar: 4.72,
      currentFlowM3h: 186.4,
      inletFlowM3h: 188.9,
      outletFlowM3h: 184.8,
      consumptionM3h: 181.2,
      pressureVariationBar: 0.14,
      flowVariationM3h: 4.1,
      status: 'Healthy',
      leakProbability: 0.12,
      riskCategory: 'Low',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-09-14',
      historicalConditionScore: 88,
      geometry3D: {
        start: [-16, -2.1, -12],
        mid: [-10, -2.1, -9],
        end: [-4, -2.1, -5],
        valvePosition: [-10, -2.1, -9],
        depthM: 2.1,
      },
    },
    {
      id: 'pipe-102',
      code: 'PL-102',
      name: 'Highland Distribution Lateral',
      zoneId: 'zone-north',
      zoneName: zName('zone-north'),
      material: 'Cast Iron',
      lengthMeters: 1620,
      diameterMm: 300,
      installYear: 1984,
      criticality: 4,
      nominalPressureBar: 4.2,
      nominalFlowM3h: 132,
      currentPressureBar: 3.15,
      currentFlowM3h: 151.6,
      inletFlowM3h: 164.8,
      outletFlowM3h: 136.4,
      consumptionM3h: 129.0,
      pressureVariationBar: 0.92,
      flowVariationM3h: 22.8,
      status: 'At Risk',
      leakProbability: 0.78,
      riskCategory: 'High',
      simulatedLeakActive: true,
      simulatedSensorFault: false,
      lastInspectionDate: '2025-11-08',
      historicalConditionScore: 54,
      geometry3D: {
        start: [-10, -2.1, -9],
        mid: [-8, -2.3, -13],
        end: [-2, -2.3, -12],
        valvePosition: [-6, -2.3, -12.6],
        depthM: 2.3,
      },
    },
    {
      id: 'pipe-201',
      code: 'PL-201',
      name: 'Central Civic Loop West',
      zoneId: 'zone-central',
      zoneName: zName('zone-central'),
      material: 'Ductile Iron',
      lengthMeters: 1980,
      diameterMm: 500,
      installYear: 2011,
      criticality: 5,
      nominalPressureBar: 4.6,
      nominalFlowM3h: 240,
      currentPressureBar: 4.55,
      currentFlowM3h: 242.1,
      inletFlowM3h: 245.5,
      outletFlowM3h: 240.3,
      consumptionM3h: 236.4,
      pressureVariationBar: 0.16,
      flowVariationM3h: 5.2,
      status: 'Healthy',
      leakProbability: 0.15,
      riskCategory: 'Low',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-10-21',
      historicalConditionScore: 91,
      geometry3D: {
        start: [-4, -2.1, -5],
        mid: [0, -2.2, -2],
        end: [4, -2.1, -4],
        valvePosition: [0, -2.2, -2],
        depthM: 2.2,
      },
    },
    {
      id: 'pipe-202',
      code: 'PL-202',
      name: 'Market Square Sub-Main',
      zoneId: 'zone-central',
      zoneName: zName('zone-central'),
      material: 'Asbestos Cement',
      lengthMeters: 1340,
      diameterMm: 250,
      installYear: 1979,
      criticality: 4,
      nominalPressureBar: 4.1,
      nominalFlowM3h: 198,
      currentPressureBar: 2.74,
      currentFlowM3h: 229.4,
      inletFlowM3h: 248.2,
      outletFlowM3h: 206.5,
      consumptionM3h: 195.8,
      pressureVariationBar: 1.24,
      flowVariationM3h: 31.6,
      status: 'Critical',
      leakProbability: 0.91,
      riskCategory: 'Critical',
      simulatedLeakActive: true,
      simulatedSensorFault: false,
      lastInspectionDate: '2025-08-19',
      historicalConditionScore: 42,
      geometry3D: {
        start: [0, -2.2, -2],
        mid: [1.5, -2.5, 3],
        end: [5, -2.4, 5],
        valvePosition: [2.2, -2.45, 3.6],
        depthM: 2.5,
      },
    },
    {
      id: 'pipe-301',
      code: 'PL-301',
      name: 'Harbor Industrial Conduit A',
      zoneId: 'zone-harbor',
      zoneName: zName('zone-harbor'),
      material: 'Steel',
      lengthMeters: 3100,
      diameterMm: 700,
      installYear: 1996,
      criticality: 5,
      nominalPressureBar: 5.2,
      nominalFlowM3h: 225,
      currentPressureBar: 4.48,
      currentFlowM3h: 238.5,
      inletFlowM3h: 249.4,
      outletFlowM3h: 231.0,
      consumptionM3h: 224.2,
      pressureVariationBar: 0.58,
      flowVariationM3h: 14.5,
      status: 'Watch',
      leakProbability: 0.49,
      riskCategory: 'Medium',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-06-03',
      historicalConditionScore: 69,
      geometry3D: {
        start: [5, -2.4, 5],
        mid: [10, -2.6, 6],
        end: [16, -2.6, 9],
        valvePosition: [10, -2.6, 6],
        depthM: 2.6,
      },
    },
    {
      id: 'pipe-302',
      code: 'PL-302',
      name: 'Drydock Return Line',
      zoneId: 'zone-harbor',
      zoneName: zName('zone-harbor'),
      material: 'Cast Iron',
      lengthMeters: 1490,
      diameterMm: 350,
      installYear: 1988,
      criticality: 3,
      nominalPressureBar: 4.5,
      nominalFlowM3h: 162,
      currentPressureBar: 3.42,
      currentFlowM3h: 181.2,
      inletFlowM3h: 194.6,
      outletFlowM3h: 168.4,
      consumptionM3h: 160.1,
      pressureVariationBar: 0.86,
      flowVariationM3h: 19.7,
      status: 'At Risk',
      leakProbability: 0.74,
      riskCategory: 'High',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-01-12',
      historicalConditionScore: 57,
      geometry3D: {
        start: [10, -2.6, 6],
        mid: [12, -2.7, 11],
        end: [7, -2.7, 13],
        valvePosition: [11.2, -2.7, 11.4],
        depthM: 2.7,
      },
    },
    {
      id: 'pipe-401',
      code: 'PL-401',
      name: 'Eastside Civic Express Main',
      zoneId: 'zone-east',
      zoneName: zName('zone-east'),
      material: 'HDPE',
      lengthMeters: 2180,
      diameterMm: 450,
      installYear: 2019,
      criticality: 4,
      nominalPressureBar: 4.4,
      nominalFlowM3h: 148,
      currentPressureBar: 4.38,
      currentFlowM3h: 149.2,
      inletFlowM3h: 151.0,
      outletFlowM3h: 148.4,
      consumptionM3h: 146.5,
      pressureVariationBar: 0.11,
      flowVariationM3h: 2.8,
      status: 'Healthy',
      leakProbability: 0.08,
      riskCategory: 'Low',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-11-02',
      historicalConditionScore: 95,
      geometry3D: {
        start: [4, -2.1, -4],
        mid: [9, -2.0, -7],
        end: [15, -2.0, -10],
        valvePosition: [9, -2.0, -7],
        depthM: 2.0,
      },
    },
    {
      id: 'pipe-402',
      code: 'PL-402',
      name: 'University Campus Feeder',
      zoneId: 'zone-east',
      zoneName: zName('zone-east'),
      material: 'PVC',
      lengthMeters: 1120,
      diameterMm: 250,
      installYear: 2015,
      criticality: 3,
      nominalPressureBar: 4.1,
      nominalFlowM3h: 112,
      currentPressureBar: 4.02,
      currentFlowM3h: 114.4,
      inletFlowM3h: 116.1,
      outletFlowM3h: 113.5,
      consumptionM3h: 111.0,
      pressureVariationBar: 0.18,
      flowVariationM3h: 3.6,
      status: 'Healthy',
      leakProbability: 0.14,
      riskCategory: 'Low',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-08-29',
      historicalConditionScore: 90,
      geometry3D: {
        start: [9, -2.0, -7],
        mid: [13, -2.1, -3],
        end: [16, -2.1, 1],
        valvePosition: [13, -2.1, -3],
        depthM: 2.1,
      },
    },
    {
      id: 'pipe-501',
      code: 'PL-501',
      name: 'South Valley Trunk Line',
      zoneId: 'zone-south',
      zoneName: zName('zone-south'),
      material: 'Ductile Iron',
      lengthMeters: 2640,
      diameterMm: 500,
      installYear: 2001,
      criticality: 4,
      nominalPressureBar: 4.3,
      nominalFlowM3h: 194,
      currentPressureBar: 3.74,
      currentFlowM3h: 204.5,
      inletFlowM3h: 214.2,
      outletFlowM3h: 198.4,
      consumptionM3h: 192.6,
      pressureVariationBar: 0.52,
      flowVariationM3h: 13.4,
      status: 'Watch',
      leakProbability: 0.46,
      riskCategory: 'Medium',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-04-17',
      historicalConditionScore: 73,
      geometry3D: {
        start: [1.5, -2.5, 3],
        mid: [-3, -2.4, 8],
        end: [-8, -2.4, 13],
        valvePosition: [-3, -2.4, 8],
        depthM: 2.4,
      },
    },
    {
      id: 'pipe-502',
      code: 'PL-502',
      name: 'Meadowbrook Ring Main',
      zoneId: 'zone-south',
      zoneName: zName('zone-south'),
      material: 'Cast Iron',
      lengthMeters: 1780,
      diameterMm: 300,
      installYear: 1986,
      criticality: 3,
      nominalPressureBar: 3.9,
      nominalFlowM3h: 142,
      currentPressureBar: 2.98,
      currentFlowM3h: 159.4,
      inletFlowM3h: 171.2,
      outletFlowM3h: 146.9,
      consumptionM3h: 140.4,
      pressureVariationBar: 0.78,
      flowVariationM3h: 18.2,
      status: 'At Risk',
      leakProbability: 0.69,
      riskCategory: 'High',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2025-12-03',
      historicalConditionScore: 60,
      geometry3D: {
        start: [-3, -2.4, 8],
        mid: [1, -2.5, 12],
        end: [7, -2.7, 13],
        valvePosition: [2, -2.55, 12.2],
        depthM: 2.5,
      },
    },
    {
      id: 'pipe-601',
      code: 'PL-601',
      name: 'Westgate Reservoir Outfall',
      zoneId: 'zone-west',
      zoneName: zName('zone-west'),
      material: 'Steel',
      lengthMeters: 2890,
      diameterMm: 800,
      installYear: 2014,
      criticality: 5,
      nominalPressureBar: 5.4,
      nominalFlowM3h: 268,
      currentPressureBar: 5.34,
      currentFlowM3h: 270.4,
      inletFlowM3h: 273.1,
      outletFlowM3h: 269.2,
      consumptionM3h: 264.8,
      pressureVariationBar: 0.13,
      flowVariationM3h: 4.5,
      status: 'Healthy',
      leakProbability: 0.11,
      riskCategory: 'Low',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-10-05',
      historicalConditionScore: 93,
      geometry3D: {
        start: [-17, -1.9, 4],
        mid: [-10, -2.0, 2],
        end: [-4, -2.1, -5],
        valvePosition: [-10, -2.0, 2],
        depthM: 2.0,
      },
    },
    {
      id: 'pipe-602',
      code: 'PL-602',
      name: 'Westgate Cross-Tie Interconnect',
      zoneId: 'zone-west',
      zoneName: zName('zone-west'),
      material: 'HDPE',
      lengthMeters: 1540,
      diameterMm: 400,
      installYear: 2021,
      criticality: 4,
      nominalPressureBar: 4.9,
      nominalFlowM3h: 158,
      currentPressureBar: 4.86,
      currentFlowM3h: 159.8,
      inletFlowM3h: 161.2,
      outletFlowM3h: 158.9,
      consumptionM3h: 156.4,
      pressureVariationBar: 0.1,
      flowVariationM3h: 3.1,
      status: 'Healthy',
      leakProbability: 0.07,
      riskCategory: 'Low',
      simulatedLeakActive: false,
      simulatedSensorFault: false,
      lastInspectionDate: '2026-11-18',
      historicalConditionScore: 97,
      geometry3D: {
        start: [-10, -2.0, 2],
        mid: [-7, -2.2, 6],
        end: [-3, -2.4, 8],
        valvePosition: [-7, -2.2, 6],
        depthM: 2.2,
      },
    },
  ];
}

export interface SyntheticHydraulicSample {
  timestamp: string;
  hourIndex: number;
  hourOfDay: number;
  dayOfWeek: number;
  tempC: number;
  pipelineId: string;
  zoneId: string;
  pressureBar: number;
  flowRateM3h: number;
  inletFlowM3h: number;
  outletFlowM3h: number;
  flowImbalanceRatio: number;
  consumptionM3h: number;
  pressureVariationBar: number;
  flowVariationM3h: number;
  pipelineAgeYears: number;
  materialRiskIndex: number;
  isLeak: 0 | 1;
  isAnomaly: 0 | 1;
  anomalyKind: 'None' | 'Unexpected Consumption' | 'Abnormal Pressure Drop' | 'Sudden Flow Variation' | 'Sensor Abnormality';
}

export interface ZoneHourlyDemandRow {
  timestamp: string;
  hourIndex: number;
  hourOfDay: number;
  dayOfWeek: number;
  isWeekend: number;
  tempC: number;
  zoneId: string;
  demandM3h: number;
  supplyM3h: number;
}

export function diurnalMultiplier(hour: number, isWeekend: boolean): number {
  // Authentic municipal bimodal water demand curve: morning peak (~8h) & evening peak (~19h), low night flow (2-4h)
  const morningPeak = Math.exp(-Math.pow((hour - (isWeekend ? 9.5 : 7.8)) / 2.6, 2)) * 0.34;
  const eveningPeak = Math.exp(-Math.pow((hour - 19.2) / 3.1, 2)) * 0.38;
  const nightTrough = -Math.exp(-Math.pow((hour - 3.2) / 2.2, 2)) * 0.32;
  const weekendShift = isWeekend ? 0.04 : 0;
  return Math.max(0.55, 0.88 + morningPeak + eveningPeak + nightTrough + weekendShift);
}

/**
 * Generates a reproducible synthetic chronological dataset (30 days x 24 hours = 720 steps)
 * for training and evaluating ML models. Clearly tagged as synthetic development data.
 */
export function generateSyntheticDataset(seed = 20261209): {
  datasetLabel: string;
  hydraulicSamples: SyntheticHydraulicSample[];
  zoneDemandSeries: Record<string, ZoneHourlyDemandRow[]>;
} {
  const rng = createSeededRng(seed);
  const zones = createDefaultZones();
  const pipelines = createDefaultPipelines(zones);
  const totalHours = 30 * 24; // 720 chronological hours
  const startEpoch = Date.UTC(2026, 10, 9, 0, 0, 0); // 2026-11-09 00:00 UTC

  const hydraulicSamples: SyntheticHydraulicSample[] = [];
  const zoneDemandSeries: Record<string, ZoneHourlyDemandRow[]> = {};
  for (const z of zones) {
    zoneDemandSeries[z.id] = [];
  }

  for (let h = 0; h < totalHours; h++) {
    const ts = new Date(startEpoch + h * 3600_000);
    const hourOfDay = ts.getUTCHours();
    const dayOfWeek = ts.getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const tempC = 17 + 5.5 * Math.sin(((hourOfDay - 9) / 24) * Math.PI * 2) + 2.2 * Math.sin((h / 168) * Math.PI * 2) + (rng() - 0.5) * 1.4;
    const diurnal = diurnalMultiplier(hourOfDay, isWeekend);

    // Zone hourly demand rows (for XGBoost & Holt-Winters)
    for (const z of zones) {
      const tempEffect = 1 + Math.max(0, (tempC - 18) * 0.012);
      const drift = 1 + (h / totalHours) * 0.03; // gentle 3% seasonal growth
      const noise = 1 + (rng() - 0.5) * 0.06;
      const demandM3h = Number((z.baseDemandM3h * diurnal * tempEffect * drift * noise).toFixed(2));
      const supplyM3h = Number((demandM3h * (1.06 + rng() * 0.04)).toFixed(2));
      zoneDemandSeries[z.id].push({
        timestamp: ts.toISOString(),
        hourIndex: h,
        hourOfDay,
        dayOfWeek,
        isWeekend: isWeekend ? 1 : 0,
        tempC: Number(tempC.toFixed(1)),
        zoneId: z.id,
        demandM3h,
        supplyM3h,
      });
    }

    // Pipeline hydraulic samples every 3 hours (240 steps x 12 pipelines = 2,880 labeled observations)
    if (h % 3 === 0) {
      for (const p of pipelines) {
        const age = 2026 - p.installYear;
        const matRisk = MATERIAL_RISK_INDEX[p.material];
        const ageFactor = Math.min(1, age / 50);

        // Determine synthetic leak event grounded in pipe age/material + controlled episodes
        const leakBaseProb = 0.03 + ageFactor * 0.14 + matRisk * 0.14;
        const episodicLeak =
          (p.id === 'pipe-202' && h >= 420 && h <= 710) ||
          (p.id === 'pipe-102' && h >= 500 && h <= 690) ||
          (p.id === 'pipe-302' && h >= 180 && h <= 270) ||
          (p.id === 'pipe-502' && h >= 580 && h <= 640);
        const isLeak: 0 | 1 = episodicLeak || rng() < leakBaseProb ? 1 : 0;

        let isAnomaly: 0 | 1 = 0;
        let anomalyKind: SyntheticHydraulicSample['anomalyKind'] = 'None';

        const baseFlow = p.nominalFlowM3h * diurnal * (0.95 + rng() * 0.1);
        let inletFlow = baseFlow * (1.015 + rng() * 0.025);
        let outletFlow = baseFlow * (0.985 + rng() * 0.022);
        let consumption = baseFlow * (0.94 + rng() * 0.045);
        let pressure = p.nominalPressureBar - (diurnal - 0.85) * 0.38 + (rng() - 0.5) * 0.28;
        let pressureVar = 0.08 + rng() * 0.22;
        let flowVar = 2.0 + rng() * 6.5;

        // Occasional non-leak municipal transient (hydrant flush or pump changeover)
        if (isLeak === 0 && rng() < 0.032) {
          const transientLoss = inletFlow * (0.045 + rng() * 0.055);
          outletFlow = Math.max(20, inletFlow - transientLoss);
          pressure -= 0.35 + rng() * 0.45;
          pressureVar += 0.28 + rng() * 0.35;
          flowVar += 7 + rng() * 10;
        }

        if (isLeak === 1) {
          // Mix of incipient micro-leaks (harder to separate) and full bursts
          const isIncipient = rng() < 0.22;
          const leakSeverity = isIncipient ? 0.035 + rng() * 0.045 : 0.085 + rng() * 0.14;
          const leakLoss = inletFlow * leakSeverity;
          inletFlow += leakLoss * 0.65;
          outletFlow = Math.max(20, inletFlow - leakLoss);
          pressure -= (isIncipient ? 0.22 : 0.55) + leakSeverity * 4.2 + rng() * 0.25;
          pressureVar += (isIncipient ? 0.16 : 0.42) + rng() * 0.55;
          flowVar += (isIncipient ? 4.5 : 10) + rng() * 16;
        }

        // Inject synthetic anomaly patterns (~6% of samples)
        const anomalyRoll = rng();
        if (isLeak === 1 && anomalyRoll < 0.35) {
          isAnomaly = 1;
          anomalyKind = 'Abnormal Pressure Drop';
        } else if (anomalyRoll < 0.025) {
          isAnomaly = 1;
          anomalyKind = 'Unexpected Consumption';
          consumption *= 1.65 + rng() * 0.45;
          inletFlow *= 1.48;
          flowVar += 24 + rng() * 14;
        } else if (anomalyRoll < 0.045) {
          isAnomaly = 1;
          anomalyKind = 'Sudden Flow Variation';
          flowVar += 28 + rng() * 16;
          pressureVar += 0.7 + rng() * 0.4;
        } else if (anomalyRoll < 0.055) {
          isAnomaly = 1;
          anomalyKind = 'Sensor Abnormality';
          pressure = Math.max(0.2, pressure * (rng() > 0.5 ? 1.55 : 0.35));
          pressureVar += 1.4;
        }

        const flowRate = (inletFlow + outletFlow) / 2;
        const imbalance = Math.max(0, (inletFlow - outletFlow) / Math.max(1, inletFlow));

        hydraulicSamples.push({
          timestamp: ts.toISOString(),
          hourIndex: h,
          hourOfDay,
          dayOfWeek,
          tempC: Number(tempC.toFixed(1)),
          pipelineId: p.id,
          zoneId: p.zoneId,
          pressureBar: Number(Math.max(0.2, pressure).toFixed(2)),
          flowRateM3h: Number(flowRate.toFixed(2)),
          inletFlowM3h: Number(inletFlow.toFixed(2)),
          outletFlowM3h: Number(outletFlow.toFixed(2)),
          flowImbalanceRatio: Number(imbalance.toFixed(4)),
          consumptionM3h: Number(consumption.toFixed(2)),
          pressureVariationBar: Number(pressureVar.toFixed(2)),
          flowVariationM3h: Number(flowVar.toFixed(2)),
          pipelineAgeYears: age,
          materialRiskIndex: matRisk,
          isLeak,
          isAnomaly,
          anomalyKind,
        });
      }
    }
  }

  return {
    datasetLabel: 'Reproducible Synthetic Municipal Hydraulic Dataset (30-Day Chronological Simulation)',
    hydraulicSamples,
    zoneDemandSeries,
  };
}
