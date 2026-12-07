// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  type Actor,
  anon,
  as,
  checkoutPayload,
  createAffiliate,
  createOrder,
  createTestDb,
  createUser,
  rpc,
  user,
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

interface Dashboard {
  status: string
  codes: { code: string }[]
  visits: { recorded: number; new_referrals: number }
  orders: {
    order_number: string
    stage: string
    lines: { product: string; amount_kobo: number; bucket: string | null }[]
  }[]
  adjustments: { amount_kobo: number; note: string }[]
  balances: Record<string, number>
  withdrawals_enabled: boolean
}

const dashboard = (userId = affiliate.userId) =>
  rpc<Dashboard | null>(db, user(userId), 'my_affiliate_dashboard')

async function referredOrder(code = 'EARNER') {
  const order = await createOrder(
    db,
    checkoutPayload({
      referral_code: code,
      contact: {
        name: 'Private Buyer',
        email: 'private.buyer@example.test',
        phone: '0803 111 2222',
      },
    }),
    null,
  )
  if (!order.ok || !order.order_id) throw new Error(JSON.stringify(order.errors))
  const { rows } = await db.query<{ n: string }>(
    'select order_number as n from public.orders where id = $1',
    [order.order_id],
  )
  return { id: order.order_id, number: rows[0]?.n ?? '', total: order.total_kobo ?? 0 }
}

const withHeaders = <T>(actor: Actor, ip: string, fn: Parameters<typeof as<T>>[2]) =>
  as<T>(db, actor, async (tx) => {
    await tx.query(`select set_config('request.headers', $1, true)`, [
      JSON.stringify({ 'x-forwarded-for': `${ip}, 10.0.0.1` }),
    ])
    return fn(tx)
  })

describe('affiliate dashboard', () => {
  it('shows own orders and earnings without customer details', async () => {
    const order = await referredOrder()
    const d = await dashboard()
    expect(d?.status).toBe('active')
    expect(d?.codes.map((c) => c.code)).toEqual(['EARNER'])
    expect(d?.orders).toHaveLength(1)
    expect(d?.orders[0]).toMatchObject({ order_number: order.number, stage: 'awaiting_payment' })
    expect(d?.orders[0]?.lines[0]).toMatchObject({ amount_kobo: 200_000, bucket: 'pending' })
    expect(d?.balances.pending).toBe(200_000)
    expect(d?.withdrawals_enabled).toBe(false)
    const text = JSON.stringify(d)
    for (const secret of [
      'Private Buyer',
      'private.buyer',
      '0803',
      'visitor',
      'address',
      order.id,
    ]) {
      expect(text).not.toContain(secret)
    }
  })

  it('shows refunds as reversed and never another affiliate’s orders', async () => {
    const other = await createAffiliate(db, 'OTHER')
    const order = await referredOrder()
    await referredOrder('OTHER')
    await rpc(db, user(operator), 'admin_update_order_status', [
      order.id,
      'cancelled',
      'Customer asked',
    ])
    const mine = await dashboard()
    expect(mine?.orders).toHaveLength(1)
    expect(mine?.orders[0]).toMatchObject({ stage: 'cancelled' })
    expect(mine?.orders[0]?.lines[0]?.bucket).toBe('reversed')
    const theirs = await dashboard(other.userId)
    expect(theirs?.orders.map((o) => o.order_number)).not.toContain(order.number)
  })

  it('returns null for non-affiliates and refuses visitors', async () => {
    expect(await dashboard(operator)).toBeNull()
    await expect(rpc(db, anon, 'my_affiliate_dashboard')).rejects.toThrow(/permission denied/)
  })

  it('no longer lets affiliates read order attribution rows directly', async () => {
    await referredOrder()
    const rows = await as(db, user(affiliate.userId), (tx) =>
      tx.query('select * from public.order_attributions'),
    )
    expect(rows.rows).toHaveLength(0)
    const staff = await as(db, user(finance), (tx) =>
      tx.query('select * from public.order_attributions'),
    )
    expect(staff.rows).toHaveLength(1)
  })

  it('counts recorded referral visits, not inventing clicks', async () => {
    expect((await dashboard())?.visits.recorded).toBe(0)
    for (const visitor of [crypto.randomUUID(), crypto.randomUUID()]) {
      await rpc(db, anon, 'capture_referral', ['EARNER', visitor, '/'])
    }
    expect((await dashboard())?.visits).toMatchObject({ recorded: 2, new_referrals: 2 })
  })
})

describe('admin commission operations', () => {
  it('finance and super admin read the ledger; others cannot', async () => {
    const order = await referredOrder()
    const rows = await rpc<{ order_number: string; bucket: string; affiliate_email: string }[]>(
      db,
      user(finance),
      'admin_commission_ledger',
      [order.number.toLowerCase(), null, null, 50],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ order_number: order.number, bucket: 'pending' })
    expect(
      await rpc<unknown[]>(db, user(admin), 'admin_commission_ledger', [null, 'locked', null, 50]),
    ).toEqual([])
    for (const actor of [user(operator), user(affiliate.userId)]) {
      await expect(
        rpc(db, actor, 'admin_commission_ledger', [null, null, null, 50]),
      ).rejects.toThrow(/Not authorised/)
    }
  })

  it('shows one order’s attribution, lines and ledger', async () => {
    const order = await referredOrder()
    const detail = await rpc<{
      attribution: { referral_code: string; eligible: boolean }
      lines: { bucket: string }[]
      ledger: unknown[]
    }>(db, user(finance), 'admin_commission_order', [order.number])
    expect(detail.attribution).toMatchObject({ referral_code: 'EARNER', eligible: true })
    expect(detail.lines[0]?.bucket).toBe('pending')
    expect(detail.ledger).toHaveLength(1)
    expect(await rpc(db, user(finance), 'admin_commission_order', ['AGY-999999'])).toBeNull()
  })

  it('adjustments: super admin only, with a reason, once per request, audited and append-only', async () => {
    const key = crypto.randomUUID()
    const args = [
      affiliate.affiliateId,
      50_000,
      'Goodwill credit for a mis-tagged order',
      key,
      null,
    ]
    await expect(rpc(db, user(finance), 'admin_adjust_commission', args)).rejects.toThrow(
      /Not authorised/,
    )
    await expect(
      rpc(db, user(admin), 'admin_adjust_commission', [
        affiliate.affiliateId,
        50_000,
        'short',
        key,
        null,
      ]),
    ).rejects.toThrow(/reason/)
    await expect(
      rpc(db, user(admin), 'admin_adjust_commission', [
        affiliate.affiliateId,
        0,
        'Zero is not allowed',
        key,
        null,
      ]),
    ).rejects.toThrow(/non-zero/)
    const id = await rpc<number>(db, user(admin), 'admin_adjust_commission', args)
    expect(await rpc<number>(db, user(admin), 'admin_adjust_commission', args)).toBe(id)
    const d = await dashboard()
    expect(d?.balances.available).toBe(50_000)
    expect(d?.adjustments).toHaveLength(1)
    expect(d?.adjustments[0]?.note).toContain('Goodwill credit')
    const audit = await db.query(
      "select 1 from public.admin_audit_log where action = 'commission_adjustment' and entity_id = $1",
      [String(id)],
    )
    expect(audit.rows).toHaveLength(1)
    await expect(db.query('update public.commission_ledger set amount_kobo = 1')).rejects.toThrow(
      /append-only/,
    )
    await expect(
      rpc(db, user(admin), 'admin_adjust_commission', [
        affiliate.affiliateId,
        -20_000,
        'Debit against order that does not exist',
        crypto.randomUUID(),
        'AGY-999999',
      ]),
    ).rejects.toThrow(/not found/)
  })

  it('withdrawals stay closed', async () => {
    await expect(
      rpc(db, user(affiliate.userId), 'request_withdrawal', [10_000, null]),
    ).rejects.toThrow(/not open/)
  })
})

describe('rate limiting', () => {
  const subscribe = (ip: string, email: string) =>
    withHeaders(anon, ip, (tx) =>
      tx.query(`select public.subscribe_marketing_email($1, 'footer', 'v1')`, [email]),
    )

  it('limits newsletter sign-ups per IP and per address', async () => {
    for (let i = 0; i < 10; i += 1) await subscribe('203.0.113.5', `p${String(i)}@example.test`)
    await expect(subscribe('203.0.113.5', 'one-more@example.test')).rejects.toThrow(/Too many/)
    await subscribe('203.0.113.6', 'fine@example.test')

    for (let i = 0; i < 5; i += 1) await subscribe(`198.51.100.${String(i)}`, 'target@example.test')
    await expect(subscribe('198.51.100.99', 'target@example.test')).rejects.toThrow(/Too many/)
  })

  it('limits referral landings per IP and stores no raw IP', async () => {
    const capture = () =>
      withHeaders(anon, '203.0.113.9', (tx) =>
        tx.query<{ r: { status: string } }>(
          `select public.capture_referral('EARNER', $1, '/') as r`,
          [crypto.randomUUID()],
        ),
      )
    for (let i = 0; i < 120; i += 1) await capture()
    expect((await capture()).rows[0]?.r.status).toBe('rate_limited')
    const stored = await db.query('select * from public.rate_limit_counters')
    expect(JSON.stringify(stored.rows)).not.toContain('203.0.113.9')
  })

  it('keeps the counters private', async () => {
    await subscribe('203.0.113.5', 'someone@example.test')
    for (const actor of [anon, user(admin)]) {
      const rows = await as(db, actor, (tx) => tx.query('select * from public.rate_limit_counters'))
      expect(rows.rows).toHaveLength(0)
      await expect(
        as(db, actor, (tx) => tx.query('delete from public.rate_limit_counters returning 1')),
      ).resolves.toMatchObject({ rows: [] })
    }
    await expect(rpc(db, anon, 'rate_limit_exceeded', ['x', 'y', 1, '1 hour'])).rejects.toThrow(
      /permission denied/,
    )
  })
})

describe('Kitchen Power description', () => {
  it('no longer repeats the purchasing conditions shown in More information', async () => {
    const { rows } = await db.query<{ d: string; s: string }>(
      "select description as d, short_description as s from public.products where sku = 'SAUCE-LITRE'",
    )
    expect(rows[0]?.d).not.toMatch(/working days|4 litres/)
    expect(rows[0]?.s).not.toMatch(/4 litres/)
    expect(rows[0]?.d).toMatch(/^A made-to-order bulk service/)
  })
})
