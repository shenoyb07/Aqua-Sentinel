import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { Pipeline, Zone } from '../types/domain';
import { PipelineNetwork3D } from '../three/PipelineNetwork3D';
import { RiskText } from '../components/StatusLabel';

export function Explorer3DPage() {
  const { isAdmin } = useAuth();
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState('');

  const loadData = useCallback(async () => {
    try {
      const res = await api.getPipelines({});
      setPipelines(res.pipelines);
      setZones(res.zones);
      setSelectedPipelineId((prev) => prev ?? res.pipelines.find((p) => p.code === 'PL-202')?.id ?? res.pipelines[0]?.id ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleLeak = async (pipelineId: string, active: boolean) => {
    setStatusMessage('');
    try {
      const res = await api.simulatorAction('leak', { pipelineId, active });
      await loadData();
      if (res.pipeline) {
        setStatusMessage(
          active
            ? `Controlled leak simulation activated on ${res.pipeline.code}. Pressure dropped to ${res.pipeline.currentPressureBar.toFixed(2)} bar.`
            : `Leak simulation cleared on ${res.pipeline.code}. Hydraulic flow restored.`,
        );
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to toggle leak simulation.');
    }
  };

  const handleSelectZone = (zoneId: string) => {
    setSelectedZoneId(zoneId);
    const firstInZone = pipelines.find((p) => p.zoneId === zoneId);
    if (firstInZone) setSelectedPipelineId(firstInZone.id);
  };

  const selectedPipe = pipelines.find((p) => p.id === selectedPipelineId) ?? pipelines[0] ?? null;
  const visiblePipes =
    selectedZoneId === 'all' ? pipelines : pipelines.filter((p) => p.zoneId === selectedZoneId);

  if (loading) {
    return <div className="h-[620px] rounded-xl bg-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {/* Main Interactive 3D Viewport */}
      <PipelineNetwork3D
        pipelines={pipelines}
        zones={zones}
        selectedPipelineId={selectedPipelineId}
        onSelectPipeline={setSelectedPipelineId}
        onSelectZone={handleSelectZone}
        onToggleLeak={handleToggleLeak}
        canSimulateLeak={isAdmin}
      />

      {statusMessage && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          {statusMessage}
        </div>
      )}

      {/* Selected Pipeline Telemetry & Quick Selector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <p className="text-xs font-mono text-sky-700">Selected Underground Segment</p>
          {selectedPipe ? (
            <>
              <div className="mt-1 flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {selectedPipe.code} · {selectedPipe.name}
                </h2>
                <RiskText level={selectedPipe.riskCategory} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedPipe.zoneName} · {selectedPipe.material} · Depth {selectedPipe.geometry3D.depthM} m
              </p>

              <div className="mt-5 grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 font-mono tabular-nums text-xs">
                <div>
                  <div className="text-slate-500 font-sans">Operating Pressure</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {selectedPipe.currentPressureBar.toFixed(2)} bar
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">Leak Risk Score</div>
                  <div className="mt-1 text-lg font-bold text-sky-700">
                    {(selectedPipe.leakProbability * 100).toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">Inlet Flow</div>
                  <div className="mt-1 text-base font-semibold text-slate-900">
                    {selectedPipe.inletFlowM3h.toFixed(1)} m³/h
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">Outlet Flow</div>
                  <div className="mt-1 text-base font-semibold text-slate-900">
                    {selectedPipe.outletFlowM3h.toFixed(1)} m³/h
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">Flow Imbalance</div>
                  <div className="mt-1 text-base font-semibold text-amber-700">
                    {Math.max(0, selectedPipe.inletFlowM3h - selectedPipe.outletFlowM3h).toFixed(1)} m³/h
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">Condition Index</div>
                  <div className="mt-1 text-base font-semibold text-slate-900">
                    {Math.round(selectedPipe.historicalConditionScore)} / 100
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-4 text-sm text-slate-500">Click any pipeline in the 3D network to inspect telemetry.</p>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Network Segment & Zone Selector
              </h2>
              <p className="text-xs text-slate-500">
                Select a zone or pipeline below to focus the 3D camera automatically
              </p>
            </div>
            <select
              aria-label="Filter 3D explorer by zone"
              value={selectedZoneId}
              onChange={(e) => setSelectedZoneId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="all">All Zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.code} · {z.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
            {visiblePipes.map((p) => {
              const active = p.id === selectedPipe?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPipelineId(p.id)}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    active
                      ? 'border-sky-600 bg-sky-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">{p.code}</span>
                    <RiskText level={p.riskCategory} />
                  </div>
                  <div className="mt-1 text-xs text-slate-700 truncate">{p.name}</div>
                  <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                    {p.currentPressureBar.toFixed(2)} bar · {p.currentFlowM3h.toFixed(0)} m³/h
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
