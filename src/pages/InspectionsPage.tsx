import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Info, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import type { InspectionRecommendation } from '../types/domain';
import { RiskText } from '../components/StatusLabel';

export function InspectionsPage() {
  const [items, setItems] = useState<InspectionRecommendation[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getInspections();
      setItems(res.recommendations);
      setGeneratedAt(res.generatedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inspection recommendations');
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
        Computing weighted pipeline inspection priority queue...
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

      {/* Header & Methodology Note */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-sky-700" />
              Ranked Pipeline Inspection Priorities
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Composite score combines Random Forest leak probability (38%), Isolation Forest
              anomaly severity (20%), asset age &amp; condition (20%), zone criticality (12%), and
              recent alert count (10%).
              {generatedAt && ` Updated ${new Date(generatedAt).toLocaleTimeString()}.`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/explorer-3d"
              className="px-3 py-1.5 rounded-lg bg-[#07162b] text-white text-xs font-medium hover:bg-[#0e2647]"
            >
              Inspect in 3D Network
            </Link>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recalculate
            </button>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
          <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-slate-900">Field Pinpointing Scope: </span>
            Telemetry-based rankings identify which pipeline segment warrants priority inspection.
            Exact sub-meter breach coordinates require field acoustic correlation, listening sticks,
            or step-testing along the prioritised segment.
          </div>
        </div>
      </section>

      {/* Ranked Cards */}
      <div className="space-y-4">
        {items.map((rec) => (
          <article
            key={rec.pipelineId}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm font-bold text-white bg-[#07162b] px-2.5 py-1 rounded-md tabular-nums">
                  #{rec.rank}
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {rec.pipelineCode} — {rec.pipelineName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {rec.zoneName} • Recommended dispatch window:{' '}
                    <strong className="text-slate-800">{rec.recommendedWindow}</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <RiskText level={rec.priorityTier} />
                <div className="text-right">
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums leading-none">
                    {rec.priorityScore.toFixed(1)}
                    <span className="text-xs font-normal text-slate-400"> / 100</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Priority Index</div>
                </div>
              </div>
            </div>

            {/* Factor Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-100 text-xs">
              <div>
                <p className="text-slate-500">Leak Risk</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {rec.leakRiskScore.toFixed(1)}%
                </p>
              </div>
              <div>
                <p className="text-slate-500">Anomaly Severity</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {rec.anomalySeverityScore.toFixed(1)} / 100
                </p>
              </div>
              <div>
                <p className="text-slate-500">Condition Risk</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {rec.conditionRiskScore.toFixed(1)} / 100
                </p>
              </div>
              <div>
                <p className="text-slate-500">Criticality Tier</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {rec.assetCriticality} / 5
                </p>
              </div>
              <div>
                <p className="text-slate-500">Historical Alerts</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {rec.historicalAlertCount}
                </p>
              </div>
            </div>

            {/* Engineering Reasons */}
            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-1.5">
                Prioritisation Rationale
              </p>
              <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                {rec.reasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
              <p className="text-[11px] text-slate-400 mt-2">{rec.locationDisclaimer}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
