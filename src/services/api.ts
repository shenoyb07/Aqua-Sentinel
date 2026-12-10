import type {
  AlertItem,
  AlertStatus,
  AnomalyModelMetrics,
  AnomalyRecord,
  AuditLogEntry,
  AuthUser,
  ClassificationMetrics,
  DashboardSummary,
  DemandForecastSummary,
  InspectionRecommendation,
  LeakagePrediction,
  Pipeline,
  PipelineMaterial,
  Sensor,
  SensorReading,
  ShortageZoneAnalysis,
  SimulatorStatus,
  SystemThresholds,
  UserRole,
  Zone,
} from '../types/domain';

// In-memory session token (never stored in localStorage/sessionStorage for security)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(path, { ...init, headers });
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (contentType.includes('application/json')) {
      const errBody = await response.json().catch(() => ({}));
      if (errBody?.error) message = errBody.error;
    }
    throw new Error(message);
  }
  if (contentType.includes('text/csv')) {
    return (await response.text()) as unknown as T;
  }
  return (await response.json()) as T;
}

export const api = {
  // Public
  getPublicOverview: () =>
    apiRequest<{
      demonstrationStats: {
        zonesMonitored: number;
        pipelinesMonitored: number;
        totalSuppliedM3Day: number;
        estimatedLossPct: number;
        activeAlerts: number;
        label: string;
      };
      pipelinesPreview: Pipeline[];
      evaluations: {
        classification: ClassificationMetrics;
        anomaly: AnomalyModelMetrics;
        forecasting: {
          zoneName: string;
          xgboost: DemandForecastSummary['xgboostMetrics'];
          baseline: DemandForecastSummary['baselineMetrics'];
        };
      };
    }>('/api/public/overview'),

  submitContact: (payload: {
    name: string;
    email: string;
    organization: string;
    message: string;
  }) =>
    apiRequest<{ ok: boolean; id: string; submittedAt: string }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Auth
  getAuthStatus: () => apiRequest<{ localAdminSetupRequired: boolean }>('/api/auth/status'),

  claimLocalAdmin: (payload: { email: string; displayName: string; password: string }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/admin-bootstrap', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: {
    email: string;
    password: string;
    displayName: string;
    department: string;
  }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  enterDemoSession: (role: UserRole = 'Administrator') =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  exchangeFirebaseProfile: (payload: { uid: string; email: string; displayName: string }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/firebase-exchange', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (email: string) =>
    apiRequest<{ message: string; resetCode: string; expiresAt: string }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      },
    ),

  resetPassword: (payload: { email: string; resetCode: string; newPassword: string }) =>
    apiRequest<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Dashboard & Monitoring
  getDashboard: (params?: { zoneId?: string; pipelineId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.zoneId) qs.set('zoneId', params.zoneId);
    if (params?.pipelineId) qs.set('pipelineId', params.pipelineId);
    return apiRequest<{
      summary: DashboardSummary;
      zones: Zone[];
      pipelines: Pipeline[];
      simulator: SimulatorStatus;
    }>(`/api/dashboard?${qs.toString()}`);
  },

  getMonitoring: (params?: { zoneId?: string; pipelineId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.zoneId) qs.set('zoneId', params.zoneId);
    if (params?.pipelineId) qs.set('pipelineId', params.pipelineId);
    return apiRequest<{
      simulator: SimulatorStatus;
      sensors: Sensor[];
      readings: SensorReading[];
      zones: Zone[];
      pipelines: Pipeline[];
    }>(`/api/monitoring?${qs.toString()}`);
  },

  simulatorAction: (
    action: 'start' | 'stop' | 'step' | 'reset' | 'leak' | 'fault',
    body?: Record<string, unknown>,
  ) =>
    apiRequest<{ simulator: SimulatorStatus; pipeline?: Pipeline }>(`/api/simulator/${action}`, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),

  // Pipelines & Zones
  getPipelines: (params?: { zoneId?: string; status?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.zoneId) qs.set('zoneId', params.zoneId);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    return apiRequest<{ pipelines: Pipeline[]; zones: Zone[] }>(`/api/pipelines?${qs.toString()}`);
  },

  createPipeline: (payload: {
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
  }) =>
    apiRequest<{ pipeline: Pipeline }>('/api/pipelines', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePipeline: (id: string, payload: Partial<Pipeline>) =>
    apiRequest<{ pipeline: Pipeline }>(`/api/pipelines/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deletePipeline: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/pipelines/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createZone: (payload: {
    code: string;
    name: string;
    districtType: string;
    populationServed: number;
    supplyCapacityM3Day: number;
  }) =>
    apiRequest<{ zone: Zone }>('/api/zones', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ML Endpoints
  getLeakageData: () =>
    apiRequest<{
      metrics: ClassificationMetrics;
      predictions: LeakagePrediction[];
      pipelines: Pipeline[];
      thresholds: SystemThresholds;
    }>('/api/ml/leakage'),

  runLeakagePrediction: (payload: {
    pipelineId: string;
    pressureBar: number;
    flowRateM3h: number;
    inletFlowM3h: number;
    outletFlowM3h: number;
    consumptionM3h: number;
    pressureVariationBar: number;
    flowVariationM3h: number;
  }) =>
    apiRequest<{ prediction: LeakagePrediction }>('/api/ml/leakage/predict', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAnomalies: () =>
    apiRequest<{
      metrics: AnomalyModelMetrics;
      anomalies: AnomalyRecord[];
      zones: Zone[];
    }>('/api/ml/anomalies'),

  updateAnomalyStatus: (id: string, reviewStatus: AlertStatus) =>
    apiRequest<{ anomaly: AnomalyRecord }>(`/api/ml/anomalies/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ reviewStatus }),
    }),

  getForecast: (zoneId: string, horizon: '24h' | '7d') =>
    apiRequest<{ forecast: DemandForecastSummary; zones: Zone[] }>(
      `/api/ml/forecast?zoneId=${encodeURIComponent(zoneId)}&horizon=${horizon}`,
    ),

  getShortageAnalysis: () =>
    apiRequest<{
      shortageAnalysis: ShortageZoneAnalysis[];
      thresholds: SystemThresholds;
      datasetLabel: string;
    }>('/api/ml/shortage'),

  // Alerts & Inspections
  getAlerts: (params?: { severity?: string; status?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.severity) qs.set('severity', params.severity);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    return apiRequest<{ alerts: AlertItem[]; unreadCount: number }>(`/api/alerts?${qs.toString()}`);
  },

  updateAlertStatus: (id: string, status: AlertStatus) =>
    apiRequest<{ alert: AlertItem }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  getInspections: () =>
    apiRequest<{ recommendations: InspectionRecommendation[]; generatedAt: string }>(
      '/api/inspections',
    ),

  // Reports & Admin
  getReportsSummary: () =>
    apiRequest<{
      dashboard: DashboardSummary;
      evaluations: {
        classification: ClassificationMetrics;
        anomaly: AnomalyModelMetrics;
        forecasting: {
          zoneName: string;
          xgboost: DemandForecastSummary['xgboostMetrics'];
          baseline: DemandForecastSummary['baselineMetrics'];
        };
      };
      shortage: ShortageZoneAnalysis[];
      inspections: InspectionRecommendation[];
      anomaliesCount: number;
      generatedAt: string;
    }>('/api/reports/summary'),

  downloadCsvReport: (type: string) =>
    apiRequest<string>(`/api/reports/export?type=${encodeURIComponent(type)}`),

  getAdminOverview: () =>
    apiRequest<{
      users: AuthUser[];
      zones: Zone[];
      pipelines: Pipeline[];
      thresholds: SystemThresholds;
      auditLogs: AuditLogEntry[];
      simulator: SimulatorStatus;
      evaluations: {
        classification: ClassificationMetrics;
        anomaly: AnomalyModelMetrics;
        forecasting: {
          zoneName: string;
          xgboost: DemandForecastSummary['xgboostMetrics'];
          baseline: DemandForecastSummary['baselineMetrics'];
        };
      };
      contactMessages: Array<{
        id: string;
        name: string;
        email: string;
        organization: string;
        message: string;
        submittedAt: string;
      }>;
    }>('/api/admin/overview'),

  updateUserRole: (userId: string, role: UserRole) =>
    apiRequest<{ user: AuthUser }>(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  updateThresholds: (payload: Partial<SystemThresholds>) =>
    apiRequest<{ thresholds: SystemThresholds }>('/api/admin/thresholds', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  importCsvDataset: (csvText: string) =>
    apiRequest<{ importedCount: number; flaggedLeaks: number }>('/api/admin/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    }),
};
