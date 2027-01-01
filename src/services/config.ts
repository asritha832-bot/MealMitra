export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
export const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
export const fastApiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim();

const looksLikePlaceholder = (value: string) =>
  !value ||
  value.includes('YOUR_PROJECT_ID') ||
  value.includes('YOUR_SUPABASE_PUBLISHABLE');

export const isSupabaseConfigured =
  !looksLikePlaceholder(supabaseUrl) &&
  !looksLikePlaceholder(supabaseAnonKey) &&
  /^https?:\/\//.test(supabaseUrl);

export const STORAGE_BUCKET = 'mealmitra-files';
