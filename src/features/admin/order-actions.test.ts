import { describe, expect, it } from 'vitest'
import { STAFF_TRANSITIONS } from '../orders/status'
import { attentionText, fulfilmentRoute, orderActions, statusChangeReason } from './order-actions'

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

describe('status change notes', () => {
  const step = (
    status: Parameters<typeof orderActions>[0],
    route: 'stock' | 'procure' | 'prepare',
    paid = true,
  ) => orderActions(status, paid, route)
  const start = (route: 'stock' | 'procure' | 'prepare') => {
    const a = step('payment_confirmed', route)[0]
    if (!a) throw new Error('no action')
    return a
  }

  it('Start packing, procurement and preparing need no note', () => {
    expect(statusChangeReason(start('stock'), '')).toEqual({ reason: 'Start packing' })
    expect(statusChangeReason(start('procure'), '  ')).toEqual({ reason: 'Start procurement' })
    expect(statusChangeReason(start('prepare'), '\t')).toEqual({ reason: 'Start preparing' })
  })
  it('keeps a written note, trimmed', () => {
    expect(statusChangeReason(start('stock'), '  Packed by Tunde ')).toEqual({
      reason: 'Packed by Tunde',
    })
  })
  it('sends no reason for a blank note where none is needed', () => {
    const dispatch = step('ready_for_dispatch', 'stock', false)[0]
    if (!dispatch) throw new Error('no action')
    expect(dispatch.to).toBe('dispatched')
    expect(statusChangeReason(dispatch, ' ')).toEqual({ reason: null })
  })
  it('still requires a note for corrections, cancellations and refunds', () => {
    const [, back, cancel] = step('ready_for_dispatch', 'stock', false)
    const refund = step('processing', 'stock', true).find((a) => a.to === 'refunded')
    for (const a of [back, cancel, refund]) {
      if (!a) throw new Error('missing action')
      expect(statusChangeReason(a, '  ')).toHaveProperty('error')
    }
    if (!cancel) throw new Error('missing action')
    expect(statusChangeReason(cancel, 'Customer cancelled by phone')).toEqual({
      reason: 'Customer cancelled by phone',
    })
  })
  it('refuses a 1–2 character note where the database needs 3', () => {
    expect(statusChangeReason(start('stock'), 'ok')).toHaveProperty('error')
  })
})
