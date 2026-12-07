// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { anon, as, createTestDb, createUser, rpc, user } from './helpers/db'

let db: PGlite
let admin: string
let finance: string
let customer: string

beforeEach(async () => {
  db = await createTestDb()
  admin = await createUser(db, { roles: ['super_admin'], email: 'owner@example.test' })
  finance = await createUser(db, { roles: ['finance_operator'] })
  customer = await createUser(db)
})

const setValue = (actor: string, key: string, value: unknown) =>
  as(db, user(actor), (tx) =>
    tx.query('update public.app_settings set value = $2::jsonb where key = $1 returning key', [
      key,
      JSON.stringify(value),
    ]),
  )

const valueOf = async (key: string) =>
  (
    await db.query<{ v: unknown }>('select value as v from public.app_settings where key = $1', [
      key,
    ])
  ).rows[0]?.v

describe('settings guard', () => {
  it('stores a naira minimum as kobo and keeps withdrawals off', async () => {
    await setValue(admin, 'affiliate_withdrawal_minimum_kobo', 1_000_000)
    expect(await valueOf('affiliate_withdrawal_minimum_kobo')).toBe(1_000_000)
    await setValue(admin, 'affiliate_withdrawal_minimum_kobo', null)
    await expect(setValue(admin, 'affiliate_withdrawal_minimum_kobo', 12.5)).rejects.toThrow(
      /whole naira/,
    )
    await expect(setValue(admin, 'affiliate_withdrawals_enabled', true)).rejects.toThrow(
      /owner decision/,
    )
    expect(await valueOf('affiliate_withdrawals_enabled')).toBe(false)
  })

  it('does not let pending rules or approval status change through the app', async () => {
    await expect(setValue(admin, 'pod_restriction_matching', 'account')).rejects.toThrow(
      /owner decision/,
    )
    await expect(
      as(db, user(admin), (tx) =>
        tx.query(
          "update public.app_settings set approval_status = 'confirmed' where key = 'affiliate_withdrawals_enabled'",
        ),
      ),
    ).rejects.toThrow(/owner decision/)
  })

  it('validates confirmed and proposed values', async () => {
    await setValue(admin, 'attribution_window_days', 45)
    expect(await valueOf('attribution_window_days')).toBe(45)
    await expect(setValue(admin, 'attribution_window_days', 0)).rejects.toThrow(/1 and 365/)
    await expect(setValue(admin, 'checkout_reservation_minutes', '60')).rejects.toThrow(/minutes/)
    await expect(setValue(admin, 'business_notification_email', 'not-an-email')).rejects.toThrow(
      /valid email/,
    )
    await setValue(admin, 'business_notification_email', '')
  })

  it('leaves finance and customers unable to change settings', async () => {
    for (const actor of [finance, customer]) {
      const res = await setValue(actor, 'checkout_reservation_minutes', 30)
      expect(res.rows).toHaveLength(0)
    }
    expect(await valueOf('checkout_reservation_minutes')).toBe(60)
  })
})

describe('audit feed', () => {
  it('filters, pages and names actors for finance and super admins only', async () => {
    await setValue(admin, 'attribution_window_days', 20)
    await setValue(admin, 'checkout_reservation_minutes', 45)
    interface Row {
      id: number
      entity_type: string
      actor_email: string | null
    }
    const all = await rpc<Row[]>(db, user(finance), 'admin_audit_feed', [
      ['app_settings'],
      admin,
      null,
      null,
      null,
      null,
      50,
    ])
    expect(all).toHaveLength(2)
    expect(all[0]?.actor_email).toBe('owner@example.test')
    const older = await rpc<Row[]>(db, user(finance), 'admin_audit_feed', [
      ['app_settings'],
      admin,
      null,
      null,
      null,
      all[0]?.id,
      50,
    ])
    expect(older.map((r) => r.id)).toEqual([all[1]?.id])
    const searched = await rpc<Row[]>(db, user(admin), 'admin_audit_feed', [
      null,
      null,
      null,
      null,
      'owner@example',
      null,
      50,
    ])
    expect(searched).toHaveLength(2)
    const actors = await rpc<{ email: string }[]>(db, user(finance), 'admin_audit_actors')
    expect(actors.map((a) => a.email)).toEqual(['owner@example.test'])
    for (const actor of [user(customer), anon]) {
      await expect(rpc(db, actor, 'admin_audit_feed', [])).rejects.toThrow(
        /Not authorised|permission denied/,
      )
    }
  })
})
