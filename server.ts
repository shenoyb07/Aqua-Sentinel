import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { AuthStore } from './src/server/authStore.ts';
import { WaterNetworkStore } from './src/server/waterStore.ts';
import type { AlertStatus, AuthUser, PipelineMaterial, UserRole, Zone } from './src/types/domain.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthedRequest extends Request {
  authUser?: AuthUser;
  authToken?: string;
}

const VALID_MATERIALS: PipelineMaterial[] = [
  'Ductile Iron',
  'HDPE',
  'PVC',
  'Cast Iron',
  'Steel',
  'Asbestos Cement',
];

const VALID_ALERT_STATUSES: AlertStatus[] = [
  'New',
  'Under Investigation',
  'Resolved',
  'False Alarm',
];

export function createApp(autoStartSimulator = true) {
  const app = express();
  const authStore = new AuthStore();
  const store = new WaterNetworkStore(autoStartSimulator);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Strict same-origin / safe headers (never wildcard CORS on authenticated APIs)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (origin && host && (origin.includes(String(host)) || origin.startsWith('http://localhost:'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const user = authStore.verifySession(token);
    if (!user) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    req.authUser = user;
    req.authToken = token;
    next();
  };

  const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || req.authUser.role !== 'Administrator') {
      res.status(403).json({ error: 'Administrator privileges are required for this action.' });
      return;
    }
    next();
  };

  // ==================== PUBLIC ENDPOINTS ====================

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'AquaSentinel API', timestamp: new Date().toISOString() });
  });

  app.get('/api/public/overview', (_req, res) => {
    const dashboard = store.getDashboardSummary();
    const evaluations = store.getModelEvaluationOverview();
    res.json({
      demonstrationStats: {
        zonesMonitored: store.zones.length,
        pipelinesMonitored: store.pipelines.length,
        totalSuppliedM3Day: dashboard.totalWaterSuppliedM3,
        estimatedLossPct: dashboard.waterLossPct,
        activeAlerts: dashboard.activeLeakageAlerts,
        label: 'Demonstration metrics derived from AquaSentinel synthetic municipal simulator',
      },
      pipelinesPreview: store.pipelines.slice(0, 6),
      evaluations,
    });
  });

  app.post('/api/contact', (req, res) => {
    const { name, email, organization, message } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Please provide your full name.' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please provide a valid work email address.' });
      return;
    }
    if (typeof message !== 'string' || message.trim().length < 10) {
      res.status(400).json({ error: 'Please include a short message (at least 10 characters).' });
      return;
    }
    const entry = {
      id: `msg-${Date.now()}`,
      name: name.trim().slice(0, 100),
      email: email.trim().slice(0, 160),
      organization: typeof organization === 'string' ? organization.trim().slice(0, 120) : '',
      message: message.trim().slice(0, 1000),
      submittedAt: new Date().toISOString(),
    };
    store.contactMessages.unshift(entry);
    res.status(201).json({ ok: true, id: entry.id, submittedAt: entry.submittedAt });
  });

  // ==================== AUTH ENDPOINTS ====================

  app.get('/api/auth/status', (_req, res) => {
    res.json({
      localAdminSetupRequired: authStore.isLocalAdminSetupRequired(),
    });
  });

  app.post('/api/auth/admin-bootstrap', (req, res) => {
    try {
      const { email, displayName, password } = req.body ?? {};
      const result = authStore.claimLocalAdmin(String(email ?? ''), String(displayName ?? ''), String(password ?? ''));
      store.recordAudit(result.user.email, result.user.role, 'ADMIN_BOOTSTRAP', 'Auth', 'Initial local administrator credentials configured.');
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  app.post('/api/auth/register', (req, res) => {
    try {
      const { email, password, displayName, department } = req.body ?? {};
      const result = authStore.register({
        email: String(email ?? ''),
        password: String(password ?? ''),
        displayName: String(displayName ?? ''),
        department: typeof department === 'string' ? department : undefined,
      });
      store.recordAudit(result.user.email, result.user.role, 'USER_REGISTER', result.user.email, 'New Water Management Officer registered.');
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const { email, password } = req.body ?? {};
      const result = authStore.login(String(email ?? ''), String(password ?? ''));
      store.recordAudit(result.user.email, result.user.role, 'USER_LOGIN', result.user.email, 'Operator authenticated via local credentials.');
      res.json(result);
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Invalid credentials.' });
    }
  });

  app.post('/api/auth/demo', (req, res) => {
    const requestedRole = req.body?.role === 'Water Management Officer' ? 'Water Management Officer' : 'Administrator';
    const result = authStore.createDemoSession(requestedRole);
    store.recordAudit(result.user.email, result.user.role, 'DEMO_SESSION', result.user.role, 'Entered simulated control centre sandbox session.');
    res.json(result);
  });

  app.post('/api/auth/firebase-exchange', (req, res) => {
    try {
      const { uid, email, displayName } = req.body ?? {};
      const result = authStore.exchangeFirebaseProfile({
        uid: String(uid ?? ''),
        email: String(email ?? ''),
        displayName: String(displayName ?? 'Utility Operator'),
      });
      store.recordAudit(result.user.email, result.user.role, 'GOOGLE_LOGIN', result.user.email, 'Authenticated via Firebase Google Auth.');
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to exchange session.' });
    }
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    try {
      const { email } = req.body ?? {};
      const result = authStore.requestPasswordReset(String(email ?? ''));
      res.json({
        message: 'Password reset code generated for local account verification.',
        resetCode: result.resetCode,
        expiresAt: result.expiresAt,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to initiate password reset.' });
    }
  });

  app.post('/api/auth/reset-password', (req, res) => {
    try {
      const { email, resetCode, newPassword } = req.body ?? {};
      authStore.completePasswordReset(
        String(email ?? ''),
        String(resetCode ?? ''),
        String(newPassword ?? ''),
      );
      res.json({ message: 'Password updated successfully. You may now sign in.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Password reset failed.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken) authStore.revokeSession(req.authToken);
    res.json({ ok: true });
  });

  // ==================== DASHBOARD & MONITORING ====================

  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const zoneId = typeof req.query.zoneId === 'string' ? req.query.zoneId : undefined;
    const pipelineId = typeof req.query.pipelineId === 'string' ? req.query.pipelineId : undefined;
    res.json({
      summary: store.getDashboardSummary({ zoneId, pipelineId }),
      zones: store.zones,
      pipelines: store.pipelines,
      simulator: store.simulator,
    });
  });

  app.get('/api/monitoring', requireAuth, (req: AuthedRequest, res) => {
    const zoneId = typeof req.query.zoneId === 'string' ? req.query.zoneId : 'all';
    const pipelineId = typeof req.query.pipelineId === 'string' ? req.query.pipelineId : 'all';

    const readings = store.sensorReadings
      .filter(
        (r) =>
          (zoneId === 'all' || r.zoneId === zoneId) &&
          (pipelineId === 'all' || r.pipelineId === pipelineId),
      )
      .slice(-120);

    const sensors = store.sensors.filter(
      (s) =>
        (zoneId === 'all' || s.zoneId === zoneId) &&
        (pipelineId === 'all' || s.pipelineId === pipelineId),
    );

    res.json({
      simulator: store.simulator,
      sensors,
      readings,
      zones: store.zones,
      pipelines: store.pipelines,
    });
  });

  app.post('/api/simulator/:action', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const action = req.params.action;
    try {
      if (action === 'start') {
        const status = store.startSimulator();
        store.recordAudit(req.authUser!.email, req.authUser!.role, 'SIMULATOR_START', 'Sensor Simulator', 'Started simulated sensor telemetry stream.');
        res.json({ simulator: status });
        return;
      }
      if (action === 'stop') {
        const status = store.stopSimulator();
        store.recordAudit(req.authUser!.email, req.authUser!.role, 'SIMULATOR_STOP', 'Sensor Simulator', 'Paused simulated sensor telemetry stream.');
        res.json({ simulator: status });
        return;
      }
      if (action === 'step') {
        store.stepSimulation();
        res.json({ simulator: store.simulator, pipelines: store.pipelines });
        return;
      }
      if (action === 'reset') {
        const status = store.resetSimulator();
        store.recordAudit(req.authUser!.email, req.authUser!.role, 'SIMULATOR_RESET', 'Sensor Simulator', 'Reset simulated telemetry network to baseline state.');
        res.json({ simulator: status });
        return;
      }
      if (action === 'leak') {
        const { pipelineId, active } = req.body ?? {};
        const pipe = store.toggleSimulatedLeak(String(pipelineId ?? ''), Boolean(active));
        store.recordAudit(
          req.authUser!.email,
          req.authUser!.role,
          active ? 'SIMULATE_LEAK_START' : 'SIMULATE_LEAK_CLEAR',
          pipe.code,
          `${active ? 'Injected' : 'Cleared'} controlled leak simulation on ${pipe.name}.`,
        );
        res.json({ pipeline: pipe, simulator: store.simulator });
        return;
      }
      if (action === 'fault') {
        const { pipelineId, active } = req.body ?? {};
        const pipe = store.toggleSensorFault(String(pipelineId ?? ''), Boolean(active));
        store.recordAudit(
          req.authUser!.email,
          req.authUser!.role,
          active ? 'SIMULATE_FAULT_START' : 'SIMULATE_FAULT_CLEAR',
          pipe.code,
          `${active ? 'Injected' : 'Cleared'} controlled sensor fault on ${pipe.code}.`,
        );
        res.json({ pipeline: pipe, simulator: store.simulator });
        return;
      }
      res.status(400).json({ error: 'Unknown simulator action.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Simulator action failed.' });
    }
  });

  // ==================== ZONES & PIPELINES CRUD ====================

  app.get('/api/zones', requireAuth, (_req, res) => {
    res.json({ zones: store.zones });
  });

  app.post('/api/zones', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const { code, name, districtType, populationServed, supplyCapacityM3Day } = req.body ?? {};
    if (!code || !name) {
      res.status(400).json({ error: 'Zone code and name are required.' });
      return;
    }
    const newZone = {
      id: `zone-${String(code).toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString(36).slice(-3)}`,
      code: String(code).trim().toUpperCase().slice(0, 12),
      name: String(name).trim().slice(0, 80),
      districtType: (['Residential', 'Commercial', 'Industrial', 'Civic', 'Mixed'].includes(districtType)
        ? districtType
        : 'Mixed') as Zone['districtType'],
      populationServed: Math.max(100, Number(populationServed) || 25000),
      supplyCapacityM3Day: Math.max(500, Number(supplyCapacityM3Day) || 7500),
      currentSupplyM3Day: Math.max(500, Number(supplyCapacityM3Day) || 7200),
      baseDemandM3h: Math.max(40, Math.round((Number(supplyCapacityM3Day) || 7500) / 26)),
      elevationM: 25,
      coordinates: { x: (store.zones.length % 3 - 1) * 10, z: 6 },
    };
    store.zones.push(newZone);
    store.recordAudit(req.authUser!.email, req.authUser!.role, 'ZONE_CREATE', newZone.code, `Created water distribution zone ${newZone.name}.`);
    res.status(201).json({ zone: newZone });
  });

  app.get('/api/pipelines', requireAuth, (req: AuthedRequest, res) => {
    const zoneId = typeof req.query.zoneId === 'string' ? req.query.zoneId : 'all';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const items = store.pipelines.filter((p) => {
      if (zoneId !== 'all' && p.zoneId !== zoneId) return false;
      if (status !== 'all' && p.status !== status) return false;
      if (
        search &&
        !p.code.toLowerCase().includes(search) &&
        !p.name.toLowerCase().includes(search) &&
        !p.zoneName.toLowerCase().includes(search) &&
        !p.material.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

    res.json({ pipelines: items, zones: store.zones });
  });

  app.get('/api/pipelines/:id', requireAuth, (req: AuthedRequest, res) => {
    const pipe = store.pipelines.find((p) => p.id === req.params.id);
    if (!pipe) {
      res.status(404).json({ error: 'Pipeline not found.' });
      return;
    }
    const readings = store.sensorReadings.filter((r) => r.pipelineId === pipe.id).slice(-24);
    const predictions = store.leakagePredictions.filter((pr) => pr.pipelineId === pipe.id).slice(0, 10);
    res.json({ pipeline: pipe, readings, predictions });
  });

  app.post('/api/pipelines', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const b = req.body ?? {};
      if (!VALID_MATERIALS.includes(b.material)) {
        res.status(400).json({ error: 'Select a valid pipeline material.' });
        return;
      }
      const pipe = store.addPipeline({
        code: String(b.code ?? ''),
        name: String(b.name ?? ''),
        zoneId: String(b.zoneId ?? ''),
        material: b.material,
        lengthMeters: Number(b.lengthMeters),
        diameterMm: Number(b.diameterMm),
        installYear: Number(b.installYear),
        criticality: Number(b.criticality ?? 3),
        nominalPressureBar: Number(b.nominalPressureBar ?? 4.4),
        nominalFlowM3h: Number(b.nominalFlowM3h ?? 160),
      });
      store.recordAudit(req.authUser!.email, req.authUser!.role, 'PIPELINE_CREATE', pipe.code, `Added pipeline ${pipe.name} in ${pipe.zoneName}.`);
      res.status(201).json({ pipeline: pipe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create pipeline.' });
    }
  });

  app.put('/api/pipelines/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const pipe = store.updatePipeline(String(req.params.id), req.body ?? {});
      store.recordAudit(req.authUser!.email, req.authUser!.role, 'PIPELINE_UPDATE', pipe.code, `Updated specifications for ${pipe.name}.`);
      res.json({ pipeline: pipe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update pipeline.' });
    }
  });

  app.delete('/api/pipelines/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const target = store.pipelines.find((p) => p.id === id);
      store.deletePipeline(id);
      store.recordAudit(req.authUser!.email, req.authUser!.role, 'PIPELINE_DELETE', target?.code ?? id, `Removed pipeline ${target?.name ?? id}.`);
      res.json({ ok: true });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Pipeline not found.' });
    }
  });

  // ==================== ML MODULES ====================

  app.get('/api/ml/leakage', requireAuth, (_req, res) => {
    res.json({
      metrics: store.randomForest.metrics,
      predictions: store.leakagePredictions,
      pipelines: store.pipelines,
      thresholds: store.thresholds,
    });
  });

  app.post('/api/ml/leakage/predict', requireAuth, (req: AuthedRequest, res) => {
    try {
      const b = req.body ?? {};
      const prediction = store.runCustomLeakagePrediction({
        pipelineId: String(b.pipelineId ?? store.pipelines[0].id),
        pressureBar: Number(b.pressureBar),
        flowRateM3h: Number(b.flowRateM3h),
        inletFlowM3h: Number(b.inletFlowM3h),
        outletFlowM3h: Number(b.outletFlowM3h),
        consumptionM3h: Number(b.consumptionM3h),
        pressureVariationBar: Number(b.pressureVariationBar),
        flowVariationM3h: Number(b.flowVariationM3h),
      });
      store.recordAudit(
        req.authUser!.email,
        req.authUser!.role,
        'LEAKAGE_INFERENCE',
        prediction.pipelineCode,
        `Ran Random Forest inference: ${(prediction.leakProbability * 100).toFixed(1)}% (${prediction.riskCategory}).`,
      );
      res.status(201).json({ prediction });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Prediction failed.' });
    }
  });

  app.get('/api/ml/anomalies', requireAuth, (_req, res) => {
    res.json({
      metrics: store.isolationForest.metrics,
      anomalies: store.anomalies,
      zones: store.zones,
    });
  });

  app.patch('/api/ml/anomalies/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const status = req.body?.reviewStatus as AlertStatus;
      if (!VALID_ALERT_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Invalid review status.' });
        return;
      }
      const updated = store.updateAnomalyStatus(String(req.params.id), status);
      store.recordAudit(
        req.authUser!.email,
        req.authUser!.role,
        'ANOMALY_REVIEW',
        updated.pipelineCode,
        `Marked anomaly ${updated.id} as ${status}.`,
      );
      res.json({ anomaly: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Anomaly not found.' });
    }
  });

  app.get('/api/ml/forecast', requireAuth, (req: AuthedRequest, res) => {
    const zoneId = typeof req.query.zoneId === 'string' ? req.query.zoneId : 'zone-central';
    const horizon = req.query.horizon === '7d' ? '7d' : '24h';
    const forecast = store.getForecast(zoneId, horizon);
    res.json({ forecast, zones: store.zones });
  });

  app.get('/api/ml/shortage', requireAuth, (_req, res) => {
    res.json({
      shortageAnalysis: store.getShortageAnalysis(),
      thresholds: store.thresholds,
      datasetLabel: store.datasetLabel,
    });
  });

  // ==================== ALERTS & INSPECTIONS ====================

  app.get('/api/alerts', requireAuth, (req: AuthedRequest, res) => {
    const severity = typeof req.query.severity === 'string' ? req.query.severity : 'all';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const filtered = store.alerts.filter((a) => {
      if (severity !== 'all' && a.severity !== severity) return false;
      if (status !== 'all' && a.status !== status) return false;
      if (
        search &&
        !a.title.toLowerCase().includes(search) &&
        !a.pipelineCode.toLowerCase().includes(search) &&
        !a.zoneName.toLowerCase().includes(search) &&
        !a.description.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

    res.json({
      alerts: filtered,
      unreadCount: store.alerts.filter((a) => a.status === 'New').length,
    });
  });

  app.patch('/api/alerts/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const status = req.body?.status as AlertStatus;
      if (!VALID_ALERT_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Invalid alert status.' });
        return;
      }
      const updated = store.updateAlertStatus(String(req.params.id), status, req.authUser!.email);
      store.recordAudit(
        req.authUser!.email,
        req.authUser!.role,
        'ALERT_STATUS_UPDATE',
        updated.code,
        `Updated alert ${updated.code} status to ${status}.`,
      );
      res.json({ alert: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Alert not found.' });
    }
  });

  app.get('/api/inspections', requireAuth, (_req, res) => {
    res.json({
      recommendations: store.getInspectionRecommendations(),
      generatedAt: new Date().toISOString(),
    });
  });

  // ==================== REPORTS & ADMIN ====================

  app.get('/api/reports/export', requireAuth, (req: AuthedRequest, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : 'daily';
    const { filename, csv } = store.buildCsvReport(type);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  app.get('/api/reports/summary', requireAuth, (_req, res) => {
    res.json({
      dashboard: store.getDashboardSummary(),
      evaluations: store.getModelEvaluationOverview(),
      shortage: store.getShortageAnalysis(),
      inspections: store.getInspectionRecommendations().slice(0, 6),
      anomaliesCount: store.anomalies.length,
      generatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    res.json({
      users: authStore.listUsers(),
      zones: store.zones,
      pipelines: store.pipelines,
      thresholds: store.thresholds,
      auditLogs: store.auditLogs,
      simulator: store.simulator,
      evaluations: store.getModelEvaluationOverview(),
      contactMessages: store.contactMessages,
    });
  });

  app.patch('/api/admin/users/:id/role', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const role = req.body?.role as UserRole;
      const updated = authStore.updateUserRole(String(req.params.id), role);
      store.recordAudit(
        req.authUser!.email,
        req.authUser!.role,
        'USER_ROLE_CHANGE',
        updated.email,
        `Updated operator role to ${updated.role}.`,
      );
      res.json({ user: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Role update failed.' });
    }
  });

  app.put('/api/admin/thresholds', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const updated = store.updateThresholds(req.body ?? {}, req.authUser!.email);
      store.recordAudit(
        req.authUser!.email,
        req.authUser!.role,
        'THRESHOLDS_UPDATE',
        'System Thresholds',
        `Updated leakHigh=${updated.leakHighThreshold}, leakCritical=${updated.leakCriticalThreshold}, anomaly=${updated.anomalyThreshold}, minPressure=${updated.minPressureBar} bar.`,
      );
      res.json({ thresholds: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Threshold update failed.' });
    }
  });

  app.post('/api/admin/import-csv', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const csvText = String(req.body?.csvText ?? '');
      const result = store.importCsvReadings(csvText);
      store.recordAudit(
        req.authUser!.email,
        req.authUser!.role,
        'DATASET_CSV_IMPORT',
        'Telemetry Import',
        `Imported ${result.importedCount} sensor rows (${result.flaggedLeaks} elevated-risk records flagged by Random Forest).`,
      );
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'CSV import failed.' });
    }
  });

  return { app, store, authStore };
}

async function startServer() {
  const { app } = createApp(true);
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AquaSentinel full-stack server running on http://0.0.0.0:${port}`);
  });
}

// Only start listening when executed directly (not when imported by unit tests)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start AquaSentinel server:', err);
    process.exit(1);
  });
}
