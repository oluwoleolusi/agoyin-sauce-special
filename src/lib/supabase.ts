import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env, isSupabaseConfigured } from '../config/env'

/**
 * Browser Supabase client using the public anon key. All access is governed by
 * Row Level Security and database functions. null until a project is configured.
 */
export const supabase: SupabaseClient | null =
  isSupabaseConfigured() && env.supabaseUrl && env.supabaseAnonKey
    ? createClient(env.supabaseUrl, env.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('The online store is not connected yet.')
  return supabase
}

interface QueryResult {
  data: unknown
  error: { message: string } | null
}

/**
 * Calls a database function. Without generated database types (they need a
 * live project: `supabase gen types`), the caller states the expected shape.
 */
export async function callRpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const result: QueryResult = await requireSupabase().rpc(fn, args)
  if (result.error) throw new Error(result.error.message)
  return result.data as T
}

/** Awaits a select query and returns its rows, throwing on error. */
export async function rowsOf<T>(query: PromiseLike<QueryResult>): Promise<T[]> {
  const result = await query
  if (result.error) throw new Error(result.error.message)
  return (result.data ?? []) as T[]
}
