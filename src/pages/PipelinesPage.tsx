import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { Pipeline, PipelineMaterial, Zone } from '../types/domain';
import { RiskText } from '../components/StatusLabel';

const MATERIALS: PipelineMaterial[] = [
  'Ductile Iron',
  'HDPE',
  'PVC',
  'Cast Iron',
  'Steel',
  'Asbestos Cement',
];

export function PipelinesPage() {
  const { isAdmin } = useAuth();
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneFilter, setZoneFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPipe, setEditingPipe] = useState<Pipeline | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<Pipeline | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formZoneId, setFormZoneId] = useState('zone-north');
  const [formMaterial, setFormMaterial] = useState<PipelineMaterial>('HDPE');
  const [formLength, setFormLength] = useState('1800');
  const [formDiameter, setFormDiameter] = useState('400');
  const [formYear, setFormYear] = useState('2022');
  const [formCriticality, setFormCriticality] = useState('4');
  const [formPressure, setFormPressure] = useState('4.5');
  const [formFlow, setFormFlow] = useState('165');
  const [saving, setSaving] = useState(false);

  const loadPipelines = useCallback(async () => {
    setError('');
    try {
      const res = await api.getPipelines({
        zoneId: zoneFilter,
        status: statusFilter,
        search,
      });
      setPipelines(res.pipelines);
      setZones(res.zones);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pipelines.');
    } finally {
      setLoading(false);
    }
  }, [zoneFilter, statusFilter, search]);

  useEffect(() => {
    loadPipelines();
  }, [loadPipelines]);

  const openCreateModal = () => {
    setEditingPipe(null);
    setFormCode(`PL-${700 + pipelines.length}`);
    setFormName('');
    setFormZoneId(zones[0]?.id ?? 'zone-north');
    setFormMaterial('HDPE');
    setFormLength('1600');
    setFormDiameter('350');
    setFormYear('2023');
    setFormCriticality('4');
    setFormPressure('4.6');
    setFormFlow('170');
    setModalOpen(true);
  };

  const openEditModal = (pipe: Pipeline) => {
    setEditingPipe(pipe);
    setFormCode(pipe.code);
    setFormName(pipe.name);
    setFormZoneId(pipe.zoneId);
    setFormMaterial(pipe.material);
    setFormLength(String(pipe.lengthMeters));
    setFormDiameter(String(pipe.diameterMm));
    setFormYear(String(pipe.installYear));
    setFormCriticality(String(pipe.criticality));
    setFormPressure(String(pipe.nominalPressureBar));
    setFormFlow(String(pipe.nominalFlowM3h));
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editingPipe) {
        await api.updatePipeline(editingPipe.id, {
          name: formName,
          zoneId: formZoneId,
          material: formMaterial,
          lengthMeters: Number(formLength),
          diameterMm: Number(formDiameter),
          installYear: Number(formYear),
          criticality: Number(formCriticality),
          nominalPressureBar: Number(formPressure),
          nominalFlowM3h: Number(formFlow),
        });
      } else {
        await api.createPipeline({
          code: formCode,
          name: formName,
          zoneId: formZoneId,
          material: formMaterial,
          lengthMeters: Number(formLength),
          diameterMm: Number(formDiameter),
          installYear: Number(formYear),
          criticality: Number(formCriticality),
          nominalPressureBar: Number(formPressure),
          nominalFlowM3h: Number(formFlow),
        });
      }
      setModalOpen(false);
      await loadPipelines();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save pipeline.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (pipe: Pipeline) => {
    setError('');
    try {
      await api.deletePipeline(pipe.id);
      if (selectedDetail?.id === pipe.id) setSelectedDetail(null);
      await loadPipelines();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete pipeline.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, material..."
              aria-label="Search pipelines"
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <select
            aria-label="Filter pipelines by zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="all">All Zones</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code} · {z.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter pipelines by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="all">All Statuses</option>
            <option value="Healthy">Healthy</option>
            <option value="Watch">Watch</option>
            <option value="At Risk">At Risk</option>
            <option value="Critical">Critical</option>
          </select>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#07162b] text-white text-sm font-medium hover:bg-[#0c2340] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Pipeline
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-4 font-medium">Pipeline ID</th>
                <th className="py-3 px-4 font-medium">Name & Zone</th>
                <th className="py-3 px-4 font-medium">Material</th>
                <th className="py-3 px-4 font-medium text-right">Length / Dia</th>
                <th className="py-3 px-4 font-medium text-right">Installed</th>
                <th className="py-3 px-4 font-medium text-right">Pressure</th>
                <th className="py-3 px-4 font-medium text-right">Flow</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Condition</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-sm text-slate-500">
                    Loading pipeline inventory...
                  </td>
                </tr>
              ) : pipelines.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-sm text-slate-500">
                    No pipelines match the active search or filter criteria.
                  </td>
                </tr>
              ) : (
                pipelines.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedDetail(p)}
                        className="text-sky-700 hover:underline"
                      >
                        {p.code}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.zoneName}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">{p.material}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {p.lengthMeters.toLocaleString()} m · Ø{p.diameterMm} mm
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                      {p.installYear}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900">
                      {p.currentPressureBar.toFixed(2)} bar
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900">
                      {p.currentFlowM3h.toFixed(1)} m³/h
                    </td>
                    <td className="py-3 px-4">
                      <RiskText level={p.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                      {Math.round(p.historicalConditionScore)}/100
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedDetail(p)}
                          className="text-xs font-medium text-sky-700 hover:text-sky-900"
                        >
                          Details
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              aria-label={`Edit ${p.code}`}
                              className="p-1 text-slate-500 hover:text-slate-900"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(p)}
                              aria-label={`Delete ${p.code}`}
                              className="p-1 text-slate-500 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Pipeline Specification Panel */}
      {selectedDetail && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-sky-700">
                {selectedDetail.code} · {selectedDetail.zoneName}
              </p>
              <h2 className="font-display text-lg font-bold text-slate-900 mt-1">
                {selectedDetail.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              className="p-1.5 text-slate-500 hover:text-slate-900"
              aria-label="Close pipeline details"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-200 text-xs">
            <div>
              <span className="text-slate-500">Material & Age</span>
              <p className="mt-1 font-mono text-slate-900">
                {selectedDetail.material} ({2026 - selectedDetail.installYear} yrs)
              </p>
            </div>
            <div>
              <span className="text-slate-500">Inlet / Outlet Flow</span>
              <p className="mt-1 font-mono tabular-nums text-slate-900">
                {selectedDetail.inletFlowM3h.toFixed(1)} / {selectedDetail.outletFlowM3h.toFixed(1)} m³/h
              </p>
            </div>
            <div>
              <span className="text-slate-500">Leak Probability</span>
              <p className="mt-1 font-mono tabular-nums text-slate-900">
                {(selectedDetail.leakProbability * 100).toFixed(1)}% ({selectedDetail.riskCategory})
              </p>
            </div>
            <div>
              <span className="text-slate-500">Last Field Inspection</span>
              <p className="mt-1 font-mono text-slate-900">{selectedDetail.lastInspectionDate}</p>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pipeline-modal-title"
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 shadow-xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="pipeline-modal-title" className="font-display text-lg font-bold text-slate-900">
                {editingPipe ? `Edit Pipeline ${editingPipe.code}` : 'Add Distribution Pipeline'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pm-code" className="block text-xs font-medium text-slate-700 mb-1">
                    Pipeline ID
                  </label>
                  <input
                    id="pm-code"
                    type="text"
                    required
                    disabled={Boolean(editingPipe)}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="pm-zone" className="block text-xs font-medium text-slate-700 mb-1">
                    Zone
                  </label>
                  <select
                    id="pm-zone"
                    value={formZoneId}
                    onChange={(e) => setFormZoneId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.code} · {z.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="pm-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Pipeline Name
                </label>
                <input
                  id="pm-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="North Sector Bypass Main"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="pm-mat" className="block text-xs font-medium text-slate-700 mb-1">
                    Material
                  </label>
                  <select
                    id="pm-mat"
                    value={formMaterial}
                    onChange={(e) => setFormMaterial(e.target.value as PipelineMaterial)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {MATERIALS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pm-len" className="block text-xs font-medium text-slate-700 mb-1">
                    Length (m)
                  </label>
                  <input
                    id="pm-len"
                    type="number"
                    required
                    min={50}
                    value={formLength}
                    onChange={(e) => setFormLength(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="pm-dia" className="block text-xs font-medium text-slate-700 mb-1">
                    Diameter (mm)
                  </label>
                  <input
                    id="pm-dia"
                    type="number"
                    required
                    min={50}
                    value={formDiameter}
                    onChange={(e) => setFormDiameter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="pm-year" className="block text-xs font-medium text-slate-700 mb-1">
                    Install Year
                  </label>
                  <input
                    id="pm-year"
                    type="number"
                    required
                    min={1920}
                    max={2026}
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="pm-crit" className="block text-xs font-medium text-slate-700 mb-1">
                    Criticality (1–5)
                  </label>
                  <input
                    id="pm-crit"
                    type="number"
                    required
                    min={1}
                    max={5}
                    value={formCriticality}
                    onChange={(e) => setFormCriticality(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="pm-pres" className="block text-xs font-medium text-slate-700 mb-1">
                    Pressure (bar)
                  </label>
                  <input
                    id="pm-pres"
                    type="number"
                    step="0.1"
                    required
                    value={formPressure}
                    onChange={(e) => setFormPressure(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="pm-flow" className="block text-xs font-medium text-slate-700 mb-1">
                    Flow (m³/h)
                  </label>
                  <input
                    id="pm-flow"
                    type="number"
                    step="1"
                    required
                    value={formFlow}
                    onChange={(e) => setFormFlow(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#07162b] text-white text-sm font-medium hover:bg-[#0c2340]"
                >
                  {saving ? 'Saving...' : editingPipe ? 'Save Changes' : 'Create Pipeline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
