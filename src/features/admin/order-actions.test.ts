import { describe, expect, it } from 'vitest'
import { statusChangeNeedsReason } from '../orders/status'
import { attentionText, fulfilmentRoute } from './order-actions'

describe('attention flags', () => {
  it('puts stock codes into plain words and keeps older free text', () => {
    expect(attentionText('location_needed')).toMatch(/Choose where this order is supplied from/)
    expect(attentionText('Customer called; stock_shortfall')).toBe(
      'Customer called Not enough stock on hand at the chosen place: restock or move stock first.',
    )
  })
  it('explains the commission and refund review flags', () => {
    expect(attentionText('commission_review')).toMatch(/check the commission by hand/)
    expect(attentionText('refund_processed_check_payment')).toMatch(/reopened as unpaid/)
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

describe('fulfilment route', () => {
  it('stocked sauce, oil and bundles are packed from stock, with no preparation', () => {
    expect(fulfilmentRoute([SAUCE, OIL, BUNDLE])).toBe('stock')
  })
  it('Beans needs procurement first', () => {
    expect(fulfilmentRoute([OIL, BEANS])).toBe('procure')
  })
  it('only Kitchen Power is prepared, and preparation wins in a mixed order', () => {
    expect(fulfilmentRoute([KITCHEN_POWER])).toBe('prepare')
    expect(fulfilmentRoute([OIL, BEANS, KITCHEN_POWER])).toBe('prepare')
    expect(fulfilmentRoute([{ product_kind: 'custom_litre', products: null }])).toBe('prepare')
  })
  it('gift orders say so unless something must be prepared', () => {
    expect(fulfilmentRoute([SAUCE], true)).toBe('gift')
    expect(fulfilmentRoute([KITCHEN_POWER], true)).toBe('prepare')
  })
})

describe('status change reasons (mirrors admin_update_order_status)', () => {
  it('needs none for forward moves, including skipping steps', () => {
    expect(statusChangeNeedsReason('payment_confirmed', 'processing')).toBe(false)
    expect(statusChangeNeedsReason('processing', 'delivered')).toBe(false)
    expect(statusChangeNeedsReason('pending_payment', 'completed')).toBe(false)
  })
  it('needs one to move back, cancel, refund or reopen', () => {
    expect(statusChangeNeedsReason('dispatched', 'processing')).toBe(true)
    expect(statusChangeNeedsReason('processing', 'cancelled')).toBe(true)
    expect(statusChangeNeedsReason('delivered', 'refunded')).toBe(true)
    expect(statusChangeNeedsReason('completed', 'delivered')).toBe(true)
    expect(statusChangeNeedsReason('cancelled', 'processing')).toBe(true)
    expect(statusChangeNeedsReason('refunded', 'completed')).toBe(true)
  })
})
