import { describe, expect, it } from 'vitest'
import { isSupabaseConfigured, parsePublicEnv } from './env'

describe('parsePublicEnv', () => {
  it('treats blank values as missing', () => {
    const parsed = parsePublicEnv({ VITE_SUPABASE_URL: '  ' } as ImportMetaEnv)
    expect(parsed.supabaseUrl).toBeUndefined()
  })

  it('reports Supabase as configured only when URL and anon key are both present', () => {
    const partial = parsePublicEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co' } as ImportMetaEnv)
    const full = parsePublicEnv({
      VITE_SUPABASE_URL: 'https://x.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'anon',
    } as ImportMetaEnv)
    expect(isSupabaseConfigured(partial)).toBe(false)
    expect(isSupabaseConfigured(full)).toBe(true)
  })
})
