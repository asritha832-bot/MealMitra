import { Leaf } from 'lucide-react';

export function LoadingScreen({ message = 'Loading MealMitra...' }: { message?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-base px-4 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-700 text-white">
        <Leaf className="h-6 w-6" />
      </div>
      <p className="text-sm font-medium text-slate-700">{message}</p>
    </div>
  );
}
