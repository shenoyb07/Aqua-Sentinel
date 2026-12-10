import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Database,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sliders,
  Upload,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import { syncAuditLogToFirestore, syncThresholdToFirestore } from '../lib/firebase';
import type {
  AnomalyModelMetrics,
  AuditLogEntry,
  AuthUser,
  ClassificationMetrics,
  DemandForecastSummary,
  Pipeline,
  SimulatorStatus,
  SystemThresholds,
  UserRole,
  Zone,
} from '../types/domain';

interface AdminOverviewData {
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
}

const SAMPLE_CSV = `pipelineCode,pressureBar,flowRateM3h,inletFlowM3h,outletFlowM3h,consumptionM3h
PL-101,4.85,126.4,129.0,124.2,120.5
PL-201,2.40,148.2,162.5,118.0,111.4
PL-301,4.60,94.0,96.4,92.8,89.6`;

type AdminTab = 'thresholds' | 'users' | 'zones' | 'import' | 'audit';

export function AdminPage() {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('thresholds');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Thresholds form
  const [leakHigh, setLeakHigh] = useState('0.55');
  const [leakCritical, setLeakCritical] = useState('0.78');
  const [anomalyThresh, setAnomalyThresh] = useState('0.62');
  const [minPressure, setMinPressure] = useState('3.2');
  const [shortageDeficit, setShortageDeficit] = useState('8');
  const [savingThresholds, setSavingThresholds] = useState(false);

  // Zone form
  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [districtType, setDistrictType] = useState('Residential');
  const [populationServed, setPopulationServed] = useState('24000');
  const [supplyCapacity, setSupplyCapacity] = useState('5600');
  const [creatingZone, setCreatingZone] = useState(false);

  // CSV Importer
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [importingCsv, setImportingCsv] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getAdminOverview();
      setData(res);
      setLeakHigh(String(res.thresholds.leakHighThreshold));
      setLeakCritical(String(res.thresholds.leakCriticalThreshold));
      setAnomalyThresh(String(res.thresholds.anomalyThreshold));
      setMinPressure(String(res.thresholds.minPressureBar));
      setShortageDeficit(String(res.thresholds.shortageDeficitPercent));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administration console');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleSaveThresholds = async (e: FormEvent) => {
    e.preventDefault();
    setSavingThresholds(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        leakHighThreshold: Number(leakHigh),
        leakCriticalThreshold: Number(leakCritical),
        anomalyThreshold: Number(anomalyThresh),
        minPressureBar: Number(minPressure),
        shortageDeficitPercent: Number(shortageDeficit),
      };
      await api.updateThresholds(payload);
      // Mirror to Firestore when signed in via Firebase Auth
      syncThresholdToFirestore(payload).catch(() => {});
      syncAuditLogToFirestore({
        action: 'UPDATE_THRESHOLDS',
        target: 'SystemThresholds',
        detail: `High=${payload.leakHighThreshold}, Critical=${payload.leakCriticalThreshold}, Anomaly=${payload.anomalyThreshold}`,
      }).catch(() => {});
      setNotice('Alerting and ML classification thresholds updated successfully.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update thresholds');
    } finally {
      setSavingThresholds(false);
    }
  };

  const handleRoleUpdate = async (userId: string, role: UserRole) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.updateUserRole(userId, role);
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? res.user : u)),
            }
          : prev,
      );
      syncAuditLogToFirestore({
        action: 'UPDATE_USER_ROLE',
        target: res.user.email,
        detail: `Assigned role ${role}`,
      }).catch(() => {});
      setNotice(`Updated role for ${res.user.email} to ${role}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user role');
    }
  };

  const handleCreateZone = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingZone(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.createZone({
        code: zoneCode.trim(),
        name: zoneName.trim(),
        districtType,
        populationServed: Number(populationServed),
        supplyCapacityM3Day: Number(supplyCapacity),
      });
      setZoneCode('');
      setZoneName('');
      setNotice(`Added district zone ${res.zone.code} — ${res.zone.name}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create district zone');
    } finally {
      setCreatingZone(false);
    }
  };

  const handleImportCsv = async (e: FormEvent) => {
    e.preventDefault();
    setImportingCsv(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.importCsvDataset(csvText);
      setNotice(
        `Imported ${res.importedCount} sensor telemetry rows (${res.flaggedLeaks} flagged above leak threshold).`,
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  if (loading || !data) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Loading system administration console...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {/* Admin Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registered Operators</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {data.users.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Zones / Pipelines</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {data.zones.length} / {data.pipelines.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Simulator Ticks</p>
          <p className="font-mono text-2xl font-bold text-sky-700 tabular-nums mt-1">
            {data.simulator.tickCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Audit Events Recorded</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {data.auditLogs.length}
          </p>
        </div>
      </section>

      {/* Tab Navigation */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 pt-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'thresholds', label: 'Alerting Thresholds', icon: Sliders },
                { id: 'users', label: 'Users & Roles', icon: Users },
                { id: 'zones', label: 'District Zones', icon: Database },
                { id: 'import', label: 'CSV Dataset Import', icon: Upload },
                { id: 'audit', label: 'Audit Logs & Inquiries', icon: Shield },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                    activeTab === tab.id
                      ? 'border-sky-700 text-sky-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        <div className="p-6">
          {/* TAB 1: Thresholds */}
          {activeTab === 'thresholds' && (
            <form onSubmit={handleSaveThresholds} className="max-w-2xl space-y-5">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Machine Learning &amp; Hydraulic Alerting Thresholds
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Last modified by {data.thresholds.updatedBy} on{' '}
                  {new Date(data.thresholds.updatedAt).toLocaleString()}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    High Leak Risk Threshold (0.10 – 0.90)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    max="0.9"
                    value={leakHigh}
                    onChange={(e) => setLeakHigh(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Critical Leak Risk Threshold (0.20 – 0.98)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.2"
                    max="0.98"
                    value={leakCritical}
                    onChange={(e) => setLeakCritical(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Isolation Forest Anomaly Cutoff (0.45 – 0.95)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.45"
                    max="0.95"
                    value={anomalyThresh}
                    onChange={(e) => setAnomalyThresh(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Minimum Safe Line Pressure (bar)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="1.0"
                    max="6.0"
                    value={minPressure}
                    onChange={(e) => setMinPressure(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-700">
                    Water Shortage Alert Deficit Percentage (%)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="40"
                    value={shortageDeficit}
                    onChange={(e) => setShortageDeficit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingThresholds}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#07162b] text-white text-sm font-semibold hover:bg-[#0e2647] disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {savingThresholds ? 'Saving...' : 'Save Alerting Thresholds'}
              </button>
            </form>
          )}

          {/* TAB 2: Users & Roles */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  User Directory &amp; Role-Based Access Control
                </h2>
                <p className="text-xs text-slate-500">
                  Assign Administrator or Water Management Officer privileges.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">{u.displayName}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{u.email}</td>
                        <td className="px-4 py-3 text-slate-700">{u.department}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 uppercase">
                          {u.authProvider}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            onChange={(e) => handleRoleUpdate(u.id, e.target.value as UserRole)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                          >
                            <option value="Administrator">Administrator</option>
                            <option value="Water Management Officer">
                              Water Management Officer
                            </option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: Zones */}
          {activeTab === 'zones' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Configured Municipal Distribution Zones ({data.zones.length})
                </h2>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-left text-slate-600 border-b border-slate-200">
                        <th className="px-3 py-2.5">Code</th>
                        <th className="px-3 py-2.5">Zone Name</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5 text-right">Population</th>
                        <th className="px-3 py-2.5 text-right">Supply Cap.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.zones.map((z) => (
                        <tr key={z.id}>
                          <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                            {z.code}
                          </td>
                          <td className="px-3 py-2.5 text-slate-800">{z.name}</td>
                          <td className="px-3 py-2.5 text-slate-600">{z.districtType}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {z.populationServed.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {z.supplyCapacityM3Day.toLocaleString()} m³/d
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <form
                onSubmit={handleCreateZone}
                className="lg:col-span-5 border border-slate-200 rounded-lg p-5 space-y-3 bg-slate-50/50"
              >
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-sky-700" />
                  Add Distribution Zone
                </h3>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Zone Code</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Z-07"
                    value={zoneCode}
                    onChange={(e) => setZoneCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">District Name</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Westside Highlands"
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">District Type</span>
                  <select
                    value={districtType}
                    onChange={(e) => setDistrictType(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Residential">Residential</option>
                    <option value="Commercial">Commercial</option>
                    <option value="Industrial">Industrial</option>
                    <option value="Civic">Civic</option>
                    <option value="Mixed">Mixed</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">Population</span>
                    <input
                      type="number"
                      min="100"
                      required
                      value={populationServed}
                      onChange={(e) => setPopulationServed(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">Capacity (m³/d)</span>
                    <input
                      type="number"
                      min="100"
                      required
                      value={supplyCapacity}
                      onChange={(e) => setSupplyCapacity(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={creatingZone}
                  className="w-full py-2.5 rounded-lg bg-[#07162b] text-white text-xs font-semibold hover:bg-[#0e2647] disabled:opacity-60"
                >
                  {creatingZone ? 'Adding Zone...' : 'Create District Zone'}
                </button>
              </form>
            </div>
          )}

          {/* TAB 4: CSV Import */}
          {activeTab === 'import' && (
            <form onSubmit={handleImportCsv} className="max-w-3xl space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Import External Sensor Telemetry CSV
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload or paste CSV rows with columns:{' '}
                  <code className="font-mono text-slate-700">
                    pipelineCode,pressureBar,flowRateM3h,inletFlowM3h,outletFlowM3h,consumptionM3h
                  </code>
                  . Imported rows are immediately scored by the Random Forest and Isolation Forest
                  models.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-sky-700" />
                  Load .csv File
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setCsvText(SAMPLE_CSV)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset to Sample CSV
                </button>
              </div>

              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-800 focus:border-sky-600 focus:outline-none"
              />

              <button
                type="submit"
                disabled={importingCsv}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#07162b] text-white text-sm font-semibold hover:bg-[#0e2647] disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                {importingCsv ? 'Ingesting & Scoring...' : 'Import CSV & Run ML Scoring'}
              </button>
            </form>
          )}

          {/* TAB 5: Audit Logs & Contact Inquiries */}
          {activeTab === 'audit' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                  System Audit Trail ({data.auditLogs.length})
                </h2>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-left text-slate-600 border-b border-slate-200">
                        <th className="px-3 py-2.5">Timestamp</th>
                        <th className="px-3 py-2.5">Actor</th>
                        <th className="px-3 py-2.5">Action</th>
                        <th className="px-3 py-2.5">Target</th>
                        <th className="px-3 py-2.5">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.auditLogs.slice(0, 30).map((log) => (
                        <tr key={log.id}>
                          <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                            {log.actorEmail}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                            {log.action}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                            {log.target}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{log.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="font-display text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-sky-700" />
                  Landing Page Contact Inquiries ({data.contactMessages.length})
                </h3>
                {data.contactMessages.length === 0 ? (
                  <p className="text-xs text-slate-500">No external inquiries submitted yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.contactMessages.map((m) => (
                      <div
                        key={m.id}
                        className="border border-slate-200 rounded-lg p-4 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {m.name} ({m.organization}) —{' '}
                            <span className="font-mono text-sky-800">{m.email}</span>
                          </span>
                          <span className="font-mono text-slate-500">
                            {new Date(m.submittedAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-700">{m.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
