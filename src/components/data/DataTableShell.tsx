import type { ReactNode } from 'react';
import { Card, EmptyState } from '../ui';

export function DataTableShell({
  title,
  description,
  columns,
  emptyTitle,
  emptyDescription,
  action,
  children,
  hasRows = false,
}: {
  title: string;
  description?: string;
  columns: string[];
  emptyTitle: string;
  emptyDescription: string;
  action?: ReactNode;
  children?: ReactNode;
  hasRows?: boolean;
}) {
  return (
    <Card title={title} description={description} action={action}>
      {hasRows && children ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-surface-border text-xs font-semibold uppercase tracking-wide text-slate-500">
                {columns.map((col) => (
                  <th key={col} className="px-3 py-2.5">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">{children}</tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="hidden overflow-x-auto rounded-lg border border-surface-border bg-surface-base/60 sm:block">
            <div className="grid gap-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
              {columns.map((col) => (
                <div key={col} className="truncate">
                  {col}
                </div>
              ))}
            </div>
          </div>
          <EmptyState
            compact
            title={emptyTitle}
            description={emptyDescription}
          />
        </div>
      )}
    </Card>
  );
}
