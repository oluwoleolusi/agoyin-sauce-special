// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  anon,
  as,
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

const subscribe = (email: string, source = 'homepage', actor = anon) =>
  rpc<string>(db, actor, 'subscribe_marketing_email', [email, source, 'news-offers-v1'])

async function subscription(email: string) {
  const { rows } = await db.query<{
    id: string
    status: string
    customer_id: string | null
    consented_at: string | null
    unsubscribed_at: string | null
    unsubscribe_token: string
    consent_version: string | null
  }>(
    `select id, status, customer_id, consented_at, unsubscribed_at, unsubscribe_token, consent_version
       from public.marketing_subscriptions where address = $1`,
    [email],
  )
  return rows[0]
}

async function history(email: string) {
  const { rows } = await db.query<{ action: string; source: string }>(
    'select action, source from public.marketing_subscription_events where address = $1 order by id',
    [email],
  )
  return rows.map((r) => `${r.action}:${r.source}`)
}

async function signUp(email: string, meta: Record<string, unknown> | null) {
  const { rows } = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
    [email, meta],
  )
  const id = rows[0]?.id
  if (!id) throw new Error('signup failed')
  return id
}

describe('guest subscription (homepage and footer)', () => {
  it('subscribes a visitor without an account, with consent details and history', async () => {
    expect(await subscribe('  Guest@Example.TEST ')).toBe('subscribed')
    expect(await subscription('guest@example.test')).toMatchObject({
      status: 'subscribed',
      customer_id: null,
      unsubscribed_at: null,
      consent_version: 'news-offers-v1',
    })
    expect((await subscription('guest@example.test'))?.consented_at).not.toBeNull()
    expect(await history('guest@example.test')).toEqual(['subscribed:homepage'])
  })

  it('validates the email and source, and answers the same for existing subscribers', async () => {
    await expect(subscribe('not-an-email')).rejects.toThrow(/valid email/)
    await expect(subscribe('a@example.test', 'admin')).rejects.toThrow(/source/)
    await expect(
      rpc(db, anon, 'subscribe_marketing_email', ['a@example.test', 'footer', '']),
    ).rejects.toThrow(/consent version/)
    expect(await subscribe('a@example.test', 'footer')).toBe('subscribed')
    expect(await subscribe('a@example.test', 'footer')).toBe('subscribed')
    const { rows } = await db.query('select 1 from public.marketing_subscriptions')
    expect(rows).toHaveLength(1)
  })

  it('never exposes the subscriber list to visitors or customers', async () => {
    await subscribe('private@example.test')
    const customer = await createUser(db)
    for (const actor of [anon, user(customer)]) {
      const subs = await as(db, actor, (tx) =>
        tx.query('select * from public.marketing_subscriptions'),
      )
      const events = await as(db, actor, (tx) =>
        tx.query('select * from public.marketing_subscription_events'),
      )
      expect(subs.rows).toHaveLength(0)
      expect(events.rows).toHaveLength(0)
    }
    await expect(
      rpc(db, anon, 'set_marketing_email', ['x@example.test', true, 'homepage', 'v', null]),
    ).rejects.toThrow()
  })
})

describe('unsubscribe and resubscribe', () => {
  it('unsubscribes by link immediately, and lets the person subscribe again explicitly', async () => {
    await subscribe('ada@example.test')
    const token = (await subscription('ada@example.test'))?.unsubscribe_token
    expect(await rpc(db, anon, 'unsubscribe_marketing', [token])).toBe(true)
    expect(await subscription('ada@example.test')).toMatchObject({ status: 'unsubscribed' })
    const allowed = await db.query<{ ok: boolean }>(
      `select public.marketing_email_allowed('ada@example.test') as ok`,
    )
    expect(allowed.rows[0]?.ok).toBe(false)
    // A repeated click changes nothing and logs nothing.
    expect(await rpc(db, anon, 'unsubscribe_marketing', [token])).toBe(true)
    await subscribe('ada@example.test', 'footer')
    expect(await subscription('ada@example.test')).toMatchObject({
      status: 'subscribed',
      unsubscribed_at: null,
    })
    expect(await history('ada@example.test')).toEqual([
      'subscribed:homepage',
      'unsubscribed:unsubscribe_link',
      'subscribed:footer',
    ])
  })

  it('skips queued marketing email once the person unsubscribes, but not order emails', async () => {
    await subscribe('ada@example.test')
    await createOrder(db, checkoutPayload())
    await db.query(
      `insert into public.notification_events (event_type, category, recipient, idempotency_key)
       values ('newsletter', 'marketing', 'ada@example.test', 'newsletter:ada')`,
    )
    const token = (await subscription('ada@example.test'))?.unsubscribe_token
    await rpc(db, anon, 'unsubscribe_marketing', [token])
    const claimed = await rpc<{ category: string }[]>(
      db,
      service,
      'claim_notification_events',
      [10],
    )
    expect(claimed.map((e) => e.category)).toEqual(['transactional'])
    const { rows } = await db.query<{ status: string; last_error: string }>(
      `select status, last_error from public.notification_events where category = 'marketing'`,
    )
    expect(rows).toEqual([{ status: 'skipped', last_error: 'not_subscribed' }])
  })

  it('lets a super admin unsubscribe someone on request, with a reason', async () => {
    await subscribe('ada@example.test')
    const admin = await createUser(db, { roles: ['super_admin'] })
    const operator = await createUser(db, { roles: ['order_operator'] })
    const id = (await subscription('ada@example.test'))?.id
    await expect(
      rpc(db, user(operator), 'admin_unsubscribe_marketing', [id, 'Asked by phone']),
    ).rejects.toThrow(/Not authorised/)
    await expect(rpc(db, user(admin), 'admin_unsubscribe_marketing', [id, ''])).rejects.toThrow(
      /reason/,
    )
    await rpc(db, user(admin), 'admin_unsubscribe_marketing', [id, 'Asked by phone'])
    expect(await history('ada@example.test')).toEqual(['subscribed:homepage', 'unsubscribed:admin'])
    const seen = await as(db, user(admin), (tx) =>
      tx.query('select * from public.marketing_subscription_events'),
    )
    expect(seen.rows).toHaveLength(2)
  })
})

describe('accounts', () => {
  it('subscribes a new account that kept the registration box ticked, recording it', async () => {
    const id = await signUp('new@example.test', {
      marketing_opt_in: true,
      marketing_consent_version: 'registration-v1',
      marketing_prechecked: true,
    })
    expect(await subscription('new@example.test')).toMatchObject({
      status: 'subscribed',
      customer_id: id,
      consent_version: 'registration-v1',
    })
    const { rows } = await db.query<{ source: string; detail: unknown }>(
      'select source, detail from public.marketing_subscription_events',
    )
    expect(rows).toEqual([{ source: 'registration', detail: { prechecked: true } }])
  })

  it('does not subscribe accounts that untick the box or sign up without it', async () => {
    await signUp('no@example.test', { marketing_opt_in: false })
    await signUp('admin-made@example.test', null)
    const { rows } = await db.query('select 1 from public.marketing_subscriptions')
    expect(rows).toHaveLength(0)
  })

  it('links a guest subscription to the new account instead of duplicating it', async () => {
    await subscribe('ada@example.test', 'footer')
    const id = await signUp('ada@example.test', { marketing_opt_in: true })
    const { rows } = await db.query<{ customer_id: string }>(
      'select customer_id from public.marketing_subscriptions',
    )
    expect(rows).toEqual([{ customer_id: id }])
    expect(await history('ada@example.test')).toEqual(['subscribed:footer'])
  })

  it('never re-subscribes someone who opted out by creating an account', async () => {
    await subscribe('ada@example.test')
    await rpc(db, anon, 'unsubscribe_marketing', [
      (await subscription('ada@example.test'))?.unsubscribe_token,
    ])
    await signUp('ada@example.test', { marketing_opt_in: true, marketing_prechecked: true })
    expect(await subscription('ada@example.test')).toMatchObject({ status: 'unsubscribed' })
  })

  it('links a subscription made while signed out to the existing account', async () => {
    const customer = await createUser(db, { email: 'member@example.test' })
    await subscribe('member@example.test')
    const own = await as(db, user(customer), (tx) =>
      tx.query<{ status: string }>('select status from public.marketing_subscriptions'),
    )
    expect(own.rows).toEqual([{ status: 'subscribed' }])
  })

  it('lets customers manage their preference from the account page', async () => {
    const customer = await createUser(db, { email: 'member@example.test' })
    expect(await rpc(db, user(customer), 'set_my_marketing_email', [true])).toBe('subscribed')
    expect(await rpc(db, user(customer), 'set_my_marketing_email', [false])).toBe('unsubscribed')
    expect(await rpc(db, user(customer), 'set_my_marketing_email', [true])).toBe('subscribed')
    expect(await history('member@example.test')).toEqual([
      'subscribed:account',
      'unsubscribed:account',
      'subscribed:account',
    ])
  })

  it('records the checkout opt-in with its source', async () => {
    await subscribe('ada@example.test', 'footer')
    await rpc(db, anon, 'unsubscribe_marketing', [
      (await subscription('ada@example.test'))?.unsubscribe_token,
    ])
    await createOrder(db, checkoutPayload({ marketing_opt_in: true }))
    expect(await history('ada@example.test')).toEqual([
      'subscribed:footer',
      'unsubscribed:unsubscribe_link',
      'subscribed:checkout',
    ])
  })
})
