/** All money is handled as integer kobo (₦1 = 100 kobo). Display only here. */
const options = { style: 'currency', currency: 'NGN', currencyDisplay: 'narrowSymbol' } as const
const wholeNaira = new Intl.NumberFormat('en-NG', { ...options, maximumFractionDigits: 0 })
const withKobo = new Intl.NumberFormat('en-NG', { ...options, minimumFractionDigits: 2 })

export function formatNaira(kobo: number): string {
  return kobo % 100 === 0 ? wholeNaira.format(kobo / 100) : withKobo.format(kobo / 100)
}

/** Parses a naira amount typed by staff (e.g. "12,530" or "12530.50") into kobo. */
export function parseNairaToKobo(input: string): number | null {
  const cleaned = input.replace(/[₦,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const [whole = '0', fraction = ''] = cleaned.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}
