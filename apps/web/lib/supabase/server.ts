/**
 * Server-Side Supabase Client Factory (Next.js App Router)
 * Never exposes SUPABASE_SERVICE_ROLE_KEY to browser bundles.
 */
export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
}

export function getPublicSupabaseConfig(): SupabaseEnvConfig {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local or run `npm run dev:local` for the standalone local engine.',
    );
  }
  return { url, anonKey };
}
