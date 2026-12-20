// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { CHRISTMAS, CHRISTMAS_OFFERS } from '../../src/features/campaign/christmas'
import {
  PRODUCT,
  anon,
  as,
  checkoutPayload,
  createOrder,
  createTestDb,
  createUser,
  rpc,
  user,
} from './helpers/db'

interface Quote {
  ok: boolean
  errors: { code: string; field?: string }[]
  lines: {
    product_id: string
    unit_price_kobo: number
    line_total_kobo: number
    price_source: string
  }[]
  subtotal_kobo: number
  delivery_fee_kobo: number | null
  total_kobo: number | null
  free_delivery: boolean
  delivery: { method: string; fee_kobo: number } | null
  delivery_methods: { method: string; status: string; fee_kobo: number | null }[]
}

let db: PGlite
let gift: Record<'tasteOfHome' | 'tenMinute' | 'complete', string>

beforeEach(async () => {
  db = await createTestDb()
  const { rows } = await db.query<{ sku: string; id: string }>(
    "select sku, id from public.products where sku like 'GIFT-%'",
  )
  const id = (sku: string) => rows.find((r) => r.sku === sku)?.id ?? ''
  gift = {
    tasteOfHome: id('GIFT-TASTE-OF-HOME'),
    tenMinute: id('GIFT-10-MINUTE'),
    complete: id('GIFT-COMPLETE'),
  }
})

/** Moves the campaign window so it is live, not started or over, relative to now. */
async function campaign(state: 'live' | 'upcoming' | 'ended') {
  const [from, to] = {
    live: ["now() - interval '1 day'", "now() + interval '1 day'"],
    upcoming: ["now() + interval '1 day'", "now() + interval '2 days'"],
    ended: ["now() - interval '2 days'", "now() - interval '1 second'"],
  }[state] as [string, string]
  await db.exec(
    `update public.campaign_offers set is_active = true, starts_at = ${from}, ends_at = ${to}`,
  )
}

interface Line {
  product_id: string
  quantity: number
  options?: Record<string, string>
}
const BEANS = { bean_type: 'oloyin' }
const quoteFor = (items: Line[], state = 'Lagos', area = 'Yaba') =>
  rpc<Quote>(db, anon, 'quote_order', [
    checkoutPayload({ items, delivery: { state, area, address_line1: '1 Example Road' } }),
  ])
const codes = (q: Quote) => q.errors.map((e) => e.code)

describe('campaign configuration', () => {
  it('runs 11–19 December 2026 in Lagos time, with the agreed prices', async () => {
    const { rows } = await db.query<{
      sku: string
      price: number
      exact: number | null
      s: string
      e: string
      t: string
    }>(
      `select p.sku, o.unit_price_kobo::int * coalesce(o.exact_quantity, 1) as price, o.exact_quantity as exact,
              to_char(o.starts_at at time zone 'Africa/Lagos', 'YYYY-MM-DD HH24:MI') as s,
              to_char(o.ends_at at time zone 'Africa/Lagos', 'YYYY-MM-DD HH24:MI') as e, o.offer_type as t
         from public.campaign_offers o join public.products p on p.id = o.product_id order by p.sku`,
    )
    expect(rows.every((r) => r.s === '2026-12-11 00:00' && r.e === '2026-12-20 00:00')).toBe(true)
    // The landing pages show the same prices and dates as the server charges.
    expect(new Date(CHRISTMAS.startsAt).getTime()).toBe(Date.parse('2026-12-11T00:00:00+01:00'))
    expect(new Date(CHRISTMAS.endsAt).getTime()).toBe(Date.parse('2026-12-20T00:00:00+01:00'))
    expect(rows.map((r) => ({ sku: r.sku, price: r.price, exact: r.exact, type: r.t }))).toEqual(
      [...CHRISTMAS_OFFERS]
        .map((o) => ({
          sku: o.sku,
          price: o.priceKobo,
          exact: null, // every offer applies at any valid quantity
          type: o.type,
        }))
        .sort((a, b) => a.sku.localeCompare(b.sku)),
    )
  })

  it('leaves every normal product price unchanged', async () => {
    const { rows } = await db.query<{ sku: string; n: number }>(
      `select sku, unit_price_kobo::int as n from public.products
        where sku in ('SAUCE-800G', 'OIL-1L', 'BEANS-3KG', 'SAUCE-LITRE', 'BNDL-COMPLETE') order by sku`,
    )
    // Same as the catalogue migration: only the campaign table holds campaign prices.
    expect(rows.length).toBe(5)
    await campaign('live')
    const q = await quoteFor([{ product_id: PRODUCT.oil, quantity: 1 }])
    const oil = rows.find((r) => r.sku === 'OIL-1L')?.n
    expect(q.lines[0]?.unit_price_kobo).toBe(oil)
    expect(q.lines[0]?.price_source).toBe('retail')
  })
})

describe('Christmas prices and free delivery (campaign live)', () => {
  beforeEach(async () => {
    await campaign('live')
  })

  it('individual products alone pay the normal delivery fee', async () => {
    const q = await quoteFor([{ product_id: PRODUCT.sauce800g, quantity: 1 }])
    expect(q.ok).toBe(true)
    expect(q.free_delivery).toBe(false)
    expect(q.delivery_fee_kobo).toBe(500000)
  })

  it('a regular bundle is at its Christmas price with free Lagos doorstep delivery', async () => {
    const q = await quoteFor([{ product_id: PRODUCT.completeBundle, quantity: 1, options: BEANS }])
    expect(q.ok).toBe(true)
    expect(q.lines[0]).toMatchObject({ unit_price_kobo: 3241000, price_source: 'campaign' })
    expect(q.delivery).toMatchObject({ method: 'doorstep', fee_kobo: 0 })
    expect(q).toMatchObject({ free_delivery: true, delivery_fee_kobo: 0, total_kobo: 3241000 })
  })

  it('all five regular offers carry the agreed prices', async () => {
    const lines: Line[] = [
      { product_id: PRODUCT.tasteOfHome, quantity: 1 },
      { product_id: PRODUCT.survivalBundle, quantity: 1, options: BEANS },
      { product_id: PRODUCT.completeBundle, quantity: 1, options: BEANS },
      { product_id: PRODUCT.threeJarBundle, quantity: 1 },
      { product_id: PRODUCT.sauceLitre, quantity: 4 },
    ]
    const q = await quoteFor(lines)
    expect(q.lines.map((l) => l.line_total_kobo)).toEqual([
      2385000,
      2541000,
      3241000,
      3799900,
      6000000, // Kitchen Power: 4 litres
    ])
  })

  it('a bundle makes the whole order free to deliver; other items keep their prices', async () => {
    const alone = await quoteFor([{ product_id: PRODUCT.sauce800g, quantity: 1 }])
    const q = await quoteFor([
      { product_id: PRODUCT.survivalBundle, quantity: 1, options: BEANS },
      { product_id: PRODUCT.sauce800g, quantity: 1 },
    ])
    expect(q.lines[1]).toMatchObject({
      unit_price_kobo: alone.lines[0]?.unit_price_kobo,
      price_source: 'retail',
    })
    expect(q.delivery_fee_kobo).toBe(0)
    expect(q.total_kobo).toBe(q.subtotal_kobo)
  })

  it('outside Lagos it is free by waybill to a park or terminal', async () => {
    const q = await quoteFor(
      [
        { product_id: PRODUCT.tasteOfHome, quantity: 1 },
        { product_id: PRODUCT.oil, quantity: 1 },
      ],
      'Oyo',
      'Ibadan',
    )
    expect(q.ok).toBe(true)
    expect(q.delivery).toMatchObject({ method: 'waybill', fee_kobo: 0 })
    expect(q.delivery_methods.filter((m) => m.status === 'serviceable')).toEqual([
      expect.objectContaining({ method: 'waybill', fee_kobo: 0 }),
    ])
    // Without the bundle, the same destination pays its normal waybill fee.
    const plain = await quoteFor([{ product_id: PRODUCT.oil, quantity: 1 }], 'Oyo', 'Ibadan')
    expect(plain.delivery_fee_kobo).toBeGreaterThan(0)
  })

  it('Kitchen Power is ₦15,000 per litre for every order of 4 litres or more', async () => {
    for (const [litres, total] of [
      [4, 6000000],
      [5, 7500000],
      [8, 12000000],
      [12, 18000000],
      [20, 30000000],
    ] as const) {
      const q = await quoteFor([{ product_id: PRODUCT.sauceLitre, quantity: litres }])
      expect(q, `${String(litres)} L`).toMatchObject({
        ok: true,
        total_kobo: total,
        free_delivery: true,
        delivery_fee_kobo: 0,
      })
      expect(q.lines[0]).toMatchObject({ unit_price_kobo: 1500000, price_source: 'campaign' })
    }
  })

  it('Kitchen Power below 4 litres or in part-litres is refused', async () => {
    expect(codes(await quoteFor([{ product_id: PRODUCT.sauceLitre, quantity: 3 }]))).toContain(
      'below_minimum',
    )
    const half = await quoteFor([{ product_id: PRODUCT.sauceLitre, quantity: 4.5 }])
    expect(half.ok).toBe(false)
  })

  it('large Kitchen Power orders go free by waybill anywhere, above the 8 kg rate table', async () => {
    for (const state of ['Oyo', 'Enugu', 'Kano']) {
      const q = await quoteFor([{ product_id: PRODUCT.sauceLitre, quantity: 20 }], state, 'Town')
      expect(q, state).toMatchObject({ ok: true, total_kobo: 30000000, delivery_fee_kobo: 0 })
      expect(q.delivery).toMatchObject({ method: 'waybill', fee_kobo: 0 })
    }
    // Orders without an offer keep the normal weight limit: 9 kg of oil to Oyo.
    const oil = await quoteFor([{ product_id: PRODUCT.oil, quantity: 9 }], 'Oyo', 'Ibadan')
    expect(codes(oil)).toContain('delivery_not_available_online')
  })

  it('a 12-litre order outside Lagos is created at ₦180,000 with no delivery charge', async () => {
    const order = await createOrder(
      db,
      checkoutPayload({
        items: [{ product_id: PRODUCT.sauceLitre, quantity: 12 }],
        payment_method: 'paystack',
        delivery: {
          state: 'Kano',
          area: 'Fagge',
          address_line1: '1 Example Road',
          waybill_terminal: 'Example Motor Park',
        },
      }),
    )
    expect(order).toMatchObject({ ok: true, total_kobo: 18000000 })
    const { rows } = await db.query<{ fee: string; method: string; price: string; qty: string }>(
      `select o.delivery_fee_kobo::text as fee, o.delivery_snapshot->>'method' as method,
              i.unit_price_kobo::text as price, i.quantity::text as qty
         from public.orders o join public.order_items i on i.order_id = o.id where o.id = $1`,
      [order.order_id],
    )
    expect(rows).toEqual([{ fee: '0', method: 'waybill', price: '1500000', qty: '12' }])
  })

  it('gift sets have their own prices and free Lagos delivery', async () => {
    const q = await quoteFor([
      { product_id: gift.tasteOfHome, quantity: 1 },
      { product_id: gift.tenMinute, quantity: 1, options: BEANS },
      { product_id: gift.complete, quantity: 1, options: BEANS },
    ])
    expect(q.ok).toBe(true)
    expect(q.lines.map((l) => l.unit_price_kobo)).toEqual([3185000, 3341000, 4041000])
    expect(q.delivery_fee_kobo).toBe(0)
  })

  it('refuses gift sets outside Lagos State (including Mowe, served from Lagos)', async () => {
    for (const [state, area] of [
      ['Oyo', 'Ibadan'],
      ['Ogun', 'Mowe'],
    ] as const) {
      const q = await quoteFor([{ product_id: gift.tasteOfHome, quantity: 1 }], state, area)
      expect(q.ok).toBe(false)
      expect(codes(q)).toContain('gift_set_lagos_only')
    }
  })

  it('each gift set counts against its component stock, not stock of its own', async () => {
    // Components: one of each, the same as the regular bundles.
    const { rows: components } = await db.query<{ gift: string; component: string; qty: number }>(
      `select g.sku as gift, c.sku as component, bc.quantity as qty
         from public.products g
         join public.bundle_components bc on bc.bundle_product_id = g.id
         join public.products c on c.id = bc.component_product_id
        where g.sku like 'GIFT-%' order by 1, 2`,
    )
    expect(components.map((r) => `${r.gift}: ${String(r.qty)} ${r.component}`)).toEqual([
      'GIFT-10-MINUTE: 1 BEANS-3KG',
      'GIFT-10-MINUTE: 1 SAUCE-800G',
      'GIFT-COMPLETE: 1 BEANS-3KG',
      'GIFT-COMPLETE: 1 OIL-1L',
      'GIFT-COMPLETE: 1 SAUCE-800G',
      'GIFT-TASTE-OF-HOME: 1 OIL-1L',
      'GIFT-TASTE-OF-HOME: 1 SAUCE-800G',
    ])
    // Stock drawn: the stock-tracked components only (beans are not stock-tracked).
    const needs = async (productId: string) =>
      (
        await db.query<{ product_id: string; quantity: number }>(
          `select product_id, quantity from public.order_stock_requirements($1::jsonb) order by product_id`,
          [JSON.stringify([{ product_id: productId, quantity: 2 }])],
        )
      ).rows
    const sauceAndOil = [
      { product_id: PRODUCT.sauce800g, quantity: 2 },
      { product_id: PRODUCT.oil, quantity: 2 },
    ]
    expect(await needs(gift.tasteOfHome)).toEqual(sauceAndOil)
    expect(await needs(gift.tenMinute)).toEqual([{ product_id: PRODUCT.sauce800g, quantity: 2 }])
    expect(await needs(gift.complete)).toEqual(sauceAndOil)
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.products where sku like 'GIFT-%' and track_inventory`,
    )
    expect(rows[0]?.n).toBe(0)
  })
})

describe('outside the campaign', () => {
  for (const state of ['upcoming', 'ended'] as const) {
    it(`${state}: bundles are at normal prices with normal delivery; gift sets cannot be ordered`, async () => {
      await campaign(state)
      const q = await quoteFor([
        { product_id: PRODUCT.completeBundle, quantity: 1, options: BEANS },
      ])
      expect(q.lines[0]?.price_source).toBe('retail')
      expect(q).toMatchObject({ free_delivery: false, delivery_fee_kobo: 500000 })
      const g = await quoteFor([{ product_id: gift.complete, quantity: 1, options: BEANS }])
      expect(codes(g)).toContain('gift_set_unavailable')
      // Kitchen Power at its normal price and delivery, with the normal weight limit.
      const kp = await quoteFor([{ product_id: PRODUCT.sauceLitre, quantity: 8 }])
      expect(kp).toMatchObject({ total_kobo: 8 * 1565000 + 500000, free_delivery: false })
      const far = await quoteFor(
        [{ product_id: PRODUCT.sauceLitre, quantity: 20 }],
        'Kano',
        'Fagge',
      )
      expect(codes(far)).toContain('delivery_not_available_online')
    })
  }

  it('can be switched off early by staff (is_active)', async () => {
    await campaign('live')
    await db.exec('update public.campaign_offers set is_active = false')
    const q = await quoteFor([{ product_id: PRODUCT.completeBundle, quantity: 1, options: BEANS }])
    expect(q.free_delivery).toBe(false)
  })
})

describe('gift orders', () => {
  const giftPayload = (giftDetails: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    checkoutPayload({
      items: [{ product_id: gift.tasteOfHome, quantity: 1 }],
      payment_method: 'paystack',
      gift: giftDetails,
      ...extra,
    })
  const toRecipient = {
    deliver_to: 'recipient',
    recipient_name: 'Mama Ade',
    recipient_phone: '0803 222 3333',
    sender_name: 'Tunde',
    message: 'Merry Christmas, Mum. With love.',
  }

  beforeEach(async () => {
    await campaign('live')
  })

  async function details(orderId: string) {
    const { rows } = await db.query('select * from public.order_gift_details where order_id = $1', [
      orderId,
    ])
    return rows[0] as Record<string, unknown> | undefined
  }

  it('saves the recipient, card message and delivery choice with the order', async () => {
    const order = await createOrder(db, giftPayload(toRecipient))
    expect(order.ok).toBe(true)
    expect(order.total_kobo).toBe(3185000)
    expect(await details(order.order_id ?? '')).toMatchObject({
      deliver_to: 'recipient',
      recipient_name: 'Mama Ade',
      recipient_phone_e164: '+2348032223333',
      sender_name: 'Tunde',
      message: 'Merry Christmas, Mum. With love.',
      message_help: false,
    })
  })

  it('each gift set has its own photograph, the same one the landing page shows', async () => {
    const { rows } = await db.query<{ sku: string; path: string }>(
      `select p.sku, i.storage_path as path from public.products p
         join public.product_images i on i.product_id = p.id where p.sku like 'GIFT-%'`,
    )
    const gifts = CHRISTMAS_OFFERS.filter((o) => o.type === 'gift_set')
    expect(rows).toHaveLength(gifts.length)
    for (const offer of gifts) {
      expect(rows.find((r) => r.sku === offer.sku)?.path).toBe(
        `/images/${offer.image?.base ?? ''}-800.webp`,
      )
    }
  })

  it('order items keep a snapshot of each item’s image, with the gift details intact', async () => {
    const payload = checkoutPayload({
      items: [
        { product_id: gift.tasteOfHome, quantity: 1 },
        { product_id: gift.tenMinute, quantity: 1, options: BEANS },
        { product_id: gift.complete, quantity: 1, options: BEANS },
        { product_id: PRODUCT.sauce800g, quantity: 1 },
      ],
      payment_method: 'paystack',
      gift: toRecipient,
    })
    const order = await createOrder(db, payload)
    expect(order.ok).toBe(true)
    const { rows } = await db.query<{ sku: string; image_path: string | null; options: unknown }>(
      `select sku, image_path, selected_options as options from public.order_items
        where order_id = $1 order by sku`,
      [order.order_id],
    )
    expect(rows.map((r) => [r.sku, r.image_path])).toEqual([
      ['GIFT-10-MINUTE', '/images/christmas-gifts/gift-set-10-minute-survival-800.webp'],
      ['GIFT-COMPLETE', '/images/christmas-gifts/gift-set-complete-ewa-agoyin-800.webp'],
      ['GIFT-TASTE-OF-HOME', '/images/christmas-gifts/gift-set-taste-of-home-800.webp'],
      ['SAUCE-800G', '/products/sauce-800g/sauce-800g.jpeg'],
    ])
    // The bean choice stays on its gift set.
    expect(rows.find((r) => r.sku === 'GIFT-COMPLETE')?.options).toEqual([
      expect.objectContaining({ code: 'bean_type', value: 'oloyin' }),
    ])
    expect(await details(order.order_id ?? '')).toMatchObject({
      recipient_name: 'Mama Ade',
      recipient_phone_e164: '+2348032223333',
      sender_name: 'Tunde',
      message: 'Merry Christmas, Mum. With love.',
    })

    // The guest confirmation page receives the images too.
    const summary = await rpc<{ items: { sku: string; image_path: string | null }[] }>(
      db,
      anon,
      'get_order_summary',
      [order.order_number, payload.idempotency_key],
    )
    expect(summary.items.find((i) => i.sku === 'GIFT-TASTE-OF-HOME')?.image_path).toBe(
      '/images/christmas-gifts/gift-set-taste-of-home-800.webp',
    )

    // A later catalogue change does not alter what the order shows.
    await db.exec(`delete from public.product_images where product_id = '${gift.tasteOfHome}'`)
    const after = await db.query<{ image_path: string | null }>(
      `select image_path from public.order_items where order_id = $1 and sku = 'GIFT-TASTE-OF-HOME'`,
      [order.order_id],
    )
    expect(after.rows[0]?.image_path).toBe(
      '/images/christmas-gifts/gift-set-taste-of-home-800.webp',
    )
  })

  it('delivers to the sender when chosen (recipient phone not needed)', async () => {
    const order = await createOrder(
      db,
      giftPayload({
        deliver_to: 'sender',
        recipient_name: 'Mr Bello',
        sender_name: 'The Okafors',
        message: 'Season’s greetings',
      }),
    )
    expect(order.ok).toBe(true)
    expect(await details(order.order_id ?? '')).toMatchObject({
      deliver_to: 'sender',
      recipient_phone_e164: null,
    })
  })

  it('records a request for help writing the message, without inventing one', async () => {
    const order = await createOrder(
      db,
      giftPayload({
        deliver_to: 'sender',
        recipient_name: 'Mrs Coker',
        sender_name: 'Funmi',
        message_help: true,
        help_relationship: 'My former boss',
        help_message: 'Thank her for mentoring me this year',
        help_occasion: 'Christmas',
      }),
    )
    expect(order.ok).toBe(true)
    expect(await details(order.order_id ?? '')).toMatchObject({
      message: null,
      message_help: true,
      help_relationship: 'My former boss',
      help_message: 'Thank her for mentoring me this year',
    })
  })

  it('refuses a gift order with missing details and creates nothing', async () => {
    const order = await createOrder(
      db,
      giftPayload({ deliver_to: 'recipient', recipient_name: 'A' }),
    )
    expect(order.ok).toBe(false)
    expect(order.errors?.map((e) => (e as { field?: string }).field)).toEqual(
      expect.arrayContaining([
        'gift.recipient_name',
        'gift.recipient_phone',
        'gift.sender_name',
        'gift.message',
      ]),
    )
    const { rows } = await db.query('select 1 from public.orders')
    expect(rows).toHaveLength(0)
  })

  it('refuses a gift order outside Lagos State', async () => {
    const order = await createOrder(
      db,
      giftPayload(toRecipient, {
        delivery: {
          state: 'Oyo',
          area: 'Ibadan',
          address_line1: '1 Example Road',
          waybill_terminal: 'Iwo Road park',
        },
      }),
    )
    expect(order.ok).toBe(false)
    expect(order.errors?.map((e) => e.code)).toContain('gift_set_lagos_only')
  })

  it('shows gift details to order staff only, never to the public or the customer', async () => {
    const owner = await createUser(db, { email: 'ada@example.test' })
    const order = await createOrder(db, giftPayload(toRecipient), owner)
    const staff = await createUser(db, { roles: ['order_operator'] })
    const read = (actor: Parameters<typeof as>[1]) =>
      as(db, actor, (tx) => tx.query('select recipient_name from public.order_gift_details'))
    expect((await read(user(staff))).rows).toEqual([{ recipient_name: 'Mama Ade' }])
    expect((await read(user(owner))).rows).toEqual([])
    expect((await read(anon)).rows).toEqual([])
    await expect(
      as(db, anon, (tx) =>
        tx.query(
          "insert into public.order_gift_details (order_id, deliver_to, recipient_name, sender_name, message) values ($1, 'sender', 'X Y', 'Z', 'Hi')",
          [order.order_id],
        ),
      ),
    ).rejects.toThrow()
  })

  it('a regular order needs no gift details', async () => {
    const order = await createOrder(
      db,
      checkoutPayload({
        items: [{ product_id: PRODUCT.completeBundle, quantity: 1, options: BEANS }],
      }),
    )
    expect(order).toMatchObject({ ok: true, total_kobo: 3241000 })
    expect(await details(order.order_id ?? '')).toBeUndefined()
  })

  it('stores the Christmas price on the order lines', async () => {
    const order = await createOrder(db, giftPayload(toRecipient))
    const { rows } = await db.query<{ unit_price_kobo: string; price_source: string }>(
      'select unit_price_kobo::text, price_source from public.order_items where order_id = $1',
      [order.order_id],
    )
    expect(rows).toEqual([{ unit_price_kobo: '3185000', price_source: 'campaign' }])
    // The paid amount Paystack must match is the order total.
    const { rows: o } = await db.query<{ delivery_fee_kobo: string; total_kobo: string }>(
      'select delivery_fee_kobo::text, total_kobo::text from public.orders where id = $1',
      [order.order_id],
    )
    expect(o[0]).toEqual({ delivery_fee_kobo: '0', total_kobo: '3185000' })
  })

  it('wholesale pricing is untouched by the campaign', async () => {
    const q = await rpc<Quote>(db, anon, 'quote_order', [
      checkoutPayload({ pricing_context: 'wholesale' }),
    ])
    expect(q.free_delivery).toBeUndefined()
  })
})
