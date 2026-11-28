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
} from './helpers/db'

let db: PGlite

beforeEach(async () => {
  db = await createTestDb()
})

async function orderWithPayment(reference = `AGY-REF-${crypto.randomUUID().slice(0, 8)}`) {
  const order = await createOrder(db, checkoutPayload())
  const attempt = await rpc<{ ok: boolean; amount_kobo: number }>(
    db,
    service,
    'create_payment_attempt',
    [order.order_id, reference],
  )
  return { order, attempt, reference }
}

const verify = (reference: string, status: string, amount: number, currency = 'NGN') =>
  rpc<string>(db, service, 'apply_paystack_verification', [
    reference,
    status,
    amount,
    currency,
    new Date().toISOString(),
    'card',
    'Approved',
    '12345',
  ])

async function orderState(orderId: string | undefined) {
  const { rows } = await db.query<{
    status: string
    payment_status: string
    needs_attention: string | null
  }>('select status, payment_status, needs_attention from public.orders where id = $1', [orderId])
  return rows[0]
}

describe('payment attempts', () => {
  it('charges the server-calculated order total', async () => {
    const { attempt } = await orderWithPayment()
    expect(attempt).toMatchObject({ ok: true, amount_kobo: 3006000 })
  })

  it('refuses attempts for paid, POD or unknown orders', async () => {
    const { order, reference } = await orderWithPayment()
    await verify(reference, 'success', 3006000)
    const again = await rpc<{ ok: boolean; code: string }>(db, service, 'create_payment_attempt', [
      order.order_id,
      'AGY-REF-second',
    ])
    expect(again).toEqual({ ok: false, code: 'order_not_payable' })
    expect(
      await rpc(db, service, 'create_payment_attempt', [crypto.randomUUID(), 'AGY-REF-unknown']),
    ).toEqual({ ok: false, code: 'order_not_found' })
  })

  it('is not available to browser roles', async () => {
    const { reference } = await orderWithPayment()
    await expect(
      rpc(db, anon, 'apply_paystack_verification', [
        reference,
        'success',
        3006000,
        'NGN',
        null,
        null,
        null,
        null,
      ]),
    ).rejects.toThrow(/permission denied/)
    const customer = await createUser(db)
    await expect(
      rpc(db, user(customer), 'record_payment_event', ['k', 'charge.success', reference, true, {}]),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('payment verification', () => {
  it('confirms the order on verified success', async () => {
    const { order, reference } = await orderWithPayment()
    expect(await verify(reference, 'success', 3006000)).toBe('applied_success')
    expect(await orderState(order.order_id)).toEqual({
      status: 'payment_confirmed',
      payment_status: 'paid',
      needs_attention: null,
    })
    const history = await db.query<{ to_status: string; actor_type: string }>(
      'select to_status, actor_type from public.order_status_history where order_id = $1 order by id',
      [order.order_id],
    )
    expect(history.rows.map((r) => r.to_status)).toEqual(['pending_payment', 'payment_confirmed'])
    expect(history.rows[1]?.actor_type).toBe('payment_provider')
  })

  it('is idempotent for repeated verification of the same payment', async () => {
    const { order, reference } = await orderWithPayment()
    await verify(reference, 'success', 3006000)
    expect(await verify(reference, 'success', 3006000)).toBe('already_applied')
    const history = await db.query(
      'select * from public.order_status_history where order_id = $1',
      [order.order_id],
    )
    expect(history.rows).toHaveLength(2)
    const notes = await db.query(
      `select * from public.notification_events where event_type = 'payment_confirmed'`,
    )
    expect(notes.rows).toHaveLength(1)
  })

  it('does not mark the order paid when the amount or currency differs', async () => {
    const { order, reference } = await orderWithPayment()
    expect(await verify(reference, 'success', 100)).toBe('amount_mismatch')
    expect(await verify(reference, 'success', 3006000, 'USD')).toBe('amount_mismatch')
    const state = await orderState(order.order_id)
    expect(state?.payment_status).toBe('unpaid')
    expect(state?.status).toBe('pending_payment')
    expect(state?.needs_attention).toContain('payment_amount_mismatch')
  })

  it('records failed payments without paying the order, and allows a retry', async () => {
    const { order, reference } = await orderWithPayment()
    expect(await verify(reference, 'failed', 3006000)).toBe('recorded_failed')
    expect(await orderState(order.order_id)).toMatchObject({
      status: 'pending_payment',
      payment_status: 'unpaid',
    })
    const payment = await db.query<{ status: string }>(
      'select status from public.payments where reference = $1',
      [reference],
    )
    expect(payment.rows[0]?.status).toBe('failed')

    const retry = await rpc<{ ok: boolean }>(db, service, 'create_payment_attempt', [
      order.order_id,
      'AGY-REF-retry1',
    ])
    expect(retry.ok).toBe(true)
    expect(await verify('AGY-REF-retry1', 'success', 3006000)).toBe('applied_success')
  })

  it('a failure arriving after success does not undo the payment', async () => {
    const { order, reference } = await orderWithPayment()
    await verify(reference, 'success', 3006000)
    expect(await verify(reference, 'failed', 3006000)).toBe('already_applied')
    expect((await orderState(order.order_id))?.payment_status).toBe('paid')
  })

  it('ignores unknown references', async () => {
    expect(await verify('AGY-REF-nope', 'success', 1)).toBe('unknown_reference')
  })

  it('flags a second successful payment for an already-paid order', async () => {
    const order = await createOrder(db, checkoutPayload())
    await rpc(db, service, 'create_payment_attempt', [order.order_id, 'AGY-REF-first'])
    // Second attempt opened before the first is confirmed (e.g. two tabs).
    await rpc(db, service, 'create_payment_attempt', [order.order_id, 'AGY-REF-second'])
    await verify('AGY-REF-first', 'success', 3006000)
    expect(await verify('AGY-REF-second', 'success', 3006000)).toBe('order_already_paid')
    expect((await orderState(order.order_id))?.needs_attention).toContain('duplicate_payment')
  })

  it('commits reserved stock exactly once on payment', async () => {
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    await db.query('update public.products set track_inventory = true where id = $1', [
      PRODUCT.sauce800g,
    ])
    const loc = await db.query<{ id: string }>(
      `select id from public.inventory_locations where code = 'lagos'`,
    )
    await rpc(db, user(manager), 'admin_adjust_stock', [
      PRODUCT.sauce800g,
      loc.rows[0]?.id,
      10,
      'opening_balance',
      'Count',
    ])
    const { reference } = await orderWithPayment()
    await verify(reference, 'success', 3006000)
    await verify(reference, 'success', 3006000)
    const level = await db.query<{ on_hand: number; reserved: number }>(
      'select on_hand, reserved from public.inventory_levels where product_id = $1 and location_code = $2',
      [PRODUCT.sauce800g, 'lagos'],
    )
    expect(level.rows[0]).toEqual({ on_hand: 8, reserved: 0 })
  })
})

describe('payment events (webhook log)', () => {
  it('records each event once and reports duplicates', async () => {
    const record = () =>
      rpc<string>(db, service, 'record_payment_event', [
        'charge.success:1',
        'charge.success',
        'R1',
        true,
        { a: 1 },
      ])
    expect(await record()).toBe('new')
    expect(await record()).toBe('reprocess')
    await rpc(db, service, 'mark_payment_event_processed', ['charge.success:1', 'applied_success'])
    expect(await record()).toBe('duplicate')
    const rows = await db.query('select * from public.payment_events')
    expect(rows.rows).toHaveLength(1)
  })
})
