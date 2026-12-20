// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  escapeHtml,
  renderApplicationEmail,
  renderEmail,
  type OrderDetails,
} from '../functions/_shared/email-templates'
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
  supplyFrom,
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
    // goodsBack: answers "did the goods come back?" when moving back after dispatch.
    const move = (id: string | undefined, to: string, goodsBack: boolean | null = null) =>
      rpc(db, user(operator), 'admin_update_order_status', [
        id,
        to,
        'Workflow step',
        goodsBack,
        null,
      ])
    const pod = await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }))
    await move(pod.order_id, 'ready_for_dispatch')
    await supplyFrom(db, pod.order_id)
    await move(pod.order_id, 'dispatched')
    await move(pod.order_id, 'ready_for_dispatch', true)
    await move(pod.order_id, 'dispatched')
    await move(pod.order_id, 'delivered')
    const unpaid = await createOrder(db, checkoutPayload())
    await move(unpaid.order_id, 'cancelled')
    expect((await events()).map((e) => e.event_type)).toEqual([
      'order_placed',
      'business_new_order', // POD orders notify the business at once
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
    // Not subscribed: skipped before it is even claimed.
    expect(await events()).toEqual([{ event_type: 'newsletter', status: 'skipped', attempts: 0 }])
  })

  it('does not send marketing email even to subscribers (category not enabled)', async () => {
    await rpc(db, anon, 'subscribe_marketing_email', ['ada@example.test', 'footer', 'test-v1'])
    await db.query(
      `insert into public.notification_events (event_type, category, recipient, idempotency_key)
       values ('newsletter', 'marketing', 'ada@example.test', 'newsletter:2')`,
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

describe('business order notification', () => {
  const BUSINESS = 'agoyinsaucespecial@gmail.com'
  const podPayload = (overrides: Record<string, unknown> = {}) =>
    checkoutPayload({ payment_method: 'pay_on_delivery', ...overrides })
  async function businessEvents() {
    const { rows } = await db.query<{
      recipient: string
      order_id: string
      idempotency_key: string
    }>(
      `select recipient, order_id, idempotency_key from public.notification_events
        where event_type = 'business_new_order' order by id`,
    )
    return rows
  }
  const reference = 'AGY-TEST-REF'
  async function verify(total: number) {
    return rpc(db, service, 'apply_paystack_verification', [
      reference,
      'success',
      total,
      'NGN',
      null,
      'card',
      'Approved',
      `tx-${reference}`,
    ])
  }

  it('tells the business about a Pay on Delivery order as soon as it is placed', async () => {
    const order = await createOrder(db, podPayload())
    expect(await businessEvents()).toEqual([
      {
        recipient: BUSINESS,
        order_id: order.order_id,
        idempotency_key: `business_new_order:${String(order.order_id)}`,
      },
    ])
  })

  it('tells the business about an online order only once payment is verified, once', async () => {
    const order = await createOrder(db, checkoutPayload())
    expect(await businessEvents()).toEqual([])
    await rpc(db, service, 'create_payment_attempt', [order.order_id, reference])
    expect(await verify(order.total_kobo ?? 0)).toBe('applied_success')
    // A replayed verification (e.g. a duplicate webhook) changes nothing.
    expect(await verify(order.total_kobo ?? 0)).toBe('already_applied')
    expect((await businessEvents()).map((e) => e.order_id)).toEqual([order.order_id])
  })

  it('uses the editable setting for the recipient, and can be switched off', async () => {
    await db.query(
      `update public.app_settings set value = '"orders@example.test"' where key = 'business_notification_email'`,
    )
    await createOrder(db, podPayload())
    await db.query(
      `update public.app_settings set value = '""' where key = 'business_notification_email'`,
    )
    await createOrder(db, podPayload())
    expect((await businessEvents()).map((e) => e.recipient)).toEqual(['orders@example.test'])
  })

  it('sends the customer and the business separate emails with the right content', async () => {
    await createOrder(
      db,
      podPayload({
        items: [
          { product_id: PRODUCT.survivalBundle, quantity: 1, options: { bean_type: 'oloyin' } },
        ],
        contact: { name: 'Ada Customer', email: 'ada@example.test', phone: '0803 123 4567' },
        delivery: {
          state: 'Lagos',
          area: 'Yaba',
          address_line1: '12 Example Street',
          notes: 'Blue gate',
        },
      }),
    )
    const send = okSender()
    const response = await handleSendNotifications(post(), deps(send))
    expect(await response.json()).toMatchObject({ claimed: 2, sent: 2 })
    const byRecipient = new Map(send.mock.calls.map(([message]) => [message.to, message]))
    const customer = byRecipient.get('ada@example.test')
    const business = byRecipient.get(BUSINESS)
    expect(customer?.subject).toMatch(/^We have received your order AGY-/)
    expect(business?.subject).toMatch(/^New order AGY-\d+: ₦26,940 \(Pay on Delivery\)$/)
    expect(business?.text).toContain('Customer: Ada Customer · +2348031234567 · ada@example.test')
    expect(business?.text).toContain('Doorstep: 12 Example Street, Yaba, Lagos')
    expect(business?.text).toContain('Delivery notes: Blue gate')
    expect(business?.text).toContain('Bean type: Oloyin (Honey) Beans')
    expect(business?.text).toContain('https://shop.example.test/admin/orders')
    expect(business?.text).not.toContain('Questions?')
    expect(business?.html).not.toContain('Questions?')
  })

  it('never reports a failed send as sent, and keeps customer details out of logs', async () => {
    await createOrder(
      db,
      podPayload({ contact: { name: 'Ada', email: 'ada@example.test', phone: '0803 123 4567' } }),
    )
    // Resend's testing sender refuses anyone but the account owner (403, not retryable).
    const send = vi.fn<SendEmail>((message) =>
      Promise.resolve(
        message.to === BUSINESS
          ? { ok: true, id: 'msg_b' }
          : {
              ok: false,
              retryable: false,
              error: `resend 403: You can only send testing emails to your own email address (${BUSINESS}). Refused ${message.to}, +2348031234567`,
            },
      ),
    )
    const logs: unknown[] = []
    const response = await handleSendNotifications(
      post(),
      deps(send, { log: (message, detail) => logs.push({ message, detail }) }),
    )
    expect(await response.json()).toMatchObject({ claimed: 2, sent: 1, failed: 1 })
    const { rows } = await db.query<{
      event_type: string
      status: string
      last_error: string | null
    }>('select event_type, status, last_error from public.notification_events order by id')
    expect(rows.map((r) => [r.event_type, r.status])).toEqual([
      ['order_placed', 'failed'],
      ['business_new_order', 'sent'],
    ])
    expect(rows[0]?.last_error).toBe(
      'resend 403: You can only send testing emails to your own email address ([email]). Refused [email], [number]',
    )
    const logged = JSON.stringify(logs)
    expect(logged).not.toContain('ada@example.test')
    expect(logged).not.toContain('2348031234567')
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

describe('application emails', () => {
  it('sends a staff invitation with the roles and how to accept, and no password', async () => {
    const admin = await createUser(db, { email: 'owner@example.test', roles: ['super_admin'] })
    await rpc(db, user(admin), 'admin_invite_staff', [
      'new.staff@example.test',
      ['order_operator', 'finance_operator'],
    ])
    const send = okSender()
    const response = await handleSendNotifications(post(), deps(send))
    expect(await response.json()).toMatchObject({ claimed: 1, sent: 1 })
    const mail = send.mock.calls[0]?.[0]
    expect(mail).toMatchObject({
      to: 'new.staff@example.test',
      subject: 'You have been invited to the Agoyin Sauce Special admin team',
    })
    expect(mail?.text).toContain('as: Order operator, Finance')
    expect(mail?.text).toContain(
      'sign in at https://shop.example.test/account with this email address',
    )
    expect(mail?.text).not.toMatch(/password:/i)
  })

  it('sends application emails from their payload, keeping internal notes out', async () => {
    const admin = await createUser(db, { roles: ['super_admin'] })
    const applicant = await createUser(db, { email: 'bisi@example.test' })
    const appId = await rpc<string>(db, user(applicant), 'apply_for_business', [
      {
        business_name: 'TEST <Kitchen>',
        applicant_name: 'Bisi',
        business_type: 'Restaurant',
        phone: '0803 555 0101',
        state: 'Lagos',
      },
    ])
    await rpc(db, user(admin), 'admin_review_business_application', [
      appId,
      'more_info',
      'Please send your CAC number',
    ])
    const send = okSender()
    const response = await handleSendNotifications(post(), deps(send))
    expect(await response.json()).toMatchObject({ claimed: 2, sent: 2 })
    const [inbox, applicantMail] = send.mock.calls.map((c) => c[0])
    expect(inbox).toMatchObject({ to: 'agoyinsaucespecial@gmail.com' })
    expect(inbox?.subject).toBe('New wholesale application: TEST <Kitchen>')
    expect(inbox?.text).toContain('https://shop.example.test/admin/wholesale')
    expect(inbox?.html).toContain('TEST &lt;Kitchen&gt;')
    expect(applicantMail).toMatchObject({ to: 'bisi@example.test' })
    expect(applicantMail?.text).toContain('Our message: Please send your CAC number')
    expect(applicantMail?.text).toContain('https://shop.example.test/account/business')
    expect(applicantMail?.text).not.toContain('0803') // no internal contact details echoed back
  })

  it('renders every application event and nothing for unknown ones', () => {
    const ctx = deps(null).context
    for (const event of [
      'affiliate_application_received',
      'affiliate_application_approved',
      'affiliate_application_rejected',
      'business_application_received',
      'business_application_approved',
      'business_application_rejected',
      'business_application_more_info_requested',
    ]) {
      const email = renderApplicationEmail(event, { name: 'Ada', message: 'Reason' }, ctx)
      expect(email?.subject.length).toBeGreaterThan(5)
      expect(email?.text).toContain('https://shop.example.test/')
    }
    expect(renderApplicationEmail('order_placed', {}, ctx)).toBeNull()
    expect(
      renderApplicationEmail('affiliate_application_approved', { message: 'internal' }, ctx)?.text,
    ).not.toContain('internal')
  })
})

describe('welcome, gift and attention emails', () => {
  const ctx = {
    businessName: 'Agoyin Sauce Special',
    siteUrl: 'https://x.test',
    supportEmail: 'help@x.test',
    supportPhone: '+234 907 951 7387',
  }
  const welcomes = async () =>
    (
      await db.query<{ recipient: string; payload: { name?: string } }>(
        "select recipient, payload from public.notification_events where event_type = 'welcome' order by id",
      )
    ).rows

  it('welcomes an email account once, when Supabase confirms its address', async () => {
    const { rows } = await db.query<{ id: string }>(
      'insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values (\'New@Example.test\', null, \'{"full_name":"Ada Obi"}\') returning id',
    )
    expect(await welcomes()).toEqual([]) // not yet confirmed
    await db.query('update auth.users set email_confirmed_at = now() where id = $1', [rows[0]?.id])
    await db.query('update auth.users set email_confirmed_at = now() where id = $1', [rows[0]?.id])
    expect(await welcomes()).toEqual([
      { recipient: 'new@example.test', payload: { name: 'Ada Obi' } },
    ])
  })

  it('welcomes Google accounts at creation, and never existing or email-created ones', async () => {
    await createUser(db) // confirmed email account created directly: not welcomed
    await db.query(
      `insert into auth.users (email, raw_app_meta_data) values ('ada@gmail.example', '{"provider":"google"}')`,
    )
    expect((await welcomes()).map((w) => w.recipient)).toEqual(['ada@gmail.example'])
  })

  it('sends queued welcome and attention emails through the sender, once each', async () => {
    await db.query(
      `insert into auth.users (email, raw_app_meta_data) values ('g@example.test', '{"provider":"google"}')`,
    )
    const order = await createOrder(db, checkoutPayload())
    await db.query("update public.orders set needs_attention = 'stock_shortfall' where id = $1", [
      order.order_id,
    ])
    const send = okSender()
    await handleSendNotifications(post(), deps(send))
    await handleSendNotifications(post(), deps(send))
    const sent = send.mock.calls.map(([m]) => [m.to, m.subject])
    expect(sent).toContainEqual(['g@example.test', 'Welcome to Agoyin Sauce Special'])
    expect(sent.filter(([, subject]) => subject?.endsWith('needs attention'))).toHaveLength(1)
    expect(sent.filter(([, subject]) => subject?.startsWith('Welcome'))).toHaveLength(1)
  })

  it('renders the welcome email with a shop button and support details', () => {
    const email = renderApplicationEmail('welcome', {}, ctx)
    expect(email?.subject).toBe('Welcome to Agoyin Sauce Special')
    expect(email?.text).toContain('Hello,')
    expect(email?.text).toContain('Visit the shop: https://x.test/shop')
    expect(email?.html).toContain('href="https://x.test/shop"')
    expect(email?.html).toContain('+234 907 951 7387')
    expect(email?.html).toContain('https://x.test/brand/logo-96.png')
  })

  it('emails the business once per new attention flag, never for clearing', async () => {
    const order = await createOrder(db, checkoutPayload())
    const flag = (value: string | null) =>
      db.query('update public.orders set needs_attention = $2 where id = $1', [
        order.order_id,
        value,
      ])
    await flag('payment_amount_mismatch')
    await flag('payment_amount_mismatch')
    await flag('payment_amount_mismatch; duplicate_payment:REF-2')
    await flag('duplicate_payment:REF-2')
    await flag(null)
    const { rows } = await db.query<{ recipient: string; payload: { flags: string } }>(
      "select recipient, payload from public.notification_events where event_type = 'business_order_attention' order by id",
    )
    expect(rows.map((r) => r.payload.flags)).toEqual([
      'payment_amount_mismatch',
      'payment_amount_mismatch; duplicate_payment:REF-2',
    ])
    expect(rows[0]?.recipient).toBe('agoyinsaucespecial@gmail.com')
  })

  it('returns the order date, flags and gift details to the email sender only', async () => {
    const order = await createOrder(db, checkoutPayload())
    await db.query(
      `insert into public.order_gift_details (order_id, deliver_to, recipient_name, recipient_phone_e164, sender_name, message)
       values ($1, 'recipient', 'Mama Tunde', '+2348030000000', 'Ada', 'Merry Christmas!')`,
      [order.order_id],
    )
    const details = await pgRpc(db)<OrderDetails>('order_details_for_notification', {
      p_order_id: order.order_id,
    })
    expect(details.created_at).toBeTruthy()
    expect(details.gift).toMatchObject({
      recipient_name: 'Mama Tunde',
      message: 'Merry Christmas!',
    })
    await expect(
      rpc(db, anon, 'order_details_for_notification', [order.order_id]),
    ).rejects.toThrow()
  })

  const giftOrder: OrderDetails = {
    order_number: 'AGY-9',
    created_at: '2026-12-12T10:00:00+01:00',
    status: 'payment_confirmed',
    payment_method: 'paystack',
    payment_status: 'paid',
    contact_name: 'Ada',
    email: 'ada@example.test',
    phone_e164: '+2348031111111',
    address_line1: '2 Close',
    address_line2: null,
    area: 'Ikeja',
    state: 'Lagos',
    waybill_terminal: null,
    delivery: { method: 'doorstep', transit_min: 24, transit_max: 48, transit_unit: 'hours' },
    subtotal_kobo: 3185000,
    discount_kobo: 0,
    delivery_fee_kobo: 0,
    total_kobo: 3185000,
    items: [
      {
        name: 'Taste of Home Christmas Gift Set',
        unit_label: 'item',
        quantity: 1,
        line_total_kobo: 3185000,
        options: [],
      },
    ],
    gift: {
      deliver_to: 'recipient',
      recipient_name: 'Mama Tunde',
      recipient_phone_e164: '+2348030000000',
      sender_name: 'Ada',
      message: 'Merry Christmas!',
      message_help: false,
      help_relationship: null,
      help_message: null,
      help_occasion: null,
    },
  }

  it('shows gift details, date and payment to the customer without the recipient phone', () => {
    const email = renderEmail('payment_confirmed', giftOrder, ctx)
    expect(email?.text).toContain('Gift for Mama Tunde: we will deliver it to them, from Ada.')
    expect(email?.text).toContain('Card message: “Merry Christmas!”')
    expect(email?.text).toContain('Order date: 12 December 2026')
    expect(email?.text).toContain('Payment: Paid')
    expect(email?.text).not.toContain('2348030000000')
  })

  it('gives the business everything needed to prepare a gift order', () => {
    const email = renderEmail('business_new_order', giftOrder, ctx)
    expect(email?.subject).toBe('New gift order AGY-9: ₦31,850 (paid online)')
    expect(email?.text).toContain('Recipient: Mama Tunde · +2348030000000')
    expect(email?.text).toContain('Sender (name on the card): Ada')
    expect(email?.text).toContain('Card message (write exactly): “Merry Christmas!”')
    expect(email?.text).not.toContain('Questions? Reply')
  })

  it('renders processing and attention emails; attention needs a flag', () => {
    expect(renderEmail('order_processing', giftOrder, ctx)?.subject).toBe(
      'We are preparing your order AGY-9',
    )
    expect(renderEmail('business_order_attention', giftOrder, ctx)).toBeNull()
    const alert = renderEmail(
      'business_order_attention',
      { ...giftOrder, needs_attention: 'payment_amount_mismatch; duplicate_payment:R1' },
      ctx,
    )
    expect(alert?.subject).toBe('Order AGY-9 needs attention')
    expect(alert?.text).toContain('• Payment amount does not match the order total')
    expect(alert?.text).toContain('• Duplicate payment (R1)')
  })
})
