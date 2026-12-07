// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
  anon,
  as,
  checkoutPayload,
  createAffiliate,
  createOrder,
  createTestDb,
  createUser,
  rpc,
  user,
  type QuoteError,
} from './helpers/db'

let db: PGlite
let admin: string
let operator: string
let business: string
let customer: string

interface QuoteLine {
  product_id: string
  quantity: number
  unit_price_kobo: number
  discount_kobo: number
  line_total_kobo: number
  price_source: string
}
interface Quote {
  ok: boolean
  errors: QuoteError[]
  lines: QuoteLine[]
  subtotal_kobo: number
  discount_kobo: number
  pricing_context: string
  wholesale: { category: string; quantity: number; discount_kobo_per_unit: number }[] | null
}

const APPLICATION = {
  business_name: 'Mama Put Kitchen',
  applicant_name: 'Bisi Adeyemi',
  business_type: 'Restaurant',
  phone: '0803 555 0101',
  state: 'Lagos',
}

async function approvedBusiness(): Promise<string> {
  const id = await createUser(db)
  const appId = await rpc<string>(db, user(id), 'apply_for_business', [APPLICATION])
  await rpc(db, user(admin), 'admin_review_business_application', [appId, 'approve', null])
  return id
}

beforeEach(async () => {
  db = await createTestDb()
  admin = await createUser(db, { roles: ['super_admin'] })
  operator = await createUser(db, { roles: ['order_operator'] })
  customer = await createUser(db)
  business = await approvedBusiness()
})

const beans = (quantity: number, type = 'drum') => ({
  product_id: PRODUCT.beans,
  quantity,
  options: { bean_type: type },
})

/** Pricing only (no destination): lines are priced, delivery is not. */
const quote = (who: string | null, items: unknown[]) =>
  rpc<Quote>(db, who ? user(who) : anon, 'quote_order', [{ items, pricing_context: 'wholesale' }])

const perUnit = (l: QuoteLine | undefined) => (l ? l.discount_kobo / l.quantity : NaN)

describe('access to wholesale prices', () => {
  it('refuses visitors, customers and pending applicants, with no prices', async () => {
    const pending = await createUser(db)
    await rpc(db, user(pending), 'apply_for_business', [APPLICATION])
    for (const who of [null, customer, pending]) {
      const q = await quote(who, [{ product_id: PRODUCT.sauce800g, quantity: 12 }])
      expect(q.ok).toBe(false)
      expect(q.errors.map((e) => e.code)).toContain('wholesale_not_allowed')
      expect(q.lines).toEqual([])
      expect(q.discount_kobo).toBe(0)
    }
  })

  it('hides the tier tables from everyone but approved businesses and staff', async () => {
    const count = (who: string) =>
      as(db, user(who), async (tx) => {
        const { rows } = await tx.query<{ n: number }>(
          'select count(*)::int as n from public.wholesale_tiers',
        )
        return rows[0]?.n
      })
    expect(await count(customer)).toBe(0)
    expect(await count(business)).toBe(14)
    expect(await count(operator)).toBe(14)
    const anonRows = await as(db, anon, async (tx) => {
      const { rows } = await tx.query('select * from public.wholesale_tiers')
      return rows.length
    })
    expect(anonRows).toBe(0)
  })

  it('refuses a wholesale order from a customer account through the checkout', async () => {
    const order = await createOrder(
      db,
      checkoutPayload({
        pricing_context: 'wholesale',
        items: [{ product_id: PRODUCT.sauce800g, quantity: 12 }],
      }),
      customer,
    )
    expect(order.ok).toBe(false)
    expect(order.errors?.map((e) => e.code)).toContain('wholesale_not_allowed')
  })

  it('stops wholesale pricing when a business is suspended', async () => {
    const { rows } = await db.query<{ id: string }>(
      'select id from public.business_profiles where user_id = $1',
      [business],
    )
    await rpc(db, user(admin), 'admin_set_business_status', [rows[0]?.id, 'suspended', 'Unpaid'])
    const q = await quote(business, [{ product_id: PRODUCT.sauce800g, quantity: 12 }])
    expect(q.errors.map((e) => e.code)).toContain('wholesale_not_allowed')
  })
})

describe('tiers and minimums', () => {
  const cases: [string, string, number, number | 'below'][] = [
    ['sauce 800g', PRODUCT.sauce800g, 11, 'below'],
    ['sauce 800g', PRODUCT.sauce800g, 12, 50_000],
    ['sauce 800g', PRODUCT.sauce800g, 20, 50_000],
    ['sauce 800g', PRODUCT.sauce800g, 21, 100_000],
    ['sauce 800g', PRODUCT.sauce800g, 50, 100_000],
    ['sauce 800g', PRODUCT.sauce800g, 51, 150_000],
    ['sauce 800g', PRODUCT.sauce800g, 100, 150_000],
    ['sauce 800g', PRODUCT.sauce800g, 101, 200_000],
    ['sauce 800g', PRODUCT.sauce800g, 1000, 200_000],
    ['sauce 800g', PRODUCT.sauce800g, 1001, 250_000],
    ['sauce litre', PRODUCT.sauceLitre, 9, 'below'],
    ['sauce litre', PRODUCT.sauceLitre, 10, 50_000],
    ['sauce litre', PRODUCT.sauceLitre, 19, 50_000],
    ['sauce litre', PRODUCT.sauceLitre, 20, 75_000],
    ['sauce litre', PRODUCT.sauceLitre, 49, 75_000],
    ['sauce litre', PRODUCT.sauceLitre, 50, 100_000],
    ['oil', PRODUCT.oil, 9, 'below'],
    ['oil', PRODUCT.oil, 10, 30_000],
    ['oil', PRODUCT.oil, 19, 30_000],
    ['oil', PRODUCT.oil, 20, 50_000],
    ['oil', PRODUCT.oil, 49, 50_000],
    ['oil', PRODUCT.oil, 50, 70_000],
  ]
  it.each(cases)('%s × %i', async (_name, productId, quantity, expected) => {
    const q = await quote(business, [{ product_id: productId, quantity }])
    if (expected === 'below') {
      expect(q.errors.map((e) => e.code)).toContain('below_wholesale_minimum')
    } else {
      expect(q.errors.map((e) => e.code)).not.toContain('below_wholesale_minimum')
      expect(perUnit(q.lines[0])).toBe(expected)
    }
  })

  it('beans: tiers 10, 20, 50 counted across bean types', async () => {
    for (const [a, b, expected] of [
      [5, 4, 'below'],
      [5, 5, 20_000],
      [10, 9, 20_000],
      [10, 10, 30_000],
      [25, 24, 30_000],
      [25, 25, 40_000],
    ] as const) {
      const q = await quote(business, [beans(a, 'drum'), beans(b, 'oloyin')])
      if (expected === 'below') {
        expect(q.errors.map((e) => e.code)).toContain('below_wholesale_minimum')
      } else {
        expect(q.lines.map(perUnit)).toEqual([expected, expected])
      }
    }
  })

  it('prices 1,000 and 1,001 jars at ₦10,530 and ₦10,030 each', async () => {
    const at = async (n: number) => {
      const l = (await quote(business, [{ product_id: PRODUCT.sauce800g, quantity: n }])).lines[0]
      return l ? l.line_total_kobo / l.quantity : NaN
    }
    expect(await at(1000)).toBe(1_053_000)
    expect(await at(1001)).toBe(1_003_000)
  })

  it('applies each category minimum and discount independently', async () => {
    const q = await quote(business, [
      { product_id: PRODUCT.sauce800g, quantity: 25 },
      beans(10),
      { product_id: PRODUCT.oil, quantity: 9 },
    ])
    expect(q.errors.filter((e) => e.code === 'below_wholesale_minimum')).toEqual([
      expect.objectContaining({ product_id: PRODUCT.oil }),
    ])
    expect(q.lines.map(perUnit)).toEqual([100_000, 20_000, 30_000 * 0])
    expect(q.wholesale?.map((c) => [c.category, c.quantity, c.discount_kobo_per_unit])).toEqual([
      ['sauce_800g', 25, 100_000],
      ['beans_3kg', 10, 20_000],
      ['oil_1l', 9, 0],
    ])
    // 25 jars do not lift oil to its minimum, or beans to a higher tier.
    expect(q.discount_kobo).toBe(25 * 100_000 + 10 * 20_000)
  })

  it('Kitchen Power: a business buys 4–9 litres at retail, wholesale only from 10', async () => {
    const retail = await rpc<Quote>(db, user(business), 'quote_order', [
      { items: [{ product_id: PRODUCT.sauceLitre, quantity: 4 }] },
    ])
    expect(retail.errors.map((e) => e.code)).not.toContain('below_minimum')
    expect(retail.lines[0]?.line_total_kobo).toBe(4 * 1_565_000)
    const tooFew = await quote(business, [{ product_id: PRODUCT.sauceLitre, quantity: 9 }])
    expect(tooFew.ok).toBe(false)
    expect(tooFew.errors.map((e) => e.code)).toContain('below_wholesale_minimum')
    const three = await rpc<Quote>(db, user(business), 'quote_order', [
      { items: [{ product_id: PRODUCT.sauceLitre, quantity: 3 }] },
    ])
    expect(three.errors.map((e) => e.code)).toContain('below_minimum')
  })

  it('refuses products that are not sold wholesale', async () => {
    const q = await quote(business, [{ product_id: PRODUCT.tasteOfHome, quantity: 20 }])
    expect(q.errors.map((e) => e.code)).toContain('not_wholesale')
  })

  it('leaves retail pricing unchanged for the same business', async () => {
    const q = await rpc<Quote>(db, user(business), 'quote_order', [
      { items: [{ product_id: PRODUCT.sauce800g, quantity: 12 }] },
    ])
    expect([q.pricing_context, q.discount_kobo, q.lines[0]?.price_source]).toEqual([
      'retail',
      0,
      'retail',
    ])
  })
})

describe('wholesale orders', () => {
  const order = (extra: Record<string, unknown> = {}, who = business) =>
    createOrder(
      db,
      checkoutPayload({
        pricing_context: 'wholesale',
        items: [{ product_id: PRODUCT.sauce800g, quantity: 12 }],
        ...extra,
      }),
      who,
    )

  it('stores server prices and ignores prices sent by the browser', async () => {
    const o = await order({
      items: [
        {
          product_id: PRODUCT.sauce800g,
          quantity: 12,
          unit_price_kobo: 1,
          discount_kobo: 99_999_999,
        },
      ],
      subtotal_kobo: 1,
      total_kobo: 1,
    })
    expect(o.ok).toBe(true)
    const { rows } = await db.query<{
      pricing_context: string
      subtotal_kobo: number
      discount_kobo: number
      delivery_fee_kobo: number
      total_kobo: number
      price_source: string
      line_total_kobo: number
    }>(
      `select o.pricing_context, o.subtotal_kobo, o.discount_kobo, o.delivery_fee_kobo, o.total_kobo,
              i.price_source, i.line_total_kobo
         from public.orders o join public.order_items i on i.order_id = o.id where o.id = $1`,
      [o.order_id],
    )
    const r = rows[0]
    expect(r).toMatchObject({
      pricing_context: 'wholesale',
      subtotal_kobo: 12 * 1_253_000,
      discount_kobo: 12 * 50_000,
      price_source: 'wholesale',
      line_total_kobo: 12 * 1_203_000,
    })
    // Delivery is charged separately and is never discounted.
    expect(r?.total_kobo).toBe(12 * 1_203_000 + (r?.delivery_fee_kobo ?? 0))
  })

  it('keeps Kitchen Power online-payment only, also at wholesale prices', async () => {
    const o = await order({
      items: [{ product_id: PRODUCT.sauceLitre, quantity: 10 }],
      payment_method: 'pay_on_delivery',
    })
    expect(o.errors?.map((e) => e.code)).toContain('pod_not_available')
    const paid = await order({ items: [{ product_id: PRODUCT.sauceLitre, quantity: 10 }] })
    expect(paid.ok).toBe(true)
  })

  it('follows the ordinary delivery rules: above 8 kg outside Lagos needs a delivery quote', async () => {
    const enugu = {
      state: 'Enugu',
      area: 'Independence Layout',
      address_line1: '1 Example Road',
      waybill_terminal: 'Example Motor Park',
    }
    // 12 jars ≈ 9.6 kg: over the 8 kg waybill limit, so no fee and no order.
    const q = await rpc<Quote & { delivery_fee_kobo: number | null }>(
      db,
      user(business),
      'quote_order',
      [
        {
          pricing_context: 'wholesale',
          items: [{ product_id: PRODUCT.sauce800g, quantity: 12 }],
          delivery: enugu,
        },
      ],
    )
    expect(q.errors).toContainEqual(
      expect.objectContaining({ code: 'delivery_not_available_online', reason: 'over_max_weight' }),
    )
    expect(q.delivery_fee_kobo).toBeNull()
    const refused = await order({ delivery: enugu })
    expect(refused.ok).toBe(false)
    expect(refused.errors?.map((e) => e.code)).toContain('delivery_not_available_online')
    // Lagos doorstep delivery has no weight limit.
    expect((await order()).ok).toBe(true)
  })

  it('offers Pay on Delivery exactly when retail would', async () => {
    const items = [{ product_id: PRODUCT.sauce800g, quantity: 12 }]
    const delivery = { state: 'Lagos', area: 'Yaba', address_line1: '12 Example Street' }
    interface Pay {
      payment_options: { pay_on_delivery: boolean }
    }
    const wholesale = await rpc<Pay>(db, user(business), 'quote_order', [
      { pricing_context: 'wholesale', items, delivery },
    ])
    const retail = await rpc<Pay>(db, user(business), 'quote_order', [{ items, delivery }])
    expect(wholesale.payment_options).toEqual(retail.payment_options)
  })

  it('records the referral but earns no commission until the owner approves it', async () => {
    await createAffiliate(db, 'WSREF')
    const o = await order({ referral_code: 'WSREF' })
    const ledger = async () =>
      (
        await db.query<{ n: number; total: number }>(
          'select count(*)::int as n, coalesce(sum(amount_kobo), 0)::int as total from public.commission_ledger',
        )
      ).rows[0]
    const { rows } = await db.query<{ outcome: string }>(
      'select outcome from public.order_attributions where order_id = $1',
      [o.order_id],
    )
    expect(rows[0]?.outcome).toBe('attributed')
    expect(await ledger()).toMatchObject({ n: 0 })

    await db.query(
      `update public.app_settings set value = 'true', approval_status = 'confirmed'
        where key = 'wholesale_affiliate_commission_enabled'`,
    )
    await order({ referral_code: 'WSREF' })
    // Ordinary Level 1 rate on all 12 jars, despite the wholesale discount.
    expect(await ledger()).toMatchObject({ n: 1, total: 12 * 100_000 })
  })

  it('never pays commission on a business’s own wholesale purchase', async () => {
    const both = await createAffiliate(db, 'SELFBIZ')
    const appId = await rpc<string>(db, user(both.userId), 'apply_for_business', [APPLICATION])
    await rpc(db, user(admin), 'admin_review_business_application', [appId, 'approve', null])
    await db.query(
      `update public.app_settings set value = 'true', approval_status = 'confirmed'
        where key = 'wholesale_affiliate_commission_enabled'`,
    )
    const o = await order({ referral_code: 'SELFBIZ' }, both.userId)
    expect(o.ok).toBe(true)
    const { rows } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.commission_ledger',
    )
    expect(rows[0]?.n).toBe(0)
  })

  it('cannot be switched on from the settings screen while awaiting approval', async () => {
    await expect(
      as(db, user(admin), (tx) =>
        tx.query(
          `update public.app_settings set value = 'true' where key = 'wholesale_affiliate_commission_enabled'`,
        ),
      ),
    ).rejects.toThrow(/owner decision/)
  })

  it('marks orders as wholesale so that loyalty (Phase 4) can exclude them', async () => {
    const o = await order()
    const { rows } = await db.query<{ pricing_context: string }>(
      'select pricing_context from public.orders where id = $1',
      [o.order_id],
    )
    expect(rows[0]?.pricing_context).toBe('wholesale')
  })
})

describe('business applications', () => {
  const review = (who: string, id: string, decision: string, reason: string | null) =>
    rpc(db, user(who), 'admin_review_business_application', [id, decision, reason])

  it('lets a customer apply once, and only a super admin decide', async () => {
    const id = await rpc<string>(db, user(customer), 'apply_for_business', [APPLICATION])
    await expect(rpc(db, user(customer), 'apply_for_business', [APPLICATION])).rejects.toThrow(
      /already being reviewed/,
    )
    await expect(review(customer, id, 'approve', null)).rejects.toThrow(/Not authorised/)
    await expect(review(operator, id, 'approve', null)).rejects.toThrow(/Not authorised/)
    await expect(review(admin, id, 'reject', '')).rejects.toThrow(/reason/)
    await review(admin, id, 'reject', 'Not a business')
    const mine = await rpc<{ application: { status: string; review_note: string } }>(
      db,
      user(customer),
      'my_business',
    )
    expect(mine.application).toMatchObject({ status: 'rejected', review_note: 'Not a business' })
    // A rejected applicant may apply again; applying grants nothing by itself.
    await rpc(db, user(customer), 'apply_for_business', [APPLICATION])
    const q = await quote(customer, [{ product_id: PRODUCT.sauce800g, quantity: 12 }])
    expect(q.errors.map((e) => e.code)).toContain('wholesale_not_allowed')
  })

  it('accepts applications without a CAC number, and can ask for more information', async () => {
    const id = await rpc<string>(db, user(customer), 'apply_for_business', [APPLICATION])
    await expect(review(admin, id, 'more_info', ' ')).rejects.toThrow(/message/)
    await review(admin, id, 'more_info', 'Please share your Instagram business page')
    await expect(review(admin, id, 'approve', null)).rejects.toThrow(/waiting for review/)
    const again = await rpc<string>(db, user(customer), 'apply_for_business', [
      { ...APPLICATION, supporting_evidence: 'instagram.com/mamaput' },
    ])
    expect(again).toBe(id)
    await review(admin, id, 'approve', null)
    const mine = await rpc<{ business: { status: string } | null }>(
      db,
      user(customer),
      'my_business',
    )
    expect(mine.business?.status).toBe('active')
  })

  it('validates the application and records decisions in the audit log', async () => {
    await expect(
      rpc(db, user(customer), 'apply_for_business', [{ ...APPLICATION, phone: '123' }]),
    ).rejects.toThrow(/phone/)
    await expect(
      rpc(db, user(customer), 'apply_for_business', [{ ...APPLICATION, applicant_name: '' }]),
    ).rejects.toThrow(/full name/)
    await expect(rpc(db, anon, 'apply_for_business', [APPLICATION])).rejects.toThrow()
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.admin_audit_log
        where entity_type in ('business_applications', 'business_profiles') and actor_id = $1`,
      [admin],
    )
    expect(rows[0]?.n).toBeGreaterThanOrEqual(2)
  })

  it('suspends and reinstates only with a super admin and a reason', async () => {
    const { rows } = await db.query<{ id: string }>(
      'select id from public.business_profiles where user_id = $1',
      [business],
    )
    const id = rows[0]?.id
    const set = (who: string, status: string, reason: string) =>
      rpc(db, user(who), 'admin_set_business_status', [id, status, reason])
    await expect(set(operator, 'suspended', 'Unpaid')).rejects.toThrow(/Not authorised/)
    await expect(set(admin, 'suspended', '')).rejects.toThrow(/reason/)
    await set(admin, 'suspended', 'Unpaid invoices')
    await set(admin, 'active', 'Paid up')
    const q = await quote(business, [{ product_id: PRODUCT.sauce800g, quantity: 12 }])
    expect(q.lines.length).toBe(1)
  })

  it('keeps the customer’s affiliate membership alongside the business account', async () => {
    const both = await createAffiliate(db, 'BIZAFF')
    const appId = await rpc<string>(db, user(both.userId), 'apply_for_business', [APPLICATION])
    await review(admin, appId, 'approve', null)
    const { rows } = await db.query<{ status: string }>(
      'select status from public.affiliate_profiles where user_id = $1',
      [both.userId],
    )
    expect(rows[0]?.status).toBe('active')
    const q = await quote(both.userId, [{ product_id: PRODUCT.sauce800g, quantity: 12 }])
    expect(q.lines.length).toBe(1)
  })
})

describe('wholesale pricing administration', () => {
  const tiers = [
    { min_quantity: 12, max_quantity: 24, discount_kobo_per_unit: 60_000 },
    { min_quantity: 25, max_quantity: null, discount_kobo_per_unit: 120_000 },
  ]
  it('replaces tiers atomically, with checks, a reason and an audit entry', async () => {
    const set = (who: string, t: unknown[], reason = 'New price list') =>
      rpc(db, user(who), 'admin_set_wholesale_category', ['sauce_800g', 12, true, t, reason])
    await expect(set(operator, tiers)).rejects.toThrow(/Not authorised/)
    await expect(set(admin, tiers, '')).rejects.toThrow(/reason/)
    await expect(set(admin, [tiers[0], { ...tiers[1], min_quantity: 30 }])).rejects.toThrow(
      /must start at 25/,
    )
    await expect(set(admin, [{ ...tiers[0], discount_kobo_per_unit: 1_253_000 }])).rejects.toThrow(
      /below the retail price/,
    )
    await set(admin, tiers)
    const q = await quote(business, [{ product_id: PRODUCT.sauce800g, quantity: 30 }])
    expect(perUnit(q.lines[0])).toBe(120_000)
    const { rows } = await db.query<{ reason: string }>(
      `select reason from public.admin_audit_log where action = 'wholesale_pricing_changed'`,
    )
    expect(rows[0]?.reason).toBe('New price list')
  })
})

describe('quotations', () => {
  async function quoteRequest() {
    const number = await rpc<string>(db, user(business), 'request_business_quote', [
      'Weekly supply of 1,500 jars for our three branches.',
      [{ product_id: PRODUCT.sauce800g, quantity: 1500 }],
      'Lagos',
      null,
    ])
    const { rows } = await db.query<{ id: string }>(
      'select id from public.business_quotes where quote_number = $1',
      [number],
    )
    return { number, id: rows[0]?.id ?? '' }
  }
  const LINES = [
    { product_id: PRODUCT.sauce800g, quantity: 20, unit_price_kobo: 950_000 },
    {
      product_id: PRODUCT.beans,
      quantity: 3,
      options: { bean_type: 'oloyin' },
      unit_price_kobo: 900_000,
    },
  ]
  const answer = (id: string, who = admin, lines: unknown[] = LINES) =>
    rpc(db, user(who), 'admin_answer_business_quote', [
      id,
      lines,
      '20 jars and 3 bags',
      '2099-01-01',
    ])
  const orderQuote = (id: string) =>
    createOrder(
      db,
      checkoutPayload({
        pricing_context: 'wholesale',
        quote_id: id,
        items: [{ product_id: PRODUCT.oil, quantity: 1, unit_price_kobo: 1 }],
      }),
      business,
    )

  it('flow from request to answer to acceptance, privately', async () => {
    const { number, id } = await quoteRequest()
    expect(number).toMatch(/^Q-\d+$/)
    await expect(
      rpc(db, user(customer), 'request_business_quote', [
        'I would like a quote please',
        [],
        null,
        null,
      ]),
    ).rejects.toThrow(/approved business/)
    const other = await approvedBusiness()
    const visible = (who: string) =>
      as(
        db,
        user(who),
        async (tx) => (await tx.query('select id from public.business_quotes')).rows.length,
      )
    expect([await visible(business), await visible(other), await visible(customer)]).toEqual([
      1, 0, 0,
    ])

    await expect(rpc(db, user(business), 'decide_business_quote', [id, true])).rejects.toThrow(
      /no longer/,
    )
    await expect(answer(id, operator)).rejects.toThrow(/Not authorised/)
    await expect(
      answer(id, admin, [{ product_id: PRODUCT.beans, quantity: 3, unit_price_kobo: 900_000 }]),
    ).rejects.toThrow(/bean type/)
    await answer(id)
    const { rows } = await db.query<{ quoted_total_kobo: number }>(
      'select quoted_total_kobo from public.business_quotes where id = $1',
      [id],
    )
    expect(rows[0]?.quoted_total_kobo).toBe(20 * 950_000 + 3 * 900_000)
    // Neither a request nor an acceptance creates an order.
    await rpc(db, user(business), 'decide_business_quote', [id, true])
    const { rows: orders } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.orders where business_quote_id = $1',
      [id],
    )
    expect(orders[0]?.n).toBe(0)
  })

  it('orders an accepted quotation once, at its agreed prices, ignoring the cart sent', async () => {
    const { id } = await quoteRequest()
    await answer(id)
    expect((await orderQuote(id)).errors?.map((e) => e.code)).toContain('quote_not_orderable')
    await rpc(db, user(business), 'decide_business_quote', [id, true])
    // Newer tier prices must not change the agreed quotation.
    await rpc(db, user(admin), 'admin_set_wholesale_category', [
      'sauce_800g',
      12,
      true,
      [{ min_quantity: 12, max_quantity: null, discount_kobo_per_unit: 100 }],
      'Price change',
    ])
    const o = await orderQuote(id)
    expect(o.ok).toBe(true)
    const { rows } = await db.query<{
      product_id: string
      unit_price_kobo: number
      quantity: number
      total: number
    }>(
      `select i.product_id, i.unit_price_kobo, i.quantity, o.subtotal_kobo as total
         from public.order_items i join public.orders o on o.id = i.order_id
        where o.id = $1 order by i.unit_price_kobo desc`,
      [o.order_id],
    )
    expect(rows.map((r) => [r.product_id, r.unit_price_kobo, r.quantity])).toEqual([
      [PRODUCT.sauce800g, 950_000, 20],
      [PRODUCT.beans, 900_000, 3],
    ])
    expect(rows[0]?.total).toBe(20 * 950_000 + 3 * 900_000)
    // Exactly one order per quotation.
    expect((await orderQuote(id)).errors?.map((e) => e.code)).toContain('quote_not_orderable')
  })

  it('cannot bypass delivery rules: a heavy interstate quotation needs a delivery quote', async () => {
    const { id } = await quoteRequest()
    await answer(id)
    await rpc(db, user(business), 'decide_business_quote', [id, true])
    const o = await createOrder(
      db,
      checkoutPayload({
        pricing_context: 'wholesale',
        quote_id: id,
        delivery: {
          state: 'Enugu',
          area: 'Independence Layout',
          address_line1: '1 Example Road',
          waybill_terminal: 'Example Motor Park',
        },
      }),
      business,
    )
    expect(o.errors?.map((e) => e.code)).toContain('delivery_not_available_online')
    const { rows } = await db.query<{ status: string }>(
      'select status from public.business_quotes where id = $1',
      [id],
    )
    expect(rows[0]?.status).toBe('accepted')
  })

  it('cannot be accepted or ordered after it expires', async () => {
    const { id } = await quoteRequest()
    await answer(id)
    await rpc(db, user(business), 'decide_business_quote', [id, true])
    await db.query(`update public.business_quotes set valid_until = '2000-01-01' where id = $1`, [
      id,
    ])
    expect((await orderQuote(id)).errors?.map((e) => e.code)).toContain('quote_not_orderable')
    const { id: id2 } = await quoteRequest()
    await answer(id2)
    await db.query(`update public.business_quotes set valid_until = '2000-01-01' where id = $1`, [
      id2,
    ])
    await expect(rpc(db, user(business), 'decide_business_quote', [id2, true])).rejects.toThrow()
  })

  it('cannot be ordered by another business', async () => {
    const { id } = await quoteRequest()
    await answer(id)
    await rpc(db, user(business), 'decide_business_quote', [id, true])
    const other = await approvedBusiness()
    const o = await createOrder(
      db,
      checkoutPayload({ pricing_context: 'wholesale', quote_id: id }),
      other,
    )
    expect(o.errors?.map((e) => e.code)).toContain('quote_not_orderable')
  })
})
