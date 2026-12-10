import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import type { DashboardSummary, Pipeline, SimulatorStatus, Zone } from '../types/domain';
import { AlertStatusText, RiskText } from '../components/StatusLabel';

export function DashboardPage() {
  const [zoneId, setZoneId] = useState('all');
  const [pipelineId, setPipelineId] = useState('all');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [simulator, setSimulator] = useState<SimulatorStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    try {
      const res = await api.getDashboard({ zoneId, pipelineId });
      setSummary(res.summary);
      setZones(res.zones);
      setPipelines(res.pipelines);
      setSimulator(res.simulator);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [zoneId, pipelineId]);

  useEffect(() => {
    loadData();
    const timer = window.setInterval(loadData, 10000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const filteredPipesForSelect =
    zoneId === 'all' ? pipelines : pipelines.filter((p) => p.zoneId === zoneId);

  if (loading && !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-12 bg-slate-200 rounded-xl w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-80 bg-slate-200 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filter & Data Source Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="dash-zone-filter" className="sr-only">
              Filter by Zone
            </label>
            <select
              id="dash-zone-filter"
              value={zoneId}
              onChange={(e) => {
                setZoneId(e.target.value);
                setPipelineId('all');
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="all">All Distribution Zones ({zones.length})</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.code} · {z.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-pipe-filter" className="sr-only">
              Filter by Pipeline
            </label>
            <select
              id="dash-pipe-filter"
              value={pipelineId}
              onChange={(e) => setPipelineId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="all">All Pipelines ({filteredPipesForSelect.length})</option>
              {filteredPipesForSelect.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="font-mono">
            {simulator?.running ? 'Simulator Active' : 'Simulator Paused'} · Updated{' '}
            {summary ? new Date(summary.lastUpdatedAt).toLocaleTimeString() : '—'}
          </span>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}

      {summary && (
        <>
          {/* Primary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Total Water Supplied (24h Rate)</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900">
                {summary.totalWaterSuppliedM3.toLocaleString()} m³
              </p>
              <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                Consumption: {summary.totalConsumptionM3.toLocaleString()} m³
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Estimated Water Loss (24h)</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-amber-700">
                {summary.estimatedWaterLossM3.toLocaleString()} m³
              </p>
              <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                Non-revenue loss ratio: {summary.waterLossPct}%
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Pipeline Fleet Health</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900">
                {summary.healthyPipelines} Healthy · {summary.atRiskPipelines + summary.criticalPipelines} At Risk
              </p>
              <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                {summary.watchPipelines} Watch · {summary.criticalPipelines} Critical · {summary.activeLeakageAlerts} Open Alerts
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Next 24h Demand Forecast</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-sky-700">
                {summary.next24hDemandForecastM3.toLocaleString()} m³
              </p>
              <Link
                to="/forecast"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
              >
                Open XGBoost Forecast
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Main Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Hourly Water Supply, Consumption & Loss Trend
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Simulated hydraulic flow rates (m³/h) aggregated across filtered segments
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">m³/h</span>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary.usageTrends} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#07162b',
                        borderColor: '#1e3a5f',
                        color: '#f8fafc',
                        fontSize: 12,
                        borderRadius: 8,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="suppliedM3h"
                      name="Supplied (m³/h)"
                      stroke="#0369a1"
                      fill="#bae6fd"
                      fillOpacity={0.35}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="consumedM3h"
                      name="Consumed (m³/h)"
                      stroke="#0d9488"
                      fill="#99f6e4"
                      fillOpacity={0.28}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="lossM3h"
                      name="Est. Loss (m³/h)"
                      stroke="#dc2626"
                      fill="#fecaca"
                      fillOpacity={0.35}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-baseline justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Zone-Wise Daily Supply vs. Loss
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    24-hour volume projection by district metered zone
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">m³/day</span>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.zoneConsumption} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="zoneCode" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#07162b',
                        borderColor: '#1e3a5f',
                        color: '#f8fafc',
                        fontSize: 12,
                        borderRadius: 8,
                      }}
                    />
                    <Bar dataKey="consumedM3" name="Consumed (m³)" fill="#0369a1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="lossM3" name="Est. Loss (m³)" fill="#ea580c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Pipeline Health Distribution + Recent Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="font-display text-base font-bold text-slate-900">
                Pipeline Health Distribution
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-5">
                Current classification across monitored distribution mains
              </p>
              <div className="space-y-4">
                {summary.pipelineHealthDistribution.map((item) => {
                  const total = Math.max(1, pipelines.length);
                  const pct = Math.round((item.count / total) * 100);
                  const barColor =
                    item.status === 'Critical'
                      ? 'bg-red-600'
                      : item.status === 'At Risk'
                        ? 'bg-amber-600'
                        : item.status === 'Watch'
                          ? 'bg-sky-600'
                          : 'bg-emerald-600';
                  return (
                    <div key={item.status}>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <RiskText level={item.status} />
                        <span className="font-mono tabular-nums text-slate-700">
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between text-xs">
                <Link to="/inspections" className="font-medium text-sky-700 hover:text-sky-900">
                  View Inspection Priority
                </Link>
                <Link to="/explorer-3d" className="font-medium text-slate-700 hover:text-slate-900">
                  Inspect in 3D
                </Link>
              </div>
            </div>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">Recent Alerts</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Automated leakage, pressure, and anomaly events generated from live telemetry
                  </p>
                </div>
                <Link
                  to="/alerts"
                  className="text-xs font-medium text-sky-700 hover:text-sky-900 whitespace-nowrap"
                >
                  Manage All Alerts
                </Link>
              </div>

              {summary.recentAlerts.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  No active alerts match the selected zone or pipeline filter.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2.5 pr-4 font-medium">Alert</th>
                        <th className="py-2.5 pr-4 font-medium">Pipeline</th>
                        <th className="py-2.5 pr-4 font-medium">Severity</th>
                        <th className="py-2.5 pr-4 font-medium">Status</th>
                        <th className="py-2.5 font-medium text-right">Detected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summary.recentAlerts.map((alert) => (
                        <tr key={alert.id} className="hover:bg-slate-50">
                          <td className="py-3 pr-4">
                            <div className="font-medium text-slate-900">{alert.title}</div>
                            <div className="text-xs text-slate-500 truncate max-w-md">
                              {alert.zoneName} · {alert.category}
                            </div>
                          </td>
                          <td className="py-3 pr-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                            {alert.pipelineCode}
                          </td>
                          <td className="py-3 pr-4">
                            <RiskText level={alert.severity} />
                          </td>
                          <td className="py-3 pr-4">
                            <AlertStatusText status={alert.status} />
                          </td>
                          <td className="py-3 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            {new Date(alert.createdAt).toLocaleTimeString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
