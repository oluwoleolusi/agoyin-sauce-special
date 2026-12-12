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
  /** Sign-in buttons to show: only providers the owner has enabled in Supabase (Google). */
  authProviders: 'google'[]
}

function read(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed === '' ? undefined : trimmed
}

/** The live shop's Supabase project (D75). */
export const PRODUCTION_SUPABASE_REF = 'wvuhqfafhytcdixvjzwy'

export function parsePublicEnv(source: ImportMetaEnv): PublicEnv {
  let supabaseUrl = read(source.VITE_SUPABASE_URL)
  // The dev server never talks to the live shop by accident: it would create
  // real orders. Opt in explicitly with VITE_ALLOW_PRODUCTION_BACKEND=true.
  if (
    source.DEV &&
    supabaseUrl?.includes(PRODUCTION_SUPABASE_REF) &&
    source.VITE_ALLOW_PRODUCTION_BACKEND !== 'true'
  ) {
    console.warn('Production Supabase ignored in development; running in preview mode.')
    supabaseUrl = undefined
  }
  return {
    supabaseUrl,
    supabaseAnonKey: read(source.VITE_SUPABASE_ANON_KEY),
    appBaseUrl: read(source.VITE_APP_BASE_URL),
    authProviders: (['google'] as const).filter((p) =>
      (source.VITE_AUTH_PROVIDERS ?? '')
        .toLowerCase()
        .split(',')
        .map((v) => v.trim())
        .includes(p),
    ),
  }
}

export const env: PublicEnv = parsePublicEnv(import.meta.env)

/** Supabase credentials are not supplied yet; features must handle this explicitly. */
export function isSupabaseConfigured(config: PublicEnv = env): boolean {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey)
}
