/** Timestamps are stored in UTC and always displayed in Africa/Lagos. */
const lagos = new Intl.DateTimeFormat('en-NG', {
  timeZone: 'Africa/Lagos',
  dateStyle: 'medium',
  timeStyle: 'short',
})

export function formatLagosDateTime(iso: string): string {
  return lagos.format(new Date(iso))
}
