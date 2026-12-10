import {
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  STAFF_TRANSITIONS,
  type OrderStatus,
} from '../orders/status'

export interface Action {
  to: OrderStatus
  label: string
  help: string
  kind: 'primary' | 'secondary' | 'danger'
}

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
  gift: 'Christmas gift set: assemble the gift basket and handwrite the card from the gift details (buy the beans first if the set includes them), then dispatch.',
}

const START: Record<FulfilmentRoute, [string, string]> = {
  stock: ['Start packing', 'Stock is taken from the place it is supplied from and packed.'],
  procure: ['Start procurement', 'The beans for this order are being bought.'],
  prepare: ['Start preparing', 'Kitchen Power is being prepared for this order.'],
  gift: ['Start gift preparation', 'The gift basket and card are being prepared.'],
}

/** Plain-language next steps for an order, mirroring admin_update_order_status(). */
export function orderActions(
  status: OrderStatus,
  paid: boolean,
  route: FulfilmentRoute = 'stock',
): Action[] {
  const forward: Partial<Record<OrderStatus, [string, string]>> = {
    processing: START[route],
    ready_for_dispatch: ['Mark ready for dispatch', 'Packed and waiting for the rider or courier.'],
    dispatched: [
      'Mark as dispatched',
      'Handed to the rider or courier. Stock is taken off the shelf now if it was not already.',
    ],
    delivered: ['Mark as delivered', 'The customer has received the order.'],
    completed: ['Mark as completed', 'Closes the order. Needs payment received.'],
  }
  return STAFF_TRANSITIONS[status].flatMap((to): Action[] => {
    if (to === 'cancelled')
      return paid
        ? []
        : [
            {
              to,
              label: 'Cancel order',
              help: 'Cancels the order and releases any stock held for it. The customer is not charged.',
              kind: 'danger',
            },
          ]
    if (to === 'refunded')
      return paid
        ? [
            {
              to,
              label: 'Record refund',
              help: 'Records that the customer’s money has been returned. This does not send money: make the refund in Paystack or by transfer first.',
              kind: 'danger',
            },
          ]
        : []
    const back = ORDER_STATUSES.indexOf(to) < ORDER_STATUSES.indexOf(status)
    if (back)
      return [
        {
          to,
          label: `Move back to “${ORDER_STATUS_LABELS[to]}”`,
          help: 'Use this to correct a status set by mistake.',
          kind: 'secondary',
        },
      ]
    const [label, help] = forward[to] ?? [ORDER_STATUS_LABELS[to], '']
    return [{ to, label, help, kind: 'primary' }]
  })
}

/** Statuses where admin_update_order_status() insists on a reason. */
export const NEEDS_REASON: OrderStatus[] = [
  'cancelled',
  'refunded',
  'processing',
  'ready_for_dispatch',
]

/** Staff must write a note for corrections, cancellations and refunds; never for a forward step. */
export const noteRequired = (a: Action) => a.kind !== 'primary' && NEEDS_REASON.includes(a.to)

/**
 * The reason sent with a status change: the staff note, trimmed (blank means none),
 * or an error to show. A forward step without a note sends the step's name.
 * shortcut: the database still requires a reason for processing/ready_for_dispatch,
 * drop the fallback once a migration relaxes that for forward steps.
 */
export function statusChangeReason(
  a: Action,
  note: string,
): { reason: string | null } | { error: string } {
  const text = note.trim()
  if (!text) {
    if (noteRequired(a)) return { error: 'Please add a short note (at least 3 characters).' }
    return { reason: NEEDS_REASON.includes(a.to) ? a.label : null }
  }
  if (text.length < 3 && NEEDS_REASON.includes(a.to)) {
    return { error: 'A note needs at least 3 characters, or leave it blank.' }
  }
  return { reason: text }
}

const ATTENTION_LABELS: Record<string, string> = {
  location_needed: 'Choose where this order is supplied from (Lagos Mainland or Lagos Island).',
  stock_shortfall: 'Not enough stock on hand at the chosen place: restock or move stock first.',
  payment_amount_mismatch: 'The amount paid does not match the order total.',
}

/** needs_attention holds '; '-separated codes or older free text; codes get plain words. */
export function attentionText(value: string): string {
  return value
    .split('; ')
    .map((v) => ATTENTION_LABELS[v] ?? v)
    .join(' ')
}
