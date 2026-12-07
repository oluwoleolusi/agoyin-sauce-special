import { parseNairaToKobo } from '../../lib/money'

/** Offline sales: labels and the checks run before a sale is sent to the database. */

export const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  phone: 'Phone call',
  walk_in: 'Walk-in',
  market_event: 'Market or event',
  direct: 'Direct order',
  other: 'Other',
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  pos: 'POS / card',
  payment_link: 'Payment link',
  other: 'Other',
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  paid: 'Paid in full',
  part_paid: 'Part paid',
  unpaid: 'Not paid yet',
}

export interface SaleLineInput {
  productId: string
  quantity: string
  /** Naira, as typed. */
  unitPrice: string
}

export interface SaleFormInput {
  locationId: string
  /** yyyy-mm-dd and HH:mm, Lagos time. */
  soldDate: string
  soldTime: string
  channel: string
  paymentMethod: string
  paymentStatus: string
  /** Naira, as typed; part payments only. */
  amountPaid: string
  customerName: string
  customerPhone: string
  customerEmail: string
  note: string
  lines: SaleLineInput[]
}

export interface SalePayload {
  idempotency_key: string
  location_id: string
  sold_at: string
  channel: string
  payment_method: string
  payment_status: string
  amount_paid_kobo?: number
  customer: { name: string; phone: string; email: string }
  note: string
  items: { product_id: string; quantity: number; unit_price_kobo: number }[]
}

/** Lagos is UTC+1 all year (no daylight saving). */
export function lagosToIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null
  const d = new Date(`${date}T${time}:00+01:00`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Today's date and current time in Lagos, for the form's defaults. */
export function lagosNow(now = new Date()): { date: string; time: string } {
  const iso = new Date(now.getTime() + 3_600_000).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

export function lineTotalKobo(line: SaleLineInput): number | null {
  const qty = /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity.trim()) : NaN
  const price = parseNairaToKobo(line.unitPrice)
  return qty > 0 && price !== null ? qty * price : null
}

/** Validates the form; returns the RPC payload or the first problem, in plain words. */
export function buildSalePayload(
  f: SaleFormInput,
  key: string,
  now = new Date(),
): { ok: true; payload: SalePayload; totalKobo: number } | { ok: false; error: string } {
  const lines = f.lines.filter((l) => l.productId)
  if (lines.length === 0) return { ok: false, error: 'Add at least one product.' }
  if (new Set(lines.map((l) => l.productId)).size !== lines.length) {
    return { ok: false, error: 'A product is listed twice. Combine the quantities on one line.' }
  }
  const items: SalePayload['items'] = []
  for (const l of lines) {
    const quantity = /^\d+$/.test(l.quantity.trim()) ? Number(l.quantity.trim()) : NaN
    if (!(quantity >= 1 && quantity <= 100000)) {
      return { ok: false, error: 'Enter each quantity as a whole number above 0.' }
    }
    const price = parseNairaToKobo(l.unitPrice)
    if (price === null) return { ok: false, error: 'Enter the price each product was sold at.' }
    items.push({ product_id: l.productId, quantity, unit_price_kobo: price })
  }
  const totalKobo = items.reduce((t, i) => t + i.quantity * i.unit_price_kobo, 0)
  if (!f.locationId) return { ok: false, error: 'Choose where the stock came from.' }
  const soldAt = lagosToIso(f.soldDate, f.soldTime)
  if (!soldAt) return { ok: false, error: 'Enter the date and time of the sale.' }
  if (new Date(soldAt).getTime() > now.getTime() + 5 * 60_000) {
    return { ok: false, error: 'The sale date cannot be in the future.' }
  }
  if (!f.channel) return { ok: false, error: 'Choose how the sale was made.' }
  if (!f.paymentMethod) return { ok: false, error: 'Choose the payment method.' }
  if (!f.paymentStatus) return { ok: false, error: 'Choose the payment status.' }
  let amountPaid: number | undefined
  if (f.paymentStatus === 'part_paid') {
    const paid = parseNairaToKobo(f.amountPaid)
    if (paid === null || paid <= 0 || paid >= totalKobo) {
      return {
        ok: false,
        error: 'For a part payment, enter an amount above ₦0 and below the total.',
      }
    }
    amountPaid = paid
  }
  const email = f.customerEmail.trim()
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { ok: false, error: 'Check the customer’s email address, or leave it empty.' }
  }
  return {
    ok: true,
    totalKobo,
    payload: {
      idempotency_key: key,
      location_id: f.locationId,
      sold_at: soldAt,
      channel: f.channel,
      payment_method: f.paymentMethod,
      payment_status: f.paymentStatus,
      ...(amountPaid !== undefined && { amount_paid_kobo: amountPaid }),
      customer: { name: f.customerName.trim(), phone: f.customerPhone.trim(), email },
      note: f.note.trim(),
      items,
    },
  }
}
