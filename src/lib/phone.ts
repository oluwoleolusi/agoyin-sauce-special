/**
 * Nigerian phone normalisation to E.164. Mirrors public.normalise_ng_phone in
 * the database (the database is authoritative; this is for instant feedback).
 */
export function normaliseNgPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (/^234[789][01]\d{8}$/.test(digits)) return `+${digits}`
  if (/^0[789][01]\d{8}$/.test(digits)) return `+234${digits.slice(1)}`
  if (/^[789][01]\d{8}$/.test(digits)) return `+234${digits}`
  return null
}
