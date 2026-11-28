import { describe, expect, it } from 'vitest'
import { formatNaira, parseNairaToKobo } from './money'

describe('money', () => {
  it('formats kobo as naira', () => {
    expect(formatNaira(1253000)).toBe('₦12,530')
    expect(formatNaira(3561800)).toBe('₦35,618')
    expect(formatNaira(1250)).toBe('₦12.50')
  })

  it('parses staff-entered naira into kobo', () => {
    expect(parseNairaToKobo('12,530')).toBe(1253000)
    expect(parseNairaToKobo('₦15650')).toBe(1565000)
    expect(parseNairaToKobo('10.5')).toBe(1050)
    expect(parseNairaToKobo('abc')).toBeNull()
    expect(parseNairaToKobo('-5')).toBeNull()
    expect(parseNairaToKobo('1.234')).toBeNull()
  })
})
