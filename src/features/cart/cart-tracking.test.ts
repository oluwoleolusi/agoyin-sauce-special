import { describe, expect, it } from 'vitest'
import { cartReportPayload } from './cart-tracking'

describe('cart reporting payload', () => {
  it('sends products, options, quantities and only typed contact details', () => {
    const p = cartReportPayload(
      [
        { productId: 'a', quantity: 2 },
        { productId: 'b', quantity: 1, options: { bean_type: 'drum' } },
      ],
      { stage: 'contact', contact: { name: ' Ada ', email: ' ada@example.test ', phone: '' } },
      'visitor-1',
    )
    expect(p).toEqual({
      items: [
        { product_id: 'a', quantity: 2 },
        { product_id: 'b', quantity: 1, options: { bean_type: 'drum' } },
      ],
      stage: 'contact',
      visitor_id: 'visitor-1',
      contact: { name: 'Ada', email: 'ada@example.test', phone: '' },
    })
    expect(cartReportPayload([], {}, 'v')).toEqual({ items: [], stage: 'cart', visitor_id: 'v' })
  })
})
