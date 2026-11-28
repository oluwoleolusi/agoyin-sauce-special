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

/** Staff transitions offered in the admin UI. Mirrors admin_update_order_status(). */
export const STAFF_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['cancelled'],
  payment_confirmed: ['processing', 'refunded'],
  processing: ['ready_for_dispatch', 'cancelled', 'refunded'],
  ready_for_dispatch: ['dispatched', 'processing', 'cancelled', 'refunded'],
  dispatched: ['delivered', 'ready_for_dispatch'],
  delivered: ['completed', 'refunded'],
  completed: ['refunded'],
  cancelled: [],
  refunded: [],
}
