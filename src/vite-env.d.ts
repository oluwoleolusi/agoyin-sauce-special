/// <reference types="vite/client" />

/** Browser-visible environment variables. Everything here ends up in the public bundle. */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_APP_BASE_URL?: string
  /** Development only: "true" lets the dev server use the production project. */
  readonly VITE_ALLOW_PRODUCTION_BACKEND?: string
  /** Sign-in buttons to show, "google" (or empty); only once enabled in Supabase. */
  readonly VITE_AUTH_PROVIDERS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
