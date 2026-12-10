import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { api } from '../services/api';
import type { DemandForecastSummary, Zone } from '../types/domain';

export function ForecastPage() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneId, setZoneId] = useState<string>('ALL');
  const [horizon, setHorizon] = useState<'24h' | '7d'>('24h');
  const [forecast, setForecast] = useState<DemandForecastSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadForecast = useCallback(async (selectedZone: string, selectedHorizon: '24h' | '7d') => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getForecast(selectedZone, selectedHorizon);
      setForecast(res.forecast);
      setZones(res.zones);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load water demand forecast');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadForecast(zoneId, horizon);
  }, [zoneId, horizon, loadForecast]);

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Controls Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-sky-700" />
            Water Demand Forecast
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {forecast
              ? `${forecast.datasetLabel} • ${forecast.dataPeriodLabel}`
              : 'Loading forecasting horizon...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select district zone for demand forecast"
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">All Distribution Zones (Network Total)</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code} — {z.name}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setHorizon('24h')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                horizon === '24h'
                  ? 'bg-[#07162b] text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Next 24 Hours
            </button>
            <button
              type="button"
              onClick={() => setHorizon('7d')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                horizon === '7d'
                  ? 'bg-[#07162b] text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Next 7 Days
            </button>
          </div>
        </div>
      </section>

      {loading || !forecast ? (
        <div className="py-16 text-center text-sm text-slate-500">
          Computing GBDT and seasonal Holt-Winters forecast curves...
        </div>
      ) : (
        <>
          {/* Headline KPIs & Model Error Comparison */}
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">
                Predicted Demand ({horizon === '24h' ? '24h Total' : '7-Day Total'})
              </p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1.5">
                {forecast.totalPredictedDemandM3.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}{' '}
                <span className="text-sm font-normal text-slate-500">m³</span>
              </p>
              <p className="text-xs text-slate-500 mt-1">{forecast.zoneName}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Projected Peak Flow</p>
              <p className="font-mono text-2xl font-bold text-sky-700 tabular-nums mt-1.5">
                {forecast.peakDemandM3h.toFixed(1)}{' '}
                <span className="text-sm font-normal text-slate-500">m³/h</span>
              </p>
              <p className="text-xs text-slate-500 mt-1">Peak-hour hydraulic requirement</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{forecast.xgboostMetrics.modelName}</p>
              <div className="mt-2 space-y-1 font-mono text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">MAE</span>
                  <span className="font-semibold text-slate-900">
                    {forecast.xgboostMetrics.mae.toFixed(2)} m³/h
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">RMSE</span>
                  <span className="font-semibold text-slate-900">
                    {forecast.xgboostMetrics.rmse.toFixed(2)} m³/h
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">MAPE</span>
                  <span className="font-semibold text-teal-700">
                    {forecast.xgboostMetrics.mapePct.toFixed(2)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{forecast.baselineMetrics.modelName}</p>
              <div className="mt-2 space-y-1 font-mono text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">MAE</span>
                  <span className="font-semibold text-slate-900">
                    {forecast.baselineMetrics.mae.toFixed(2)} m³/h
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">RMSE</span>
                  <span className="font-semibold text-slate-900">
                    {forecast.baselineMetrics.rmse.toFixed(2)} m³/h
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">MAPE</span>
                  <span className="font-semibold text-slate-700">
                    {forecast.baselineMetrics.mapePct.toFixed(2)}%
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Future Demand Projection Chart */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="mb-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                Projected Water Demand — {horizon === '24h' ? 'Next 24 Hours' : 'Next 7 Days'} (
                {forecast.zoneName})
              </h3>
              <p className="text-xs text-slate-500">
                Comparing L2-Regularized Gradient Boosted Trees against Seasonal Holt-Winters
                baseline with upper/lower uncertainty envelope
              </p>
            </div>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={forecast.forecastPoints}
                  margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis unit=" m³/h" width={86} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="upperBoundM3h"
                    name="Confidence Band"
                    stroke="none"
                    fill="#bae6fd"
                    fillOpacity={0.35}
                  />
                  <Area
                    type="monotone"
                    dataKey="lowerBoundM3h"
                    legendType="none"
                    stroke="none"
                    fill="#ffffff"
                    fillOpacity={0.8}
                  />
                  <Line
                    type="monotone"
                    dataKey="xgboostPredictedM3h"
                    name="XGBoost-Style GBDT Forecast"
                    stroke="#0369a1"
                    strokeWidth={2.5}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="timeSeriesBaselineM3h"
                    name="Seasonal Holt-Winters Baseline"
                    stroke="#0d9488"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Historical Validation: Actual vs Predicted */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="mb-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                Holdout Backtest: Actual vs. Predicted Demand (Last 48 Validation Hours)
              </h3>
              <p className="text-xs text-slate-500">
                Chronological test window used to compute the MAE, RMSE, and MAPE metrics above
              </p>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={forecast.historicalValidation}
                  margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis unit=" m³/h" width={86} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="actualM3h"
                    name="Actual Demand"
                    stroke="#0f172a"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="xgboostPredictedM3h"
                    name="XGBoost-Style GBDT"
                    stroke="#0369a1"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="timeSeriesBaselineM3h"
                    name="Holt-Winters Baseline"
                    stroke="#0d9488"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
