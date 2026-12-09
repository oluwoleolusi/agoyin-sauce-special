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
let catalogue: string
const loc: Record<'holder' | 'mainland' | 'island' | 'abuja', string> = {
  holder: '',
  mainland: '',
  island: '',
  abuja: '',
}

beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
  catalogue = await createUser(db, { roles: ['catalogue_manager'] })
  const { rows } = await db.query<{ id: string; code: string }>(
    'select id, code from public.inventory_locations',
  )
  const id = (code: string) => rows.find((r) => r.code === code)?.id ?? ''
  loc.holder = id('lagos')
  loc.mainland = id('lagos_mainland')
  loc.island = id('lagos_island')
  loc.abuja = id('abuja')
})

/** Sets physical stock of a product at a place to exactly `quantity` (test setup). */
async function setStock(productId: string, place: string, quantity: number) {
  await db.query(
    `insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note)
     select $1, $2, $3 - public.location_on_hand($1, $2), 'correction', 'Test stock level'
      where public.location_on_hand($1, $2) <> $3`,
    [productId, place, quantity],
  )
}

async function onHand(productId: string, place: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>('select public.location_on_hand($1, $2) as n', [
    productId,
    place,
  ])
  return rows[0]?.n ?? NaN
}

async function available(productId: string, place: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>('select public.available_stock($1, $2) as n', [
    productId,
    place,
  ])
  return rows[0]?.n ?? NaN
}

async function pay(orderId: string | undefined, total = 3_006_000) {
  const ref = `AGY-REF-${crypto.randomUUID().slice(0, 8)}`
  await rpc(db, service, 'create_payment_attempt', [orderId, ref])
  await rpc(db, service, 'apply_paystack_verification', [
    ref,
    'success',
    total,
    'NGN',
    null,
    'card',
    'ok',
    ref,
  ])
}

const setLocation = (orderId: string | undefined, place: string, reason: string | null = null) =>
  rpc(db, user(operator), 'admin_set_order_location', [orderId, place, reason])

const move = (orderId: string | undefined, to: string) =>
  rpc(db, user(operator), 'admin_update_order_status', [orderId, to, 'Workflow step'])

async function orderMovements(orderId: string | undefined) {
  const { rows } = await db.query<{ code: string; reason: string; delta: number }>(
    `select l.code, m.reason::text as reason, m.quantity_delta as delta
       from public.inventory_movements m join public.inventory_locations l on l.id = m.location_id
      where m.order_id = $1 order by m.id`,
    [orderId],
  )
  return rows
}

const offlineSale = (overrides: Record<string, unknown> = {}) => ({
  idempotency_key: newKey(),
  location_id: loc.mainland,
  sold_at: new Date(Date.now() - 60_000).toISOString(),
  channel: 'whatsapp',
  payment_status: 'paid',
  payment_method: 'bank_transfer',
  customer: { name: 'TEST WhatsApp customer' },
  items: [{ product_id: PRODUCT.sauce800g, quantity: 1, unit_price_kobo: 1_253_000 }],
  ...overrides,
})

const recordSale = (p: Record<string, unknown>) =>
  rpc<{ id: string; reference: string; shortfall?: { outstanding: number }[] }>(
    db,
    user(operator),
    'admin_record_offline_sale',
    [p],
  )

describe('Lagos locations', () => {
  it('adds Lagos Mainland and Lagos Island and keeps the old Lagos stock as "unassigned"', async () => {
    const { rows } = await db.query<{
      code: string
      name: string
      region: string
      holds_unassigned: boolean
    }>('select code, name, region, holds_unassigned from public.inventory_locations order by code')
    expect(rows).toEqual([
      { code: 'abuja', name: 'Abuja', region: 'abuja', holds_unassigned: false },
      { code: 'lagos', name: 'Lagos (unassigned)', region: 'lagos', holds_unassigned: true },
      { code: 'lagos_island', name: 'Lagos Island', region: 'lagos', holds_unassigned: false },
      { code: 'lagos_mainland', name: 'Lagos Mainland', region: 'lagos', holds_unassigned: false },
    ])
    // Delivery zones still route Lagos orders to the region (no address-based split).
    const zones = await db.query<{ n: number }>(
      `select count(*)::int as n from public.delivery_zones z
        where z.fulfilment_location_id is not null and z.fulfilment_location_id <> $1`,
      [loc.holder],
    )
    expect(zones.rows[0]?.n).toBe(0)
  })

  it('lets a catalogue manager allocate legacy stock to the real places, without guessing', async () => {
    await setStock(PRODUCT.oil, loc.mainland, 0)
    await setStock(PRODUCT.oil, loc.holder, 10) // the old, unsplit Lagos balance
    expect(await available(PRODUCT.oil, loc.holder)).toBe(10) // whole region
    const transfer = (from: string, to: string, qty: number, actor = catalogue) =>
      rpc(db, user(actor), 'admin_transfer_stock', [PRODUCT.oil, from, to, qty, null])
    await transfer(loc.holder, loc.mainland, 7)
    await transfer(loc.holder, loc.island, 3)
    expect([
      await onHand(PRODUCT.oil, loc.holder),
      await onHand(PRODUCT.oil, loc.mainland),
      await onHand(PRODUCT.oil, loc.island),
    ]).toEqual([0, 7, 3])
    expect(await available(PRODUCT.oil, loc.holder)).toBe(10) // region total unchanged
    await expect(transfer(loc.holder, loc.mainland, 1)).rejects.toThrow(/has only 0/)
    await expect(transfer(loc.mainland, loc.holder, 1)).rejects.toThrow(/real place/)
    await expect(transfer(loc.mainland, loc.mainland, 1)).rejects.toThrow(/two different/)
    await expect(transfer(loc.mainland, loc.island, 1, operator)).rejects.toThrow(/Not authorised/)
    const audit = await db.query<{ after_data: { from_location: string; to_location: string } }>(
      `select after_data from public.admin_audit_log where action = 'stock_transfer' order by id`,
    )
    expect(audit.rows.map((r) => [r.after_data.from_location, r.after_data.to_location])).toEqual([
      ['Lagos (unassigned)', 'Lagos Mainland'],
      ['Lagos (unassigned)', 'Lagos Island'],
    ])
  })

  it('keeps Abuja as it was: its own stock, unaffected by Lagos', async () => {
    await setStock(PRODUCT.oil, loc.abuja, 4)
    expect(await available(PRODUCT.oil, loc.abuja)).toBe(4)
    expect(await available(PRODUCT.oil, loc.holder)).toBe(TEST_OPENING_STOCK)
  })
})

describe('choosing where an order is supplied from', () => {
  it('checks the whole of Lagos at checkout and holds the stock until staff choose a place', async () => {
    await setStock(PRODUCT.sauce800g, loc.mainland, 1)
    await setStock(PRODUCT.sauce800g, loc.island, 1)
    const order = await createOrder(db, checkoutPayload()) // 2 jars
    expect(order.ok).toBe(true)
    const { rows } = await db.query<{ location_id: string; quantity: number }>(
      'select location_id, quantity from public.stock_reservations where order_id = $1',
      [order.order_id],
    )
    expect(rows).toEqual([{ location_id: loc.holder, quantity: 2 }])
    expect(
      await createOrder(
        db,
        checkoutPayload({ items: [{ product_id: PRODUCT.sauce800g, quantity: 1 }] }),
      ),
    ).toMatchObject({ ok: false })
  })

  it('deducts a paid order once, at the chosen place, and corrects a wrong choice without double counting', async () => {
    await setStock(PRODUCT.sauce800g, loc.island, 5)
    const order = await createOrder(db, checkoutPayload())
    await pay(order.order_id)
    expect(await orderMovements(order.order_id)).toEqual([]) // no place chosen yet
    const flags = async () =>
      (
        await db.query<{ needs_attention: string | null }>(
          'select needs_attention from public.orders where id = $1',
          [order.order_id],
        )
      ).rows[0]?.needs_attention
    expect(await flags()).toBe('location_needed')
    await expect(move(order.order_id, 'processing')).resolves.toBe('processing')

    await setLocation(order.order_id, loc.island)
    expect(await orderMovements(order.order_id)).toEqual([
      { code: 'lagos_island', reason: 'order_commit', delta: -2 },
    ])
    expect(await flags()).toBeNull()
    await expect(setLocation(order.order_id, loc.mainland)).rejects.toThrow(/reason is required/)
    await expect(setLocation(order.order_id, loc.holder, 'x')).rejects.toThrow(
      /place the stock comes from/,
    )

    await setLocation(order.order_id, loc.mainland, 'Packed at the Mainland kitchen')
    for (const to of ['ready_for_dispatch', 'dispatched', 'delivered', 'completed']) {
      await move(order.order_id, to)
    }
    expect(await orderMovements(order.order_id)).toEqual([
      { code: 'lagos_island', reason: 'order_commit', delta: -2 },
      { code: 'lagos_island', reason: 'location_correction', delta: 2 },
      { code: 'lagos_mainland', reason: 'location_correction', delta: -2 },
    ])
    expect(await onHand(PRODUCT.sauce800g, loc.island)).toBe(5)
    expect(await onHand(PRODUCT.sauce800g, loc.mainland)).toBe(TEST_OPENING_STOCK - 2)
    const audit = await db.query<{
      before_data: { location_name: string | null }
      reason: string | null
    }>(
      `select before_data, reason from public.admin_audit_log where action = 'order_location_set' order by id`,
    )
    expect(audit.rows.map((r) => [r.before_data.location_name, r.reason])).toEqual([
      ['Lagos (unassigned)', null],
      ['Lagos Island', 'Packed at the Mainland kitchen'],
    ])
  })

  it('refuses dispatch until a place is chosen, and only order staff may choose', async () => {
    const order = await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }))
    await move(order.order_id, 'ready_for_dispatch')
    await expect(move(order.order_id, 'dispatched')).rejects.toThrow(
      /Choose where this order is supplied from/,
    )
    await expect(
      rpc(db, user(catalogue), 'admin_set_order_location', [order.order_id, loc.mainland, null]),
    ).rejects.toThrow(/Not authorised/)
    await expect(
      as(db, anon, (tx) =>
        tx.query('select public.admin_set_order_location($1, $2, null)', [
          order.order_id,
          loc.mainland,
        ]),
      ),
    ).rejects.toThrow(/permission denied/)
    await setLocation(order.order_id, loc.mainland)
    await move(order.order_id, 'dispatched')
    expect(await orderMovements(order.order_id)).toEqual([
      { code: 'lagos_mainland', reason: 'order_commit', delta: -2 },
    ])
  })
})

describe('controlled overselling and shortfalls', () => {
  it('lets a paid WhatsApp order take the last jar from an unpaid Pay on Delivery order, visibly', async () => {
    await setStock(PRODUCT.sauce800g, loc.mainland, 1)
    const pod = await createOrder(
      db,
      checkoutPayload({
        payment_method: 'pay_on_delivery',
        items: [{ product_id: PRODUCT.sauce800g, quantity: 1 }],
      }),
    )
    expect(pod.ok).toBe(true)
    await setLocation(pod.order_id, loc.mainland)

    // Without a decision, the sale is refused.
    await expect(recordSale(offlineSale())).rejects.toThrow(/Not enough stock/)
    await expect(recordSale(offlineSale({ allow_shortfall: true }))).rejects.toThrow(
      /Give a reason/,
    )
    const sale = await recordSale(
      offlineSale({
        allow_shortfall: true,
        shortfall_reason: 'Paid in full; POD customer can wait',
      }),
    )
    expect(sale.shortfall?.[0]?.outstanding).toBe(0) // the jar was physically there
    expect(await onHand(PRODUCT.sauce800g, loc.mainland)).toBe(0)

    // The POD order keeps its allocation and shows as a shortfall.
    const status = await as(db, user(operator), (tx) =>
      tx.query<{
        location_id: string
        product_id: string
        available: number
        shortfall: number
        stock_state: string
      }>('select * from public.admin_stock_status()'),
    )
    expect(
      status.rows.find((r) => r.location_id === loc.mainland && r.product_id === PRODUCT.sauce800g),
    ).toMatchObject({ available: -1, shortfall: 1, stock_state: 'short' })
    const waiting = await rpc<{ reference: string; paid: boolean }[]>(
      db,
      user(operator),
      'admin_stock_shortfalls',
    )
    expect(waiting).toEqual([
      expect.objectContaining({ reference: pod.order_number, paid: false, quantity: 1 }),
    ])

    // It cannot be dispatched until the jar is replaced, and is never double-deducted.
    await move(pod.order_id, 'ready_for_dispatch')
    await expect(move(pod.order_id, 'dispatched')).rejects.toThrow(
      /Not enough stock at Lagos Mainland: .* needs 1, 0 on hand/,
    )
    await rpc(db, user(catalogue), 'admin_adjust_stock', [
      PRODUCT.sauce800g,
      loc.mainland,
      1,
      'restock',
      null,
    ])
    await move(pod.order_id, 'dispatched')
    expect(await onHand(PRODUCT.sauce800g, loc.mainland)).toBe(0)
    expect(await orderMovements(pod.order_id)).toEqual([
      { code: 'lagos_mainland', reason: 'order_commit', delta: -1 },
    ])
    const audit = await db.query<{ after_data: { shortfall_reason: string }; reason: string }>(
      `select after_data, reason from public.admin_audit_log where action = 'offline_sale_recorded'`,
    )
    expect(audit.rows[0]?.reason).toBe('Paid in full; POD customer can wait')
  })

  it('records an offline sale beyond physical stock: takes what is there, owes the rest', async () => {
    await setStock(PRODUCT.oil, loc.mainland, 1)
    const items = [{ product_id: PRODUCT.oil, quantity: 3, unit_price_kobo: 785_000 }]
    await expect(
      recordSale(
        offlineSale({
          items,
          allow_shortfall: true,
          shortfall_reason: 'Producing more',
          fulfilment_status: 'dispatched',
        }),
      ),
    ).rejects.toThrow(/still to come/)
    const sale = await recordSale(
      offlineSale({ items, allow_shortfall: true, shortfall_reason: 'Producing more this week' }),
    )
    expect(sale.shortfall?.[0]?.outstanding).toBe(2)
    expect(await onHand(PRODUCT.oil, loc.mainland)).toBe(0) // never negative
    expect(await available(PRODUCT.oil, loc.mainland)).toBe(-2) // the shortfall

    const fulfil = (to: string) =>
      rpc(db, user(operator), 'admin_set_offline_fulfilment', [sale.id, to, null])
    await fulfil('preparing')
    await expect(fulfil('ready_for_dispatch')).rejects.toThrow(
      /Stock is still short: .*needs 2, 0 on hand/,
    )
    await rpc(db, user(catalogue), 'admin_adjust_stock', [
      PRODUCT.oil,
      loc.mainland,
      2,
      'restock',
      null,
    ])
    await fulfil('ready_for_dispatch')
    const { rows } = await db.query<{ total: number }>(
      'select sum(quantity_delta)::int as total from public.inventory_movements where offline_sale_id = $1',
      [sale.id],
    )
    expect(rows[0]?.total).toBe(-3) // exactly the quantity sold, once
    expect(await available(PRODUCT.oil, loc.mainland)).toBe(0)
  })

  it('does not let a sale silently take stock held for Lagos orders still waiting for a place', async () => {
    await setStock(PRODUCT.oil, loc.mainland, 2)
    const order = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.oil, quantity: 2 }] }),
    )
    expect(order.ok).toBe(true)
    await expect(
      recordSale(
        offlineSale({ items: [{ product_id: PRODUCT.oil, quantity: 1, unit_price_kobo: 1 }] }),
      ),
    ).rejects.toThrow(/only 0 available/)
  })

  it('voiding a short sale returns what was taken and releases what was owed', async () => {
    await setStock(PRODUCT.oil, loc.mainland, 1)
    const sale = await recordSale(
      offlineSale({
        items: [{ product_id: PRODUCT.oil, quantity: 3, unit_price_kobo: 785_000 }],
        allow_shortfall: true,
        shortfall_reason: 'Producing more',
      }),
    )
    await rpc(db, user(operator), 'admin_void_offline_sale', [sale.id, 'Customer cancelled'])
    expect(await onHand(PRODUCT.oil, loc.mainland)).toBe(1)
    expect(await available(PRODUCT.oil, loc.mainland)).toBe(1)
  })

  it('never takes physical stock below zero with a manual adjustment', async () => {
    await setStock(PRODUCT.oil, loc.mainland, 1)
    await expect(
      rpc(db, user(catalogue), 'admin_adjust_stock', [
        PRODUCT.oil,
        loc.mainland,
        -2,
        'damage',
        null,
      ]),
    ).rejects.toThrow(/negative \(on hand: 1\)/)
  })
})

describe('correcting where an offline sale came from', () => {
  it('moves the stock taken to the right place, with a reason', async () => {
    await setStock(PRODUCT.oil, loc.island, 5)
    const sale = await recordSale(
      offlineSale({ items: [{ product_id: PRODUCT.oil, quantity: 2, unit_price_kobo: 785_000 }] }),
    )
    const correct = (place: string, reason: string) =>
      rpc(db, user(operator), 'admin_set_offline_location', [sale.id, place, reason])
    await expect(correct(loc.island, '')).rejects.toThrow(/reason is required/)
    await expect(correct(loc.holder, 'Wrong place')).rejects.toThrow(/place the stock comes from/)
    await correct(loc.island, 'Sent from the Island store')
    expect(await onHand(PRODUCT.oil, loc.mainland)).toBe(TEST_OPENING_STOCK)
    expect(await onHand(PRODUCT.oil, loc.island)).toBe(3)
    const { rows } = await db.query<{ location_id: string }>(
      'select location_id from public.offline_sales where id = $1',
      [sale.id],
    )
    expect(rows[0]?.location_id).toBe(loc.island)
  })
})
