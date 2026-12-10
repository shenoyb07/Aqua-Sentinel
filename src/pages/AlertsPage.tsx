import { useCallback, useEffect, useState } from 'react';
import { Bell, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';
import type { AlertItem, AlertStatus } from '../types/domain';
import { AlertStatusText, RiskText } from '../components/StatusLabel';

const SEVERITIES = ['ALL', 'Critical', 'High', 'Medium', 'Low'] as const;
const STATUSES: Array<'ALL' | AlertStatus> = [
  'ALL',
  'New',
  'Under Investigation',
  'Resolved',
  'False Alarm',
];

export function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [severity, setSeverity] = useState<string>('ALL');
  const [status, setStatus] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getAlerts({
        severity: severity === 'ALL' ? undefined : severity,
        status: status === 'ALL' ? undefined : status,
        search: search.trim() || undefined,
      });
      setAlerts(res.alerts);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load alerts');
    } finally {
      setLoading(false);
    }
  }, [severity, status, search]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleStatusUpdate = async (id: string, nextStatus: AlertStatus) => {
    setUpdatingId(id);
    setError(null);
    try {
      const res = await api.updateAlertStatus(id, nextStatus);
      setAlerts((prev) => prev.map((a) => (a.id === id ? res.alert : a)));
      setUnreadCount((prev) => {
        const old = alerts.find((a) => a.id === id);
        if (!old) return prev;
        if (old.status === 'New' && nextStatus !== 'New') return Math.max(0, prev - 1);
        if (old.status !== 'New' && nextStatus === 'New') return prev + 1;
        return prev;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update alert status');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Filter Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-5 h-5 text-sky-700" />
              Operational Alerts &amp; Notifications
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unacknowledged alerts:{' '}
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {unreadCount}
              </span>{' '}
              • Covers Leakage, Anomaly, Pipeline Risk, and Water Shortage triggers
            </p>
          </div>
          <button
            type="button"
            onClick={loadAlerts}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Queue
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by alert code, pipeline, zone, or description..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter alerts by severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-sky-600 focus:outline-none"
            >
              {SEVERITIES.map((sev) => (
                <option key={sev} value={sev}>
                  {sev === 'ALL' ? 'All Severities' : `${sev} Severity`}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter alerts by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-sky-600 focus:outline-none"
            >
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st === 'ALL' ? 'All Statuses' : st}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Alerts List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading alerts...</div>
        ) : alerts.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-500">
            No alerts match the current search and filter criteria.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {alerts.map((alert) => (
              <article
                key={alert.id}
                className="p-5 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="font-mono font-semibold text-slate-900">{alert.code}</span>
                    <span className="font-medium text-sky-800">{alert.category}</span>
                    <RiskText level={alert.severity} />
                    <AlertStatusText status={alert.status} />
                    <span className="font-mono text-slate-500">
                      {new Date(alert.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900">{alert.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{alert.description}</p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-0.5">
                    <span>
                      Zone: <strong className="font-medium text-slate-700">{alert.zoneName}</strong>
                    </span>
                    <span>
                      Pipeline:{' '}
                      <strong className="font-mono font-medium text-slate-700">
                        {alert.pipelineCode}
                      </strong>
                    </span>
                    {alert.acknowledgedBy && (
                      <span>
                        Last updated by:{' '}
                        <strong className="font-medium text-slate-700">
                          {alert.acknowledgedBy}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={updatingId === alert.id || alert.status === 'Under Investigation'}
                    onClick={() => handleStatusUpdate(alert.id, 'Under Investigation')}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    Investigate
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === alert.id || alert.status === 'Resolved'}
                    onClick={() => handleStatusUpdate(alert.id, 'Resolved')}
                    className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === alert.id || alert.status === 'False Alarm'}
                    onClick={() => handleStatusUpdate(alert.id, 'False Alarm')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    False Alarm
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
