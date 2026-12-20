/**
 * How an order is fulfilled, from its products. All use the same "Processing"
 * status (customers see no difference); only the staff wording changes.
 */
export type FulfilmentRoute = 'stock' | 'procure' | 'prepare' | 'gift'

export function fulfilmentRoute(
  items: { product_kind: string; products: { availability_model: string | null } | null }[],
  isGift = false,
): FulfilmentRoute {
  const models = items.map((i) =>
    i.product_kind === 'custom_litre' ? 'made_to_order' : i.products?.availability_model,
  )
  if (models.includes('made_to_order')) return 'prepare'
  if (isGift) return 'gift'
  if (models.includes('procure_to_order')) return 'procure'
  // Stock-tracked products, and bundles (supplied from their components' stock).
  return 'stock'
}

export const FULFILMENT_ROUTE_TEXT: Record<FulfilmentRoute, string> = {
  stock: 'From stock: choose where it is supplied from, pack and dispatch. No preparation.',
  procure: 'Procure to order: buy the beans for this order before it can be packed and dispatched.',
  prepare: 'Made to order: Kitchen Power is prepared for this order before dispatch.',
  gift: 'Gift Service: gift-wrap the order and handwrite the card from the gift details (prepare or buy anything made or procured to order first), then dispatch.',
}

const ATTENTION_LABELS: Record<string, string> = {
  location_needed: 'Choose where this order is supplied from (Lagos Mainland or Lagos Island).',
  stock_shortfall: 'Not enough stock on hand at the chosen place: restock or move stock first.',
  payment_amount_mismatch: 'The amount paid does not match the order total.',
  commission_review:
    'The order was moved back or reopened after its affiliate commission moved on: check the commission by hand.',
  refund_processed_check_payment:
    'Paystack reported this order’s refund as processed, so it was reopened as unpaid. Check the payment before continuing.',
}

/** needs_attention holds '; '-separated codes or older free text; codes get plain words. */
export function attentionText(value: string): string {
  return value
    .split('; ')
    .map((v) => ATTENTION_LABELS[v] ?? v)
    .join(' ')
}
