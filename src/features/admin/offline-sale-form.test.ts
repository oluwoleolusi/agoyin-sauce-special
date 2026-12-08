import { describe, expect, it } from 'vitest'
import { buildSalePayload, lagosNow, lagosToIso, type SaleFormInput } from './offline-sale-form'

const NOW = new Date('2026-12-07T12:00:00Z') // 13:00 in Lagos

function form(overrides: Partial<SaleFormInput> = {}): SaleFormInput {
  return {
    locationId: 'loc',
    soldDate: '2026-12-01',
    soldTime: '09:30',
    channel: 'whatsapp',
    paymentMethod: 'cash',
    paymentStatus: 'paid',
    amountPaid: '',
    customerName: ' Bola ',
    customerPhone: '',
    customerEmail: '',
    note: '',
    lines: [
      { productId: 'a', quantity: '2', unitPrice: '12,000' },
      { productId: 'b', quantity: '1', unitPrice: '7850.50' },
      { productId: '', quantity: '', unitPrice: '' },
    ],
    ...overrides,
  }
}

describe('offline sale form', () => {
  it('builds the payload: kobo prices, Lagos sale time, blank lines ignored', () => {
    const r = buildSalePayload(form(), 'key-1234567890abcdef', NOW)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.totalKobo).toBe(2 * 1_200_000 + 785_050)
    expect(r.payload.items).toEqual([
      { product_id: 'a', quantity: 2, unit_price_kobo: 1_200_000 },
      { product_id: 'b', quantity: 1, unit_price_kobo: 785_050 },
    ])
    expect(r.payload.sold_at).toBe('2026-12-01T08:30:00.000Z')
    expect(r.payload.customer.name).toBe('Bola')
    expect(r.payload).not.toHaveProperty('amount_paid_kobo')
  })

  it('explains each problem in plain words', () => {
    const err = (o: Partial<SaleFormInput>) => {
      const r = buildSalePayload(form(o), 'k', NOW)
      return r.ok ? null : r.error
    }
    expect(err({ lines: [] })).toMatch(/at least one product/)
    expect(err({ lines: [{ productId: 'a', quantity: '0', unitPrice: '1' }] })).toMatch(/quantity/)
    expect(err({ lines: [{ productId: 'a', quantity: '1.5', unitPrice: '1' }] })).toMatch(
      /quantity/,
    )
    expect(err({ lines: [{ productId: 'a', quantity: '1', unitPrice: 'abc' }] })).toMatch(/price/)
    expect(
      err({
        lines: [
          { productId: 'a', quantity: '1', unitPrice: '1' },
          { productId: 'a', quantity: '1', unitPrice: '1' },
        ],
      }),
    ).toMatch(/listed twice/)
    expect(err({ soldDate: '2026-12-08' })).toMatch(/future/)
    expect(err({ soldDate: '' })).toMatch(/date and time/)
    expect(err({ paymentStatus: 'part_paid', amountPaid: '50000' })).toMatch(/part payment/)
    expect(err({ customerEmail: 'not-an-email' })).toMatch(/email/)
    expect(err({ customerName: '  ' })).toMatch(/customer’s name/)
  })

  it('requires the Beans variety and keeps varieties as separate lines', () => {
    const beans = (productId: string) =>
      productId === 'beans' ? [{ code: 'bean_type', label: 'Bean type' }] : []
    const build = (lines: SaleFormInput['lines']) =>
      buildSalePayload(form({ lines }), 'k', NOW, beans)
    const missing = build([{ productId: 'beans', quantity: '1', unitPrice: '9000' }])
    expect(missing.ok ? null : missing.error).toMatch(/bean type/)
    const both = build([
      { productId: 'beans', quantity: '2', unitPrice: '9000', options: { bean_type: 'oloyin' } },
      { productId: 'beans', quantity: '1', unitPrice: '9000', options: { bean_type: 'drum' } },
    ])
    expect(both.ok && both.payload.items.map((i) => i.options)).toEqual([
      { bean_type: 'oloyin' },
      { bean_type: 'drum' },
    ])
    const twice = build([
      { productId: 'beans', quantity: '2', unitPrice: '9000', options: { bean_type: 'drum' } },
      { productId: 'beans', quantity: '1', unitPrice: '9000', options: { bean_type: 'drum' } },
    ])
    expect(twice.ok ? null : twice.error).toMatch(/listed twice/)
  })

  it('records the order status, defaulting to awaiting processing', () => {
    const r = buildSalePayload(form(), 'k', NOW)
    expect(r.ok && r.payload.fulfilment_status).toBe('recorded')
    const walkIn = buildSalePayload(form({ fulfilmentStatus: 'completed' }), 'k', NOW)
    expect(walkIn.ok && walkIn.payload.fulfilment_status).toBe('completed')
  })

  it('sends part payments in kobo', () => {
    const r = buildSalePayload(form({ paymentStatus: 'part_paid', amountPaid: '10,000' }), 'k', NOW)
    expect(r.ok && r.payload.amount_paid_kobo).toBe(1_000_000)
  })

  it('converts between Lagos time and UTC', () => {
    expect(lagosToIso('2026-12-07', '00:30')).toBe('2026-12-06T23:30:00.000Z')
    expect(lagosToIso('2026-13-07', '00:30')).toBeNull()
    expect(lagosNow(NOW)).toEqual({ date: '2026-12-07', time: '13:00' })
  })
})
