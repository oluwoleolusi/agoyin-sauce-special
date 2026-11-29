// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { escapeHtml, renderEmail, type OrderDetails } from '../functions/_shared/email-templates'
import type { Rpc } from '../functions/_shared/http'
import {
  handleSendNotifications,
  type NotificationDeps,
} from '../functions/_shared/notifications-handler'
import { createResendSender, type SendEmail } from '../functions/_shared/resend'
import {
  PRODUCT,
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

function pgRpc(database: PGlite): Rpc {
  return async <T>(fn: string, args: Record<string, unknown>): Promise<T> =>
    as(database, service, async (tx) => {
      const names = Object.keys(args)
      const params = names.map((name, i) => `${name} => $${String(i + 1)}`).join(', ')
      const { rows } = await tx.query<{ r: T }>(
        `select public.${fn}(${params}) as r`,
        Object.values(args),
      )
      return rows[0]?.r as T
    })
}

const SECRET = 'test-cron-secret'
const post = (secret: string | null = SECRET) =>
  new Request('http://localhost/send-notifications', {
    method: 'POST',
    headers: secret ? { 'x-cron-secret': secret } : {},
  })

function deps(
  sendEmail: SendEmail | null,
  overrides: Partial<NotificationDeps> = {},
): NotificationDeps {
  return {
    rpc: pgRpc(db),
    sendEmail,
    from: 'Agoyin Sauce Special <orders@example.test>',
    replyTo: 'agoyinsaucespecial@gmail.com',
    cronSecret: SECRET,
    context: {
      businessName: 'Agoyin Sauce Special',
      siteUrl: 'https://shop.example.test',
      supportEmail: 'agoyinsaucespecial@gmail.com',
      supportPhone: '+234 907 951 7387',
    },
    log: () => undefined,
    ...overrides,
  }
}

const okSender = () => vi.fn<SendEmail>(() => Promise.resolve({ ok: true, id: 'msg_1' }))

async function events() {
  const { rows } = await db.query<{ event_type: string; status: string; attempts: number }>(
    'select event_type, status, attempts from public.notification_events order by id',
  )
  return rows
}

describe('transactional email queue', () => {
  it('queues order, dispatch, delivery, cancellation and refund emails once each', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const move = (id: string | undefined, to: string) =>
      rpc(db, user(operator), 'admin_update_order_status', [id, to, 'Workflow step'])
    const pod = await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }))
    await move(pod.order_id, 'ready_for_dispatch')
    await move(pod.order_id, 'dispatched')
    await move(pod.order_id, 'ready_for_dispatch')
    await move(pod.order_id, 'dispatched')
    await move(pod.order_id, 'delivered')
    const unpaid = await createOrder(db, checkoutPayload())
    await move(unpaid.order_id, 'cancelled')
    expect((await events()).map((e) => e.event_type)).toEqual([
      'order_placed',
      'order_dispatched',
      'order_delivered',
      'order_placed',
      'order_cancelled',
    ])
  })

  it('needs the shared secret, and leaves events queued until Resend is configured', async () => {
    await createOrder(db, checkoutPayload())
    expect((await handleSendNotifications(post(null), deps(okSender()))).status).toBe(401)
    expect((await handleSendNotifications(post('wrong'), deps(okSender()))).status).toBe(401)
    expect(
      (await handleSendNotifications(post(), deps(okSender(), { cronSecret: '' }))).status,
    ).toBe(401)
    expect((await handleSendNotifications(post(), deps(null))).status).toBe(503)
    expect((await handleSendNotifications(post(), deps(okSender(), { from: '' }))).status).toBe(503)
    expect(await events()).toEqual([{ event_type: 'order_placed', status: 'queued', attempts: 0 }])
  })

  it('sends each queued email once, with its idempotency key', async () => {
    await createOrder(
      db,
      checkoutPayload({
        items: [
          { product_id: PRODUCT.completeBundle, quantity: 1, options: { bean_type: 'drum' } },
        ],
        contact: { name: 'Ada <Customer>', email: 'ada@example.test', phone: '0803 123 4567' },
      }),
    )
    const send = okSender()
    const response = await handleSendNotifications(post(), deps(send))
    expect(await response.json()).toMatchObject({ claimed: 1, sent: 1 })
    expect(send).toHaveBeenCalledTimes(1)
    const [message, key] = send.mock.calls[0] ?? []
    expect(key).toMatch(/^order_placed:/)
    expect(message).toMatchObject({
      to: 'ada@example.test',
      from: 'Agoyin Sauce Special <orders@example.test>',
      replyTo: 'agoyinsaucespecial@gmail.com',
    })
    expect(message?.subject).toMatch(/We have received your order AGY-/)
    expect(message?.text).toContain('Bean type: Drum Beans')
    expect(message?.text).toContain('Total: ₦34,790')
    expect(message?.html).toContain('Ada &lt;Customer&gt;')
    expect(message?.html).not.toContain('<Customer>')
    expect(await events()).toEqual([{ event_type: 'order_placed', status: 'sent', attempts: 1 }])
    // Running again sends nothing more.
    await handleSendNotifications(post(), deps(send))
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('retries transient failures up to five attempts and records permanent ones', async () => {
    await createOrder(db, checkoutPayload())
    const transient = vi.fn<SendEmail>(() =>
      Promise.resolve({ ok: false, retryable: true, error: 'resend 500' }),
    )
    for (let i = 0; i < 5; i += 1) await handleSendNotifications(post(), deps(transient))
    expect(await events()).toEqual([{ event_type: 'order_placed', status: 'failed', attempts: 5 }])

    await createOrder(db, checkoutPayload())
    const permanent = vi.fn<SendEmail>(() =>
      Promise.resolve({ ok: false, retryable: false, error: 'resend 422' }),
    )
    await handleSendNotifications(post(), deps(permanent))
    expect((await events())[1]).toEqual({
      event_type: 'order_placed',
      status: 'failed',
      attempts: 1,
    })
  })

  it('never sends marketing email (not enabled)', async () => {
    await db.query(
      `insert into public.notification_events (event_type, category, recipient, idempotency_key)
       values ('newsletter', 'marketing', 'ada@example.test', 'newsletter:1')`,
    )
    const send = okSender()
    await handleSendNotifications(post(), deps(send))
    expect(send).not.toHaveBeenCalled()
    expect(await events()).toEqual([{ event_type: 'newsletter', status: 'skipped', attempts: 1 }])
  })

  it('does not let two runs claim the same event', async () => {
    await createOrder(db, checkoutPayload())
    const first = await rpc<unknown[]>(db, service, 'claim_notification_events', [10])
    const second = await rpc<unknown[]>(db, service, 'claim_notification_events', [10])
    expect(first).toHaveLength(1)
    expect(second).toHaveLength(0)
    await expect(rpc(db, anon, 'claim_notification_events', [10])).rejects.toThrow()
  })
})

describe('email templates', () => {
  const order: OrderDetails = {
    order_number: 'AGY-1',
    status: 'dispatched',
    payment_method: 'pay_on_delivery',
    payment_status: 'unpaid',
    contact_name: 'Ada',
    address_line1: '1 Road',
    address_line2: null,
    area: 'Yaba',
    state: 'Lagos',
    waybill_terminal: null,
    delivery: { method: 'doorstep', transit_min: 24, transit_max: 48, transit_unit: 'hours' },
    subtotal_kobo: 1253000,
    discount_kobo: 0,
    delivery_fee_kobo: 500000,
    total_kobo: 1753000,
    items: [],
  }
  const ctx = {
    businessName: 'Agoyin Sauce Special',
    siteUrl: 'https://x.test',
    supportEmail: null,
    supportPhone: null,
  }

  it('covers every required transactional event', () => {
    for (const event of [
      'order_placed',
      'payment_confirmed',
      'order_dispatched',
      'order_delivered',
      'order_cancelled',
      'order_refunded',
    ]) {
      expect(renderEmail(event, order, ctx)?.subject).toContain('AGY-1')
    }
    expect(renderEmail('unknown', order, ctx)).toBeNull()
  })

  it('reminds POD customers to pay in full and that quantities cannot change at the door', () => {
    const text = renderEmail('order_dispatched', order, ctx)?.text ?? ''
    expect(text).toContain('₦17,530')
    expect(text).toContain('Quantities cannot be reduced or exchanged at the door')
  })

  it('names the waybill terminal for interstate orders', () => {
    const text =
      renderEmail(
        'order_dispatched',
        { ...order, delivery: { method: 'waybill' }, waybill_terminal: 'Jibowu Park' },
        ctx,
      )?.text ?? ''
    expect(text).toContain('collect at Jibowu Park')
  })

  it('escapes HTML', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    )
  })
})

describe('Resend client', () => {
  it('posts to Resend with the API key and idempotency key, and classifies failures', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(JSON.stringify({ id: 'abc' }), { status: 200 })),
    )
    const send = createResendSender('re_test_key', fetchImpl)
    const message = { from: 'a@x.test', to: 'b@y.test', subject: 'S', html: '<p>h</p>', text: 't' }
    expect(await send(message, 'order_placed:1')).toEqual({ ok: true, id: 'abc' })
    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(url).toBe('https://api.resend.com/emails')
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer re_test_key',
      'Idempotency-Key': 'order_placed:1',
    })
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '{}')).toMatchObject({
      to: ['b@y.test'],
      subject: 'S',
    })

    fetchImpl.mockResolvedValueOnce(new Response('{}', { status: 503 }))
    expect(await send(message, 'k')).toMatchObject({ ok: false, retryable: true })
    fetchImpl.mockResolvedValueOnce(new Response('{"message":"bad"}', { status: 422 }))
    expect(await send(message, 'k')).toMatchObject({ ok: false, retryable: false })
  })
})

describe('marketing consent', () => {
  async function optIn(email = 'ada@example.test') {
    await createOrder(
      db,
      checkoutPayload({
        marketing_opt_in: true,
        contact: { name: 'Ada', email, phone: '0803 123 4567' },
      }),
    )
    const { rows } = await db.query<{ unsubscribe_token: string }>(
      'select unsubscribe_token from public.marketing_subscriptions where address = $1',
      [email],
    )
    return rows[0]?.unsubscribe_token
  }

  it('is not recorded unless the customer opts in', async () => {
    await createOrder(db, checkoutPayload())
    const { rows } = await db.query('select * from public.marketing_subscriptions')
    expect(rows).toHaveLength(0)
  })

  it('lets anyone with the email link unsubscribe, and nothing else', async () => {
    const token = await optIn()
    expect(await rpc(db, anon, 'unsubscribe_marketing', ['not-a-token'])).toBe(false)
    expect(await rpc(db, anon, 'unsubscribe_marketing', [crypto.randomUUID()])).toBe(false)
    expect(await rpc(db, anon, 'unsubscribe_marketing', [token])).toBe(true)
    const { rows } = await db.query<{ status: string }>(
      'select status from public.marketing_subscriptions',
    )
    expect(rows).toEqual([{ status: 'unsubscribed' }])
    // Anonymous visitors cannot read subscriptions.
    const visible = await as(db, anon, (tx) =>
      tx.query('select * from public.marketing_subscriptions'),
    )
    expect(visible.rows).toHaveLength(0)
  })

  it('lets a signed-in customer change their own email preference', async () => {
    const customer = await createUser(db, { email: 'cust@example.test' })
    expect(await rpc(db, user(customer), 'set_my_marketing_email', [true])).toBe('subscribed')
    expect(await rpc(db, user(customer), 'set_my_marketing_email', [false])).toBe('unsubscribed')
    const { rows } = await db.query<{ status: string; customer_id: string }>(
      `select status, customer_id from public.marketing_subscriptions where address = 'cust@example.test'`,
    )
    expect(rows).toEqual([{ status: 'unsubscribed', customer_id: customer }])
    await expect(rpc(db, anon, 'set_my_marketing_email', [true])).rejects.toThrow()
  })
})

describe('approved catalogue data (2026-11-29)', () => {
  it('confirms Kitchen Power at ₦15,650 per litre, online payment only', async () => {
    const { rows } = await db.query<{ price: number; confirmed: boolean; pod: boolean }>(
      `select unit_price_kobo::int as price, price_confirmed as confirmed, pod_allowed as pod
         from public.products where id = $1`,
      [PRODUCT.sauceLitre],
    )
    expect(rows[0]).toEqual({ price: 1565000, confirmed: true, pod: false })
  })

  it('publishes the approved ingredients, shelf life and storage wording for the sauce', async () => {
    const { rows } = await db.query<{
      ingredients: string
      shelf_life: string
      storage_info: string
    }>('select ingredients, shelf_life, storage_info from public.products where id = any($1)', [
      [PRODUCT.sauce800g, PRODUCT.sauceLitre],
    ])
    for (const row of rows) {
      expect(row).toEqual({
        ingredients: 'Chilli peppers, palm oil, onions, salt and seasoning.',
        shelf_life: '3 months',
        storage_info: 'Store in a cool place and refrigerate after opening.',
      })
    }
    const all = await db.query<{ text: string }>(
      `select concat_ws(' ', description, ingredients, storage_info, shelf_life) as text from public.products`,
    )
    expect(all.rows.some((r) => /freez/i.test(r.text))).toBe(false)
    expect(all.rows.some((r) => /allergen[- ]free/i.test(r.text))).toBe(false)
  })

  it('shows the 3-jar bundle against the price of three single jars', async () => {
    const { rows } = await db.query<{ price: number; compare: number }>(
      'select unit_price_kobo::int as price, compare_at_price_kobo::int as compare from public.products where id = $1',
      [PRODUCT.threeJarBundle],
    )
    expect(rows[0]).toEqual({ price: 3561800, compare: 3759000 })
    expect(3759000 - 3561800).toBe(197200)
  })

  it('requires a bean type on the standalone beans', async () => {
    const q = await rpc<{ errors: { code: string }[] }>(db, anon, 'quote_order', [
      checkoutPayload({ items: [{ product_id: PRODUCT.beans, quantity: 1 }] }),
    ])
    expect(q.errors.map((e) => e.code)).toContain('option_required')
  })
})
