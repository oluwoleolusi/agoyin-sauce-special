import { readJson, writeJson } from '../../lib/storage'
import { supabase } from '../../lib/supabase'
import { getVisitorId } from '../attribution/attribution'
import type { CartLine } from './pricing'

/**
 * Abandoned-cart reporting. The browser keeps a random cart id and reports
 * its cart (and checkout progress) to the database, which decides when a
 * cart counts as abandoned. Write-only: nothing is read back, and a failure
 * never affects shopping. No email is sent from this.
 */
export const CART_ID_KEY = 'agoyin.cart-id.v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function getCartId(): string {
  const stored = readJson<string>(CART_ID_KEY)
  if (stored && UUID.test(stored)) return stored
  return rotateCartId()
}

/** Starts a new cart id (after an order, or when the server refuses the old one). */
export function rotateCartId(): string {
  const id = crypto.randomUUID()
  writeJson(CART_ID_KEY, id)
  return id
}

export type CartStage = 'cart' | 'checkout' | 'contact'

export interface CartReport {
  stage?: CartStage
  contact?: { name: string; email: string; phone: string }
  marketingOptIn?: boolean
}

export function cartReportPayload(lines: CartLine[], report: CartReport, visitorId: string) {
  return {
    items: lines.map((l) =>
      l.options && Object.keys(l.options).length > 0
        ? { product_id: l.productId, quantity: l.quantity, options: l.options }
        : { product_id: l.productId, quantity: l.quantity },
    ),
    stage: report.stage ?? 'cart',
    visitor_id: visitorId,
    ...(report.contact && {
      // Only what the customer has typed; blanks are ignored by the server.
      contact: {
        name: report.contact.name.trim(),
        email: report.contact.email.trim(),
        phone: report.contact.phone.trim(),
      },
    }),
    ...(report.marketingOptIn !== undefined && { marketing_opt_in: report.marketingOptIn }),
  }
}

export async function reportCart(lines: CartLine[], report: CartReport = {}): Promise<void> {
  if (!supabase) return
  const client = supabase
  const payload = cartReportPayload(lines, report, getVisitorId())
  const send = async (id: string) =>
    (await client.rpc('track_cart', { p_cart_id: id, p: payload })).data as string | null
  try {
    if ((await send(getCartId())) === 'rotate' && lines.length > 0) await send(rotateCartId())
  } catch {
    // Reporting is best effort.
  }
}

/** After an order: link this cart to it (proved by the order token) and start a new cart id. */
export function linkCartToOrder(orderNumber: string, token: string): void {
  const id = getCartId()
  rotateCartId()
  if (!supabase) return
  void supabase
    .rpc('link_cart_order', { p_cart_id: id, p_order_number: orderNumber, p_token: token })
    .then(
      () => undefined,
      () => undefined,
    )
}
