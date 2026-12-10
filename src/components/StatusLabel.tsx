import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { AlertStatus, PipelineStatus, RiskCategory } from '../types/domain';

export function RiskText({ level }: { level: RiskCategory | PipelineStatus }) {
  if (level === 'Critical') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        Critical
      </span>
    );
  }
  if (level === 'High' || level === 'At Risk') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {level}
      </span>
    );
  }
  if (level === 'Medium' || level === 'Watch') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-800 whitespace-nowrap">
        <Info className="w-3.5 h-3.5 shrink-0" />
        {level}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      {level}
    </span>
  );
}

export function AlertStatusText({ status }: { status: AlertStatus }) {
  const cls =
    status === 'New'
      ? 'text-red-700 font-semibold'
      : status === 'Under Investigation'
        ? 'text-amber-700 font-semibold'
        : status === 'Resolved'
          ? 'text-emerald-700 font-medium'
          : 'text-slate-500 font-medium';
  return <span className={`text-xs whitespace-nowrap ${cls}`}>{status}</span>;
}
