import { describe, expect, it } from 'vitest'
import { previewCatalogue } from '../catalogue/catalogue-api'
import { cartReducer, CART_STORAGE_KEY, loadStoredCart } from './cart-state'
import { lineIssueMessage, lineKey, normaliseQuantity, priceCart, quantityIssue } from './pricing'

const { products } = previewCatalogue()
const bySku = (sku: string) => {
  const product = products.find((p) => p.sku === sku)
  if (!product) throw new Error(sku)
  return product
}
const sauce = bySku('SAUCE-800G')
const litre = bySku('SAUCE-LITRE')
const beans = bySku('BEANS-3KG')
const survival = bySku('BNDL-10-MINUTE')
const complete = bySku('BNDL-COMPLETE')

describe('bean type selection', () => {
  it('requires a bean type on both bean bundles and the standalone beans', () => {
    expect(survival.options.map((o) => o.values.map((v) => v.label))).toEqual([
      ['Oloyin (Honey) Beans', 'Drum Beans'],
    ])
    expect(complete.options[0]?.required).toBe(true)
    expect(products.filter((p) => p.options.length > 0).map((p) => p.sku)).toEqual([
      'BNDL-10-MINUTE',
      'BNDL-COMPLETE',
      'BEANS-3KG',
    ])
  })

  it('blocks checkout until a valid bean type is chosen', () => {
    const missing = priceCart([{ productId: survival.id, quantity: 1 }], products)
    expect(missing.lines[0]?.issue).toBe('option_required')
    const [missingLine] = missing.lines
    if (!missingLine) throw new Error('expected a line')
    expect(lineIssueMessage(missingLine)).toBe('Choose a bean type for this product.')
    expect(missing.canCheckout).toBe(false)

    const invalid = priceCart(
      [{ productId: survival.id, quantity: 1, options: { bean_type: 'black_eyed' } }],
      products,
    )
    expect(invalid.lines[0]?.issue).toBe('invalid_option')

    const ok = priceCart(
      [{ productId: survival.id, quantity: 1, options: { bean_type: 'drum' } }],
      products,
    )
    expect(ok.canCheckout).toBe(true)
    expect(ok.lines[0]?.options).toEqual([
      { code: 'bean_type', label: 'Bean type', value: 'drum', valueLabel: 'Drum Beans' },
    ])
  })

  it('keeps different bean types as separate cart lines and persists them', () => {
    let state = cartReducer([], {
      type: 'add',
      productId: survival.id,
      quantity: 1,
      options: { bean_type: 'drum' },
    })
    state = cartReducer(state, {
      type: 'add',
      productId: survival.id,
      quantity: 2,
      options: { bean_type: 'oloyin' },
    })
    state = cartReducer(state, {
      type: 'add',
      productId: survival.id,
      quantity: 1,
      options: { bean_type: 'drum' },
    })
    expect(state).toEqual([
      { productId: survival.id, quantity: 2, options: { bean_type: 'drum' } },
      { productId: survival.id, quantity: 2, options: { bean_type: 'oloyin' } },
    ])
    expect(lineKey(state[0] ?? { productId: '' })).toBe(`${survival.id}|bean_type=drum`)
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ lines: state }))
    expect(loadStoredCart()).toEqual(state)
  })

  it('drops stored lines with malformed options', () => {
    window.localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        lines: [
          { productId: 'a', quantity: 1, options: 'drum' },
          { productId: 'b', quantity: 1, options: { bean_type: '<script>' } },
          { productId: 'c', quantity: 1, options: { bean_type: 'drum' } },
        ],
      }),
    )
    expect(loadStoredCart()).toEqual([
      { productId: 'c', quantity: 1, options: { bean_type: 'drum' } },
    ])
  })
})

describe('cart pricing estimates', () => {
  it('computes line totals and subtotal', () => {
    const priced = priceCart(
      [
        { productId: sauce.id, quantity: 2 },
        { productId: beans.id, quantity: 1, options: { bean_type: 'oloyin' } },
      ],
      products,
    )
    expect(priced.lines.map((l) => l.lineTotalKobo)).toEqual([2506000, 941000])
    expect(priced.subtotalKobo).toBe(3447000)
    expect(priced.canCheckout).toBe(true)
  })

  it('prices custom sauce per litre and reports production time', () => {
    const priced = priceCart([{ productId: litre.id, quantity: 6 }], products)
    expect(priced.subtotalKobo).toBe(6 * 1565000)
    expect(priced.production).toEqual({ minDays: 3, maxDays: 5 })
  })

  it('flags invalid custom sauce quantities and blocks checkout', () => {
    const priced = priceCart([{ productId: litre.id, quantity: 3 }], products)
    expect(priced.lines[0]?.issue).toBe('below_minimum')
    expect(priced.canCheckout).toBe(false)
    expect(priced.subtotalKobo).toBe(0)
  })

  it('separates products that are no longer sold', () => {
    const priced = priceCart([{ productId: 'gone', quantity: 1 }], products)
    expect(priced.unknownLineKeys).toEqual(['gone|'])
    expect(priced.canCheckout).toBe(false)
  })

  it('blocks checkout for unavailable products', () => {
    const unavailable = { ...sauce, isAvailable: false }
    const priced = priceCart([{ productId: sauce.id, quantity: 1 }], [unavailable])
    expect(priced.lines[0]?.issue).toBe('unavailable')
    expect(priced.canCheckout).toBe(false)
  })
})

describe('quantity rules', () => {
  it('validates the 4-litre minimum and whole litres', () => {
    expect(quantityIssue(litre, 4)).toBeNull()
    expect(quantityIssue(litre, 5)).toBeNull()
    expect(quantityIssue(litre, 3)).toBe('below_minimum')
    expect(quantityIssue(litre, 4.5)).toBe('not_whole_number')
    expect(normaliseQuantity(litre, 1)).toBe(4)
    expect(normaliseQuantity(litre, 7.6)).toBe(7)
    expect(normaliseQuantity(sauce, 0)).toBe(1)
  })
})

describe('cart state', () => {
  it('adds, merges, updates, removes and clears lines', () => {
    let state = cartReducer([], { type: 'add', productId: 'a', quantity: 1 })
    state = cartReducer(state, { type: 'add', productId: 'a', quantity: 2 })
    state = cartReducer(state, { type: 'add', productId: 'b', quantity: 4 })
    expect(state).toEqual([
      { productId: 'a', quantity: 3 },
      { productId: 'b', quantity: 4 },
    ])
    state = cartReducer(state, { type: 'set', key: 'b|', quantity: 6 })
    expect(state[1]?.quantity).toBe(6)
    expect(cartReducer(state, { type: 'set', key: 'b|', quantity: 0.5 })).toBe(state)
    state = cartReducer(state, { type: 'remove', key: 'a|' })
    expect(state).toEqual([{ productId: 'b', quantity: 6 }])
    expect(cartReducer(state, { type: 'clear' })).toEqual([])
  })

  it('restores a persisted cart and discards tampered entries', () => {
    window.localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        lines: [
          { productId: 'a', quantity: 2 },
          { productId: 'a', quantity: 5 },
          { productId: 'b', quantity: -1 },
          { productId: 'c', quantity: 1.5 },
          { productId: 'd', quantity: '3' },
          { productId: 'e', quantity: 1, priceKobo: 1 },
        ],
      }),
    )
    expect(loadStoredCart()).toEqual([
      { productId: 'a', quantity: 2 },
      { productId: 'e', quantity: 1 },
    ])
  })

  it('survives unavailable storage', () => {
    window.localStorage.setItem(CART_STORAGE_KEY, '{not json')
    expect(loadStoredCart()).toEqual([])
  })
})
