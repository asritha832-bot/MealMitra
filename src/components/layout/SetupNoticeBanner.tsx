import { Alert } from '../ui';

export function SetupNoticeBanner() {
  return (
    <Alert tone="warning" title="Supabase is not connected yet">
      <p>
        Create a <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">.env</code>{' '}
        file in the project root by copying{' '}
        <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">.env.example</code>,
        then paste your <strong>VITE_SUPABASE_URL</strong> and{' '}
        <strong>VITE_SUPABASE_ANON_KEY</strong> (public/anon key only — never a secret key).
        Restart the dev server after saving.
      </p>
    </Alert>
  );
}
