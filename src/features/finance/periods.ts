/** Report periods in Africa/Lagos dates (YYYY-MM-DD), calendar financial year. */
export type PeriodKind = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom'

export function lagosToday(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' })
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${String(y)}-${pad(m)}-${pad(d)}`

/** The period containing today (weeks start on Monday). Custom returns today–today. */
export function periodRange(kind: PeriodKind, now = new Date()): { from: string; to: string } {
  const today = lagosToday(now)
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  switch (kind) {
    case 'week': {
      const date = new Date(Date.UTC(y, m - 1, d))
      const back = (date.getUTCDay() + 6) % 7
      date.setUTCDate(date.getUTCDate() - back)
      return { from: date.toISOString().slice(0, 10), to: today }
    }
    case 'month':
      return { from: iso(y, m, 1), to: today }
    case 'quarter':
      return { from: iso(y, Math.floor((m - 1) / 3) * 3 + 1, 1), to: today }
    case 'year':
      return { from: iso(y, 1, 1), to: today }
    default:
      return { from: today, to: today }
  }
}

/** Label for a breakdown row from its period start (e.g. "Dec 2026", "Q4 2026", "2026"). */
export function periodLabel(start: string, group: 'month' | 'quarter' | 'year'): string {
  const [y, m] = start.split('-').map(Number) as [number, number]
  if (group === 'year') return String(y)
  if (group === 'quarter') return `Q${String(Math.floor((m - 1) / 3) + 1)} ${String(y)}`
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** CSV text (RFC 4180 quoting; formula-leading cells are prefixed so spreadsheets don't run them). */
export function toCsv(rows: (string | number | null)[][]): string {
  return rows
    .map((r) =>
      r
        .map((v) => {
          let s = v === null ? '' : String(v)
          if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\r\n')
}
