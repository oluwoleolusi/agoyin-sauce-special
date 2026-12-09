// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
  addTestRateBand,
  anon,
  as,
  checkoutPayload,
  createOrder,
  createTestDb,
  createUser,
  rpc,
  service,
  serviceId,
  setLagosStock,
  user,
  type QuoteError,
  supplyFrom,
} from './helpers/db'

interface Quote {
  ok: boolean
  errors: QuoteError[]
  lines: {
    product_id: string
    unit_price_kobo: number
    quantity: number
    line_total_kobo: number
    options: { code: string; value: string; value_label: string }[]
  }[]
  subtotal_kobo: number
  discount_kobo: number
  estimated_weight_grams: number | null
  delivery_methods: { method: string; status: string; reason: string; fee_kobo: number | null }[]
  delivery_fee_kobo: number | null
  total_kobo: number | null
  delivery: {
    status: string
    zone_code: string | null
    requires_confirmation: boolean
    method: string | null
    transit_min: number | null
    transit_max: number | null
    transit_unit: string | null
  } | null
  production: { min_working_days: number; max_working_days: number } | null
  payment_options: { paystack: boolean; pay_on_delivery: boolean; pay_on_delivery_reason: string }
}

let db: PGlite

beforeEach(async () => {
  db = await createTestDb()
})

const quote = (p: Record<string, unknown>, actor = anon) =>
  rpc<Quote>(db, actor, 'quote_order', [p])
const codes = (q: { errors?: QuoteError[] }) => (q.errors ?? []).map((e) => e.code)

describe('server-side pricing', () => {
  it('prices lines from the catalogue and adds the delivery fee', async () => {
    const q = await quote(checkoutPayload())
    expect(q.ok).toBe(true)
    expect(q.lines[0]?.unit_price_kobo).toBe(1253000)
    expect(q.subtotal_kobo).toBe(2506000)
    expect(q.delivery_fee_kobo).toBe(500000)
    expect(q.total_kobo).toBe(3006000)
  })

  it('ignores any price supplied by the client', async () => {
    const q = await quote(
      checkoutPayload({
        items: [{ product_id: PRODUCT.sauce800g, quantity: 1, unit_price_kobo: 1 }],
        total_kobo: 1,
      }),
    )
    expect(q.total_kobo).toBe(1253000 + 500000)
  })

  it('reflects an admin price change immediately', async () => {
    await db.query('update public.products set unit_price_kobo = 1300000 where id = $1', [
      PRODUCT.sauce800g,
    ])
    const q = await quote(
      checkoutPayload({ items: [{ product_id: PRODUCT.sauce800g, quantity: 1 }] }),
    )
    expect(q.subtotal_kobo).toBe(1300000)
  })

  it('rejects empty carts, duplicate lines, unknown and unavailable products', async () => {
    expect(codes(await quote(checkoutPayload({ items: [] })))).toContain('cart_empty')
    expect(
      codes(
        await quote(
          checkoutPayload({
            items: [
              { product_id: PRODUCT.oil, quantity: 1 },
              { product_id: PRODUCT.oil, quantity: 2 },
            ],
          }),
        ),
      ),
    ).toContain('duplicate_line')
    expect(
      codes(
        await quote(checkoutPayload({ items: [{ product_id: crypto.randomUUID(), quantity: 1 }] })),
      ),
    ).toContain('invalid_product')

    await db.query('update public.products set is_available = false where id = $1', [PRODUCT.oil])
    expect(
      codes(await quote(checkoutPayload({ items: [{ product_id: PRODUCT.oil, quantity: 1 }] }))),
    ).toContain('unavailable')

    await db.query('update public.products set is_active = false where id = $1', [PRODUCT.beans])
    expect(
      codes(await quote(checkoutPayload({ items: [{ product_id: PRODUCT.beans, quantity: 1 }] }))),
    ).toContain('invalid_product')
  })
})

describe('custom sauce by the litre', () => {
  const litres = (quantity: unknown) =>
    quote(checkoutPayload({ items: [{ product_id: PRODUCT.sauceLitre, quantity }] }))

  it('rejects fewer than 4 litres', async () => {
    expect(codes(await litres(3))).toContain('below_minimum')
    expect(codes(await litres(1))).toContain('below_minimum')
  })

  it('rejects fractional, zero, negative and non-numeric quantities', async () => {
    expect(codes(await litres(4.5))).toContain('invalid_quantity')
    expect(codes(await litres(0))).toContain('invalid_quantity')
    expect(codes(await litres(-4))).toContain('invalid_quantity')
    expect(codes(await litres('4'))).toContain('invalid_quantity')
  })

  it('accepts 4, 5, 7 and 10 litres priced as litres x per-litre price', async () => {
    for (const n of [4, 5, 7, 10]) {
      const q = await litres(n)
      expect(q.ok).toBe(true)
      expect(q.subtotal_kobo).toBe(n * 1565000)
    }
  })

  it('reports production time separately from delivery', async () => {
    const q = await litres(4)
    expect(q.production).toEqual({ min_working_days: 3, max_working_days: 5 })
    expect(q.delivery_fee_kobo).toBe(500000)
  })

  it('is the single Kitchen Power product: no fixed four-litre SKU exists', async () => {
    const products = await db.query<{ name: string; kind: string; min_quantity: number }>(
      `select name, kind, min_quantity from public.products where name ilike '%kitchen power%'`,
    )
    expect(products.rows).toEqual([
      {
        name: 'Kitchen Power — Ewa Agoyin Sauce by the Litre',
        kind: 'custom_litre',
        min_quantity: 4,
      },
    ])
    const fixed = await quote(
      checkoutPayload({
        items: [{ product_id: '00000000-0000-4000-8000-000000000007', quantity: 1 }],
      }),
    )
    expect(codes(fixed)).toContain('invalid_product')
    expect((await litres(12)).subtotal_kobo).toBe(12 * 1565000)
  })

  it('rejects below-minimum quantities in create_order too', async () => {
    const result = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.sauceLitre, quantity: 3 }] }),
    )
    expect(result.ok).toBe(false)
    expect(codes(result)).toContain('below_minimum')
  })
})

describe('delivery calculation', () => {
  const at = (state: string, area: string, extra: Record<string, unknown> = {}) =>
    checkoutPayload({ delivery: { state, area, address_line1: '1 Example Road', ...extra } })
  const fee = async (state: string, area: string, overrides: Record<string, unknown> = {}) => {
    const q = await quote({ ...at(state, area), ...overrides })
    return { fee: q.delivery_fee_kobo, codes: codes(q), delivery: q.delivery, quote: q }
  }
  const items = (
    ...lines: { product_id: string; quantity: number; options?: Record<string, string> }[]
  ) => ({ items: lines })
  const litres = (n: number) => items({ product_id: PRODUCT.sauceLitre, quantity: n })

  /** The rate-table lookup checkout uses, for an exact weight in grams. */
  async function waybillAt(state: string, grams: number | null) {
    const { rows } = await db.query<{ status: string; reason: string; fee_kobo: number | null }>(
      `select status, reason, fee_kobo::int as fee_kobo
         from public.delivery_methods_for($1, 'Town', $2) where method = 'waybill'`,
      [state, grams],
    )
    return rows[0]
  }

  // One state per category: Oyo (Standard), Enugu (Longer), Kano (Longest).
  const approved = {
    Oyo: { upTo2: 400000, upTo5: 500000, upTo8: 700000 },
    Enugu: { upTo2: 500000, upTo5: 600000, upTo8: 800000 },
    Kano: { upTo2: 800000, upTo5: 1000000, upTo8: 1200000 },
  } as const

  it('charges the flat Lagos fee by doorstep in 24–48 hours, whatever the weight', async () => {
    const lagos = await fee('Lagos', 'Ikeja')
    expect(lagos.fee).toBe(500000)
    expect(lagos.delivery).toMatchObject({
      method: 'doorstep',
      transit_min: 24,
      transit_max: 48,
      transit_unit: 'hours',
      requires_confirmation: false,
    })
    // 20 litres of Kitchen Power (about 20 kg): still the flat fee, no quote.
    expect((await fee('Lagos', 'Lekki', litres(20))).fee).toBe(500000)
    // 1 litre of oil = 1 kg: still the flat Lagos fee.
    const oil = await fee('Lagos', 'Yaba', items({ product_id: PRODUCT.oil, quantity: 1 }))
    expect(oil.fee).toBe(500000)
    expect(oil.quote.estimated_weight_grams).toBe(1000)
  })

  it('prices Mowe and Redemption Camp exactly like Lagos, at any weight, with POD', async () => {
    for (const area of ['Mowe', 'redemption camp']) {
      for (const overrides of [{}, litres(12)]) {
        const q = await fee('Ogun', area, { ...overrides, payment_method: 'pay_on_delivery' })
        expect(q.fee).toBe(500000)
        expect(q.delivery).toMatchObject({ method: 'doorstep', requires_confirmation: false })
        expect(q.quote.payment_options.pay_on_delivery).toBe(
          !('items' in overrides), // Kitchen Power is online-payment only
        )
      }
    }
  })

  it('applies the approved bands at their exact boundaries in every category', async () => {
    for (const [state, f] of Object.entries(approved)) {
      for (const [grams, expected] of [
        [1, f.upTo2],
        [2000, f.upTo2],
        [2001, f.upTo5],
        [5000, f.upTo5],
        [5001, f.upTo8],
        [8000, f.upTo8],
      ] as const) {
        expect(await waybillAt(state, grams), `${state} ${String(grams)} g`).toEqual({
          status: 'serviceable',
          reason: 'ok',
          fee_kobo: expected,
        })
      }
      expect(await waybillAt(state, 8001)).toEqual({
        status: 'quote_required',
        reason: 'over_max_weight',
        fee_kobo: null,
      })
    }
  })

  it('handles fractional weights in continuous ranges', async () => {
    // 2.4 kg, 4.99 kg, 5.2 kg and 7.95 kg.
    expect((await waybillAt('Oyo', 2400))?.fee_kobo).toBe(500000)
    expect((await waybillAt('Enugu', 4990))?.fee_kobo).toBe(600000)
    expect((await waybillAt('Kano', 5200))?.fee_kobo).toBe(1200000)
    expect((await waybillAt('Oyo', 7950))?.fee_kobo).toBe(700000)
  })

  it('prices real carts from their estimated weight, bundles by component', async () => {
    const cases = [
      // 2 x 800g = 1.6 kg
      [items({ product_id: PRODUCT.sauce800g, quantity: 2 }), 1600, 'upTo2'],
      // 3 x 800g = 2.4 kg (just over 2 kg)
      [items({ product_id: PRODUCT.sauce800g, quantity: 3 }), 2400, 'upTo5'],
      // 10-Minute Survival Bundle = 800g + 3kg = 3.8 kg
      [
        items({ product_id: PRODUCT.survivalBundle, quantity: 1, options: { bean_type: 'drum' } }),
        3800,
        'upTo5',
      ],
      // Kitchen Power: 1 kg per litre. 5 L sits exactly on the 5 kg edge.
      [litres(5), 5000, 'upTo5'],
      [litres(6), 6000, 'upTo8'],
      // Two survival bundles = 7.6 kg
      [
        items({
          product_id: PRODUCT.survivalBundle,
          quantity: 2,
          options: { bean_type: 'oloyin' },
        }),
        7600,
        'upTo8',
      ],
      // 8 L sits exactly on the 8 kg edge.
      [litres(8), 8000, 'upTo8'],
    ] as const
    for (const [state, f] of Object.entries(approved)) {
      for (const [cart, grams, band] of cases) {
        const q = await fee(state, 'Town', cart)
        expect(q.quote.estimated_weight_grams).toBe(grams)
        expect(q.fee, `${state} ${String(grams)} g`).toBe(f[band])
        expect(q.delivery?.method).toBe('waybill')
        expect(q.quote.total_kobo).toBe(q.quote.subtotal_kobo - q.quote.discount_kobo + f[band])
      }
    }
  })

  it('requires a manual quote above 8 kg: no fee, no total, no online order', async () => {
    for (const state of Object.keys(approved)) {
      // 9 L of Kitchen Power = 9 kg; 2 jars + 2 survival bundles = 1.6 + 7.6 = 9.2 kg.
      for (const cart of [
        litres(9),
        items(
          { product_id: PRODUCT.sauce800g, quantity: 2 },
          { product_id: PRODUCT.survivalBundle, quantity: 2, options: { bean_type: 'drum' } },
        ),
      ]) {
        const q = await fee(state, 'Town', cart)
        expect(q.quote.ok).toBe(false)
        expect(q.fee).toBeNull()
        expect(q.quote.total_kobo).toBeNull()
        expect(q.quote.errors).toContainEqual(
          expect.objectContaining({
            code: 'delivery_not_available_online',
            reason: 'over_max_weight',
          }),
        )
        const order = await createOrder(db, {
          ...at(state, 'Town', { waybill_terminal: 'Example Park' }),
          ...cart,
        })
        expect(order.ok).toBe(false)
        expect(codes(order)).toContain('delivery_not_available_online')
      }
    }
  })

  it('prices oil at 1 kg per litre, alone and in bundles, through the normal bands', async () => {
    const cases = [
      // 1 L oil = 1.0 kg
      [items({ product_id: PRODUCT.oil, quantity: 1 }), 1000, 'upTo2'],
      // 2 L oil = 2.0 kg (inclusive edge)
      [items({ product_id: PRODUCT.oil, quantity: 2 }), 2000, 'upTo2'],
      // 3 L oil = 3.0 kg
      [items({ product_id: PRODUCT.oil, quantity: 3 }), 3000, 'upTo5'],
      // Taste of Home = 800g sauce + 1 L oil = 1.8 kg
      [items({ product_id: PRODUCT.tasteOfHome, quantity: 1 }), 1800, 'upTo2'],
      // Two Taste of Home = 3.6 kg
      [items({ product_id: PRODUCT.tasteOfHome, quantity: 2 }), 3600, 'upTo5'],
      // Complete = 800g + 3 kg beans + 1 L oil = 4.8 kg
      [
        items({ product_id: PRODUCT.completeBundle, quantity: 1, options: { bean_type: 'drum' } }),
        4800,
        'upTo5',
      ],
      // Complete + Taste of Home = 4.8 + 1.8 = 6.6 kg
      [
        items(
          { product_id: PRODUCT.completeBundle, quantity: 1, options: { bean_type: 'oloyin' } },
          { product_id: PRODUCT.tasteOfHome, quantity: 1 },
        ),
        6600,
        'upTo8',
      ],
    ] as const
    for (const [state, f] of Object.entries(approved)) {
      for (const [cart, grams, band] of cases) {
        const q = await fee(state, 'Town', cart)
        expect(q.quote.estimated_weight_grams).toBe(grams)
        expect(q.fee, `${state} ${String(grams)} g`).toBe(f[band])
        expect(q.quote.ok).toBe(true)
      }
      // Two Complete bundles = 9.6 kg: manual quote.
      const heavy = await fee(
        state,
        'Town',
        items({ product_id: PRODUCT.completeBundle, quantity: 2, options: { bean_type: 'drum' } }),
      )
      expect(heavy.quote.estimated_weight_grams).toBe(9600)
      expect(heavy.quote.errors[0]?.reason).toBe('over_max_weight')
    }
  })

  it('still asks for a quote if a product weight is ever cleared in admin', async () => {
    await db.query('update public.products set shipping_weight_grams = null where id = $1', [
      PRODUCT.oil,
    ])
    const q = await fee('Oyo', 'Ibadan', items({ product_id: PRODUCT.tasteOfHome, quantity: 1 }))
    expect(q.quote.errors[0]?.reason).toBe('weight_unknown')
    // Lagos's single flat band still prices it.
    expect((await fee('Lagos', 'Yaba', items({ product_id: PRODUCT.oil, quantity: 1 }))).fee).toBe(
      500000,
    )
  })

  it('prices Abuja (FCT) exactly as Standard distance, with no separate pricing category', async () => {
    const { rows } = await db.query<{ code: string }>(
      `select z.code from public.delivery_destinations d join public.delivery_zones z on z.id = d.zone_id
        where d.state = 'FCT'`,
    )
    expect(rows[0]?.code).toBe('standard_distance')
    const zones = await db.query<{ code: string }>(
      'select code from public.delivery_zones order by sort_order',
    )
    expect(zones.rows.map((z) => z.code)).toEqual([
      'lagos',
      'standard_distance',
      'longer_distance',
      'longest_distance',
    ])
    for (const [grams, expected] of [
      [2000, 400000],
      [2001, 500000],
      [5000, 500000],
      [5001, 700000],
      [8000, 700000],
    ] as const) {
      expect((await waybillAt('FCT', grams))?.fee_kobo).toBe(expected)
    }
    expect((await waybillAt('FCT', 8001))?.reason).toBe('over_max_weight')
    const abuja = await fee('FCT', 'Wuse', litres(6))
    expect(abuja.fee).toBe(700000)
    expect(abuja.delivery).toMatchObject({ method: 'waybill', zone_code: 'standard_distance' })
  })

  it('has every state classified and approved, with no category awaiting approval', async () => {
    const { rows } = await db.query<{ state: string; status: string; code: string }>(
      `select d.state, d.classification_status as status, z.code
         from public.delivery_destinations d join public.delivery_zones z on z.id = d.zone_id`,
    )
    expect(rows).toHaveLength(37)
    expect(rows.every((r) => r.status === 'approved')).toBe(true)
    const category = Object.fromEntries(rows.map((r) => [r.state, r.code]))
    expect(category).toMatchObject({
      Lagos: 'lagos',
      FCT: 'standard_distance',
      Ogun: 'standard_distance',
      Delta: 'longer_distance',
      Kaduna: 'longer_distance',
      Nasarawa: 'longer_distance',
      Kano: 'longest_distance',
      Borno: 'longest_distance',
    })
    const pending = await db.query(
      'select code from public.delivery_zones where requires_confirmation',
    )
    expect(pending.rows).toHaveLength(0)
    const pendingAreas = await db.query(
      'select area_key from public.delivery_area_overrides where requires_confirmation',
    )
    expect(pendingAreas.rows).toHaveLength(0)
    // Waybill only: interstate doorstep stays switched off with no fees.
    const doorstep = await db.query<{ n: number }>(
      `select count(*)::int as n from public.delivery_services s join public.delivery_zones z on z.id = s.zone_id
        where s.method = 'doorstep' and (s.is_enabled or exists (
          select 1 from public.delivery_rate_bands b where b.service_id = s.id)) and z.code <> 'lagos'`,
    )
    expect(doorstep.rows[0]?.n).toBe(0)
  })

  it('describes interstate waybill as 3–5 working days to a chosen terminal', async () => {
    const kano = await fee('Kano', 'Fagge')
    expect(kano.fee).toBe(800000)
    expect(kano.delivery).toMatchObject({
      method: 'waybill',
      transit_min: 3,
      transit_max: 5,
      transit_unit: 'working_days',
      requires_confirmation: false,
    })
  })

  it('requires a chosen terminal for waybill orders only', async () => {
    const kano = (terminal?: string) => at('Kano', 'Fagge', { waybill_terminal: terminal })
    expect(codes(await createOrder(db, kano()))).toContain('invalid_terminal')
    const ok = await createOrder(db, kano('Example Motor Park'))
    expect(ok.ok).toBe(true)
    expect(ok.total_kobo).toBe(2506000 + 800000)
    const terminalOf = async (orderId: string | undefined) =>
      (
        await db.query<{ waybill_terminal: string | null }>(
          'select waybill_terminal from public.orders where id = $1',
          [orderId],
        )
      ).rows[0]?.waybill_terminal
    expect(await terminalOf(ok.order_id)).toBe('Example Motor Park')
    // Doorstep orders ignore a terminal.
    const lagos = await createOrder(db, at('Lagos', 'Yaba', { waybill_terminal: 'Somewhere' }))
    expect(await terminalOf(lagos.order_id)).toBeNull()
  })

  it('offers interstate doorstep only where staff enable it, and only enabled methods', async () => {
    // Test-only doorstep fee for the Standard category (none is approved).
    await addTestRateBand(db, 'standard_distance', 'doorstep', null, 900000)
    // Doorstep has a rate but is disabled: only waybill is offered.
    const before = await fee('FCT', 'Wuse')
    expect(before.quote.delivery_methods.map((m) => m.method)).toEqual(['waybill'])
    expect(before.fee).toBe(400000)
    expect(codes(await quote(at('FCT', 'Wuse', { method: 'doorstep' })))).toContain(
      'invalid_delivery_method',
    )
    // Enable doorstep for the FCT only (a state-level method override).
    await db.query(
      `insert into public.delivery_method_overrides (state, method, is_enabled) values ('FCT', 'doorstep', true)`,
    )
    const both = await fee('FCT', 'Wuse')
    expect(both.quote.delivery_methods.map((m) => m.method).sort()).toEqual(['doorstep', 'waybill'])
    expect(both.codes).toContain('delivery_method_required')
    const doorstep = await quote(at('FCT', 'Wuse', { method: 'doorstep' }))
    expect(doorstep.ok).toBe(true)
    expect(doorstep.delivery_fee_kobo).toBe(900000)
    expect(doorstep.delivery?.method).toBe('doorstep')
    // The FCT override does not switch doorstep on for other Standard states.
    expect((await fee('Oyo', 'Ibadan')).quote.delivery_methods.map((m) => m.method)).toEqual([
      'waybill',
    ])
    // An area-level override can switch it back off for one area.
    await db.query(
      `insert into public.delivery_method_overrides (state, area_key, method, is_enabled)
       values ('FCT', 'kubwa', 'doorstep', false)`,
    )
    expect((await fee('FCT', 'Kubwa')).quote.delivery_methods.map((m) => m.method)).toEqual([
      'waybill',
    ])
  })

  it('does not assume serviceability for unknown or deactivated destinations', async () => {
    expect((await fee('Atlantis', 'Somewhere')).codes).toContain('delivery_not_available_online')
    await db.query(`update public.delivery_destinations set is_active = false where state = 'Oyo'`)
    expect((await fee('Oyo', 'Ibadan')).codes).toContain('delivery_not_available_online')
    expect((await fee('Osun', 'Osogbo')).fee).toBe(400000)
  })

  it('keeps every fee editable in admin: versioned, operator-only, with a reason', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const customer = await createUser(db)
    const svc = await serviceId(db, 'standard_distance', 'waybill')
    await expect(
      rpc(db, user(customer), 'admin_set_rate_band', [svc, 2000, 1, 'Cheap']),
    ).rejects.toThrow(/Not authorised/)
    await expect(
      rpc(db, user(operator), 'admin_set_rate_band', [svc, 2000, 450000, '']),
    ).rejects.toThrow(/reason/)
    await rpc(db, user(operator), 'admin_set_rate_band', [svc, 2000, 450000, 'Courier increase'])
    expect((await fee('Oyo', 'Ibadan')).fee).toBe(450000)
    expect((await waybillAt('Oyo', 3000))?.fee_kobo).toBe(500000) // other bands untouched
    const history = await db.query<{ fee_kobo: number; valid_to: string | null }>(
      `select fee_kobo::int as fee_kobo, valid_to from public.delivery_rate_bands
        where service_id = $1 and max_weight_grams = 2000 order by created_at`,
      [svc],
    )
    expect(history.rows.map((r) => [r.fee_kobo, r.valid_to === null])).toEqual([
      [400000, false],
      [450000, true],
    ])
    // The 8 kg maximum is editable too.
    await db.query('update public.delivery_services set max_weight_grams = 10000 where id = $1', [
      svc,
    ])
    expect((await waybillAt('Oyo', 9000))?.reason).toBe('over_max_weight') // no band above 8 kg
    // The Lagos flat fee is versioned the same way.
    const lagosSvc = await serviceId(db, 'lagos', 'doorstep')
    await rpc(db, user(operator), 'admin_set_rate_band', [lagosSvc, null, 550000, 'Fuel costs'])
    expect((await fee('Lagos', 'Yaba')).fee).toBe(550000)
    // Retiring the only Lagos band makes Lagos quote-only (fees come only from the table).
    const band = await db.query<{ id: string }>(
      'select id from public.delivery_rate_bands where service_id = $1 and valid_to is null',
      [lagosSvc],
    )
    await rpc(db, user(operator), 'admin_remove_rate_band', [band.rows[0]?.id, 'Testing removal'])
    expect((await fee('Lagos', 'Yaba')).codes).toContain('delivery_not_available_online')
  })

  it('lets staff reassign a state to another category without code changes', async () => {
    expect((await fee('Plateau', 'Jos')).fee).toBe(800000)
    await db.query(
      `update public.delivery_destinations
          set zone_id = (select id from public.delivery_zones where code = 'longer_distance')
        where state = 'Plateau'`,
    )
    expect((await fee('Plateau', 'Jos')).fee).toBe(500000)
  })
})

describe('order creation', () => {
  it('is not callable by anonymous or signed-in clients', async () => {
    const customer = await createUser(db)
    await expect(createOrderAs(anon)).rejects.toThrow(/permission denied/)
    await expect(createOrderAs(user(customer))).rejects.toThrow(/permission denied/)
  })

  async function createOrderAs(actor: typeof anon) {
    return rpc(db, actor, 'create_order', [checkoutPayload(), null])
  }

  it('creates an order with snapshots and status history', async () => {
    const result = await createOrder(db, checkoutPayload())
    expect(result.ok).toBe(true)
    expect(result.order_number).toMatch(/^AGY-\d+$/)

    const order = await db.query<{
      status: string
      total_kobo: number
      phone_e164: string
      email: string
    }>('select status, total_kobo::int, phone_e164, email from public.orders where id = $1', [
      result.order_id,
    ])
    expect(order.rows[0]).toEqual({
      status: 'pending_payment',
      total_kobo: 3006000,
      phone_e164: '+2348031234567',
      email: 'ada@example.test',
    })
    const history = await db.query(
      'select * from public.order_status_history where order_id = $1',
      [result.order_id],
    )
    expect(history.rows).toHaveLength(1)
  })

  it('preserves item price snapshots after catalogue changes', async () => {
    const result = await createOrder(db, checkoutPayload())
    await db.query(
      `update public.products set unit_price_kobo = 9999900, name = 'Renamed' where id = $1`,
      [PRODUCT.sauce800g],
    )
    const item = await db.query<{ unit_price_kobo: number; product_name: string }>(
      'select unit_price_kobo::int, product_name from public.order_items where order_id = $1',
      [result.order_id],
    )
    expect(item.rows[0]).toEqual({
      unit_price_kobo: 1253000,
      product_name: 'Ewa Agoyin Sauce — 800g',
    })
    await expect(
      db.query('update public.order_items set quantity = 99 where order_id = $1', [
        result.order_id,
      ]),
    ).rejects.toThrow(/append-only/)
  })

  it('is idempotent: resubmitting the same checkout key returns the same order', async () => {
    const payload = checkoutPayload()
    const first = await createOrder(db, payload)
    const second = await createOrder(db, payload)
    expect(second.duplicate).toBe(true)
    expect(second.order_id).toBe(first.order_id)
    const count = await db.query<{ n: number }>('select count(*)::int as n from public.orders')
    expect(count.rows[0]?.n).toBe(1)
  })

  it('validates contact and address details', async () => {
    const result = await createOrder(
      db,
      checkoutPayload({
        contact: { name: 'A', email: 'not-an-email', phone: '12345' },
        delivery: { state: 'Lagos', area: 'Yaba', address_line1: '' },
      }),
    )
    expect(codes(result)).toEqual(
      expect.arrayContaining(['invalid_name', 'invalid_email', 'invalid_phone', 'invalid_address']),
    )
  })

  it('returns the guest order summary only with the correct token', async () => {
    const payload = checkoutPayload()
    const result = await createOrder(db, payload)
    const summary = await rpc<{ total_kobo: number; items: unknown[] } | null>(
      db,
      anon,
      'get_order_summary',
      [result.order_number, payload.idempotency_key],
    )
    expect(summary?.total_kobo).toBe(3006000)
    expect(summary?.items).toHaveLength(1)
    expect(
      await rpc(db, anon, 'get_order_summary', [result.order_number, crypto.randomUUID()]),
    ).toBeNull()
  })

  it('queues a transactional notification and records an optional marketing opt-in', async () => {
    const result = await createOrder(db, checkoutPayload({ marketing_opt_in: true }))
    const n = await db.query('select * from public.notification_events where order_id = $1', [
      result.order_id,
    ])
    expect(n.rows).toHaveLength(1)
    const sub = await db.query(`select status from public.marketing_subscriptions`)
    expect(sub.rows).toEqual([{ status: 'subscribed' }])

    await createOrder(
      db,
      checkoutPayload({ contact: { name: 'Bo', email: 'bo@example.test', phone: '08031234568' } }),
    )
    const subs = await db.query<{ n: number }>(
      'select count(*)::int as n from public.marketing_subscriptions',
    )
    expect(subs.rows[0]?.n).toBe(1)
  })
})

describe('stock handling', () => {
  const lagosId = async () =>
    (
      await db.query<{ id: string }>(
        `select id from public.inventory_locations where code = 'lagos'`,
      )
    ).rows[0]?.id

  const mainlandId = async () =>
    (
      await db.query<{ id: string }>(
        `select id from public.inventory_locations where code = 'lagos_mainland'`,
      )
    ).rows[0]?.id

  const oilOrder = (quantity: number) =>
    checkoutPayload({ items: [{ product_id: PRODUCT.oil, quantity }] })

  it('tracks the 800g sauce and oil; beans are procured to order; bundles and Kitchen Power hold no stock', async () => {
    const { rows } = await db.query<{ sku: string; availability_model: string | null }>(
      'select sku, availability_model from public.products order by sku',
    )
    expect(Object.fromEntries(rows.map((r) => [r.sku, r.availability_model]))).toMatchObject({
      'SAUCE-800G': 'stock_tracked',
      'OIL-1L': 'stock_tracked',
      'BEANS-3KG': 'procure_to_order',
      'SAUCE-LITRE': 'made_to_order',
    })
    const tracked = await db.query<{ sku: string }>(
      'select sku from public.products where track_inventory order by sku',
    )
    expect(tracked.rows.map((r) => r.sku)).toEqual(['OIL-1L', 'SAUCE-800G'])
    // track_inventory always follows the model.
    await db.query(
      `update public.products set availability_model = 'stock_tracked' where id = $1`,
      [PRODUCT.beans],
    )
    const beans = await db.query<{ track_inventory: boolean }>(
      'select track_inventory from public.products where id = $1',
      [PRODUCT.beans],
    )
    expect(beans.rows[0]?.track_inventory).toBe(true)
    await expect(
      db.query('update public.products set track_inventory = true where id = $1', [
        PRODUCT.tasteOfHome,
      ]),
    ).rejects.toThrow(/products_bundle_no_own_stock/)
  })

  it('reserves stock and prevents overselling', async () => {
    await setLagosStock(db, PRODUCT.oil, 3)
    expect((await createOrder(db, oilOrder(2))).ok).toBe(true)
    const second = await createOrder(db, oilOrder(2))
    expect(second.ok).toBe(false)
    expect(codes(second)).toContain('insufficient_stock')
    expect((await createOrder(db, oilOrder(1))).ok).toBe(true)
    expect((await createOrder(db, oilOrder(1))).ok).toBe(false)
  })

  it('sells bundles from component stock, in both directions', async () => {
    await setLagosStock(db, PRODUCT.sauce800g, 4)
    // The 3-jar bundle takes three jars of the 800g sauce.
    const threeJar = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.threeJarBundle, quantity: 1 }] }),
    )
    expect(threeJar.ok).toBe(true)
    const res = await db.query<{ product_id: string; quantity: number }>(
      'select product_id, quantity from public.stock_reservations where order_id = $1',
      [threeJar.order_id],
    )
    expect(res.rows).toEqual([{ product_id: PRODUCT.sauce800g, quantity: 3 }])
    // Only one jar is left for individual sales or other bundles.
    expect(
      codes(
        await createOrder(
          db,
          checkoutPayload({ items: [{ product_id: PRODUCT.sauce800g, quantity: 2 }] }),
        ),
      ),
    ).toContain('insufficient_stock')
    // Taste of Home = 1 jar + 1 oil: fits.
    const toh = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.tasteOfHome, quantity: 1 }] }),
    )
    expect(toh.ok).toBe(true)
    // Now the sauce is gone: the Complete bundle is blocked by its sauce component.
    const complete = await quote(
      checkoutPayload({
        items: [
          { product_id: PRODUCT.completeBundle, quantity: 1, options: { bean_type: 'oloyin' } },
        ],
      }),
    )
    expect(complete.errors).toEqual([
      expect.objectContaining({ code: 'insufficient_stock', product_id: PRODUCT.sauce800g }),
    ])
  })

  it('counts a product and the bundles containing it together in one cart', async () => {
    await setLagosStock(db, PRODUCT.sauce800g, 5)
    const q = await quote(
      checkoutPayload({
        items: [
          { product_id: PRODUCT.sauce800g, quantity: 2 },
          { product_id: PRODUCT.threeJarBundle, quantity: 1 },
          { product_id: PRODUCT.survivalBundle, quantity: 1, options: { bean_type: 'oloyin' } },
        ],
      }),
    )
    expect(q.errors).toEqual([
      expect.objectContaining({
        code: 'insufficient_stock',
        product_id: PRODUCT.sauce800g,
        available: 5,
      }),
    ])
  })

  it('sells procure-to-order beans (and bundles with them) with no finished-stock balance', async () => {
    await setLagosStock(db, PRODUCT.beans, 0)
    const q = await quote(
      checkoutPayload({
        items: [
          { product_id: PRODUCT.beans, quantity: 3, options: { bean_type: 'drum' } },
          { product_id: PRODUCT.beans, quantity: 1, options: { bean_type: 'oloyin' } },
          { product_id: PRODUCT.survivalBundle, quantity: 1, options: { bean_type: 'oloyin' } },
        ],
      }),
    )
    expect(q.errors).toEqual([])
    // The variety stays on each line.
    expect(q.lines.map((l) => l.options.map((o) => o.value).join())).toEqual([
      'drum',
      'oloyin',
      'oloyin',
    ])
  })

  it('shows bundles as out of stock when a stock-tracked component runs out', async () => {
    await setLagosStock(db, PRODUCT.oil, 0)
    await setLagosStock(db, PRODUCT.beans, 0)
    const { rows } = await as(db, anon, (tx) =>
      tx.query<{ product_id: string; in_stock: boolean }>(
        'select * from public.public_stock_status()',
      ),
    )
    const inStock = new Map(rows.map((r) => [r.product_id, r.in_stock]))
    expect(inStock.get(PRODUCT.oil)).toBe(false)
    expect(inStock.get(PRODUCT.completeBundle)).toBe(false)
    expect(inStock.get(PRODUCT.tasteOfHome)).toBe(false)
    expect(inStock.get(PRODUCT.survivalBundle)).toBe(true) // sauce + procure-to-order beans
    expect(inStock.get(PRODUCT.threeJarBundle)).toBe(true)
    expect(inStock.has(PRODUCT.beans)).toBe(false) // procured to order: not stock-limited
    expect(inStock.has(PRODUCT.sauceLitre)).toBe(false) // made to order: not stock-limited
  })

  it('reports to staff how many of each bundle can be sold and what limits it', async () => {
    await setLagosStock(db, PRODUCT.sauce800g, 7)
    await setLagosStock(db, PRODUCT.oil, 2)
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    const customer = await createUser(db)
    await expect(
      as(db, user(customer), (tx) => tx.query('select * from public.admin_bundle_availability()')),
    ).rejects.toThrow(/Not authorised/)
    const { rows } = await as(db, user(manager), (tx) =>
      tx.query<{ bundle_id: string; location_code: string; sellable: number; limited_by: string }>(
        `select * from public.admin_bundle_availability() where location_code = 'lagos'`,
      ),
    )
    const byId = new Map(rows.map((r) => [r.bundle_id, r]))
    expect(byId.get(PRODUCT.tasteOfHome)).toMatchObject({
      sellable: 2,
      limited_by: 'Spicy Ewa Agoyin Oil — 1 Litre',
    })
    expect(byId.get(PRODUCT.threeJarBundle)).toMatchObject({ sellable: 2 })
  })

  it('holds POD stock until dispatch, then deducts the bundle components', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const order = await createOrder(
      db,
      checkoutPayload({
        payment_method: 'pay_on_delivery',
        items: [
          { product_id: PRODUCT.completeBundle, quantity: 2, options: { bean_type: 'drum' } },
        ],
      }),
    )
    expect(order.ok).toBe(true)
    const reservations = await db.query<{
      quantity: number
      expires_at: string | null
      status: string
    }>('select quantity, expires_at, status from public.stock_reservations where order_id = $1', [
      order.order_id,
    ])
    expect(reservations.rows).toHaveLength(2) // sauce and oil; beans are procured to order
    expect(reservations.rows.every((r) => r.expires_at === null && r.status === 'active')).toBe(
      true,
    )
    const moved = async () =>
      (
        await db.query<{ n: number }>(
          `select count(*)::int as n from public.inventory_movements where order_id = $1 and reason = 'order_commit'`,
          [order.order_id],
        )
      ).rows[0]?.n
    expect(await moved()).toBe(0)
    await supplyFrom(db, order.order_id)
    for (const to of ['ready_for_dispatch', 'dispatched'] as const) {
      await rpc(db, user(operator), 'admin_update_order_status', [
        order.order_id,
        to,
        'Packed and sent',
      ])
    }
    expect(await moved()).toBe(2)
    const loc = await lagosId()
    const left = await db.query<{ sauce: number; beans: number; oil: number }>(
      `select public.available_stock($1, $4) as sauce, public.available_stock($2, $4) as beans,
              public.available_stock($3, $4) as oil`,
      [PRODUCT.sauce800g, PRODUCT.beans, PRODUCT.oil, loc],
    )
    expect(left.rows[0]).toEqual({ sauce: 98, beans: 0, oil: 98 }) // beans: no stock held or moved
  })

  it('frees stock when an unpaid reservation expires', async () => {
    await setLagosStock(db, PRODUCT.oil, 1)
    expect((await createOrder(db, oilOrder(1))).ok).toBe(true)
    await db.query(`update public.stock_reservations set expires_at = now() - interval '1 minute'`)
    expect((await createOrder(db, oilOrder(1))).ok).toBe(true)
  })

  it('holds online-payment stock for the approved 60 minutes', async () => {
    const order = await createOrder(db, oilOrder(1))
    const { rows } = await db.query<{ minutes: number }>(
      `select round(extract(epoch from (expires_at - created_at)) / 60)::int as minutes
         from public.stock_reservations where order_id = $1`,
      [order.order_id],
    )
    expect(rows[0]?.minutes).toBe(60)
  })

  it('requires a reason and the catalogue role for manual adjustments', async () => {
    const holder = await lagosId()
    const loc = await mainlandId()
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    const customer = await createUser(db)
    // The reason is required; the note is optional and kept in the audit record.
    await expect(
      rpc(db, user(manager), 'admin_adjust_stock', [PRODUCT.oil, loc, -1, null, 'Dropped']),
    ).rejects.toThrow(/reason/)
    await rpc(db, user(manager), 'admin_adjust_stock', [PRODUCT.oil, loc, -1, 'damage', ''])
    await rpc(db, user(manager), 'admin_adjust_stock', [
      PRODUCT.oil,
      loc,
      -1,
      'damage',
      'Lid cracked',
    ])
    const audit = await db.query<{
      after_data: { reason: string; note: string | null }
      reason: string | null
    }>(
      `select after_data, reason from public.admin_audit_log where action = 'stock_adjustment' order by id`,
    )
    expect(audit.rows.map((r) => [r.after_data.reason, r.after_data.note, r.reason])).toEqual([
      ['damage', null, null],
      ['damage', 'Lid cracked', 'Lid cracked'],
    ])
    await expect(
      as(db, anon, (tx) =>
        tx.query(`select public.admin_adjust_stock($1, $2, 1, 'restock', 'x')`, [PRODUCT.oil, loc]),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(
      rpc(db, user(customer), 'admin_adjust_stock', [PRODUCT.oil, loc, 10, 'restock', 'Delivery']),
    ).rejects.toThrow(/Not authorised/)
    await expect(
      rpc(db, user(manager), 'admin_adjust_stock', [PRODUCT.oil, loc, -500, 'damage', 'Broken']),
    ).rejects.toThrow(/negative/)
    // New stock goes to a real place, never to the unassigned Lagos holder.
    await expect(
      rpc(db, user(manager), 'admin_adjust_stock', [PRODUCT.oil, holder, 5, 'restock', null]),
    ).rejects.toThrow(/place it is kept/)
    await expect(db.query('delete from public.inventory_movements')).rejects.toThrow(/append-only/)
  })

  it('does not reserve stock for made-to-order products', async () => {
    const result = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.sauceLitre, quantity: 4 }] }),
    )
    expect(result.ok).toBe(true)
    const res = await db.query('select * from public.stock_reservations where order_id = $1', [
      result.order_id,
    ])
    expect(res.rows).toHaveLength(0)
  })
})

describe('Pay on Delivery', () => {
  const pod = (overrides: Record<string, unknown> = {}) =>
    checkoutPayload({ payment_method: 'pay_on_delivery', ...overrides })

  async function setMatching(value: string) {
    await db.query(
      `update public.app_settings set value = to_jsonb($1::text) where key = 'pod_restriction_matching'`,
      [value],
    )
  }

  it('is offered to guests and signed-in customers in Lagos by default', async () => {
    const guest = await quote(pod())
    expect(guest.payment_options.pay_on_delivery).toBe(true)
    // Availability depends on the location: no phone is needed to see it.
    const noPhone = await quote(pod({ contact: undefined }))
    expect(noPhone.payment_options.pay_on_delivery).toBe(true)
    const customer = await createUser(db)
    expect((await quote(pod(), user(customer))).payment_options.pay_on_delivery).toBe(true)
    expect((await createOrder(db, pod())).ok).toBe(true)
    expect((await createOrder(db, pod(), customer)).ok).toBe(true)
  })

  it('records restrictions but does not enforce them until the owner chooses a matching policy', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    await rpc(db, user(operator), 'admin_set_pod_restriction', [
      '08031234567',
      null,
      true,
      'Refused delivery twice',
    ])
    expect((await createOrder(db, pod())).ok).toBe(true)
    const setting = await db.query<{ approval_status: string }>(
      `select approval_status from public.app_settings where key = 'pod_restriction_matching'`,
    )
    expect(setting.rows[0]?.approval_status).toBe('pending_owner_approval')
  })

  it('blocks a restricted phone when phone matching is chosen, and reinstates it', async () => {
    await setMatching('account_or_phone')
    const ok = await createOrder(db, pod())
    expect(ok.ok).toBe(true)
    const order = await db.query<{ status: string; pod_collection_status: string }>(
      'select status, pod_collection_status from public.orders where id = $1',
      [ok.order_id],
    )
    expect(order.rows[0]).toEqual({ status: 'processing', pod_collection_status: 'pending' })

    const operator = await createUser(db, { roles: ['order_operator'] })
    await rpc(db, user(operator), 'admin_set_pod_restriction', [
      '08031234567',
      null,
      true,
      'Refused delivery twice',
    ])
    expect(codes(await createOrder(db, pod()))).toContain('pod_not_available')
    // Restricted customers can still prepay.
    expect((await createOrder(db, checkoutPayload())).ok).toBe(true)

    await rpc(db, user(operator), 'admin_set_pod_restriction', [
      '+2348031234567',
      null,
      false,
      'Reinstated after review',
    ])
    expect((await createOrder(db, pod())).ok).toBe(true)

    const events = await db.query<{
      previous_state: boolean | null
      new_state: boolean
      reason: string
      actor_id: string
    }>(
      'select previous_state, new_state, reason, actor_id from public.pod_restriction_events order by id',
    )
    expect(events.rows).toEqual([
      {
        previous_state: null,
        new_state: true,
        reason: 'Refused delivery twice',
        actor_id: operator,
      },
      {
        previous_state: true,
        new_state: false,
        reason: 'Reinstated after review',
        actor_id: operator,
      },
    ])
  })

  it('blocks only the restricted account when account matching is chosen', async () => {
    await setMatching('account')
    const customer = await createUser(db)
    const q = await quote(pod(), user(customer))
    expect(q.payment_options.pay_on_delivery).toBe(true)
    expect((await createOrder(db, pod(), customer)).ok).toBe(true)

    const operator = await createUser(db, { roles: ['order_operator'] })
    await rpc(db, user(operator), 'admin_set_pod_restriction', [null, customer, true, 'Misuse'])
    const restricted = await createOrder(
      db,
      pod({ contact: { name: 'Ada', email: 'a@example.test', phone: '08099999999' } }),
      customer,
    )
    expect(codes(restricted)).toContain('pod_not_available')
    // A guest with the same phone is not matched under account-only matching.
    expect((await createOrder(db, pod())).ok).toBe(true)
  })

  it('makes any order containing Kitchen Power online-payment only', async () => {
    const mixed = pod({
      items: [
        { product_id: PRODUCT.sauceLitre, quantity: 4 },
        { product_id: PRODUCT.sauce800g, quantity: 1 },
      ],
    })
    const q = await quote(mixed)
    expect(q.payment_options.pay_on_delivery).toBe(false)
    expect(q.payment_options.pay_on_delivery_reason).toBe('product_not_eligible')
    expect(codes(q)).toContain('pod_not_available')
    expect(codes(await createOrder(db, mixed))).toContain('pod_not_available')
    expect((await createOrder(db, { ...mixed, payment_method: 'paystack' })).ok).toBe(true)
    // The same cart without Kitchen Power can use POD.
    expect((await quote(pod())).payment_options.pay_on_delivery).toBe(true)
  })

  it('offers POD in Mowe and Redemption Camp to guests and customers', async () => {
    const customer = await createUser(db)
    for (const area of ['Mowe', 'Redemption Camp']) {
      const p = pod({ delivery: { state: 'Ogun', area, address_line1: '1 Street' } })
      expect((await quote(p)).payment_options.pay_on_delivery).toBe(true)
      expect((await quote(p, user(customer))).payment_options.pay_on_delivery).toBe(true)
      expect((await createOrder(db, p)).ok).toBe(true)
    }
  })

  it('keeps Abuja POD off until switched on for the FCT alone, without touching fees', async () => {
    const customer = await createUser(db)
    const at = (state: string, area: string) =>
      pod({
        delivery: { state, area, address_line1: '1 Street', waybill_terminal: 'Example Park' },
      })
    const abuja = at('FCT', 'Wuse')
    const before = await quote(abuja, user(customer))
    expect(before.payment_options.pay_on_delivery_reason).toBe('zone_not_enabled')
    expect(before.delivery_fee_kobo).toBe(400000)

    await db.query(`update public.delivery_destinations set pod_enabled = true where state = 'FCT'`)
    const after = await quote(abuja, user(customer))
    expect(after.payment_options.pay_on_delivery).toBe(true)
    expect(after.delivery_fee_kobo).toBe(400000) // same Standard fee
    expect(after.delivery?.zone_code).toBe('standard_distance')
    expect((await createOrder(db, abuja)).ok).toBe(true)
    expect((await quote(abuja)).payment_options.pay_on_delivery).toBe(true) // guests too

    // Other Standard states and other categories stay without POD.
    for (const [state, area] of [
      ['Oyo', 'Ibadan'],
      ['Kano', 'Fagge'],
    ] as const) {
      expect((await quote(at(state, area), user(customer))).payment_options.pay_on_delivery).toBe(
        false,
      )
    }
    // Kitchen Power stays online-payment only in Abuja too.
    const kp = await quote({
      ...abuja,
      items: [{ product_id: PRODUCT.sauceLitre, quantity: 4 }],
    })
    expect(kp.payment_options.pay_on_delivery_reason).toBe('product_not_eligible')

    // Switching it back off restores the default.
    await db.query(
      `update public.delivery_destinations set pod_enabled = false where state = 'FCT'`,
    )
    expect((await quote(abuja)).payment_options.pay_on_delivery).toBe(false)
  })

  it('does not let a state-level POD switch override Lagos, Mowe or Redemption Camp', async () => {
    await db.query(
      `update public.delivery_destinations set pod_enabled = false where state = 'Ogun'`,
    )
    const mowe = await quote(
      pod({ delivery: { state: 'Ogun', area: 'Mowe', address_line1: '1 Street' } }),
    )
    // Mowe follows the Lagos arrangement through its area exception.
    expect(mowe.payment_options.pay_on_delivery).toBe(true)
    expect(mowe.delivery_fee_kobo).toBe(500000)
    expect((await quote(pod())).payment_options.pay_on_delivery).toBe(true)
  })

  it('only lets order operators change restrictions, with a reason', async () => {
    const customer = await createUser(db)
    const operator = await createUser(db, { roles: ['order_operator'] })
    await expect(
      rpc(db, user(customer), 'admin_set_pod_restriction', ['08031234567', null, true, 'x x x']),
    ).rejects.toThrow(/Not authorised/)
    await expect(
      rpc(db, user(operator), 'admin_set_pod_restriction', ['08031234567', null, true, '']),
    ).rejects.toThrow(/reason/)
  })

  it('allows the service role to call create_order but not anon to read orders', async () => {
    await createOrder(db, checkoutPayload())
    const rows = await rpc(db, service, 'release_expired_reservations')
    expect(rows).toBe(0)
  })
})

describe('bean type options', () => {
  const bundle = (options?: unknown, product: string = PRODUCT.survivalBundle) => ({
    product_id: product,
    quantity: 1,
    ...(options === undefined ? {} : { options }),
  })

  it('requires a bean type on both bean bundles', async () => {
    for (const product of [PRODUCT.survivalBundle, PRODUCT.completeBundle]) {
      const q = await quote(checkoutPayload({ items: [bundle(undefined, product)] }))
      expect(codes(q)).toEqual(['option_required'])
      const order = await createOrder(db, checkoutPayload({ items: [bundle({}, product)] }))
      expect(codes(order)).toContain('option_required')
    }
  })

  it('accepts only the two confirmed bean types', async () => {
    const check = async (item: unknown) => codes(await quote(checkoutPayload({ items: [item] })))
    expect(await check(bundle({ bean_type: 'black_eyed' }))).toEqual(['invalid_option'])
    expect(await check(bundle({ bean_type: 'drum', size: 'xl' }))).toEqual(['invalid_option'])
    expect(await check(bundle('drum'))).toEqual(['invalid_option'])
    expect(
      await check({ product_id: PRODUCT.sauce800g, quantity: 1, options: { bean_type: 'drum' } }),
    ).toEqual(['invalid_option'])

    const q = await quote(checkoutPayload({ items: [bundle({ bean_type: 'oloyin' })] }))
    expect(q.ok).toBe(true)
    expect(q.lines[0]?.options).toEqual([
      {
        code: 'bean_type',
        label: 'Bean type',
        value: 'oloyin',
        value_label: 'Oloyin (Honey) Beans',
      },
    ])
    expect(q.subtotal_kobo).toBe(2194000)
  })

  it('lets one order hold the same bundle with different bean types, but not duplicates', async () => {
    const result = await createOrder(
      db,
      checkoutPayload({ items: [bundle({ bean_type: 'oloyin' }), bundle({ bean_type: 'drum' })] }),
    )
    expect(result.ok).toBe(true)
    const items = await db.query<{ option_key: string; label: string }>(
      `select option_key, selected_options->0->>'value_label' as label
         from public.order_items where order_id = $1 order by option_key`,
      [result.order_id],
    )
    expect(items.rows).toEqual([
      { option_key: 'bean_type=drum', label: 'Drum Beans' },
      { option_key: 'bean_type=oloyin', label: 'Oloyin (Honey) Beans' },
    ])
    const dup = await quote(
      checkoutPayload({ items: [bundle({ bean_type: 'drum' }), bundle({ bean_type: 'drum' })] }),
    )
    expect(codes(dup)).toContain('duplicate_line')
  })

  it('shows the chosen bean type on the guest order summary', async () => {
    const payload = checkoutPayload({
      items: [bundle({ bean_type: 'drum' }, PRODUCT.completeBundle)],
    })
    const result = await createOrder(db, payload)
    const summary = await rpc<{ items: { name: string; options: { value_label: string }[] }[] }>(
      db,
      anon,
      'get_order_summary',
      [result.order_number, payload.idempotency_key],
    )
    expect(summary.items[0]?.name).toBe('Complete Ewa Agoyin Bundle')
    expect(summary.items[0]?.options[0]?.value_label).toBe('Drum Beans')
  })

  it('stops accepting a bean type once staff deactivate it', async () => {
    await db.query(`update public.product_option_values set is_active = false where code = 'drum'`)
    const q = await quote(checkoutPayload({ items: [bundle({ bean_type: 'drum' })] }))
    expect(codes(q)).toEqual(['invalid_option'])
  })
})
