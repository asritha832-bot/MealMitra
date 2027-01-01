import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

export function EmptyState({
  title,
  description,
  icon,
  action,
  compact = false,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-surface-border bg-surface-base/70 text-center ${
        compact ? 'px-4 py-6' : 'px-6 py-10'
      }`}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
