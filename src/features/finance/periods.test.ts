import { describe, expect, it } from 'vitest'
import { lagosToday, periodLabel, periodRange, toCsv } from './periods'

describe('finance periods (Africa/Lagos)', () => {
  // 23:30 UTC on 31 Dec 2026 is already 1 Jan 2027 in Lagos.
  const newYear = new Date('2026-12-31T23:30:00Z')
  it('uses the Lagos date', () => {
    expect(lagosToday(newYear)).toBe('2027-01-01')
    expect(periodRange('year', newYear)).toEqual({ from: '2027-01-01', to: '2027-01-01' })
  })
  it('starts weeks on Monday and quarters on calendar quarters', () => {
    const sat = new Date('2026-12-19T12:00:00Z')
    expect(periodRange('week', sat).from).toBe('2026-12-14')
    expect(periodRange('quarter', sat).from).toBe('2026-10-01')
    expect(periodRange('month', sat).from).toBe('2026-12-01')
  })
  it('labels breakdown rows', () => {
    expect(periodLabel('2026-10-01', 'quarter')).toBe('Q4 2026')
    expect(periodLabel('2026-12-01', 'month')).toBe('Dec 2026')
    expect(periodLabel('2026-01-01', 'year')).toBe('2026')
  })
  it('quotes CSV safely', () => {
    expect(toCsv([['a,b', 'say "hi"', '=SUM(A1)', 5, null]])).toBe(
      `"a,b","say ""hi""",'=SUM(A1),5,`,
    )
  })
})
