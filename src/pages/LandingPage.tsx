import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Droplets,
  Gauge,
  Menu,
  Play,
  ShieldAlert,
  X,
} from 'lucide-react';
import { HeroPipeline3D } from '../three/HeroPipeline3D';
import { PipelineNetwork3D } from '../three/PipelineNetwork3D';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type {
  AnomalyModelMetrics,
  ClassificationMetrics,
  DemandForecastSummary,
  Pipeline,
} from '../types/domain';
import { createDefaultZones } from '../ml/syntheticDataset';

interface PublicOverviewData {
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
}

const DEFAULT_PREVIEW_ZONES = createDefaultZones();

export function LandingPage() {
  const { user, enterDemo } = useAuth();
  const navigate = useNavigate();

  const [leakDemoActive, setLeakDemoActive] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [overview, setOverview] = useState<PublicOverviewData | null>(null);
  const [selectedPreviewPipeId, setSelectedPreviewPipeId] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactOrg, setContactOrg] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [contactStatus, setContactStatus] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');
  const [contactError, setContactError] = useState('');

  useEffect(() => {
    api
      .getPublicOverview()
      .then((data) => {
        setOverview(data);
        if (data.pipelinesPreview.length > 0) {
          setSelectedPreviewPipeId(data.pipelinesPreview[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const handleViewDemo = async () => {
    setDemoLoading(true);
    try {
      if (!user) {
        await enterDemo('Administrator');
      }
      navigate('/dashboard');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactError('');
    setContactStatus('submitting');
    try {
      await api.submitContact({
        name: contactName,
        email: contactEmail,
        organization: contactOrg,
        message: contactMsg,
      });
      setContactStatus('sent');
      setContactName('');
      setContactEmail('');
      setContactOrg('');
      setContactMsg('');
    } catch (err) {
      setContactStatus('error');
      setContactError(err instanceof Error ? err.message : 'Unable to send inquiry.');
    }
  };

  const rf = overview?.evaluations.classification;
  const iso = overview?.evaluations.anomaly;
  const fc = overview?.evaluations.forecasting;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-[#07162b] whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Gauge className="w-5 h-5 text-sky-700 shrink-0" />
            AquaSentinel
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Primary">
            <a href="#problem" className="hover:text-[#07162b] transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#methodology" className="hover:text-[#07162b] transition-colors whitespace-nowrap shrink-0">
              Methodology
            </a>
            <a href="#network-demo" className="hover:text-[#07162b] transition-colors whitespace-nowrap shrink-0">
              3D Network
            </a>
            <a href="#contact" className="hover:text-[#07162b] transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={user ? '/dashboard' : '/login'}
              className="px-4 py-2 text-sm font-medium text-white bg-[#07162b] rounded-lg hover:bg-[#0c2340] transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Login'}
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Toggle navigation menu"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3 text-sm font-medium text-slate-700">
            <a href="#problem" onClick={() => setMobileNavOpen(false)} className="block py-1">
              Platform
            </a>
            <a href="#methodology" onClick={() => setMobileNavOpen(false)} className="block py-1">
              Methodology
            </a>
            <a href="#network-demo" onClick={() => setMobileNavOpen(false)} className="block py-1">
              3D Network
            </a>
            <a href="#contact" onClick={() => setMobileNavOpen(false)} className="block py-1">
              Contact
            </a>
          </div>
        )}
      </header>

      {/* Hero Section with Animated 3D Hydraulic Pipeline */}
      <section className="bg-[#07162b] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-mono text-sky-300 tracking-wide mb-4">
                Municipal Water Infrastructure Intelligence · Hydraulic Monitoring & Prediction
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12]">
                Predict pipeline leakage before water loss escalates.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                AquaSentinel unifies district-meter telemetry, interactive 3D underground network
                modelling, and trained machine learning models to detect pressure anomalies, classify
                leakage risk, forecast municipal demand, and prioritise field inspections.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleViewDemo}
                  disabled={demoLoading}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-500 transition-colors whitespace-nowrap"
                >
                  {demoLoading ? 'Opening Control Centre...' : 'Explore Platform'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-slate-600 text-slate-100 text-sm font-medium hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  Get Started
                </Link>
                <button
                  type="button"
                  onClick={handleViewDemo}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-sky-300 hover:text-white transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  View Demo
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col">
              <div className="relative w-full h-[360px] sm:h-[420px] lg:h-full min-h-[380px] rounded-xl overflow-hidden border border-slate-700/80 bg-[#040d1a]">
                <HeroPipeline3D leakDemoActive={leakDemoActive} />
                <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#07162b]/95 border border-slate-700 px-4 py-2.5 text-xs">
                  <div className="font-mono tabular-nums text-slate-200">
                    {leakDemoActive
                      ? 'Demo State: Pressurized Leak · 2.74 bar · ΔFlow 41.7 m³/h'
                      : 'Demo State: Nominal Conduit · 4.72 bar · Flow 186.4 m³/h'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLeakDemoActive((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                      leakDemoActive
                        ? 'bg-red-600 text-white hover:bg-red-500'
                        : 'bg-teal-600 text-white hover:bg-teal-500'
                    }`}
                  >
                    {leakDemoActive ? (
                      <>
                        <Droplets className="w-3.5 h-3.5" />
                        Restore Nominal Flow
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Simulate Pipe Leak
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Demonstration Statistics Strip (Full-width row below Hero split) */}
          <div className="mt-12 pt-8 border-t border-slate-800">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <p className="text-xs text-slate-400">Simulated Daily Supply</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-white">
                  {overview ? `${overview.demonstrationStats.totalSuppliedM3Day.toLocaleString()} m³` : '51,420 m³'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Estimated Non-Revenue Loss</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-sky-300">
                  {overview ? `${overview.demonstrationStats.estimatedLossPct}%` : '6.4%'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Monitored Network Scope</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-white">
                  {overview
                    ? `${overview.demonstrationStats.zonesMonitored} Zones / ${overview.demonstrationStats.pipelinesMonitored} Mains`
                    : '6 Zones / 12 Mains'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Random Forest ROC-AUC</p>
                <p className="mt-1 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-teal-300">
                  {rf ? `${(rf.rocAuc * 100).toFixed(1)}%` : 'Evaluating...'}
                </p>
              </div>
            </div>
            <p className="mt-4 text-xs text-slate-400">
              Demonstration data notice: Telemetry figures above are computed live from AquaSentinel’s
              reproducible synthetic municipal hydraulic simulator and held-out model evaluation split.
            </p>
          </div>
        </div>
      </section>

      {/* Water Loss Problem Statement + Architectural Photography */}
      <section id="problem" className="py-16 lg:py-24 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-mono text-sky-700 mb-3">01. The Water Loss Challenge</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
                Subsurface distribution networks lose treated water long before surface bursts appear.
              </h2>
              <p className="mt-4 text-base text-slate-600 leading-relaxed">
                Aging cast-iron and asbestos-cement mains experience silent background seepage,
                pressure transients, and meter discrepancies across interconnected district metered
                areas. Traditional reactive maintenance waits for visible pavement flooding or customer
                complaints, wasting millions of litres and destabilising supply pressure.
              </p>
              <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Continuous Hydraulic Balance Verification
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Compares inlet flow, outlet flow, metered consumption, and pressure variance across
                    every distribution segment to surface silent losses early.
                  </p>
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Evidence-Based Field Inspection Prioritisation
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Ranks pipelines by leakage probability, anomaly severity, material age, and asset
                    criticality so crews deploy acoustic correlation where impact is highest.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[340px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src="/src/assets/images/municipal_water_facility_1796838358014.jpg"
                  alt="Municipal water pumping station with deep navy and steel distribution manifolds"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Platform Capabilities & Workflow */}
      <section className="py-16 lg:py-24 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-mono text-sky-700 mb-3">02. Platform Architecture</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
              End-to-end engineering from sensor telemetry to prioritized field dispatch.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-7">
              <p className="font-mono text-xs text-slate-500">Stage 01 · Acquisition & Telemetry</p>
              <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                Real-Time District Metering & Controlled Simulation
              </h3>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Ingests pressure, flow rate, inlet/outlet balance, and consumption streams via REST API
                polling or CSV batch import. When live field IoT sensors are unavailable, AquaSentinel’s
                controlled sensor simulator produces realistic diurnal cycles, leak events, and sensor
                faults with transparent simulation labelling.
              </p>
            </div>

            <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-7">
              <p className="font-mono text-xs text-slate-500">Stage 02 · Spatial Twin</p>
              <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                3D Underground Network Visualisation
              </h3>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Inspect connected pipelines, valves, junctions, and reservoirs beneath a translucent
                smart-city surface with animated flow particles and leak highlighting.
              </p>
            </div>

            <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-7">
              <p className="font-mono text-xs text-slate-500">Stage 03 · Predictive Models</p>
              <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                Multi-Model Machine Learning Suite
              </h3>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Combines Random Forest classification, Isolation Forest unsupervised anomaly scoring,
                XGBoost demand regression, and Holt-Winters seasonal smoothing.
              </p>
            </div>

            <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-7">
              <p className="font-mono text-xs text-slate-500">Stage 04 · Utility Governance</p>
              <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                Shortage Forecasting, Inspection Queues & Audit Exports
              </h3>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Translates model outputs into zone-wise shortage risk rankings, ranked field inspection
                schedules with explicit hydraulic rationale, role-based access control, configurable
                thresholds, and downloadable CSV and printable PDF engineering reports.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Machine Learning Methodology with Live Evaluated Metrics */}
      <section id="methodology" className="py-16 lg:py-24 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-mono text-sky-700 mb-3">03. Machine Learning Methodology</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                Trained chronologically with transparent evaluation metrics.
              </h2>
              <p className="mt-4 text-sm text-slate-600 leading-relaxed">
                Every metric displayed below is calculated directly from AquaSentinel’s trained model
                pipeline on a chronological 75% train / 25% held-out test split of the reproducible
                30-day synthetic dataset—preventing temporal data leakage.
              </p>
              <div className="mt-6 rounded-xl overflow-hidden border border-slate-200">
                <img
                  src="/src/assets/images/smart_city_reservoir_1796838359448.jpg"
                  alt="Aerial view of modern municipal coastal water reservoir and filtration basins"
                  referrerPolicy="no-referrer"
                  className="w-full h-56 object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
              {/* Random Forest */}
              <div className="p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Random Forest · Leakage Risk Classification
                  </h3>
                  <span className="font-mono text-xs text-slate-500">
                    {rf ? `${rf.trainSamples} train / ${rf.testSamples} test` : 'Loading evaluation...'}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  Classifies Low, Medium, High, and Critical leakage risk from pressure, inlet/outlet
                  imbalance, pressure variance, flow variance, pipe age, and material degradation index.
                </p>
                {rf && (
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-4 pt-4 border-t border-slate-100 font-mono tabular-nums">
                    <div>
                      <div className="text-xs text-slate-500">Precision</div>
                      <div className="text-base font-semibold text-slate-900">{(rf.precision * 100).toFixed(1)}%</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Recall</div>
                      <div className="text-base font-semibold text-slate-900">{(rf.recall * 100).toFixed(1)}%</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">F1-Score</div>
                      <div className="text-base font-semibold text-slate-900">{(rf.f1Score * 100).toFixed(1)}%</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">ROC-AUC</div>
                      <div className="text-base font-semibold text-sky-700">{(rf.rocAuc * 100).toFixed(1)}%</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">PR-AUC</div>
                      <div className="text-base font-semibold text-teal-700">{(rf.prAuc * 100).toFixed(1)}%</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Isolation Forest */}
              <div className="p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Isolation Forest · Unsupervised Anomaly Detection
                  </h3>
                  <span className="font-mono text-xs text-slate-500">
                    {iso ? `${iso.nTrees} Trees · ψ=${iso.subsampleSize}` : 'Loading...'}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  Isolates unexpected nighttime consumption, pressure drops, flow volatility, and
                  sensor faults via path-length anomaly scoring.
                </p>
                {iso && (
                  <div className="mt-4 pt-4 border-t border-slate-100">
                    <div className="grid grid-cols-3 gap-4 font-mono tabular-nums">
                      <div>
                        <div className="text-xs text-slate-500">Synthetic Precision</div>
                        <div className="text-base font-semibold text-slate-900">
                          {(iso.precisionOnSyntheticLabels * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">Synthetic Recall</div>
                        <div className="text-base font-semibold text-slate-900">
                          {(iso.recallOnSyntheticLabels * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">Score Threshold</div>
                        <div className="text-base font-semibold text-sky-700">{iso.threshold.toFixed(2)}</div>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">{iso.limitationsNote}</p>
                  </div>
                )}
              </div>

              {/* XGBoost & Time-Series */}
              <div className="p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    XGBoost Regression & Holt-Winters Baseline · Demand Forecasting
                  </h3>
                  <span className="font-mono text-xs text-slate-500">24h & 7-Day Horizons</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  Compares L2-regularized gradient boosted lag regression against a 24-hour seasonal
                  Holt-Winters baseline on held-out demand windows.
                </p>
                {fc && (
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 font-mono tabular-nums text-xs">
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="font-semibold text-slate-900">XGBoost GBDT ({fc.zoneName})</div>
                      <div className="mt-1.5 text-slate-700">
                        MAE {fc.xgboost.mae} m³/h · RMSE {fc.xgboost.rmse} m³/h · MAPE {fc.xgboost.mapePct}%
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="font-semibold text-slate-900">Holt-Winters Baseline</div>
                      <div className="mt-1.5 text-slate-700">
                        MAE {fc.baseline.mae} m³/h · RMSE {fc.baseline.rmse} m³/h · MAPE {fc.baseline.mapePct}%
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 3D Pipeline Demonstration Section */}
      <section id="network-demo" className="py-16 lg:py-24 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div className="max-w-2xl">
              <p className="text-xs font-mono text-sky-700 mb-2">04. Interactive 3D Preview</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                Explore the underground distribution network in 3D.
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Drag to orbit, scroll to zoom, toggle the smart-city surface layer, or click any
                pipeline segment to inspect simulated hydraulic telemetry.
              </p>
            </div>
            <button
              type="button"
              onClick={handleViewDemo}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#07162b] text-white text-sm font-medium hover:bg-[#0c2340] transition-colors whitespace-nowrap"
            >
              Launch Full 3D Explorer
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {overview && overview.pipelinesPreview.length > 0 && (
            <PipelineNetwork3D
              pipelines={overview.pipelinesPreview}
              zones={DEFAULT_PREVIEW_ZONES}
              selectedPipelineId={selectedPreviewPipeId}
              onSelectPipeline={setSelectedPreviewPipeId}
              compactMode
            />
          )}
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-16 lg:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-mono text-sky-700 mb-3">05. Municipal Deployment Inquiries</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                Connect AquaSentinel to your district metering telemetry.
              </h2>
              <p className="mt-4 text-sm text-slate-600 leading-relaxed">
                Reach out to our water engineering team to schedule a SCADA integration walkthrough,
                import historical district meter CSV records, or evaluate zone-wise demand forecasting.
              </p>
              <div className="mt-8 space-y-2 text-sm text-slate-700">
                <p className="font-medium text-slate-900">AquaSentinel Systems Operations</p>
                <p className="font-mono text-xs text-slate-600">operations@aquasentinel.municipal</p>
                <p className="text-xs text-slate-500">
                  Hydraulic Infrastructure Control & Predictive Analytics Division
                </p>
              </div>
            </div>

            <div className="lg:col-span-7">
              <form
                onSubmit={handleContactSubmit}
                className="bg-slate-50 border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="contact-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Dr. Henrik Lindqvist"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Work Email
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="h.lindqvist@waterauthority.org"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-org" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Utility or Municipality
                  </label>
                  <input
                    id="contact-org"
                    type="text"
                    value={contactOrg}
                    onChange={(e) => setContactOrg(e.target.value)}
                    placeholder="Metropolitan Water Distribution Authority"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                <div>
                  <label htmlFor="contact-message" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Network Scope & Objectives
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    required
                    value={contactMsg}
                    onChange={(e) => setContactMsg(e.target.value)}
                    placeholder="Describe your metered zones, telemetry format, or leakage detection requirements..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                {contactStatus === 'error' && (
                  <p className="text-xs font-medium text-red-700" role="alert">
                    {contactError}
                  </p>
                )}

                {contactStatus === 'sent' && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700" role="status">
                    <CheckCircle2 className="w-4 h-4" />
                    Inquiry logged with AquaSentinel engineering operations.
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={contactStatus === 'submitting'}
                    className="px-5 py-2.5 rounded-lg bg-[#07162b] text-white text-sm font-medium hover:bg-[#0c2340] transition-colors whitespace-nowrap"
                  >
                    {contactStatus === 'submitting' ? 'Submitting...' : 'Send Engineering Inquiry'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-[#07162b] text-slate-400 border-t border-slate-800 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-white font-display font-semibold">
            <Gauge className="w-4 h-4 text-sky-400" />
            AquaSentinel
            <span className="text-slate-500 font-sans font-normal">
              · Intelligent Water Loss & Leakage Prediction System
            </span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/login" className="hover:text-white transition-colors">
              Operator Login
            </Link>
            <Link to="/register" className="hover:text-white transition-colors">
              Register Officer
            </Link>
            <span>© 2026 AquaSentinel Infrastructure</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
