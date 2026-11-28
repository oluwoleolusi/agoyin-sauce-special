// Deno-only wiring shared by the Edge Function entry points.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected automatically by
// Supabase into every Edge Function; they are never exposed to the browser.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import type { Rpc } from './http.ts'

declare const Deno: { env: { get(name: string): string | undefined } }

export function env(name: string): string {
  return Deno.env.get(name) ?? ''
}

export function serviceClient() {
  const url = env('SUPABASE_URL')
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Supabase service credentials are not configured')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function rpcWith(client: ReturnType<typeof serviceClient>): Rpc {
  return async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw new Error(`${fn} failed: ${error.message}`)
    return data as T
  }
}

export function log(message: string, detail: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ message, ...detail }))
}
