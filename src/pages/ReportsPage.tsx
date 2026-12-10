import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { api } from '../services/api';
import type {
  AnomalyModelMetrics,
  ClassificationMetrics,
  DashboardSummary,
  DemandForecastSummary,
  InspectionRecommendation,
  ShortageZoneAnalysis,
} from '../types/domain';
import { RiskText } from '../components/StatusLabel';

interface ReportSummaryData {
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
}

const CSV_REPORTS = [
  {
    type: 'daily',
    title: 'Daily Consumption & Hydraulic Balance',
    description: 'Zone-level daily supply, metered demand, loss volume, and average line pressure.',
  },
  {
    type: 'weekly',
    title: 'Weekly Consumption Summary',
    description: '7-day aggregated zone consumption, non-revenue water loss, and pressure trends.',
  },
  {
    type: 'monthly',
    title: 'Monthly Distribution Utility Ledger',
    description: '30-day rolling municipal network balance across all operational district zones.',
  },
  {
    type: 'pipelines',
    title: 'Pipeline Health & Asset Register',
    description: 'Complete segment inventory, material, installation year, condition score, and risk tier.',
  },
  {
    type: 'leakage',
    title: 'Leakage Risk Prediction Log',
    description: 'Random Forest segment probability scores, hydraulic deltas, and risk categories.',
  },
  {
    type: 'anomalies',
    title: 'Anomaly Detection Review Export',
    description: 'Isolation Forest scores, anomaly classifications, explanations, and audit statuses.',
  },
  {
    type: 'demand',
    title: 'Water Demand Forecast Schedule',
    description: 'Next-24h GBDT and Holt-Winters hourly projections with uncertainty bounds.',
  },
];

export function ReportsPage() {
  const [summary, setSummary] = useState<ReportSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getReportsSummary();
      setSummary(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reporting summary');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleDownloadCsv = async (reportType: string) => {
    setDownloadingType(reportType);
    setError(null);
    setNotice(null);
    try {
      const csvContent = await api.downloadCsvReport(reportType);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `aquasentinel-${reportType}-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setNotice(`Exported aquasentinel-${reportType}-report.csv successfully.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed');
    } finally {
      setDownloadingType(null);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  if (loading || !summary) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Preparing utility analytics and exportable reports...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 print:hidden">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 print:hidden">
          {notice}
        </div>
      )}

      {/* CSV Export Catalog */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-sky-700" />
              Exportable Utility Reports (CSV &amp; Printable PDF)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generated directly from live server telemetry and evaluated machine learning outputs.
            </p>
          </div>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#07162b] text-white text-xs font-semibold hover:bg-[#0e2647] transition-colors"
          >
            <Printer className="w-4 h-4" />
            Export / Print PDF Executive Report
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {CSV_REPORTS.map((rep) => (
            <div
              key={rep.type}
              className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3 bg-slate-50/40"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{rep.title}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{rep.description}</p>
              </div>
              <button
                type="button"
                disabled={downloadingType === rep.type}
                onClick={() => handleDownloadCsv(rep.type)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-sky-700" />
                {downloadingType === rep.type ? 'Generating CSV...' : 'Download CSV'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Printable Executive Utility Report */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              AquaSentinel Executive Water Distribution &amp; ML Report
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {summary.dashboard.dataSourceLabel} • Generated{' '}
              {new Date(summary.generatedAt).toLocaleString()}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">
            Format: Print-Ready PDF Summary
          </span>
        </div>

        {/* KPI Overview */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Total Water Supplied</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {summary.dashboard.totalWaterSuppliedM3.toLocaleString(undefined, {
                maximumFractionDigits: 0,
              })}{' '}
              m³
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Metered Consumption</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {summary.dashboard.totalConsumptionM3.toLocaleString(undefined, {
                maximumFractionDigits: 0,
              })}{' '}
              m³
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Estimated Non-Revenue Loss</p>
            <p className="font-mono text-xl font-bold text-amber-700 tabular-nums mt-1">
              {summary.dashboard.waterLossPct.toFixed(1)}%
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-500">Flagged Anomalies</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {summary.anomaliesCount}
            </p>
          </div>
        </div>

        {/* ML Evaluation Snapshot */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
            <h3 className="font-semibold text-slate-900">Random Forest Leakage Classifier</h3>
            <p className="font-mono text-slate-700 tabular-nums">
              Precision: {(summary.evaluations.classification.precision * 100).toFixed(1)}% •
              Recall: {(summary.evaluations.classification.recall * 100).toFixed(1)}%
            </p>
            <p className="font-mono text-slate-700 tabular-nums">
              F1: {(summary.evaluations.classification.f1Score * 100).toFixed(1)}% • ROC-AUC:{' '}
              {summary.evaluations.classification.rocAuc.toFixed(3)}
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
            <h3 className="font-semibold text-slate-900">Isolation Forest Anomaly Detector</h3>
            <p className="font-mono text-slate-700 tabular-nums">
              Trees: {summary.evaluations.anomaly.nTrees} • Threshold:{' '}
              {summary.evaluations.anomaly.threshold.toFixed(2)}
            </p>
            <p className="font-mono text-slate-700 tabular-nums">
              Synthetic F1: {(summary.evaluations.anomaly.f1OnSyntheticLabels * 100).toFixed(1)}%
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
            <h3 className="font-semibold text-slate-900">Demand Forecasting (GBDT vs HW)</h3>
            <p className="font-mono text-slate-700 tabular-nums">
              GBDT MAPE: {summary.evaluations.forecasting.xgboost.mapePct.toFixed(2)}% (MAE{' '}
              {summary.evaluations.forecasting.xgboost.mae.toFixed(2)})
            </p>
            <p className="font-mono text-slate-700 tabular-nums">
              Baseline MAPE: {summary.evaluations.forecasting.baseline.mapePct.toFixed(2)}%
            </p>
          </div>
        </div>

        {/* Top 5 Priority Inspections Table */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">
            Top 5 Priority Pipeline Inspections
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border border-slate-200">
              <thead>
                <tr className="bg-slate-50 text-left text-slate-600 border-b border-slate-200">
                  <th className="px-3 py-2">Rank</th>
                  <th className="px-3 py-2">Pipeline</th>
                  <th className="px-3 py-2">Zone</th>
                  <th className="px-3 py-2 text-right">Priority Score</th>
                  <th className="px-3 py-2">Tier</th>
                  <th className="px-3 py-2">Dispatch Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.inspections.slice(0, 5).map((rec) => (
                  <tr key={rec.pipelineId}>
                    <td className="px-3 py-2 font-mono font-bold">#{rec.rank}</td>
                    <td className="px-3 py-2 font-mono text-slate-900">
                      {rec.pipelineCode} — {rec.pipelineName}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{rec.zoneName}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                      {rec.priorityScore.toFixed(1)}
                    </td>
                    <td className="px-3 py-2">
                      <RiskText level={rec.priorityTier} />
                    </td>
                    <td className="px-3 py-2 text-slate-700">{rec.recommendedWindow}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
