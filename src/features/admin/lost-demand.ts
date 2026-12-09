/** Lost demand: abandoned carts and out-of-stock purchase attempts (reported separately). */

export type CustomerKind = 'registered' | 'guest_contact' | 'anonymous'

export const CUSTOMER_KIND_LABELS: Record<CustomerKind, string> = {
  registered: 'Registered customer',
  guest_contact: 'Guest with contact details',
  anonymous: 'Anonymous visitor',
}

export const CART_STAGE_LABELS: Record<string, string> = {
  cart: 'Cart',
  checkout: 'Checkout page',
  contact: 'Checkout, contact details given',
  submitted: 'Order submitted',
}

export interface LostCustomer {
  kind: CustomerKind
  name: string | null
  email: string | null
  phone: string | null
  marketing_opt_in?: boolean
}

export interface DemandLine {
  product_id: string
  name: string
  quantity: number
  unit_price_kobo: number
  line_total_kobo: number
  options: { code: string; label: string; value: string; value_label: string }[]
}

export interface AbandonedCart {
  id: string
  status: 'abandoned' | 'returned' | 'converted'
  customer: LostCustomer
  items: DemandLine[]
  value_kobo: number
  stage: string
  last_activity_at: string
  abandoned_at: string | null
  returned_at: string | null
  converted_at: string | null
  order_number: string | null
  order_id: string | null
}

export interface PurchaseAttempt {
  id: string
  submitted: boolean
  occurrences: number
  first_seen_at: string
  last_seen_at: string
  reviewed_at: string | null
  items: DemandLine[]
  short_products: { product_id: string; name: string | null; available: number | null }[]
  reason: string
  delivery_state: string | null
  customer: LostCustomer
}

export interface TopProduct {
  product_id: string
  name: string
  quantity: number
}

export interface LostDemandSummary {
  days: number
  threshold_minutes: number
  carts: {
    abandoned: number
    converted: number
    total: number
    value_kobo: number
    registered: number
    guest_contact: number
    anonymous: number
    top_products: (TopProduct & { carts: number })[]
  }
  attempts: {
    attempts: number
    occurrences: number
    unreviewed: number
    submitted: number
    top_products: (TopProduct & { attempts: number })[]
  }
}

/** "2 × Agoyin Sauce 800g, 1 × Beans (Drum Beans)". */
export function itemsText(items: DemandLine[]): string {
  return items
    .map(
      (i) =>
        `${String(i.quantity)} × ${i.name}${
          i.options.length > 0 ? ` (${i.options.map((o) => o.value_label).join(', ')})` : ''
        }`,
    )
    .join(', ')
}

/** Share of abandoned carts later ordered; null when there are none to measure. */
export function recoveryRate(s: LostDemandSummary['carts']): number | null {
  return s.total > 0 ? Math.round((s.converted / s.total) * 100) : null
}
