import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, Waves } from 'lucide-react';
import { api } from '../services/api';
import type { ShortageZoneAnalysis, SystemThresholds } from '../types/domain';
import { RiskText } from '../components/StatusLabel';

export function ShortagePage() {
  const [rows, setRows] = useState<ShortageZoneAnalysis[]>([]);
  const [thresholds, setThresholds] = useState<SystemThresholds | null>(null);
  const [datasetLabel, setDatasetLabel] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getShortageAnalysis();
      setRows(res.shortageAnalysis);
      setThresholds(res.thresholds);
      setDatasetLabel(res.datasetLabel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shortage analysis');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Calculating zone supply-demand balance and shortage risk tiers...
      </div>
    );
  }

  const highRiskCount = rows.filter(
    (r) => r.riskCategory === 'High' || r.riskCategory === 'Critical',
  ).length;
  const totalDeficit = rows.reduce((acc, r) => acc + Math.max(0, r.estimatedDeficitM3Day), 0);

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">District Zones Assessed</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {rows.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">{datasetLabel}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">High / Critical Shortage Risk Zones</p>
          <p className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1">
            {highRiskCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Alert threshold:{' '}
            {thresholds ? `>= ${thresholds.shortageDeficitPercent}% projected deficit` : 'Default'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Combined Projected Daily Deficit</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {totalDeficit.toLocaleString(undefined, { maximumFractionDigits: 0 })}{' '}
            <span className="text-sm font-normal text-slate-500">m³/day</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">Aggregate shortfall across constrained zones</p>
        </div>
      </section>

      {/* Demand vs Supply Bar Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Waves className="w-4 h-4 text-sky-700" />
              Predicted Daily Demand vs. Available Supply by Zone
            </h2>
            <p className="text-xs text-slate-500">
              Combines next-24h GBDT demand forecasts with active reservoir allocation and pipeline
              loss deductions
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Recalculate
          </button>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows.map((r) => ({
                zone: r.zoneCode,
                demand: Math.round(r.predictedDailyDemandM3),
                supply: Math.round(r.availableSupplyM3Day),
              }))}
              margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="zone" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis unit=" m³" width={72} tick={{ fontSize: 11, fill: '#475569' }} />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="supply" name="Available Supply (m³/day)" fill="#0d9488" radius={[4, 4, 0, 0]} />
              <Bar dataKey="demand" name="Predicted Demand (m³/day)" fill="#0369a1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Ranked Shortage Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            Ranked Area-Wise Shortage Risk Register
          </h2>
          <p className="text-xs text-slate-500">
            Ordered by shortage probability and projected supply deficit
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Zone</th>
                <th className="px-4 py-3 text-right">Predicted Demand</th>
                <th className="px-4 py-3 text-right">Available Supply</th>
                <th className="px-4 py-3 text-right">Est. Deficit</th>
                <th className="px-4 py-3 text-right">Shortage Prob.</th>
                <th className="px-4 py-3">Risk Tier</th>
                <th className="px-4 py-3">Operational Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.zoneId} className="hover:bg-slate-50/70 align-top">
                  <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                    #{r.rank}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">{r.zoneName}</div>
                    <div className="text-xs text-slate-500">
                      {r.zoneCode} • {r.districtType}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                    {r.predictedDailyDemandM3.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })}{' '}
                    m³/d
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                    {r.availableSupplyM3Day.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })}{' '}
                    m³/d
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                    {r.estimatedDeficitM3Day > 0 ? (
                      <span className="text-red-700">
                        -{r.estimatedDeficitM3Day.toFixed(0)} m³/d ({r.deficitPct.toFixed(1)}%)
                      </span>
                    ) : (
                      <span className="text-emerald-700">Surplus</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                    {(r.shortageProbability * 100).toFixed(0)}%
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <RiskText level={r.riskCategory} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700 min-w-[260px]">
                    <p>{r.recommendedAction}</p>
                    <p className="text-slate-400 mt-1">{r.supportingDataNote}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
