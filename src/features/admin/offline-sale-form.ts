import { formatNaira, parseNairaToKobo } from '../../lib/money'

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

/** Fulfilment stages of an offline order, in order (they only move forward). */
export const FULFILMENT_LABELS: Record<string, string> = {
  recorded: 'Not started',
  preparing: 'Preparing',
  ready_for_dispatch: 'Ready for dispatch',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  completed: 'Completed',
}

export interface SaleLineInput {
  productId: string
  quantity: string
  /** Naira, as typed. */
  unitPrice: string
  /** Chosen option values by option code, e.g. { bean_type: 'drum' }. */
  options?: Record<string, string>
}

/** A product option the staff member must choose (e.g. the Beans variety). */
export interface RequiredOption {
  code: string
  label: string
}

export interface SaleFormInput {
  locationId: string
  /** yyyy-mm-dd and HH:mm, Lagos time. */
  soldDate: string
  soldTime: string
  channel: string
  /** Only when money was received with the sale. */
  paymentMethod: string
  paymentStatus: string
  /** Naira, as typed; part payments only. */
  amountPaid: string
  /** Optional transfer or POS reference for the payment taken now. */
  paymentReference?: string
  /** Staff confirmed recording the sale although stock is short. */
  allowShortfall?: boolean
  shortfallReason?: string
  customerName: string
  customerPhone: string
  customerEmail: string
  note: string
  /** Defaults to 'recorded'. */
  fulfilmentStatus?: string
  lines: SaleLineInput[]
}

export interface SalePayload {
  idempotency_key: string
  location_id: string
  sold_at: string
  channel: string
  payment_method?: string
  payment_reference?: string
  payment_status: string
  amount_paid_kobo?: number
  allow_shortfall?: boolean
  shortfall_reason?: string
  customer: { name: string; phone: string; email: string }
  note: string
  fulfilment_status: string
  items: {
    product_id: string
    quantity: number
    unit_price_kobo: number
    options?: Record<string, string>
  }[]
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
  requiredOptions: (productId: string) => RequiredOption[] = () => [],
): { ok: true; payload: SalePayload; totalKobo: number } | { ok: false; error: string } {
  const lines = f.lines.filter((l) => l.productId)
  if (lines.length === 0) return { ok: false, error: 'Add at least one product.' }
  const lineKey = (l: SaleLineInput) =>
    `${l.productId}|${JSON.stringify(Object.entries(l.options ?? {}).sort())}`
  if (new Set(lines.map(lineKey)).size !== lines.length) {
    return { ok: false, error: 'A product is listed twice. Combine the quantities on one line.' }
  }
  const items: SalePayload['items'] = []
  for (const l of lines) {
    const missing = requiredOptions(l.productId).find((o) => !l.options?.[o.code])
    if (missing) {
      return { ok: false, error: `Choose the ${missing.label.toLowerCase()} for each line.` }
    }
    const quantity = /^\d+$/.test(l.quantity.trim()) ? Number(l.quantity.trim()) : NaN
    if (!(quantity >= 1 && quantity <= 100000)) {
      return { ok: false, error: 'Enter each quantity as a whole number above 0.' }
    }
    const price = parseNairaToKobo(l.unitPrice)
    if (price === null) return { ok: false, error: 'Enter the price each product was sold at.' }
    const options = Object.fromEntries(Object.entries(l.options ?? {}).filter(([, v]) => v))
    items.push({
      product_id: l.productId,
      quantity,
      unit_price_kobo: price,
      ...(Object.keys(options).length > 0 && { options }),
    })
  }
  const totalKobo = items.reduce((t, i) => t + i.quantity * i.unit_price_kobo, 0)
  if (!f.locationId) return { ok: false, error: 'Choose where the stock came from.' }
  const soldAt = lagosToIso(f.soldDate, f.soldTime)
  if (!soldAt) return { ok: false, error: 'Enter the date and time of the sale.' }
  if (new Date(soldAt).getTime() > now.getTime() + 5 * 60_000) {
    return { ok: false, error: 'The sale date cannot be in the future.' }
  }
  if (!f.channel) return { ok: false, error: 'Choose how the sale was made.' }
  if (!f.paymentStatus) return { ok: false, error: 'Choose the payment status.' }
  const received = f.paymentStatus !== 'unpaid'
  if (received && !f.paymentMethod) return { ok: false, error: 'Choose how the customer paid.' }
  let amountPaid: number | undefined
  if (f.paymentStatus === 'part_paid') {
    const paid = parseNairaToKobo(f.amountPaid)
    if (paid === null || paid <= 0) {
      return { ok: false, error: 'Enter the amount the customer has paid so far.' }
    }
    if (paid > totalKobo) return { ok: false, error: overpaymentMessage(paid, totalKobo, 'total') }
    if (paid === totalKobo) {
      return {
        ok: false,
        error: `That is the full total of ${formatNaira(totalKobo)}; choose Paid in full.`,
      }
    }
    amountPaid = paid
  }
  const fulfilment = f.fulfilmentStatus ?? 'recorded'
  if (fulfilment === 'completed' && f.paymentStatus !== 'paid') {
    return {
      ok: false,
      error: 'An order can only be completed once it is fully paid. Choose another order status.',
    }
  }
  if (f.allowShortfall && (f.shortfallReason ?? '').trim().length < 3) {
    return { ok: false, error: 'Give a reason for recording this sale while stock is short.' }
  }
  if (!f.customerName.trim()) return { ok: false, error: 'Enter the customer’s name.' }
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
      ...(received && { payment_method: f.paymentMethod }),
      ...(received &&
        f.paymentReference?.trim() && { payment_reference: f.paymentReference.trim() }),
      payment_status: f.paymentStatus,
      ...(amountPaid !== undefined && { amount_paid_kobo: amountPaid }),
      ...(f.allowShortfall && {
        allow_shortfall: true,
        shortfall_reason: (f.shortfallReason ?? '').trim(),
      }),
      customer: { name: f.customerName.trim(), phone: f.customerPhone.trim(), email },
      note: f.note.trim(),
      fulfilment_status: fulfilment,
      items,
    },
  }
}

/**
 * The message staff see when an amount is more than is owed. Same wording as
 * the database, which checks again.
 */
export function overpaymentMessage(
  amountKobo: number,
  owedKobo: number,
  of: 'outstanding balance' | 'total' = 'outstanding balance',
): string {
  return `The customer has paid ${formatNaira(amountKobo - owedKobo)} more than the ${
    of === 'total' ? 'order total' : 'outstanding balance'
  } of ${formatNaira(owedKobo)}. Please check the amount entered.`
}

/** The figures an offline order's status is worked out from (as the database returns them). */
export interface OfflineOrderFigures {
  status: string
  payment_status: string
  fulfilment_status: string
  total_kobo: number
  amount_paid_kobo: number
  sold_quantity?: number
  returned_quantity?: number
  refund_owed_kobo?: number
  refunded_kobo?: number
  waiting_stock?: number
}

export type OfflineGroup =
  | 'awaiting_payment'
  | 'part_paid'
  | 'awaiting_processing'
  | 'in_preparation'
  | 'dispatched'
  | 'delivered_payment_due'
  | 'delivered'
  | 'returns'
  | 'done'

export interface OfflineOrderState {
  /** What staff need to know first. */
  label: string
  tone: 'neutral' | 'info' | 'warning' | 'success'
  /** Money: Paid / Part-paid (₦x due) / Unpaid. */
  payment: string
  /** Extra flags: returns, refunds, stock still to come. */
  flags: string[]
  group: OfflineGroup
}

/**
 * One status that says what needs to happen, from the independent payment,
 * fulfilment, return and refund records. Never "Completed" with money owed.
 */
export function offlineOrderState(s: OfflineOrderFigures): OfflineOrderState {
  const due = Math.max(s.total_kobo - s.amount_paid_kobo, 0)
  const payment =
    s.payment_status === 'paid'
      ? 'Paid'
      : s.payment_status === 'part_paid'
        ? `Part-paid (${formatNaira(due)} due)`
        : 'Unpaid'
  const flags: string[] = []
  const sold = s.sold_quantity ?? 0
  const returned = s.returned_quantity ?? 0
  const owed = s.refund_owed_kobo ?? 0
  const refunded = s.refunded_kobo ?? 0
  if (owed > refunded) flags.push(`Refund due ${formatNaira(owed - refunded)}`)
  if (refunded > 0) {
    flags.push(
      refunded >= s.amount_paid_kobo && s.amount_paid_kobo > 0 ? 'Refunded' : 'Partially refunded',
    )
  }
  if ((s.waiting_stock ?? 0) > 0) flags.push('Waiting for stock')

  if (s.status === 'voided')
    return { label: 'Voided', tone: 'neutral', payment, flags, group: 'done' }
  if (returned > 0) {
    const full = returned >= sold
    return {
      label: full ? 'Returned' : 'Partially returned',
      tone: owed > refunded ? 'warning' : 'neutral',
      payment,
      flags,
      group: owed > refunded ? 'returns' : 'done',
    }
  }
  const stage = s.fulfilment_status
  if (stage === 'recorded') {
    if (s.payment_status === 'paid') {
      return {
        label: 'Awaiting processing',
        tone: 'info',
        payment,
        flags,
        group: 'awaiting_processing',
      }
    }
    return s.payment_status === 'part_paid'
      ? { label: 'Part-paid', tone: 'warning', payment, flags, group: 'part_paid' }
      : { label: 'Awaiting payment', tone: 'warning', payment, flags, group: 'awaiting_payment' }
  }
  if (stage === 'preparing' || stage === 'ready_for_dispatch') {
    return {
      label: FULFILMENT_LABELS[stage] ?? stage,
      tone: 'info',
      payment,
      flags,
      group: 'in_preparation',
    }
  }
  if (stage === 'dispatched')
    return { label: 'Dispatched', tone: 'info', payment, flags, group: 'dispatched' }
  if (stage === 'delivered') {
    return s.payment_status === 'paid'
      ? { label: 'Delivered, ready to complete', tone: 'info', payment, flags, group: 'delivered' }
      : {
          label: 'Delivered — payment outstanding',
          tone: 'warning',
          payment,
          flags,
          group: 'delivered_payment_due',
        }
  }
  return { label: 'Completed', tone: 'success', payment, flags, group: 'done' }
}
