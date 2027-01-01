import type { ReactNode } from 'react';
import { Card } from '../ui';

/**
 * Displays a real database value, or an explicit empty indicator ("—")
 * when data does not exist yet. Never shows invented/fake numbers.
 */
export function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: number | string | null;
  hint: string;
  icon?: ReactNode;
}) {
  const isEmpty = value === null || value === undefined;
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {isEmpty ? '—' : value}
          </p>
        </div>
        {icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            {icon}
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {isEmpty ? 'No real data recorded yet' : hint}
      </p>
    </Card>
  );
}
