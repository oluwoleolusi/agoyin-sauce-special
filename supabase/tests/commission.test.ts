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
  service,
  user,
  supplyFrom,
} from './helpers/db'

let db: PGlite
let operator: string
let finance: string
let admin: string
let affiliate: { userId: string; affiliateId: string }

beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
  finance = await createUser(db, { roles: ['finance_operator'] })
  admin = await createUser(db, { roles: ['super_admin'] })
  affiliate = await createAffiliate(db, 'EARNER')
})

type Balances = Record<
  'pending' | 'locked' | 'available' | 'withdrawn' | 'reversed' | 'held_kobo' | 'withdrawable_kobo',
  number
>

async function balances(affiliateId = affiliate.affiliateId): Promise<Balances> {
  const { rows } = await db.query<{ b: Balances }>('select public.commission_balances($1) as b', [
    affiliateId,
  ])
  const b = rows[0]?.b
  if (!b) throw new Error('no balances')
  return b
}

// Refunds after delivery answer "did the goods come back?" with no (stock unchanged).
const move = (orderId: string, to: string, reason = 'Routine update') =>
  rpc(db, user(operator), 'admin_update_order_status', [
    orderId,
    to,
    reason,
    to === 'refunded' ? false : null,
    null,
  ])

async function referredOrder(overrides: Record<string, unknown> = {}, customerId?: string) {
  const order = await createOrder(
    db,
    checkoutPayload({ referral_code: 'EARNER', ...overrides }),
    customerId ?? null,
  )
  if (!order.ok || !order.order_id) throw new Error(JSON.stringify(order.errors))
  return { id: order.order_id, total: order.total_kobo ?? 0 }
}

async function pay(order: { id: string; total: number }, existingReference?: string) {
  const reference = existingReference ?? `AGY-REF-${crypto.randomUUID().slice(0, 8)}`
  if (!existingReference) await rpc(db, service, 'create_payment_attempt', [order.id, reference])
  return rpc(db, service, 'apply_paystack_verification', [
    reference,
    'success',
    order.total,
    'NGN',
    null,
    'card',
    'ok',
    reference,
  ])
}

async function ledgerCount() {
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.commission_ledger',
  )
  return rows[0]?.n ?? 0
}

// 2 × 800g at Level 1 = 2 × ₦1,000 = ₦2,000 = 200,000 kobo.
const SAUCE_PAIR = 200_000

describe('commission lifecycle (online payment)', () => {
  it('is pending on order, locked on payment and available only on completion', async () => {
    const order = await referredOrder()
    expect(await balances()).toMatchObject({ pending: SAUCE_PAIR, locked: 0, available: 0 })

    await pay(order)
    expect(await balances()).toMatchObject({ pending: 0, locked: SAUCE_PAIR, available: 0 })

    await supplyFrom(db, order.id)
    for (const to of ['processing', 'ready_for_dispatch', 'dispatched', 'delivered']) {
      await move(order.id, to)
      expect(await balances()).toMatchObject({ locked: SAUCE_PAIR, available: 0 })
    }
    await move(order.id, 'completed')
    expect(await balances()).toMatchObject({
      pending: 0,
      locked: 0,
      available: SAUCE_PAIR,
      withdrawable_kobo: SAUCE_PAIR,
    })
  })

  it('reverses pending commission when an unpaid order is cancelled', async () => {
    const order = await referredOrder()
    await move(order.id, 'cancelled', 'Customer changed mind')
    expect(await balances()).toMatchObject({ pending: 0, reversed: SAUCE_PAIR })
  })

  it('reverses locked commission on a refund before completion', async () => {
    const order = await referredOrder()
    await pay(order)
    await move(order.id, 'processing')
    await move(order.id, 'refunded', 'Refunded via Paystack dashboard')
    expect(await balances()).toMatchObject({ locked: 0, available: 0, reversed: SAUCE_PAIR })
  })

  it('reverses available commission on a refund after completion', async () => {
    const order = await referredOrder()
    await pay(order)
    await supplyFrom(db, order.id)
    for (const to of ['processing', 'ready_for_dispatch', 'dispatched', 'delivered', 'completed']) {
      await move(order.id, to)
    }
    await move(order.id, 'refunded', 'Returned damaged')
    expect(await balances()).toMatchObject({ available: 0, reversed: SAUCE_PAIR })
  })

  it('never releases commission for a payment that arrives after cancellation', async () => {
    const order = await referredOrder()
    await move(order.id, 'cancelled', 'Customer changed mind')
    await pay(order)
    expect(await balances()).toMatchObject({ locked: 0, available: 0, reversed: SAUCE_PAIR })
  })
})

describe('commission lifecycle (Pay on Delivery)', () => {
  it('stays pending until cash is collected, then available on completion', async () => {
    const order = await referredOrder({ payment_method: 'pay_on_delivery' })
    await supplyFrom(db, order.id)
    for (const to of ['ready_for_dispatch', 'dispatched', 'delivered']) {
      await move(order.id, to)
    }
    expect(await balances()).toMatchObject({ pending: SAUCE_PAIR, locked: 0, available: 0 })

    await rpc(db, user(operator), 'admin_record_pod_collection', [order.id, 'collected', 'Cash'])
    expect(await balances()).toMatchObject({ pending: 0, locked: SAUCE_PAIR, available: 0 })

    await move(order.id, 'completed')
    expect(await balances()).toMatchObject({ locked: 0, available: SAUCE_PAIR })
  })

  it('keeps commission pending when collection fails', async () => {
    const order = await referredOrder({ payment_method: 'pay_on_delivery' })
    await supplyFrom(db, order.id)
    for (const to of ['ready_for_dispatch', 'dispatched']) {
      await move(order.id, to)
    }
    await rpc(db, user(operator), 'admin_record_pod_collection', [order.id, 'failed', 'Refused'])
    expect(await balances()).toMatchObject({ pending: SAUCE_PAIR, locked: 0, available: 0 })
  })
})

describe('commission amounts and eligibility', () => {
  it('uses the per-litre rule for Kitchen Power and the snapshot level', async () => {
    await db.query('update public.affiliate_profiles set current_level = 3 where id = $1', [
      affiliate.affiliateId,
    ])
    await referredOrder({ items: [{ product_id: PRODUCT.sauceLitre, quantity: 10 }] })
    // Later level changes do not alter the order's snapshot.
    await db.query('update public.affiliate_profiles set current_level = 1 where id = $1', [
      affiliate.affiliateId,
    ])
    expect((await balances()).pending).toBe(1_750_000)
  })

  it('earns nothing on bundles (disabled) or beans (₦0), but still earns on oil', async () => {
    await referredOrder({
      items: [
        { product_id: PRODUCT.tasteOfHome, quantity: 1 },
        { product_id: PRODUCT.beans, quantity: 1, options: { bean_type: 'drum' } },
        { product_id: PRODUCT.oil, quantity: 2 },
      ],
    })
    const { rows } = await db.query<{ sku: string }>(
      `select oi.sku from public.commission_ledger l join public.order_items oi on oi.id = l.order_item_id`,
    )
    expect(rows.map((r) => r.sku)).toEqual(['OIL-1L'])
    expect((await balances()).pending).toBe(160_000)
  })

  it('earns nothing on self-purchases or unreferred orders', async () => {
    await referredOrder({}, affiliate.userId)
    await createOrder(db, checkoutPayload())
    expect(await ledgerCount()).toBe(0)
  })

  it('earns nothing when the affiliate was suspended before the order', async () => {
    await db.query(`update public.affiliate_profiles set status = 'suspended' where id = $1`, [
      affiliate.affiliateId,
    ])
    await referredOrder()
    expect(await ledgerCount()).toBe(0)
  })

  it('cannot duplicate entries when the same change is replayed', async () => {
    const order = await referredOrder()
    await pay(order)
    const { rows } = await db.query<{ reference: string }>(
      'select reference from public.payments where order_id = $1',
      [order.id],
    )
    const before = await ledgerCount()
    await db.query('select public.sync_order_commission($1)', [order.id])
    await db.query('select public.sync_order_commission($1)', [order.id])
    expect(await pay(order, rows[0]?.reference)).toBe('already_applied')
    expect(await ledgerCount()).toBe(before)
    expect(await balances()).toMatchObject({ pending: 0, locked: SAUCE_PAIR })
  })

  it('keeps the ledger append-only and private', async () => {
    await referredOrder()
    await expect(db.query('update public.commission_ledger set amount_kobo = 1')).rejects.toThrow(
      /append-only/,
    )
    await expect(db.query('delete from public.commission_ledger')).rejects.toThrow(/append-only/)
    const stranger = await createUser(db)
    const seen = await as(db, user(stranger), (tx) =>
      tx.query('select * from public.commission_ledger'),
    )
    expect(seen.rows).toHaveLength(0)
    const own = await as(db, user(affiliate.userId), (tx) =>
      tx.query('select * from public.commission_ledger'),
    )
    expect(own.rows).toHaveLength(1)
    await expect(rpc(db, user(stranger), 'sync_order_commission', [null])).rejects.toThrow()
  })
})

describe('withdrawals', () => {
  async function availableCommission() {
    const order = await referredOrder()
    await pay(order)
    await supplyFrom(db, order.id)
    for (const to of ['processing', 'ready_for_dispatch', 'dispatched', 'delivered', 'completed']) {
      await move(order.id, to)
    }
  }

  async function openWithdrawals(minimumKobo: number) {
    await db.query(
      `update public.app_settings set value = 'true' where key = 'affiliate_withdrawals_enabled'`,
    )
    await db.query(
      `update public.app_settings set value = $1::jsonb where key = 'affiliate_withdrawal_minimum_kobo'`,
      [String(minimumKobo)],
    )
  }

  const request = (amount: number) =>
    rpc<string>(db, user(affiliate.userId), 'request_withdrawal', [amount, null])

  it('are refused while the owner has not approved a payout policy', async () => {
    await availableCommission()
    await expect(request(100_000)).rejects.toThrow(/not open yet/)
    const summary = await rpc<{ withdrawals_enabled: boolean; available: number }>(
      db,
      user(affiliate.userId),
      'my_commission_summary',
    )
    expect(summary).toMatchObject({ withdrawals_enabled: false, available: SAUCE_PAIR })
  })

  it('cannot exceed the available balance, including open requests', async () => {
    await availableCommission()
    await openWithdrawals(50_000)
    await expect(request(40_000)).rejects.toThrow(/minimum/)
    await expect(request(SAUCE_PAIR + 1)).rejects.toThrow(/exceeds/)
    await request(150_000)
    await expect(request(60_000)).rejects.toThrow(/exceeds/)
    expect(await balances()).toMatchObject({ held_kobo: 150_000, withdrawable_kobo: 50_000 })
  })

  it('moves paid amounts from available to withdrawn once, with an audit trail', async () => {
    await availableCommission()
    await openWithdrawals(50_000)
    const id = await request(150_000)
    await expect(
      rpc(db, user(affiliate.userId), 'admin_review_withdrawal', [id, true, null]),
    ).rejects.toThrow(/Not authorised/)
    await rpc(db, user(admin), 'admin_review_withdrawal', [id, true, null])
    await rpc(db, user(admin), 'admin_record_payout', [id, 'TRF-0001', 'GTBank ****1234'])
    await expect(
      rpc(db, user(admin), 'admin_record_payout', [id, 'TRF-0002', 'GTBank ****1234']),
    ).rejects.toThrow(/Only approved/)
    expect(await balances()).toMatchObject({
      available: 50_000,
      withdrawn: 150_000,
      held_kobo: 0,
      withdrawable_kobo: 50_000,
    })
    const audit = await db.query(
      `select 1 from public.admin_audit_log where action = 'withdrawal_paid'`,
    )
    expect(audit.rows).toHaveLength(1)
  })

  it('lets affiliates cancel unreviewed requests and super admins reject with a reason', async () => {
    await availableCommission()
    await openWithdrawals(50_000)
    const first = await request(60_000)
    await rpc(db, user(affiliate.userId), 'cancel_my_withdrawal', [first])
    const second = await request(60_000)
    await expect(
      rpc(db, user(admin), 'admin_review_withdrawal', [second, false, '']),
    ).rejects.toThrow(/reason/)
    await rpc(db, user(admin), 'admin_review_withdrawal', [second, false, 'Bank details missing'])
    expect(await balances()).toMatchObject({ held_kobo: 0, withdrawable_kobo: SAUCE_PAIR })
  })

  it('lets only super admins review requests and record payouts, by any route', async () => {
    await availableCommission()
    await openWithdrawals(50_000)
    const id = await request(60_000)
    const review = (who: string, approve = true) =>
      rpc(db, user(who), 'admin_review_withdrawal', [id, approve, 'Checked'])
    const payout = (who: string) =>
      rpc(db, user(who), 'admin_record_payout', [id, 'TRF-0009', 'GTBank ****1234'])
    const status = async () =>
      (await db.query<{ status: string }>('select status from public.withdrawal_requests')).rows
    const refused = [finance, operator, affiliate.userId]

    for (const who of refused) {
      await expect(review(who)).rejects.toThrow(/Not authorised/)
      await expect(review(who, false)).rejects.toThrow(/Not authorised/)
    }
    await expect(rpc(db, anon, 'admin_review_withdrawal', [id, true, null])).rejects.toThrow(
      /permission denied/,
    )
    await expect(rpc(db, anon, 'admin_record_payout', [id, 'TRF-0009', 'x'])).rejects.toThrow(
      /permission denied/,
    )
    expect(await status()).toEqual([{ status: 'requested' }])

    await review(admin)
    for (const who of refused) await expect(payout(who)).rejects.toThrow(/Not authorised/)

    // Straight to the tables: finance still reads, but cannot write.
    const direct = (sql: string) =>
      as(db, user(finance), async (tx) => (await tx.query(sql)).rows.length)
    expect(await direct('select * from public.withdrawal_requests')).toBe(1)
    expect(await direct("update public.withdrawal_requests set status = 'paid' returning id")).toBe(
      0,
    )
    await expect(
      direct(`insert into public.withdrawal_payouts
                (withdrawal_request_id, affiliate_id, amount_kobo, payout_reference, destination_snapshot, actor_id)
              values ('${id}', '${affiliate.affiliateId}', 60000, 'TRF-0009', 'x', '${finance}')`),
    ).rejects.toThrow(/row-level security/)
    expect(await status()).toEqual([{ status: 'approved' }])

    await payout(admin)
    expect(await status()).toEqual([{ status: 'paid' }])
    const { rows } = await db.query(
      `select action, after_data ->> 'status' as status from public.admin_audit_log
        where entity_type = 'withdrawal_requests' and entity_id = $1 and actor_id = $2 order by id`,
      [id, admin],
    )
    expect(rows).toContainEqual({ action: 'update', status: 'approved' })
    expect(rows).toContainEqual({ action: 'withdrawal_paid', status: 'paid' })
  })

  it('keeps reviewing and paying as separate permissions', async () => {
    await availableCommission()
    await openWithdrawals(50_000)
    const id = await request(60_000)
    await db.query(
      "insert into public.role_permissions values ('finance_operator', 'affiliate_withdrawals.review')",
    )
    await rpc(db, user(finance), 'admin_review_withdrawal', [id, true, null])
    await expect(
      rpc(db, user(finance), 'admin_record_payout', [id, 'TRF-0010', 'GTBank ****1234']),
    ).rejects.toThrow(/Not authorised/)
  })

  it('a refund after payout leaves a negative available balance that blocks withdrawals', async () => {
    const order = await referredOrder()
    await pay(order)
    await supplyFrom(db, order.id)
    for (const to of ['processing', 'ready_for_dispatch', 'dispatched', 'delivered', 'completed']) {
      await move(order.id, to)
    }
    await openWithdrawals(50_000)
    const id = await request(SAUCE_PAIR)
    await rpc(db, user(admin), 'admin_review_withdrawal', [id, true, null])
    await rpc(db, user(admin), 'admin_record_payout', [id, 'TRF-0003', 'Bank ****9'])
    await move(order.id, 'refunded', 'Returned')
    expect(await balances()).toMatchObject({
      available: -SAUCE_PAIR,
      withdrawn: SAUCE_PAIR,
      withdrawable_kobo: 0,
    })
  })
})
