import { describe, expect, it } from 'vitest'
import { itemsText, recoveryRate } from './lost-demand'

describe('lost demand helpers', () => {
  it('lists products with quantities and varieties', () => {
    expect(
      itemsText([
        {
          product_id: 'a',
          name: 'Sauce',
          quantity: 2,
          unit_price_kobo: 1,
          line_total_kobo: 2,
          options: [],
        },
        {
          product_id: 'b',
          name: 'Beans',
          quantity: 1,
          unit_price_kobo: 1,
          line_total_kobo: 1,
          options: [
            { code: 'bean_type', label: 'Bean type', value: 'drum', value_label: 'Drum Beans' },
          ],
        },
      ]),
    ).toBe('2 × Sauce, 1 × Beans (Drum Beans)')
  })

  it('reports a recovery rate only when there is something to measure', () => {
    const carts = {
      abandoned: 3,
      converted: 1,
      total: 4,
      value_kobo: 0,
      registered: 0,
      guest_contact: 0,
      anonymous: 3,
      top_products: [],
    }
    expect(recoveryRate(carts)).toBe(25)
    expect(recoveryRate({ ...carts, total: 0, converted: 0 })).toBeNull()
  })
})
