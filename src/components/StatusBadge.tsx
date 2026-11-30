import { AlertCircle, CheckCircle2, Clock, PackageCheck } from 'lucide-react';
import type { PickupStatus } from '../types.ts';

interface StatusLabelProps {
  status: PickupStatus;
  compact?: boolean;
}

export function StatusLabel({ status, compact = false }: StatusLabelProps) {
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <PackageCheck className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Entregado' : 'Entregado'}</span>
      </span>
    );
  }
  if (status === 'arrived') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Pasó</span>
      </span>
    );
  }
  if (status === 'missed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>No pasó</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>Programado</span>
    </span>
  );
}
