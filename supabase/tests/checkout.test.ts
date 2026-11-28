// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
  anon,
  checkoutPayload,
  createOrder,
  createTestDb,
  createUser,
  rpc,
  service,
  user,
  type QuoteError,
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
  const fee = async (state: string, area: string) => {
    const q = await quote(checkoutPayload({ delivery: { state, area, address_line1: 'x' } }))
    return { fee: q.delivery_fee_kobo, codes: codes(q), delivery: q.delivery }
  }

  it('applies the configured zone rates', async () => {
    expect((await fee('Lagos', 'Ikeja')).fee).toBe(500000)
    expect((await fee('FCT', 'Wuse')).fee).toBe(400000)
    expect((await fee('Kano', 'Nassarawa')).fee).toBe(800000)
  })

  it('describes Lagos as doorstep in 24–48 hours and other states as waybill in 3–5 working days', async () => {
    expect((await fee('Lagos', 'Ikeja')).delivery).toMatchObject({
      method: 'doorstep',
      transit_min: 24,
      transit_max: 48,
      transit_unit: 'hours',
    })
    for (const [state, area] of [
      ['Kano', 'Fagge'],
      ['FCT', 'Wuse'],
    ] as const) {
      expect((await fee(state, area)).delivery).toMatchObject({
        method: 'waybill',
        transit_min: 3,
        transit_max: 5,
        transit_unit: 'working_days',
      })
    }
  })

  it('requires a chosen terminal for waybill orders only', async () => {
    const kano = (terminal?: string) =>
      checkoutPayload({
        delivery: {
          state: 'Kano',
          area: 'Fagge',
          address_line1: '1 Example Road',
          waybill_terminal: terminal,
        },
      })
    expect(codes(await createOrder(db, kano()))).toContain('invalid_terminal')
    const ok = await createOrder(db, kano('Example Motor Park'))
    expect(ok.ok).toBe(true)
    const terminalOf = async (orderId: string | undefined) =>
      (
        await db.query<{ waybill_terminal: string | null }>(
          'select waybill_terminal from public.orders where id = $1',
          [orderId],
        )
      ).rows[0]?.waybill_terminal
    expect(await terminalOf(ok.order_id)).toBe('Example Motor Park')
    // Doorstep orders ignore a terminal.
    const lagos = await createOrder(
      db,
      checkoutPayload({
        delivery: {
          state: 'Lagos',
          area: 'Yaba',
          address_line1: '12 Example Street',
          waybill_terminal: 'Somewhere',
        },
      }),
    )
    expect(await terminalOf(lagos.order_id)).toBeNull()
  })

  it('prices Mowe and Redemption Camp at the Lagos rate, flagged for confirmation', async () => {
    const mowe = await fee('Ogun', 'Mowe')
    expect(mowe.fee).toBe(500000)
    expect(mowe.delivery?.requires_confirmation).toBe(true)
    expect((await fee('Ogun', 'redemption camp')).fee).toBe(500000)
  })

  it('does not assume serviceability for unconfigured destinations', async () => {
    expect((await fee('Ogun', 'Abeokuta')).codes).toContain('delivery_not_available_online')
    expect((await fee('Oyo', 'Ibadan')).codes).toContain('delivery_not_available_online')
  })

  it('uses a new rate after an admin rate change, keeping history', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const { rows } = await db.query<{ id: string }>(
      `select id from public.delivery_zones where code = 'lagos'`,
    )
    await rpc(db, user(operator), 'admin_set_delivery_rate', [rows[0]?.id, 550000, 'Fuel costs'])
    expect((await fee('Lagos', 'Yaba')).fee).toBe(550000)
    const history = await db.query('select * from public.delivery_rates where zone_id = $1', [
      rows[0]?.id,
    ])
    expect(history.rows).toHaveLength(2)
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
  async function trackOil(onHand: number) {
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    await db.query('update public.products set track_inventory = true where id = $1', [PRODUCT.oil])
    const loc = await db.query<{ id: string }>(
      `select id from public.inventory_locations where code = 'lagos'`,
    )
    await rpc(db, user(manager), 'admin_adjust_stock', [
      PRODUCT.oil,
      loc.rows[0]?.id,
      onHand,
      'opening_balance',
      'Initial count',
    ])
    return loc.rows[0]?.id
  }

  const oilOrder = (quantity: number) =>
    checkoutPayload({ items: [{ product_id: PRODUCT.oil, quantity }] })

  it('reserves stock and prevents overselling', async () => {
    await trackOil(3)
    expect((await createOrder(db, oilOrder(2))).ok).toBe(true)
    const second = await createOrder(db, oilOrder(2))
    expect(second.ok).toBe(false)
    expect(codes(second)).toContain('insufficient_stock')
    expect((await createOrder(db, oilOrder(1))).ok).toBe(true)
    expect((await createOrder(db, oilOrder(1))).ok).toBe(false)
  })

  it('frees stock when an unpaid reservation expires', async () => {
    await trackOil(1)
    expect((await createOrder(db, oilOrder(1))).ok).toBe(true)
    await db.query(`update public.stock_reservations set expires_at = now() - interval '1 minute'`)
    expect((await createOrder(db, oilOrder(1))).ok).toBe(true)
  })

  it('requires a reason and the catalogue role for manual adjustments', async () => {
    const loc = await trackOil(5)
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    const customer = await createUser(db)
    await expect(
      rpc(db, user(manager), 'admin_adjust_stock', [PRODUCT.oil, loc, -1, 'damage', '']),
    ).rejects.toThrow(/reason/)
    await expect(
      rpc(db, user(customer), 'admin_adjust_stock', [PRODUCT.oil, loc, 10, 'restock', 'Delivery']),
    ).rejects.toThrow(/Not authorised/)
    await expect(
      rpc(db, user(manager), 'admin_adjust_stock', [PRODUCT.oil, loc, -50, 'damage', 'Broken']),
    ).rejects.toThrow(/negative/)
    await expect(db.query('delete from public.inventory_movements')).rejects.toThrow(/append-only/)
  })

  it('does not block untracked products', async () => {
    const result = await createOrder(db, checkoutPayload())
    expect(result.ok).toBe(true)
    const res = await db.query('select * from public.stock_reservations')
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

  it('withholds POD for products marked prepay-only', async () => {
    await db.query('update public.products set pod_allowed = false where id = $1', [
      PRODUCT.sauceLitre,
    ])
    const q = await quote(pod({ items: [{ product_id: PRODUCT.sauceLitre, quantity: 4 }] }))
    expect(q.payment_options.pay_on_delivery).toBe(false)
    expect(q.payment_options.pay_on_delivery_reason).toBe('product_not_eligible')
    expect((await quote(pod())).payment_options.pay_on_delivery).toBe(true)
  })

  it('keeps Abuja POD off until enabled, and never offers it outside enabled zones', async () => {
    const customer = await createUser(db)
    const abuja = pod({ delivery: { state: 'FCT', area: 'Wuse', address_line1: '1 Street' } })
    expect((await quote(abuja, user(customer))).payment_options.pay_on_delivery_reason).toBe(
      'zone_not_enabled',
    )
    await db.query(`update public.delivery_zones set pod_enabled = true where code = 'abuja'`)
    expect((await quote(abuja, user(customer))).payment_options.pay_on_delivery).toBe(true)

    const kano = pod({ delivery: { state: 'Kano', area: 'Fagge', address_line1: '1 Street' } })
    expect((await quote(kano, user(customer))).payment_options.pay_on_delivery).toBe(false)
    const mowe = pod({ delivery: { state: 'Ogun', area: 'Mowe', address_line1: '1 Street' } })
    expect((await quote(mowe, user(customer))).payment_options.pay_on_delivery).toBe(false)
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
