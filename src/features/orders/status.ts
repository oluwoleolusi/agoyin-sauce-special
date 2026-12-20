export const ORDER_STATUSES = [
  'pending_payment',
  'payment_confirmed',
  'processing',
  'ready_for_dispatch',
  'dispatched',
  'delivered',
  'completed',
  'cancelled',
  'refunded',
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Pending payment',
  payment_confirmed: 'Payment confirmed',
  processing: 'Processing',
  ready_for_dispatch: 'Ready for dispatch',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
}

/** Position in the normal flow; cancelled and refunded have none. */
export function statusRank(status: OrderStatus): number | null {
  const i = ORDER_STATUSES.indexOf(status)
  return i <= ORDER_STATUSES.indexOf('completed') ? i : null
}

/**
 * Whether admin_update_order_status() insists on a reason: moving back,
 * cancelling, refunding, or reopening a completed, cancelled or refunded order.
 */
export function statusChangeNeedsReason(from: OrderStatus, to: OrderStatus): boolean {
  const terminal = (s: OrderStatus) => s === 'cancelled' || s === 'refunded'
  if (terminal(to) || terminal(from) || from === 'completed') return true
  const a = statusRank(from)
  const b = statusRank(to)
  return a !== null && b !== null && b < a
}
