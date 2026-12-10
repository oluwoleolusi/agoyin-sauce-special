import { describe, expect, it } from 'vitest'
import { STAFF_TRANSITIONS } from '../orders/status'
import { attentionText, fulfilmentRoute, orderActions } from './order-actions'

const labels = (s: Parameters<typeof orderActions>[0], paid: boolean) =>
  orderActions(s, paid).map((a) => `${a.kind}:${a.label}`)

describe('order actions', () => {
  it('offers the next step first, corrections and cancellation separately', () => {
    expect(labels('ready_for_dispatch', false)).toEqual([
      'primary:Mark as dispatched',
      'secondary:Move back to “Processing”',
      'danger:Cancel order',
    ])
  })
  it('offers refund only for paid orders and cancel only for unpaid ones', () => {
    expect(labels('processing', true)).toEqual([
      'primary:Mark ready for dispatch',
      'danger:Record refund',
    ])
    expect(labels('pending_payment', false)).toEqual(['danger:Cancel order'])
    expect(labels('cancelled', false)).toEqual([])
  })
})

describe('attention flags', () => {
  it('puts stock codes into plain words and keeps older free text', () => {
    expect(attentionText('location_needed')).toMatch(/Choose where this order is supplied from/)
    expect(attentionText('Customer called; stock_shortfall')).toBe(
      'Customer called Not enough stock on hand at the chosen place: restock or move stock first.',
    )
  })
})

const item = (product_kind: string, availability_model: string | null) => ({
  product_kind,
  products: { availability_model },
})
const SAUCE = item('standard', 'stock_tracked')
const OIL = item('standard', 'stock_tracked')
const BUNDLE = item('bundle', null)
const BEANS = item('standard', 'procure_to_order')
const KITCHEN_POWER = item('custom_litre', 'made_to_order')
const start = (items: Parameters<typeof fulfilmentRoute>[0]) =>
  orderActions('payment_confirmed', true, fulfilmentRoute(items))[0]?.label

describe('fulfilment route', () => {
  it('stocked sauce, oil and bundles are packed from stock, with no preparation', () => {
    expect(start([SAUCE])).toBe('Start packing')
    expect(start([OIL])).toBe('Start packing')
    expect(start([BUNDLE])).toBe('Start packing')
    expect(start([SAUCE, OIL, BUNDLE])).toBe('Start packing')
  })
  it('Beans needs procurement first', () => {
    expect(start([BEANS])).toBe('Start procurement')
    expect(start([OIL, BEANS])).toBe('Start procurement')
  })
  it('only Kitchen Power is prepared, and preparation wins in a mixed order', () => {
    expect(start([KITCHEN_POWER])).toBe('Start preparing')
    expect(start([OIL, BEANS, KITCHEN_POWER])).toBe('Start preparing')
    // An order line snapshot of Kitchen Power counts even without the product row.
    expect(start([{ product_kind: 'custom_litre', products: null }])).toBe('Start preparing')
  })
  it('keeps the same valid status transitions for every route', () => {
    for (const status of Object.keys(STAFF_TRANSITIONS) as (keyof typeof STAFF_TRANSITIONS)[]) {
      const targets = (route: 'stock' | 'procure' | 'prepare') =>
        [...orderActions(status, true, route), ...orderActions(status, false, route)].map(
          (a) => a.to,
        )
      expect(targets('procure')).toEqual(targets('stock'))
      expect(targets('prepare')).toEqual(targets('stock'))
      for (const to of targets('stock')) expect(STAFF_TRANSITIONS[status]).toContain(to)
    }
  })
})
