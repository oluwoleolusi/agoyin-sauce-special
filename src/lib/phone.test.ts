import { describe, expect, it } from 'vitest'
import { normaliseNgPhone } from './phone'

describe('normaliseNgPhone', () => {
  it.each([
    ['0803 123 4567', '+2348031234567'],
    ['+234 803 123 4567', '+2348031234567'],
    ['2348031234567', '+2348031234567'],
    ['8031234567', '+2348031234567'],
    ['0901-234-5678', '+2349012345678'],
  ])('normalises %s', (input, expected) => {
    expect(normaliseNgPhone(input)).toBe(expected)
  })

  it.each(['12345', '0603 123 4567', '', '+44 20 7946 0958'])('rejects %s', (input) => {
    expect(normaliseNgPhone(input)).toBeNull()
  })
})
