// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
  TEST_OPENING_STOCK,
  checkoutPayload,
  createAffiliate,
  createOrder,
  createTestDb,
  createUser,
  newKey,
  rpc,
  service,
  supplyFrom,
  user,
} from './helpers/db'

let db: PGlite
let operator: string
let mainland: string
let island: string

beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
  const { rows } = await db.query<{ id: string; code: string }>(
    'select id, code from public.inventory_locations',
  )
  mainland = rows.find((r) => r.code === 'lagos_mainland')?.id ?? ''
  island = rows.find((r) => r.code === 'lagos_island')?.id ?? ''
})

const move = (
  orderId: string,
  to: string,
  reason: string | null = null,
  goodsReturned: boolean | null = null,
  returnLocation: string | null = null,
) =>
  rpc(db, user(operator), 'admin_update_order_status', [
    orderId,
    to,
    reason,
    goodsReturned,
    returnLocation,
  ])

async function onHand(place: string, product: string = PRODUCT.sauce800g): Promise<number> {
  const { rows } = await db.query<{ n: number }>('select public.location_on_hand($1, $2) as n', [
    product,
    place,
  ])
  return rows[0]?.n ?? NaN
}

async function order(id: string) {
  const { rows } = await db.query<{
    status: string
    payment_status: string
    needs_attention: string | null
  }>('select status, payment_status, needs_attention from public.orders where id = $1', [id])
  return rows[0]
}

/** A Pay on Delivery order for 2 jars (starts in Processing), supplied from Lagos Mainland. */
async function podOrder(): Promise<string> {
  const o = await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }))
  if (!o.order_id) throw new Error(JSON.stringify(o.errors))
  await supplyFrom(db, o.order_id)
  return o.order_id
}

/** An online order for 2 jars paid through Paystack (stock taken at payment). */
async function paidOrder(): Promise<string> {
  const o = await createOrder(db, checkoutPayload())
  if (!o.order_id) throw new Error(JSON.stringify(o.errors))
  await supplyFrom(db, o.order_id)
  const reference = `AGY-REF-${crypto.randomUUID().slice(0, 8)}`
  await rpc(db, service, 'create_payment_attempt', [o.order_id, reference])
  await rpc(db, service, 'apply_paystack_verification', [
    reference,
    'success',
    o.total_kobo,
    'NGN',
    new Date().toISOString(),
    'card',
    'Approved',
    '1',
  ])
  return o.order_id
}

async function emails(orderId: string): Promise<string[]> {
  const { rows } = await db.query<{ event_type: string }>(
    `select event_type from public.notification_events
      where order_id = $1 and event_type not like 'business_%' order by id`,
    [orderId],
  )
  return rows.map((r) => r.event_type)
}

describe('any status, with reasons where they matter', () => {
  it('moves forward and skips steps without a reason', async () => {
    const id = await podOrder()
    await move(id, 'delivered')
    expect((await order(id))?.status).toBe('delivered')
    // Skipping dispatch still takes the stock off the shelf.
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 2)
  })

  it('needs a reason to move back, cancel, refund or reopen', async () => {
    const id = await podOrder()
    await move(id, 'ready_for_dispatch')
    await expect(move(id, 'processing')).rejects.toThrow(/reason is required/)
    await expect(move(id, 'cancelled', 'no')).rejects.toThrow(/reason is required/)
    await move(id, 'cancelled', 'Customer cancelled by phone')
    await expect(move(id, 'processing')).rejects.toThrow(/reason is required/)
    await move(id, 'processing', 'Customer changed their mind again')
    expect((await order(id))?.status).toBe('processing')
  })

  it('refuses the same status, completing unpaid orders and cancelling paid ones', async () => {
    const id = await podOrder()
    await expect(move(id, 'processing')).rejects.toThrow(/already processing/)
    await expect(move(id, 'completed')).rejects.toThrow(/until payment/)
    const paid = await paidOrder()
    await expect(move(paid, 'cancelled', 'Changed mind')).rejects.toThrow(/record a refund/)
  })

  it('keeps unpaid online orders out of the fulfilment steps', async () => {
    const o = await createOrder(db, checkoutPayload())
    if (!o.order_id) throw new Error('setup')
    await expect(move(o.order_id, 'processing')).rejects.toThrow(/not paid/)
  })

  it('records the change, the person and the reason', async () => {
    const id = await podOrder()
    await move(id, 'dispatched')
    await move(id, 'processing', 'Rider brought it back', true)
    const { rows } = await db.query<{ from_status: string; to_status: string; reason: string }>(
      `select from_status, to_status, reason from public.order_status_history
        where order_id = $1 and actor_type = 'staff' order by id`,
      [id],
    )
    expect(rows).toEqual([
      { from_status: 'processing', to_status: 'dispatched', reason: null },
      { from_status: 'dispatched', to_status: 'processing', reason: 'Rider brought it back' },
    ])
  })
})

describe('stock follows the order without double counting', () => {
  it('asks whether dispatched goods came back, and restores them only when they did', async () => {
    const id = await podOrder()
    await move(id, 'dispatched')
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 2)

    await expect(move(id, 'processing', 'Wrong address')).rejects.toThrow(/came back/)
    await move(id, 'processing', 'Wrong address', false)
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 2)

    // Re-dispatching goods that never came back takes nothing more.
    await move(id, 'dispatched')
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 2)
  })

  it('returns goods to the chosen place and deducts again on re-dispatch', async () => {
    const id = await podOrder()
    await move(id, 'dispatched')
    await move(id, 'ready_for_dispatch', 'Rider returned it', true, island)
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 2)
    expect(await onHand(island)).toBe(2)
    await move(id, 'delivered')
    await move(id, 'delivered').catch(() => undefined)
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 4)
  })

  it('puts undispatched stock of a paid order back when it is refunded, and takes it again when reopened', async () => {
    const id = await paidOrder()
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 2)
    await move(id, 'refunded', 'Customer asked for a refund')
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK)
    expect((await order(id))?.payment_status).toBe('refunded')

    // The Paystack payment is verified, so leaving Refunded restores Paid.
    await move(id, 'processing', 'Refund was never sent')
    expect(await order(id)).toMatchObject({ status: 'processing', payment_status: 'paid' })
    expect(await onHand(mainland)).toBe(TEST_OPENING_STOCK - 2)
  })

  it('holds stock again when a cancelled Pay on Delivery order is reopened', async () => {
    const id = await podOrder()
    await move(id, 'cancelled', 'Customer unreachable')
    const status = async () =>
      (
        await db.query<{ status: string }>(
          'select status from public.stock_reservations where order_id = $1',
          [id],
        )
      ).rows.map((r) => r.status)
    expect(await status()).toEqual(['released'])
    await move(id, 'processing', 'Customer called back')
    expect(await status()).toEqual(['active'])
  })
})

describe('payment when leaving Refunded', () => {
  it('becomes unpaid and is flagged when Paystack reported the refund processed', async () => {
    const id = await paidOrder()
    await move(id, 'refunded', 'Refunded in Paystack')
    const { rows } = await db.query<{ reference: string }>(
      'select reference from public.payments where order_id = $1',
      [id],
    )
    await db.query(
      `insert into public.payment_events (idempotency_key, event_type, reference, signature_valid, payload)
       values ('refund-1', 'refund.processed', null, true, $1)`,
      [{ data: { transaction_reference: rows[0]?.reference } }],
    )
    await move(id, 'pending_payment', 'Customer wants to pay again')
    expect(await order(id)).toMatchObject({
      status: 'pending_payment',
      payment_status: 'unpaid',
      needs_attention: expect.stringContaining('refund_processed_check_payment') as string,
    })
    const { rows: payments } = await db.query('select * from public.payments where order_id = $1', [
      id,
    ])
    expect(payments).toHaveLength(1)
  })
})

describe('customer emails', () => {
  it('sends the Processing email once, and nothing when a status is re-entered', async () => {
    const id = await paidOrder()
    await move(id, 'processing')
    await move(id, 'payment_confirmed', 'Clicked too early')
    await move(id, 'processing')
    await move(id, 'dispatched')
    await move(id, 'processing', 'Rider came back', true)
    await move(id, 'dispatched')
    expect(await emails(id)).toEqual([
      'order_placed',
      'payment_confirmed',
      'order_processing',
      'order_dispatched',
    ])
  })
})

describe('commission', () => {
  it('flags a reopened order whose commission was reversed, without new commission rows', async () => {
    const id = await podOrder()
    const { affiliateId } = await createAffiliate(db, 'REOPEN1')
    const { rows } = await db.query<{ id: string }>(
      'select id from public.order_items where order_id = $1',
      [id],
    )
    await db.query(
      `insert into public.commission_ledger (affiliate_id, order_id, order_item_id, bucket, amount_kobo, idempotency_key, note)
       values ($1, $2, $3, 'reversed', 5000, 'test-reversed', 'test')`,
      [affiliateId, id, rows[0]?.id],
    )
    await move(id, 'cancelled', 'Customer cancelled')
    await move(id, 'processing', 'Customer reordered by phone')
    expect((await order(id))?.needs_attention).toContain('commission_review')
    const { rows: ledger } = await db.query(
      'select * from public.commission_ledger where order_id = $1',
      [id],
    )
    expect(ledger).toHaveLength(1)
  })
})

describe('offline orders', () => {
  const record = (p: Record<string, unknown>) =>
    rpc<{ id: string }>(db, user(operator), 'admin_record_offline_sale', [p])
  const setStatus = (id: string, to: string, note: string | null = null) =>
    rpc(db, user(operator), 'admin_set_offline_fulfilment', [id, to, note])
  const sale = (overrides: Record<string, unknown> = {}) => ({
    idempotency_key: newKey(),
    location_id: mainland,
    sold_at: new Date(Date.now() - 60_000).toISOString(),
    channel: 'whatsapp',
    payment_status: 'paid',
    payment_method: 'cash',
    customer: { name: 'TEST Customer', email: 'buyer@example.test' },
    items: [{ product_id: PRODUCT.sauce800g, quantity: 1, unit_price_kobo: 1_000_000 }],
    ...overrides,
  })
  const offlineEmails = async () =>
    (
      await db.query<{ event_type: string; recipient: string }>(
        `select event_type, recipient from public.notification_events
          where event_type like 'offline_order_%' order by id`,
      )
    ).rows

  it('moves to any status, needs a reason to go back, and keeps a history', async () => {
    const { id } = await record(sale())
    await setStatus(id, 'delivered')
    await expect(setStatus(id, 'preparing')).rejects.toThrow(/reason is required/)
    await setStatus(id, 'preparing', 'Customer returned it for re-packing')
    const { rows } = await db.query<{
      from_offline_status: string | null
      to_offline_status: string
    }>(
      `select from_offline_status, to_offline_status from public.order_status_history
        where offline_sale_id = $1 order by id`,
      [id],
    )
    expect(rows).toEqual([
      { from_offline_status: null, to_offline_status: 'recorded' },
      { from_offline_status: 'recorded', to_offline_status: 'delivered' },
      { from_offline_status: 'delivered', to_offline_status: 'preparing' },
    ])
  })

  it('emails the customer once per status, only with an email address', async () => {
    const { id } = await record(sale())
    await setStatus(id, 'preparing')
    await setStatus(id, 'recorded', 'Mistake')
    await setStatus(id, 'preparing')
    await setStatus(id, 'dispatched')
    expect(await offlineEmails()).toEqual([
      { event_type: 'offline_order_preparing', recipient: 'buyer@example.test' },
      { event_type: 'offline_order_dispatched', recipient: 'buyer@example.test' },
    ])
    const { id: noEmail } = await record(sale({ customer: { name: 'No Email' } }))
    await setStatus(noEmail, 'preparing')
    expect(await offlineEmails()).toHaveLength(2)
  })

  it('sends nothing for a sale entered already completed', async () => {
    await record(sale({ fulfilment_status: 'completed' }))
    expect(await offlineEmails()).toEqual([])
  })
})

describe('one Orders list for both kinds', () => {
  it('lists online and offline orders with shared statuses, filters and counts', async () => {
    const online = await podOrder()
    const sale = await rpc<{ id: string }>(db, user(operator), 'admin_record_offline_sale', [
      {
        idempotency_key: newKey(),
        location_id: mainland,
        sold_at: new Date().toISOString(),
        channel: 'whatsapp',
        payment_status: 'unpaid',
        customer: { name: 'Offline Buyer', phone: '08030001111' },
        items: [
          {
            product_id: PRODUCT.beans,
            quantity: 1,
            unit_price_kobo: 500_000,
            options: { bean_type: 'drum' },
          },
        ],
      },
    ])
    await rpc(db, user(operator), 'admin_set_offline_fulfilment', [sale.id, 'preparing', null])
    const list = (
      status: string | null,
      kind: string | null = null,
      search: string | null = null,
    ) =>
      rpc<{ id: string; kind: string; shared_status: string; needs_procurement: boolean }[]>(
        db,
        user(operator),
        'admin_all_orders',
        [search, status, kind, false, 100],
      )
    const processing = await list('processing')
    expect(processing.map((r) => [r.kind, r.id]).sort()).toEqual(
      [
        ['offline', sale.id],
        ['online', online],
      ].sort(),
    )
    expect(processing.find((r) => r.kind === 'offline')?.needs_procurement).toBe(true)
    expect((await list(null, 'offline')).map((r) => r.id)).toEqual([sale.id])
    expect((await list(null, null, 'Offline Buyer')).map((r) => r.id)).toEqual([sale.id])
    const counts = await rpc<{ by_status: Record<string, number> }>(
      db,
      user(operator),
      'admin_order_counts',
    )
    expect(counts.by_status.processing).toBe(2)
    await expect(rpc(db, user(await createUser(db)), 'admin_all_orders', [])).rejects.toThrow(
      /Not authorised/,
    )
  })
})
