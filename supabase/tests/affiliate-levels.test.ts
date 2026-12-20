// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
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
let admin: string
let affiliate: { userId: string; affiliateId: string }

interface Progress {
  current_level: number
  qualifying_sales_kobo: number
  progression_enabled: boolean
  history: { from_level: number | null; to_level: number; by_staff: boolean }[]
}

beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
  admin = await createUser(db, { roles: ['super_admin'] })
  affiliate = await createAffiliate(db, 'CLIMBER')
})

const enable = () =>
  db.query(
    `update public.app_settings set value = 'true' where key = 'affiliate_level_progression_enabled'`,
  )
const progress = () => rpc<Progress>(db, user(affiliate.userId), 'my_affiliate_level_progress')
// Refunds after delivery answer "did the goods come back?" with no (stock unchanged).
const move = (orderId: string, to: string) =>
  rpc(db, user(operator), 'admin_update_order_status', [
    orderId,
    to,
    'Routine update',
    to === 'refunded' ? false : null,
    null,
  ])

// 10 × 800g = ₦125,300: above the ₦120,000 Level 2 threshold.
async function order(quantity = 10, extra: Record<string, unknown> = {}) {
  const o = await createOrder(
    db,
    checkoutPayload({
      referral_code: 'CLIMBER',
      items: [{ product_id: PRODUCT.sauce800g, quantity }],
      ...extra,
    }),
  )
  if (!o.ok || !o.order_id) throw new Error(JSON.stringify(o.errors))
  return { id: o.order_id, total: o.total_kobo ?? 0 }
}

async function payAndComplete(o: { id: string; total: number }) {
  const ref = `AGY-REF-${crypto.randomUUID().slice(0, 8)}`
  await rpc(db, service, 'create_payment_attempt', [o.id, ref])
  await rpc(db, service, 'apply_paystack_verification', [
    ref,
    'success',
    o.total,
    'NGN',
    null,
    'card',
    'ok',
    ref,
  ])
  await supplyFrom(db, o.id)
  for (const to of ['processing', 'ready_for_dispatch', 'dispatched', 'delivered', 'completed'])
    await move(o.id, to)
}

describe('qualifying sales', () => {
  it('count completed, paid product sales only (no delivery, no open or refunded orders)', async () => {
    const done = await order()
    await order(5) // placed, never paid
    expect((await progress()).qualifying_sales_kobo).toBe(0)
    await payAndComplete(done)
    expect((await progress()).qualifying_sales_kobo).toBe(10 * 1_253_000)

    await move(done.id, 'refunded')
    expect((await progress()).qualifying_sales_kobo).toBe(0)
  })

  it('exclude self-purchases', async () => {
    const own = await createOrder(
      db,
      checkoutPayload({
        referral_code: 'CLIMBER',
        items: [{ product_id: PRODUCT.sauce800g, quantity: 10 }],
      }),
      affiliate.userId,
    )
    if (!own.order_id) throw new Error('no order')
    await payAndComplete({ id: own.order_id, total: own.total_kobo ?? 0 })
    expect((await progress()).qualifying_sales_kobo).toBe(0)
  })
})

describe('automatic progression', () => {
  it('stays off until the owner approves the definition', async () => {
    await payAndComplete(await order())
    const p = await progress()
    expect(p).toMatchObject({ current_level: 1, progression_enabled: false })
  })

  it('moves to Level 2 at ₦120,000 and records why; a refund does not demote', async () => {
    await enable()
    const o = await order()
    await payAndComplete(o)
    let p = await progress()
    expect(p.current_level).toBe(2)
    expect(p.history[0]).toMatchObject({ from_level: 1, to_level: 2, by_staff: false })

    await move(o.id, 'refunded')
    p = await progress()
    expect([p.current_level, p.qualifying_sales_kobo]).toEqual([2, 0])
  })

  it('does not promote below the threshold, and later orders use the new level', async () => {
    await enable()
    await payAndComplete(await order(9)) // ₦112,770
    expect((await progress()).current_level).toBe(1)
    await payAndComplete(await order(1))
    expect((await progress()).current_level).toBe(2)

    const next = await order(1)
    const { rows } = await db.query<{ s: { affiliate_level: number } }>(
      'select commission_rule_snapshot as s from public.order_items where order_id = $1',
      [next.id],
    )
    expect(rows[0]?.s.affiliate_level).toBe(2)
  })

  it('cannot be switched on from the settings screen while awaiting the owner', async () => {
    await expect(
      as(db, user(admin), (tx) =>
        tx.query(
          `update public.app_settings set value = 'true' where key = 'affiliate_level_progression_enabled'`,
        ),
      ),
    ).rejects.toThrow(/owner decision/)
  })

  it('can be applied to existing affiliates once switched on', async () => {
    await payAndComplete(await order())
    await enable()
    expect(await rpc(db, user(admin), 'admin_evaluate_affiliate_levels')).toBe(1)
    expect((await progress()).current_level).toBe(2)
  })
})

describe('manual level changes', () => {
  it('need a super admin and a reason, and are recorded', async () => {
    await expect(
      rpc(db, user(operator), 'admin_set_affiliate_level', [affiliate.affiliateId, 3, 'Promo']),
    ).rejects.toThrow(/Not authorised/)
    await expect(
      rpc(db, user(admin), 'admin_set_affiliate_level', [affiliate.affiliateId, 3, '']),
    ).rejects.toThrow(/reason/)
    await rpc(db, user(admin), 'admin_set_affiliate_level', [
      affiliate.affiliateId,
      3,
      'Agreed with owner',
    ])
    const p = await progress()
    expect(p.current_level).toBe(3)
    expect(p.history[0]).toMatchObject({ from_level: 1, to_level: 3, by_staff: true })
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.admin_audit_log
        where entity_type = 'affiliate_profiles' and entity_id = $1 and action = 'update'`,
      [affiliate.affiliateId],
    )
    expect(rows[0]?.n).toBeGreaterThan(0)
  })

  it('keep the progress private to the affiliate and staff', async () => {
    const other = await createUser(db)
    await expect(
      rpc(db, user(other), 'admin_affiliate_level_progress', [affiliate.affiliateId]),
    ).rejects.toThrow(/Not authorised/)
    expect(await rpc(db, user(other), 'my_affiliate_level_progress')).toBeNull()
  })
})
