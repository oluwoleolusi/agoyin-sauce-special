/**
 * Single access point for browser-visible configuration.
 *
 * Only VITE_-prefixed variables reach the client and all of them are public.
 * Secrets (Supabase service-role key, Paystack secret key, email API keys)
 * belong exclusively in Supabase Edge Function secrets, never here.
 */
export interface PublicEnv {
  supabaseUrl: string | undefined
  supabaseAnonKey: string | undefined
  appBaseUrl: string | undefined
}

function read(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed === '' ? undefined : trimmed
}

export function parsePublicEnv(source: ImportMetaEnv): PublicEnv {
  return {
    supabaseUrl: read(source.VITE_SUPABASE_URL),
    supabaseAnonKey: read(source.VITE_SUPABASE_ANON_KEY),
    appBaseUrl: read(source.VITE_APP_BASE_URL),
  }
}

export const env: PublicEnv = parsePublicEnv(import.meta.env)

/** Supabase credentials are not supplied yet; features must handle this explicitly. */
export function isSupabaseConfigured(config: PublicEnv = env): boolean {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey)
}
