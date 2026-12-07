import { describe, expect, it } from 'vitest'
import { defFor as maybeDef, fromInput, toDisplay, toInput } from './settings-config'

const defFor = (key: string) => {
  const d = maybeDef(key)
  if (!d) throw new Error(`missing ${key}`)
  return d
}

describe('settings naira and kobo', () => {
  it('shows and accepts naira while storing kobo', () => {
    expect(fromInput('naira', '₦10,000')).toEqual({ ok: true, value: 1_000_000 })
    expect(fromInput('naira', '10000')).toEqual({ ok: true, value: 1_000_000 })
    expect(toInput('naira', 1_000_000)).toBe('10000')
    const def = defFor('affiliate_withdrawal_minimum_kobo')
    expect(toDisplay(def, 1_000_000)).toBe('₦10,000')
    expect(toDisplay(def, null)).toBe('Not set')
    // Round trip does not multiply twice.
    expect(fromInput('naira', toInput('naira', 1_000_000))).toEqual({ ok: true, value: 1_000_000 })
    expect(fromInput('naira', '')).toEqual({ ok: true, value: null })
    expect(fromInput('naira', '0.5').ok).toBe(false)
    expect(fromInput('naira', 'ten').ok).toBe(false)
  })

  it('describes locked settings in words', () => {
    expect(toDisplay(defFor('affiliate_withdrawals_enabled'), false)).toMatch(/^Closed/)
    expect(toDisplay(defFor('pod_restriction_matching'), 'not_enforced')).toMatch(/^Not enforced/)
    expect(fromInput('locked', 'true').ok).toBe(false)
  })

  it('validates days, minutes and email', () => {
    expect(fromInput('days', '30')).toEqual({ ok: true, value: 30 })
    expect(fromInput('minutes', '1.5').ok).toBe(false)
    expect(fromInput('email', 'orders@example.test')).toEqual({
      ok: true,
      value: 'orders@example.test',
    })
    expect(fromInput('email', 'nope').ok).toBe(false)
  })
})
