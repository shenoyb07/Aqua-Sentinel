import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Info, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import type {
  AlertStatus,
  AnomalyModelMetrics,
  AnomalyRecord,
  Zone,
} from '../types/domain';
import { AlertStatusText, RiskText } from '../components/StatusLabel';

const REVIEW_STATUSES: AlertStatus[] = [
  'New',
  'Under Investigation',
  'Resolved',
  'False Alarm',
];

export function AnomaliesPage() {
  const [metrics, setMetrics] = useState<AnomalyModelMetrics | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getAnomalies();
      setMetrics(res.metrics);
      setAnomalies(res.anomalies);
      setZones(res.zones);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load anomalies');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleStatusChange = async (id: string, reviewStatus: AlertStatus) => {
    setUpdatingId(id);
    setError(null);
    try {
      const res = await api.updateAnomalyStatus(id, reviewStatus);
      setAnomalies((prev) => prev.map((a) => (a.id === id ? res.anomaly : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update anomaly status');
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = anomalies.filter((item) => {
    if (zoneFilter !== 'ALL' && item.zoneId !== zoneFilter) return false;
    if (statusFilter !== 'ALL' && item.reviewStatus !== statusFilter) return false;
    return true;
  });

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Loading Isolation Forest anomaly records...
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

      {/* Model Summary & Limitations Card */}
      {metrics && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {metrics.modelName} — Unsupervised Anomaly Scoring
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{metrics.datasetLabel}</p>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 self-start"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-2 border-t border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Isolation Trees</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {metrics.nTrees}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Subsample (ψ)</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {metrics.subsampleSize}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Score Threshold</p>
              <p className="font-mono text-xl font-bold text-sky-700 tabular-nums mt-1">
                {metrics.threshold.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Synthetic Precision</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {(metrics.precisionOnSyntheticLabels * 100).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Synthetic Recall</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {(metrics.recallOnSyntheticLabels * 100).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Synthetic F1</p>
              <p className="font-mono text-xl font-bold text-teal-700 tabular-nums mt-1">
                {(metrics.f1OnSyntheticLabels * 100).toFixed(1)}%
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
            <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-900">Evaluation Methodology Note: </span>
              {metrics.limitationsNote}
            </div>
          </div>
        </section>
      )}

      {/* Filters & Anomaly Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Detected Consumption &amp; Hydraulic Anomalies ({filtered.length})
            </h2>
            <p className="text-xs text-slate-500">
              Review flagged telemetry deviations and update investigation status
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter anomalies by zone"
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-sky-600 focus:outline-none"
            >
              <option value="ALL">All Zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter anomalies by review status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-sky-600 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              {REVIEW_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="p-5 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="font-mono font-semibold text-slate-900">
                    {item.pipelineCode}
                  </span>
                  <span className="text-slate-600">{item.zoneName}</span>
                  <span className="font-semibold text-slate-800">{item.anomalyType}</span>
                  <RiskText level={item.severity} />
                  <span className="font-mono text-slate-500">
                    {new Date(item.detectedAt).toLocaleString()}
                  </span>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{item.explanation}</p>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500 font-mono tabular-nums pt-1">
                  <span>Score: {item.anomalyScore.toFixed(3)}</span>
                  <span>Pressure: {item.metricsSnapshot.pressureBar.toFixed(2)} bar</span>
                  <span>Flow: {item.metricsSnapshot.flowRateM3h.toFixed(1)} m³/h</span>
                  <span>Consumption: {item.metricsSnapshot.consumptionM3h.toFixed(1)} m³/h</span>
                  <span>
                    Inlet–Outlet Δ: {item.metricsSnapshot.inletOutletDeltaM3h.toFixed(1)} m³/h
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <AlertStatusText status={item.reviewStatus} />
                <select
                  aria-label={`Update status for anomaly ${item.id}`}
                  value={item.reviewStatus}
                  disabled={updatingId === item.id}
                  onChange={(e) => handleStatusChange(item.id, e.target.value as AlertStatus)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-sky-600 focus:outline-none disabled:opacity-60"
                >
                  {REVIEW_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </article>
          ))}

          {filtered.length === 0 && (
            <div className="py-12 text-center text-sm text-slate-500">
              No anomalies match the selected filters.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
