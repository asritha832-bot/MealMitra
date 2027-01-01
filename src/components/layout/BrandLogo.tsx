import { Leaf } from 'lucide-react';

export function BrandLogo({
  compact = false,
  dark = false,
}: {
  compact?: boolean;
  dark?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white shadow-sm">
        <Leaf className="h-5 w-5" />
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <p
            className={`truncate text-base font-bold tracking-tight ${
              dark ? 'text-white' : 'text-slate-900'
            }`}
          >
            MealMitra
          </p>
          <p
            className={`truncate text-[11px] ${
              dark ? 'text-brand-200' : 'text-slate-500'
            }`}
          >
            Food Waste Prevention
          </p>
        </div>
      )}
    </div>
  );
}
