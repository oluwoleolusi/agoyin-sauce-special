import { describe, expect, it } from 'vitest'
import { isSupabaseConfigured, parsePublicEnv } from './env'

describe('parsePublicEnv', () => {
  const prod = {
    VITE_SUPABASE_URL: 'https://wvuhqfafhytcdixvjzwy.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'anon',
  }

  it('keeps the development server away from the production project', () => {
    const dev = parsePublicEnv({ ...prod, DEV: true } as unknown as ImportMetaEnv)
    expect(isSupabaseConfigured(dev)).toBe(false)
    const optIn = parsePublicEnv({
      ...prod,
      DEV: true,
      VITE_ALLOW_PRODUCTION_BACKEND: 'true',
    } as unknown as ImportMetaEnv)
    expect(isSupabaseConfigured(optIn)).toBe(true)
    const build = parsePublicEnv({ ...prod, DEV: false } as unknown as ImportMetaEnv)
    expect(isSupabaseConfigured(build)).toBe(true)
  })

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
