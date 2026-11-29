// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
  anon,
  checkoutPayload,
  createAffiliate,
  createOrder,
  createTestDb,
  createUser,
  rpc,
  user,
} from './helpers/db'

let db: PGlite

beforeEach(async () => {
  db = await createTestDb()
})

const capture = (code: string, visitor: string, actor = anon) =>
  rpc<{ status: string; expires_at?: string }>(db, actor, 'capture_referral', [code, visitor, '/'])

async function attributionFor(orderId: string | undefined) {
  const { rows } = await db.query<{
    affiliate_id: string
    referral_code: string
    outcome: string
    eligible_for_commission: boolean
    source: string
  }>(
    'select affiliate_id, referral_code, outcome, eligible_for_commission, source from public.order_attributions where order_id = $1',
    [orderId],
  )
  return rows[0]
}

describe('referral capture', () => {
  it('records a valid referral, case-insensitively', async () => {
    await createAffiliate(db, 'TASTY')
    const result = await capture('tasty', crypto.randomUUID())
    expect(result.status).toBe('attributed')
    const expires = new Date(result.expires_at ?? '').getTime()
    expect(expires - Date.now()).toBeGreaterThan(29 * 86400_000)
    expect(expires - Date.now()).toBeLessThan(31 * 86400_000)
  })

  it('rejects invalid, malformed, inactive and suspended codes without recording', async () => {
    const { affiliateId } = await createAffiliate(db, 'SUSPEND')
    expect((await capture('NOPE', crypto.randomUUID())).status).toBe('invalid')
    expect((await capture("x'; drop table orders;--", crypto.randomUUID())).status).toBe('invalid')
    await db.query(`update public.affiliate_profiles set status = 'suspended' where id = $1`, [
      affiliateId,
    ])
    expect((await capture('SUSPEND', crypto.randomUUID())).status).toBe('invalid')
    const events = await db.query('select * from public.attribution_events')
    expect(events.rows).toHaveLength(0)
  })

  it('keeps the first valid touch: later links do not overwrite it', async () => {
    await createAffiliate(db, 'FIRST')
    await createAffiliate(db, 'SECOND')
    const visitor = crypto.randomUUID()
    await capture('FIRST', visitor)
    expect((await capture('SECOND', visitor)).status).toBe('kept_existing')
    const order = await createOrder(db, checkoutPayload({ visitor_id: visitor }))
    expect((await attributionFor(order.order_id))?.referral_code).toBe('FIRST')
  })

  it('lets a new touch replace an expired attribution', async () => {
    await createAffiliate(db, 'OLD')
    await createAffiliate(db, 'NEW')
    const visitor = crypto.randomUUID()
    await capture('OLD', visitor)
    await db.query(
      `update public.customer_attributions set first_touch_at = now() - interval '40 days', expires_at = now() - interval '10 days'`,
    )
    expect((await capture('NEW', visitor)).status).toBe('attributed')
    const order = await createOrder(db, checkoutPayload({ visitor_id: visitor }))
    expect((await attributionFor(order.order_id))?.referral_code).toBe('NEW')
  })

  it('throttles repeated click events from the same visitor', async () => {
    await createAffiliate(db, 'CLICKY')
    const visitor = crypto.randomUUID()
    await capture('CLICKY', visitor)
    await capture('CLICKY', visitor)
    await capture('CLICKY', visitor)
    const events = await db.query('select * from public.attribution_events')
    expect(events.rows).toHaveLength(1)
  })

  it('uses the configured attribution window', async () => {
    await createAffiliate(db, 'WINDOW')
    await db.query(
      `update public.app_settings set value = '7' where key = 'attribution_window_days'`,
    )
    const result = await capture('WINDOW', crypto.randomUUID())
    const days = (new Date(result.expires_at ?? '').getTime() - Date.now()) / 86400_000
    expect(days).toBeGreaterThan(6.9)
    expect(days).toBeLessThan(7.1)
  })
})

describe('order attribution', () => {
  it('persists attribution on a later direct return within the window', async () => {
    const { affiliateId } = await createAffiliate(db, 'RETURN')
    const visitor = crypto.randomUUID()
    await capture('RETURN', visitor)
    await db.query(
      `update public.customer_attributions set first_touch_at = now() - interval '20 days'`,
    )
    // Later visit: no ?ref, same browser visitor id.
    const order = await createOrder(db, checkoutPayload({ visitor_id: visitor }))
    expect(await attributionFor(order.order_id)).toEqual({
      affiliate_id: affiliateId,
      referral_code: 'RETURN',
      outcome: 'attributed',
      eligible_for_commission: true,
      source: 'visitor_record',
    })
  })

  it('records but does not reward expired attribution', async () => {
    await createAffiliate(db, 'EXPIRED')
    const visitor = crypto.randomUUID()
    await capture('EXPIRED', visitor)
    await db.query(
      `update public.customer_attributions set first_touch_at = now() - interval '31 days', expires_at = now() - interval '1 day'`,
    )
    const order = await createOrder(db, checkoutPayload({ visitor_id: visitor }))
    expect(await attributionFor(order.order_id)).toMatchObject({
      outcome: 'rejected_expired',
      eligible_for_commission: false,
    })
  })

  it('rejects self-referral by account, email or phone', async () => {
    const { userId } = await createAffiliate(db, 'SELFIE', {
      email: 'aff@example.test',
      phone: '+2348091112222',
    })
    // Clicking your own link while signed in is ignored.
    expect((await capture('SELFIE', crypto.randomUUID(), user(userId))).status).toBe(
      'ignored_self_referral',
    )

    const byAccount = await createOrder(db, checkoutPayload({ referral_code: 'SELFIE' }), userId)
    expect((await attributionFor(byAccount.order_id))?.outcome).toBe('rejected_self_referral')

    const byEmail = await createOrder(
      db,
      checkoutPayload({
        referral_code: 'SELFIE',
        contact: { name: 'Aff', email: 'AFF@example.test', phone: '08030000000' },
      }),
    )
    expect((await attributionFor(byEmail.order_id))?.outcome).toBe('rejected_self_referral')

    const byPhone = await createOrder(
      db,
      checkoutPayload({
        referral_code: 'SELFIE',
        contact: { name: 'Aff', email: 'other@example.test', phone: '0809 111 2222' },
      }),
    )
    expect((await attributionFor(byPhone.order_id))?.eligible_for_commission).toBe(false)
  })

  it('rejects attribution to an affiliate suspended after the click', async () => {
    const { affiliateId } = await createAffiliate(db, 'LATER')
    const visitor = crypto.randomUUID()
    await capture('LATER', visitor)
    await db.query(`update public.affiliate_profiles set status = 'suspended' where id = $1`, [
      affiliateId,
    ])
    const order = await createOrder(db, checkoutPayload({ visitor_id: visitor }))
    expect((await attributionFor(order.order_id))?.outcome).toBe('rejected_affiliate_inactive')
  })

  it('accepts a referral code entered at checkout when there is no earlier touch', async () => {
    await createAffiliate(db, 'TYPED')
    const order = await createOrder(
      db,
      checkoutPayload({ referral_code: 'typed', visitor_id: crypto.randomUUID() }),
    )
    expect(await attributionFor(order.order_id)).toMatchObject({
      outcome: 'attributed',
      source: 'checkout_code',
    })
  })

  it('carries a visitor first touch over to the signed-in customer', async () => {
    await createAffiliate(db, 'CARRY')
    await createAffiliate(db, 'OTHER')
    const customer = await createUser(db)
    const visitor = crypto.randomUUID()
    await capture('CARRY', visitor)
    await createOrder(db, checkoutPayload({ visitor_id: visitor }), customer)
    // New device (new visitor id) clicking another link: customer record wins.
    const later = await createOrder(
      db,
      checkoutPayload({ visitor_id: crypto.randomUUID(), referral_code: 'OTHER' }),
      customer,
    )
    expect(await attributionFor(later.order_id)).toMatchObject({
      referral_code: 'CARRY',
      source: 'customer_record',
    })
  })

  it('creates no attribution when there is no referral', async () => {
    const order = await createOrder(db, checkoutPayload({ visitor_id: crypto.randomUUID() }))
    expect(await attributionFor(order.order_id)).toBeUndefined()
  })

  it('makes attribution snapshots immutable', async () => {
    await createAffiliate(db, 'FIXED')
    const order = await createOrder(db, checkoutPayload({ referral_code: 'FIXED' }))
    await expect(
      db.query('update public.order_attributions set referral_code = $1 where order_id = $2', [
        'X',
        order.order_id,
      ]),
    ).rejects.toThrow(/append-only/)
    await expect(db.query('delete from public.order_attributions')).rejects.toThrow(/append-only/)
  })
})

describe('commission snapshots on order items', () => {
  async function snapshotFor(orderId: string | undefined, productId: string) {
    const { rows } = await db.query<{ s: Record<string, unknown> | null }>(
      'select commission_rule_snapshot as s from public.order_items where order_id = $1 and product_id = $2',
      [orderId, productId],
    )
    return rows[0]?.s
  }

  it('applies fixed per-unit commission for the affiliate level', async () => {
    await createAffiliate(db, 'LEVEL1')
    const order = await createOrder(
      db,
      checkoutPayload({
        referral_code: 'LEVEL1',
        items: [
          { product_id: PRODUCT.sauce800g, quantity: 3 },
          { product_id: PRODUCT.oil, quantity: 2 },
          { product_id: PRODUCT.beans, quantity: 1, options: { bean_type: 'drum' } },
        ],
      }),
    )
    expect(await snapshotFor(order.order_id, PRODUCT.sauce800g)).toMatchObject({
      affiliate_level: 1,
      amount_kobo_per_unit: 100000,
      estimated_commission_kobo: 300000,
    })
    expect(await snapshotFor(order.order_id, PRODUCT.oil)).toMatchObject({
      estimated_commission_kobo: 160000,
    })
    expect(await snapshotFor(order.order_id, PRODUCT.beans)).toMatchObject({
      estimated_commission_kobo: 0,
    })
  })

  it('calculates custom sauce commission per litre (10 litres at Level 3 = ₦17,500)', async () => {
    const { affiliateId } = await createAffiliate(db, 'LEVEL3')
    await db.query('update public.affiliate_profiles set current_level = 3 where id = $1', [
      affiliateId,
    ])
    const order = await createOrder(
      db,
      checkoutPayload({
        referral_code: 'LEVEL3',
        items: [{ product_id: PRODUCT.sauceLitre, quantity: 10 }],
      }),
    )
    expect(await snapshotFor(order.order_id, PRODUCT.sauceLitre)).toMatchObject({
      affiliate_level: 3,
      eligible_units: 10,
      estimated_commission_kobo: 1750000,
    })
  })

  it('keeps bundle commission disabled and zero until approved', async () => {
    await createAffiliate(db, 'BUNDLE')
    const order = await createOrder(
      db,
      checkoutPayload({
        referral_code: 'BUNDLE',
        items: [{ product_id: PRODUCT.tasteOfHome, quantity: 2 }],
      }),
    )
    expect(await snapshotFor(order.order_id, PRODUCT.tasteOfHome)).toMatchObject({
      is_enabled: false,
      approval_status: 'pending_owner_approval',
      estimated_commission_kobo: 0,
    })
    // Rules cannot be enabled while unapproved.
    await expect(
      db.query(
        `update public.commission_rules set is_enabled = true where approval_status = 'pending_owner_approval'`,
      ),
    ).rejects.toThrow(/check constraint/)
  })

  it('records no commission for self-referrals and writes no ledger entries in Phase 1', async () => {
    const { userId } = await createAffiliate(db, 'NOSELF')
    const order = await createOrder(db, checkoutPayload({ referral_code: 'NOSELF' }), userId)
    expect(await snapshotFor(order.order_id, PRODUCT.sauce800g)).toBeNull()
    const ledger = await db.query('select * from public.commission_ledger')
    expect(ledger.rows).toHaveLength(0)
  })
})
