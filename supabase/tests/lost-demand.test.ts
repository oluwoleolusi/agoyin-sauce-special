// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
  TEST_OPENING_STOCK,
  anon,
  as,
  checkoutPayload,
  createOrder,
  createTestDb,
  createUser,
  newKey,
  rpc,
  service,
  user,
} from './helpers/db'

let db: PGlite
let operator: string

beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
})

const count = async (sql: string, args: unknown[] = []) =>
  (await db.query<{ n: number }>(`select (${sql})::int as n`, args)).rows[0]?.n

const tooMany = [{ product_id: PRODUCT.sauce800g, quantity: TEST_OPENING_STOCK + 1 }]

interface Attempt {
  id: string
  submitted: boolean
  occurrences: number
  items: { product_id: string; name: string; quantity: number }[]
  short_products: { product_id: string; available: number }[]
  customer: { kind: string; name: string | null; email: string | null; phone: string | null }
  reviewed_at: string | null
}
const attempts = () => rpc<Attempt[]>(db, user(operator), 'admin_unfulfilled_attempts', [100])

describe('unfulfilled purchase attempts', () => {
  it('records a checkout refused for stock, without an order, a reservation or a payment', async () => {
    const before = {
      orders: await count('select count(*) from public.orders'),
      moves: await count('select count(*) from public.inventory_movements'),
    }
    const result = await createOrder(db, checkoutPayload({ items: tooMany }))
    expect(result.ok).toBe(false)
    expect(result.errors?.[0]?.code).toBe('insufficient_stock')
    expect(await count('select count(*) from public.orders')).toBe(before.orders)
    expect(await count('select count(*) from public.inventory_movements')).toBe(before.moves)
    expect(await count('select count(*) from public.stock_reservations')).toBe(0)
    expect(await count('select count(*) from public.payments')).toBe(0)
    expect(await count('select count(*) from public.notification_events')).toBe(0)

    const [a] = await attempts()
    expect(a).toMatchObject({
      submitted: true,
      occurrences: 1,
      items: [{ product_id: PRODUCT.sauce800g, quantity: TEST_OPENING_STOCK + 1 }],
      short_products: [{ product_id: PRODUCT.sauce800g, available: TEST_OPENING_STOCK }],
      customer: {
        kind: 'guest_contact',
        name: 'Ada Customer',
        email: 'ada@example.test',
        phone: '+2348031234567',
      },
    })
  })

  it('groups live re-quotes and quick retries; a later retry counts once more', async () => {
    const visitor = newKey()
    const quote = (actor = anon) =>
      rpc(db, actor, 'quote_order', [
        {
          items: tooMany,
          delivery: { state: 'Lagos', area: 'Yaba' },
          payment_method: 'paystack',
          visitor_id: visitor,
        },
      ])
    for (let i = 0; i < 5; i += 1) await quote()
    await createOrder(db, checkoutPayload({ items: tooMany, visitor_id: visitor, contact: {} }))
    expect(await count('select count(*) from public.unfulfilled_purchase_attempts')).toBe(1)
    expect((await attempts())[0]).toMatchObject({
      occurrences: 1,
      submitted: true,
      customer: { kind: 'anonymous' },
    })
    await db.query(
      `update public.unfulfilled_purchase_attempts set last_seen_at = now() - interval '11 minutes', reviewed_at = now()`,
    )
    await quote()
    expect((await attempts())[0]).toMatchObject({ occurrences: 2, reviewed_at: null })

    const customer = await createUser(db, { email: 'signed.in@example.test' })
    await quote(user(customer))
    const registered = (await attempts()).find((x) => x.customer.kind === 'registered')
    expect(registered?.customer.email).toBe('signed.in@example.test')
  })

  it('ignores refusals that are not about stock, and quotes that succeed', async () => {
    await rpc(db, anon, 'quote_order', [
      {
        items: [{ product_id: PRODUCT.sauce800g, quantity: 1 }],
        delivery: { state: 'Lagos', area: 'Yaba' },
      },
    ])
    await createOrder(db, checkoutPayload({ contact: { name: '', email: 'bad', phone: '1' } }))
    expect(await count('select count(*) from public.unfulfilled_purchase_attempts')).toBe(0)
  })

  it('still refuses the purchase if recording fails', async () => {
    await db.exec('alter table public.unfulfilled_purchase_attempts rename to upa_hidden')
    const result = await createOrder(db, checkoutPayload({ items: tooMany }))
    expect(result.ok).toBe(false)
    expect(await count('select count(*) from public.orders')).toBe(0)
    await db.exec('alter table public.upa_hidden rename to unfulfilled_purchase_attempts')
  })

  it('is visible to order staff only; reviewing clears the alert', async () => {
    await createOrder(db, checkoutPayload({ items: tooMany }))
    const catalogue = await createUser(db, { roles: ['catalogue_manager'] })
    await expect(rpc(db, user(catalogue), 'admin_unfulfilled_attempts', [10])).rejects.toThrow(
      /Not authorised/,
    )
    await expect(rpc(db, anon, 'admin_unfulfilled_attempts', [10])).rejects.toThrow(
      /permission denied/,
    )
    const hidden = await as(db, anon, (tx) =>
      tx.query('select * from public.unfulfilled_purchase_attempts'),
    )
    expect(hidden.rows).toEqual([])
    await expect(
      as(db, anon, (tx) =>
        tx.query(
          `insert into public.unfulfilled_purchase_attempts (group_key, items, short_products, product_ids, reason) values ('x', '[]', '[]', '{}', 'x')`,
        ),
      ),
    ).rejects.toThrow(/row-level security/)
    const [a] = await attempts()
    expect(await rpc(db, user(operator), 'admin_review_unfulfilled_attempts', [[a?.id]])).toBe(1)
    const summary = await rpc<{ attempts: { attempts: number; unreviewed: number } }>(
      db,
      user(operator),
      'admin_lost_demand_summary',
      [30],
    )
    expect(summary.attempts).toMatchObject({ attempts: 1, unreviewed: 0 })
  })
})

interface CartRow {
  id: string
  status: string
  customer: { kind: string; name: string | null; email: string | null; phone: string | null }
  items: { product_id: string; quantity: number; options: { value: string }[] }[]
  value_kobo: number
  stage: string
  order_number: string | null
}

describe('abandoned carts', () => {
  const track = (cartId: string, p: Record<string, unknown>, actor = anon) =>
    rpc<string>(db, actor, 'track_cart', [cartId, p])
  const classify = () => rpc<number>(db, service, 'classify_abandoned_carts')
  const idle = (cartId: string, minutes: number) =>
    db.query(
      `update public.carts set last_activity_at = now() - make_interval(mins => $2) where id = $1`,
      [cartId, minutes],
    )
  const carts = (status: string | null = null) =>
    rpc<CartRow[]>(db, user(operator), 'admin_abandoned_carts', [status, 100])
  const price = async (id: string) =>
    (
      await db.query<{ p: number }>(
        'select unit_price_kobo::int as p from public.products where id = $1',
        [id],
      )
    ).rows[0]?.p ?? 0
  const items = [
    { product_id: PRODUCT.sauce800g, quantity: 2 },
    { product_id: PRODUCT.beans, quantity: 1, options: { bean_type: 'drum' } },
  ]

  it('ignores empty carts and is not abandoned until idle past the threshold', async () => {
    const empty = newKey()
    expect(await track(empty, { items: [] })).toBe('ok')
    expect(await count('select count(*) from public.carts')).toBe(0)

    const cart = newKey()
    await track(cart, { items, visitor_id: newKey() })
    expect(await classify()).toBe(0)
    await idle(cart, 59)
    expect(await classify()).toBe(0)
    await track(cart, { items }) // activity resets the timer
    await idle(cart, 30)
    expect(await classify()).toBe(0)
    await idle(cart, 61)
    expect(await classify()).toBe(1)
    expect(await classify()).toBe(0) // counted once
    const [row] = await carts()
    expect(row).toMatchObject({
      status: 'abandoned',
      customer: { kind: 'anonymous', name: null, email: null, phone: null },
      value_kobo: 2 * (await price(PRODUCT.sauce800g)) + (await price(PRODUCT.beans)),
      stage: 'cart',
    })
    expect(
      row?.items.map((i) => [i.product_id, i.quantity, i.options.map((o) => o.value)]),
    ).toEqual([
      [PRODUCT.sauce800g, 2, []],
      [PRODUCT.beans, 1, ['drum']],
    ])
    // Coming back keeps one record, marked as returned.
    await track(cart, { items })
    expect(await classify()).toBe(0)
    expect((await carts())[0]?.status).toBe('returned')
  })

  it('uses the configured threshold', async () => {
    await db.query(
      `update public.app_settings set value = '15' where key = 'abandoned_cart_minutes'`,
    )
    const cart = newKey()
    await track(cart, { items })
    await idle(cart, 16)
    expect(await classify()).toBe(1)
  })

  it('links signed-in customers and guest contact details, and keeps carts private', async () => {
    const customer = await createUser(db, { email: 'kemi@example.test' })
    const mine = newKey()
    await track(mine, { items }, user(customer))
    const other = await createUser(db)
    expect(await track(mine, { items: [] }, user(other))).toBe('rotate')
    expect(await track(mine, { items: [] })).toBe('rotate')

    const guest = newKey()
    await track(guest, { items, stage: 'checkout' })
    await track(guest, {
      items,
      stage: 'contact',
      contact: { name: 'Guest Buyer', email: ' Guest@Example.test ', phone: '0803 000 1111' },
      marketing_opt_in: false,
    })
    await idle(mine, 90)
    await idle(guest, 90)
    await classify()
    const rows = await carts()
    expect(rows.find((r) => r.id === mine)?.customer).toMatchObject({
      kind: 'registered',
      email: 'kemi@example.test',
    })
    expect(rows.find((r) => r.id === guest)).toMatchObject({
      stage: 'contact',
      customer: {
        kind: 'guest_contact',
        name: 'Guest Buyer',
        email: 'guest@example.test',
        phone: '+2348030001111',
      },
    })
    expect(rows.find((r) => r.id === mine)?.items).toHaveLength(2) // the other user changed nothing

    for (const actor of [anon, user(customer)]) {
      const seen = await as(db, actor, (tx) => tx.query('select * from public.carts'))
      expect(seen.rows).toEqual([])
    }
    await expect(
      as(db, anon, (tx) => tx.query(`update public.carts set email = 'x@example.test'`)),
    ).resolves.toMatchObject({ affectedRows: 0 })
    await expect(rpc(db, user(customer), 'admin_abandoned_carts', [null, 10])).rejects.toThrow(
      /Not authorised/,
    )
    await expect(rpc(db, anon, 'admin_abandoned_cart', [guest])).rejects.toThrow(
      /permission denied/,
    )
  })

  it('stops counting a cart once it becomes an order', async () => {
    const before = newKey()
    await track(before, { items: [{ product_id: PRODUCT.sauce800g, quantity: 2 }] })
    await idle(before, 120)
    await classify()
    const payload = checkoutPayload({ cart_id: before })
    const order = await createOrder(db, payload)
    expect(order.ok).toBe(true)
    expect(await track(before, { items })).toBe('rotate')

    const later = newKey()
    await track(later, { items })
    const second = checkoutPayload()
    const order2 = await createOrder(db, second)
    expect(
      await rpc(db, anon, 'link_cart_order', [later, order2.order_number, 'not-the-token']),
    ).toBe(false)
    expect(
      await rpc(db, anon, 'link_cart_order', [later, order2.order_number, second.idempotency_key]),
    ).toBe(true)
    await idle(later, 120)
    expect(await classify()).toBe(0) // converted carts are never classified

    expect(await carts('open')).toEqual([])
    const [converted] = await carts('converted')
    expect(converted).toMatchObject({ status: 'converted', order_number: order.order_number })
    const summary = await rpc<{
      carts: { abandoned: number; converted: number; total: number; value_kobo: number }
      attempts: { attempts: number }
    }>(db, user(operator), 'admin_lost_demand_summary', [30])
    expect(summary.carts).toMatchObject({ abandoned: 0, converted: 1, total: 1, value_kobo: 0 })
    expect(summary.attempts.attempts).toBe(0) // reported separately
  })

  it('emails only the business (once) and keeps the two kinds of lost demand apart', async () => {
    const cart = newKey()
    await track(cart, {
      items: tooMany,
      contact: { email: 'someone@example.test' },
      stage: 'contact',
    })
    await createOrder(db, checkoutPayload({ items: tooMany }))
    await idle(cart, 120)
    await classify()
    const summary = await rpc<{
      carts: { abandoned: number; guest_contact: number; top_products: { product_id: string }[] }
      attempts: { attempts: number; top_products: { product_id: string; quantity: number }[] }
    }>(db, user(operator), 'admin_lost_demand_summary', [30])
    expect(summary.carts).toMatchObject({ abandoned: 1, guest_contact: 1 })
    expect(summary.carts.top_products[0]?.product_id).toBe(PRODUCT.sauce800g)
    expect(summary.attempts.attempts).toBe(1)
    expect(summary.attempts.top_products[0]).toMatchObject({
      product_id: PRODUCT.sauce800g,
      quantity: TEST_OPENING_STOCK + 1,
    })
    // Nothing to the shopper; one business alert because they left an email address.
    expect(await count('select count(*) from public.notification_events')).toBe(1)
    expect(
      await count(
        "select count(*) from public.notification_events where event_type = 'business_abandoned_cart'",
      ),
    ).toBe(1)
  })
})

describe('email delivery pause', () => {
  let owner: string
  beforeEach(async () => {
    owner = await createUser(db, { roles: ['super_admin'] })
    // Two queued emails (order emails are queued by checkout).
    await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }))
  })
  const claim = () => rpc<unknown[]>(db, service, 'claim_notification_batch', [20])
  const queued = () =>
    count(`select count(*) from public.notification_events where status = 'queued'`)

  it('claims nothing while paused, and by default skips the backlog on resume', async () => {
    const waiting = await queued()
    expect(waiting).toBeGreaterThan(0)
    await expect(rpc(db, user(owner), 'pause_email_delivery', [''])).rejects.toThrow(/reason/)
    await rpc(db, user(owner), 'pause_email_delivery', ['Email suspended before launch'])
    expect(await claim()).toEqual([])
    expect(await queued()).toBe(waiting) // nothing deleted
    expect(await rpc(db, user(owner), 'email_delivery_status')).toMatchObject({ paused: true })

    const resumed = await rpc<{ skipped: number }>(db, user(owner), 'resume_email_delivery', [
      'Domain verified',
      false,
    ])
    expect(resumed.skipped).toBe(waiting)
    expect(await claim()).toEqual([])
    expect(
      await count(
        `select count(*) from public.notification_events where last_error = 'suppressed_email_paused'`,
      ),
    ).toBe(waiting)
    const actions = await db.query<{ action: string }>(
      `select action from public.admin_audit_log where action like 'email_delivery_%' order by id`,
    )
    expect(actions.rows.map((r) => r.action)).toEqual([
      'email_delivery_paused',
      'email_delivery_resumed',
    ])
  })

  it('can send the backlog only when explicitly asked', async () => {
    const waiting = await queued()
    await rpc(db, user(owner), 'pause_email_delivery', ['Pause'])
    await rpc(db, user(owner), 'resume_email_delivery', ['Send them', true])
    expect((await claim()).length).toBe(waiting)
  })

  it('is for super admins only', async () => {
    await expect(rpc(db, user(operator), 'pause_email_delivery', ['Nope'])).rejects.toThrow(
      /Only a super admin/,
    )
    await expect(rpc(db, anon, 'resume_email_delivery', ['Nope', true])).rejects.toThrow(
      /permission denied/,
    )
    await expect(rpc(db, service, 'pause_email_delivery', ['Nope'])).rejects.toThrow(
      /permission denied/,
    )
  })
})
