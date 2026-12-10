import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Droplets, Play, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import type {
  ClassificationMetrics,
  LeakagePrediction,
  Pipeline,
  SystemThresholds,
} from '../types/domain';
import { RiskText } from '../components/StatusLabel';

export function LeakagePage() {
  const [metrics, setMetrics] = useState<ClassificationMetrics | null>(null);
  const [predictions, setPredictions] = useState<LeakagePrediction[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [thresholds, setThresholds] = useState<SystemThresholds | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState<string>('ALL');

  // Interactive inference form state
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>('');
  const [pressureBar, setPressureBar] = useState<string>('4.2');
  const [flowRateM3h, setFlowRateM3h] = useState<string>('125');
  const [inletFlowM3h, setInletFlowM3h] = useState<string>('138');
  const [outletFlowM3h, setOutletFlowM3h] = useState<string>('116');
  const [consumptionM3h, setConsumptionM3h] = useState<string>('112');
  const [pressureVariationBar, setPressureVariationBar] = useState<string>('0.62');
  const [flowVariationM3h, setFlowVariationM3h] = useState<string>('18.4');
  const [submitting, setSubmitting] = useState(false);
  const [latestResult, setLatestResult] = useState<LeakagePrediction | null>(null);

  const prefillFromPipeline = useCallback((pipe: Pipeline) => {
    setSelectedPipelineId(pipe.id);
    setPressureBar(pipe.currentPressureBar.toFixed(2));
    setFlowRateM3h(pipe.currentFlowM3h.toFixed(1));
    setInletFlowM3h(pipe.inletFlowM3h.toFixed(1));
    setOutletFlowM3h(pipe.outletFlowM3h.toFixed(1));
    setConsumptionM3h(pipe.consumptionM3h.toFixed(1));
    setPressureVariationBar(pipe.pressureVariationBar.toFixed(2));
    setFlowVariationM3h(pipe.flowVariationM3h.toFixed(1));
  }, []);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getLeakageData();
      setMetrics(res.metrics);
      setPredictions(res.predictions);
      setPipelines(res.pipelines);
      setThresholds(res.thresholds);
      if (res.pipelines.length > 0 && !selectedPipelineId) {
        const risky = res.pipelines.find((p) => p.leakProbability >= 0.45) || res.pipelines[0];
        prefillFromPipeline(risky);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leakage diagnostics');
    } finally {
      setLoading(false);
    }
  }, [prefillFromPipeline, selectedPipelineId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePipelineChange = (pipeId: string) => {
    const found = pipelines.find((p) => p.id === pipeId);
    if (found) prefillFromPipeline(found);
  };

  const applyLeakScenarioPreset = () => {
    const pipe = pipelines.find((p) => p.id === selectedPipelineId) || pipelines[0];
    if (!pipe) return;
    setPressureBar(Math.max(1.2, pipe.nominalPressureBar * 0.62).toFixed(2));
    setInletFlowM3h((pipe.nominalFlowM3h * 1.24).toFixed(1));
    setOutletFlowM3h((pipe.nominalFlowM3h * 0.88).toFixed(1));
    setFlowRateM3h((pipe.nominalFlowM3h * 1.18).toFixed(1));
    setConsumptionM3h((pipe.nominalFlowM3h * 0.84).toFixed(1));
    setPressureVariationBar('1.15');
    setFlowVariationM3h('26.5');
  };

  const handleRunInference = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPipelineId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.runLeakagePrediction({
        pipelineId: selectedPipelineId,
        pressureBar: Number(pressureBar),
        flowRateM3h: Number(flowRateM3h),
        inletFlowM3h: Number(inletFlowM3h),
        outletFlowM3h: Number(outletFlowM3h),
        consumptionM3h: Number(consumptionM3h),
        pressureVariationBar: Number(pressureVariationBar),
        flowVariationM3h: Number(flowVariationM3h),
      });
      setLatestResult(res.prediction);
      setPredictions((prev) => [res.prediction, ...prev.slice(0, 49)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inference request failed');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredPredictions =
    riskFilter === 'ALL'
      ? predictions
      : predictions.filter((p) => p.riskCategory === riskFilter);

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Loading Random Forest leakage model and prediction log...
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

      {/* Model Evaluation Strip */}
      {metrics && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {metrics.modelName} — Chronological Holdout Evaluation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {metrics.datasetLabel} • {metrics.splitStrategy} ({metrics.trainSamples.toLocaleString()} train /{' '}
                {metrics.testSamples.toLocaleString()} test samples)
              </p>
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

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-2 border-t border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Precision</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {(metrics.precision * 100).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Recall</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {(metrics.recall * 100).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">F1 Score</p>
              <p className="font-mono text-2xl font-bold text-sky-700 tabular-nums mt-1">
                {(metrics.f1Score * 100).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">ROC-AUC</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {metrics.rocAuc.toFixed(3)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">PR-AUC</p>
              <p className="font-mono text-2xl font-bold text-teal-700 tabular-nums mt-1">
                {metrics.prAuc.toFixed(3)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-slate-100">
            {/* Feature Importance Chart */}
            <div className="lg:col-span-7">
              <h3 className="text-sm font-semibold text-slate-800 mb-3">
                Gini Feature Importance Weights
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={metrics.featureImportances.map((f) => ({
                      label: f.label,
                      pct: Number((f.importance * 100).toFixed(1)),
                    }))}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      interval={0}
                      width={175}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      formatter={(val) => [`${val ?? 0}%`, 'Importance']}
                      contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
                    />
                    <Bar dataKey="pct" fill="#0369a1" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Confusion Matrix */}
            <div className="lg:col-span-5 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-800 mb-3">
                  Holdout Confusion Matrix
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600">
                        <th className="px-3 py-2 text-left border-b border-r border-slate-200">
                          Actual \ Predicted
                        </th>
                        <th className="px-3 py-2 text-right border-b border-r border-slate-200">
                          Pred: Leak
                        </th>
                        <th className="px-3 py-2 text-right border-b border-slate-200">
                          Pred: Normal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      <tr>
                        <td className="px-3 py-2.5 font-sans font-medium text-slate-700 border-b border-r border-slate-200">
                          Actual: Leak
                        </td>
                        <td className="px-3 py-2.5 text-right bg-emerald-50/70 text-emerald-900 font-semibold border-b border-r border-slate-200">
                          TP: {metrics.confusionMatrix.tp}
                        </td>
                        <td className="px-3 py-2.5 text-right bg-amber-50/60 text-amber-900 border-b border-slate-200">
                          FN: {metrics.confusionMatrix.fn}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2.5 font-sans font-medium text-slate-700 border-r border-slate-200">
                          Actual: Normal
                        </td>
                        <td className="px-3 py-2.5 text-right bg-amber-50/60 text-amber-900 border-r border-slate-200">
                          FP: {metrics.confusionMatrix.fp}
                        </td>
                        <td className="px-3 py-2.5 text-right bg-slate-50 text-slate-800 font-semibold">
                          TN: {metrics.confusionMatrix.tn}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              {thresholds && (
                <p className="text-xs text-slate-500 mt-3 leading-relaxed">
                  Active alerting thresholds: High risk &ge;{' '}
                  <span className="font-mono text-slate-700">
                    {(thresholds.leakHighThreshold * 100).toFixed(0)}%
                  </span>
                  , Critical risk &ge;{' '}
                  <span className="font-mono text-slate-700">
                    {(thresholds.leakCriticalThreshold * 100).toFixed(0)}%
                  </span>
                  . Metrics are computed dynamically on the synthetic validation holdout split.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Interactive Inference Runner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleRunInference}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Run Live Leakage Classification
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Evaluate custom hydraulic readings against the trained Random Forest ensemble.
              </p>
            </div>
            <button
              type="button"
              onClick={applyLeakScenarioPreset}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-900 hover:bg-amber-100 transition-colors"
            >
              Load Leak Drop Scenario
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Target Pipeline Segment</span>
              <select
                value={selectedPipelineId}
                onChange={(e) => handlePipelineChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                {pipelines.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name} ({p.zoneName})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Line Pressure (bar)</span>
              <input
                type="number"
                step="0.01"
                required
                value={pressureBar}
                onChange={(e) => setPressureBar(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Flow Rate (m³/h)</span>
              <input
                type="number"
                step="0.1"
                required
                value={flowRateM3h}
                onChange={(e) => setFlowRateM3h(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Inlet Flow (m³/h)</span>
              <input
                type="number"
                step="0.1"
                required
                value={inletFlowM3h}
                onChange={(e) => setInletFlowM3h(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Outlet Flow (m³/h)</span>
              <input
                type="number"
                step="0.1"
                required
                value={outletFlowM3h}
                onChange={(e) => setOutletFlowM3h(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Metered Consumption (m³/h)</span>
              <input
                type="number"
                step="0.1"
                required
                value={consumptionM3h}
                onChange={(e) => setConsumptionM3h(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Pressure Variation (bar)</span>
              <input
                type="number"
                step="0.01"
                required
                value={pressureVariationBar}
                onChange={(e) => setPressureVariationBar(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Flow Variation (m³/h)</span>
              <input
                type="number"
                step="0.1"
                required
                value={flowVariationM3h}
                onChange={(e) => setFlowVariationM3h(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#07162b] text-white text-sm font-semibold hover:bg-[#0d2444] disabled:opacity-60 transition-colors"
            >
              <Play className="w-4 h-4" />
              {submitting ? 'Scoring Ensemble...' : 'Run Leakage Prediction'}
            </button>
          </div>
        </form>

        {/* Live Inference Output */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Droplets className="w-4 h-4 text-sky-700" />
              Classification Output
            </h2>
            {latestResult ? (
              <div className="mt-4 space-y-4">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-600">
                      {latestResult.pipelineCode} • {latestResult.zoneName}
                    </span>
                    <RiskText level={latestResult.riskCategory} />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-bold text-slate-900 tabular-nums">
                      {(latestResult.leakProbability * 100).toFixed(1)}%
                    </span>
                    <span className="text-xs text-slate-500">predicted leak probability</span>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">
                    Top Contributing Hydraulic Features
                  </h3>
                  <div className="space-y-2">
                    {latestResult.contributingFeatures.map((feat) => (
                      <div
                        key={feat.feature}
                        className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-b-0"
                      >
                        <span className="text-slate-700">{feat.label}</span>
                        <span className="font-mono text-slate-900 tabular-nums">
                          {feat.value.toFixed(2)} {feat.unit}{' '}
                          <span className="text-slate-400">
                            ({(feat.importance * 100).toFixed(0)}%)
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg px-4">
                Select a pipeline segment and click <strong>Run Leakage Prediction</strong> to score
                current or hypothetical telemetry through the Random Forest model.
              </div>
            )}
          </div>

          <p className="text-xs text-slate-500 mt-4 pt-3 border-t border-slate-100">
            Predictions identify segment-level leakage probability from pressure and mass-balance
            imbalances; physical leak pinpointing requires field acoustic verification.
          </p>
        </div>
      </section>

      {/* Prediction History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Leakage Prediction History
            </h2>
            <p className="text-xs text-slate-500">
              Latest automated simulator evaluations and manual operator runs
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(['ALL', 'Critical', 'High', 'Medium', 'Low'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setRiskFilter(level)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  riskFilter === level
                    ? 'bg-[#07162b] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {level === 'ALL' ? 'All Risks' : level}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Pipeline</th>
                <th className="px-4 py-3">Zone</th>
                <th className="px-4 py-3 text-right">Pressure</th>
                <th className="px-4 py-3 text-right">Inlet / Outlet</th>
                <th className="px-4 py-3 text-right">Probability</th>
                <th className="px-4 py-3">Risk Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPredictions.slice(0, 25).map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                    {new Date(item.detectedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {item.pipelineCode}
                  </td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{item.zoneName}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                    {item.pressureBar.toFixed(2)} bar
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                    {item.inletFlowM3h.toFixed(1)} / {item.outletFlowM3h.toFixed(1)} m³/h
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                    {(item.leakProbability * 100).toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <RiskText level={item.riskCategory} />
                  </td>
                </tr>
              ))}
              {filteredPredictions.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No leakage predictions match the selected risk filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
