// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleCheckout, type CheckoutDeps } from '../functions/_shared/checkout-handler'
import type { Rpc } from '../functions/_shared/http'
import {
  createPaystackClient,
  verifyPaystackSignature,
  type PaystackClient,
  type PaystackTransaction,
} from '../functions/_shared/paystack'
import { handlePaystackWebhook } from '../functions/_shared/webhook-handler'
import { PRODUCT, as, checkoutPayload, createTestDb, service } from './helpers/db'

const SECRET = 'sk_test_dummy_secret_for_tests_only'
const sign = (body: string) => createHmac('sha512', SECRET).update(body).digest('hex')

let db: PGlite

/** rpc() over PGlite as the service role, using named arguments like PostgREST. */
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

function fakePaystack(overrides: Partial<PaystackTransaction> = {}) {
  const initialize = vi.fn((params: { reference: string }) =>
    Promise.resolve({
      authorizationUrl: `https://checkout.paystack.test/${params.reference}`,
      accessCode: 'ac_1',
    }),
  )
  const verify = vi.fn((reference: string) =>
    Promise.resolve({
      id: 987,
      status: 'success',
      reference,
      amount: 3006000,
      currency: 'NGN',
      paid_at: new Date().toISOString(),
      channel: 'card',
      gateway_response: 'Approved',
      ...overrides,
    }),
  )
  return { initialize, verify } satisfies PaystackClient
}

function checkoutDeps(paystack: PaystackClient | null, userId: string | null = null): CheckoutDeps {
  return {
    rpc: pgRpc(db),
    paystack,
    getUserId: () => Promise.resolve(userId),
    appBaseUrl: 'http://localhost:5173',
    allowedOrigins: ['http://localhost:5173'],
  }
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://fn.test/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

function webhookRequest(payload: unknown, signature?: string) {
  const body = JSON.stringify(payload)
  return new Request('https://fn.test/paystack-webhook', {
    method: 'POST',
    headers: { 'x-paystack-signature': signature ?? sign(body) },
    body,
  })
}

beforeEach(async () => {
  db = await createTestDb()
})

describe('Paystack signature verification', () => {
  it('accepts a correct HMAC-SHA512 signature and rejects anything else', async () => {
    const body = '{"event":"charge.success"}'
    expect(await verifyPaystackSignature(body, sign(body), SECRET)).toBe(true)
    expect(await verifyPaystackSignature(body, sign(body).toUpperCase(), SECRET)).toBe(true)
    expect(await verifyPaystackSignature(body + ' ', sign(body), SECRET)).toBe(false)
    expect(await verifyPaystackSignature(body, sign('other'), SECRET)).toBe(false)
    expect(await verifyPaystackSignature(body, null, SECRET)).toBe(false)
    expect(await verifyPaystackSignature(body, sign(body), '')).toBe(false)
  })
})

describe('Paystack client', () => {
  it('sends the secret key server-side and the amount in kobo', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            status: true,
            message: 'ok',
            data: { authorization_url: 'u', access_code: 'a' },
          }),
        ),
      ),
    )
    const client = createPaystackClient(SECRET, fetchMock)
    await client.initialize({
      email: 'a@b.test',
      amountKobo: 3006000,
      reference: 'R1',
      callbackUrl: 'http://x',
    })
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('https://api.paystack.co/transaction/initialize')
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${SECRET}`)
    expect(JSON.parse(init?.body as string)).toMatchObject({
      amount: 3006000,
      currency: 'NGN',
      reference: 'R1',
    })
  })

  it('throws on a failed API response', async () => {
    const fetchMock = () =>
      Promise.resolve(
        new Response(JSON.stringify({ status: false, message: 'Invalid key' }), { status: 401 }),
      )
    const client = createPaystackClient(SECRET, fetchMock)
    await expect(client.verify('R1')).rejects.toThrow('Invalid key')
  })
})

describe('checkout function', () => {
  it('creates an order and returns a Paystack authorization URL for the server total', async () => {
    const paystack = fakePaystack()
    const payload = { action: 'create', ...checkoutPayload() }
    const response = await handleCheckout(post(payload), checkoutDeps(paystack))
    const body = (await response.json()) as Record<string, string>
    expect(response.status).toBe(200)
    expect(body.next).toBe('redirect')
    expect(body.authorization_url).toMatch(/^https:\/\/checkout\.paystack\.test\/AGY-/)
    expect(paystack.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ amountKobo: 3006000, email: 'ada@example.test' }),
    )
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173')
  })

  it('links the browser cart to the order it becomes', async () => {
    const cartId = crypto.randomUUID()
    await db.query(
      `insert into public.carts (id, items, item_count, subtotal_kobo) values ($1, '[{"product_id":"x"}]', 1, 1)`,
      [cartId],
    )
    const payload = {
      action: 'create',
      ...checkoutPayload({ payment_method: 'pay_on_delivery' }),
      cart_id: cartId,
    }
    const response = await handleCheckout(post(payload), checkoutDeps(fakePaystack()))
    expect(response.status).toBe(200)
    const { rows } = await db.query<{ converted: boolean }>(
      'select converted_order_id is not null as converted from public.carts where id = $1',
      [cartId],
    )
    expect(rows[0]?.converted).toBe(true)
  })

  it('drops client-supplied prices and totals', async () => {
    const paystack = fakePaystack()
    const payload = {
      action: 'create',
      ...checkoutPayload({
        items: [{ product_id: PRODUCT.sauce800g, quantity: 1, unit_price_kobo: 100 }],
      }),
      total_kobo: 100,
      amount: 100,
    }
    await handleCheckout(post(payload), checkoutDeps(paystack))
    expect(paystack.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ amountKobo: 1253000 + 500000 }),
    )
  })

  it('forwards bean type choices and the waybill terminal to the order', async () => {
    const paystack = fakePaystack()
    const payload = {
      action: 'create',
      ...checkoutPayload({
        items: [
          { product_id: PRODUCT.survivalBundle, quantity: 1, options: { bean_type: 'oloyin' } },
        ],
        delivery: {
          state: 'Kano',
          area: 'Fagge',
          address_line1: '1 Example Road',
          waybill_terminal: 'Example Motor Park',
        },
      }),
    }
    const response = await handleCheckout(post(payload), checkoutDeps(paystack))
    expect(response.status).toBe(200)
    expect(paystack.initialize).toHaveBeenCalledWith(
      // 3.8 kg to Kano (Longest, above 2 kg up to 5 kg): ₦10,000.
      expect.objectContaining({ amountKobo: 2194000 + 1000000 }),
    )
    const order = await db.query<{ terminal: string; bean: string }>(
      `select o.waybill_terminal as terminal, i.selected_options->0->>'value_label' as bean
         from public.orders o join public.order_items i on i.order_id = o.id`,
    )
    expect(order.rows).toEqual([{ terminal: 'Example Motor Park', bean: 'Oloyin (Honey) Beans' }])
  })

  it('charges Paystack the Christmas Kitchen Power total: 8 litres at ₦15,000, free delivery', async () => {
    await db.query(
      "update public.campaign_offers set is_active = true, starts_at = now() - interval '1 day', ends_at = now() + interval '1 day'",
    )
    const paystack = fakePaystack()
    const payload = {
      action: 'create',
      ...checkoutPayload({
        items: [{ product_id: PRODUCT.sauceLitre, quantity: 8, unit_price_kobo: 1 }],
      }),
      total_kobo: 1,
    }
    const response = await handleCheckout(post(payload), checkoutDeps(paystack))
    expect(response.status).toBe(200)
    expect(paystack.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ amountKobo: 12000000 }),
    )
  })

  it('forwards Christmas gift details to the order', async () => {
    await db.query(
      "update public.campaign_offers set is_active = true, starts_at = now() - interval '1 day', ends_at = now() + interval '1 day'",
    )
    const { rows } = await db.query<{ id: string }>(
      "select id from public.products where sku = 'GIFT-TASTE-OF-HOME'",
    )
    const paystack = fakePaystack()
    const payload = {
      action: 'create',
      ...checkoutPayload({ items: [{ product_id: rows[0]?.id, quantity: 1 }] }),
      gift: { deliver_to: 'sender', recipient_name: 'Mr Bello', sender_name: 'Ada', message: 'Hi' },
    }
    const response = await handleCheckout(post(payload), checkoutDeps(paystack))
    expect(response.status).toBe(200)
    // The gift set price with free delivery.
    expect(paystack.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ amountKobo: 3185000 }),
    )
    const saved = await db.query('select recipient_name from public.order_gift_details')
    expect(saved.rows).toEqual([{ recipient_name: 'Mr Bello' }])
  })

  it('passes wholesale pricing to the database, which refuses it without a business account', async () => {
    const paystack = fakePaystack()
    const wholesale = {
      action: 'create',
      ...checkoutPayload({
        pricing_context: 'wholesale',
        items: [{ product_id: PRODUCT.sauce800g, quantity: 12 }],
      }),
    }
    const refused = await handleCheckout(post(wholesale), checkoutDeps(paystack))
    expect(refused.status).toBe(422)
    const body = (await refused.json()) as { errors: { code: string }[] }
    expect(body.errors.map((e) => e.code)).toContain('wholesale_not_allowed')
    // Anything other than 'wholesale' is treated as retail.
    const other = await handleCheckout(
      post({ ...wholesale, pricing_context: 'staff', idempotency_key: crypto.randomUUID() }),
      checkoutDeps(paystack),
    )
    expect(other.status).toBe(200)
    expect(paystack.initialize).toHaveBeenCalledTimes(1)
  })

  it('returns 422 with validation errors and does not call Paystack', async () => {
    const paystack = fakePaystack()
    const payload = {
      action: 'create',
      ...checkoutPayload({ items: [{ product_id: PRODUCT.sauceLitre, quantity: 2 }] }),
    }
    const response = await handleCheckout(post(payload), checkoutDeps(paystack))
    expect(response.status).toBe(422)
    const body = (await response.json()) as { errors: { code: string }[] }
    expect(body.errors.map((e) => e.code)).toContain('below_minimum')
    expect(paystack.initialize).not.toHaveBeenCalled()
  })

  it('handles a double-submitted checkout without creating a second order', async () => {
    const paystack = fakePaystack()
    const payload = { action: 'create', ...checkoutPayload() }
    await handleCheckout(post(payload), checkoutDeps(paystack))
    const second = await handleCheckout(post(payload), checkoutDeps(paystack))
    expect(second.status).toBe(200)
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.orders')
    expect(rows[0]?.n).toBe(1)
  })

  it('refuses online payment when Paystack is not configured', async () => {
    const response = await handleCheckout(
      post({ action: 'create', ...checkoutPayload() }),
      checkoutDeps(null),
    )
    expect(response.status).toBe(503)
  })

  it('rejects malformed requests', async () => {
    const deps = checkoutDeps(fakePaystack())
    expect((await handleCheckout(post('not json'), deps)).status).toBe(400)
    expect(
      (await handleCheckout(post({ action: 'create', idempotency_key: 'short' }), deps)).status,
    ).toBe(400)
    expect((await handleCheckout(post({ action: 'other' }), deps)).status).toBe(400)
    expect(
      (await handleCheckout(new Request('https://fn.test', { method: 'GET' }), deps)).status,
    ).toBe(405)
  })

  it('lets a guest retry payment with their order token only', async () => {
    const paystack = fakePaystack()
    const payload = { action: 'create', ...checkoutPayload() }
    const first = (await (
      await handleCheckout(post(payload), checkoutDeps(paystack))
    ).json()) as Record<string, string>
    const retry = await handleCheckout(
      post({ action: 'retry_payment', order_number: first.order_number, token: first.token }),
      checkoutDeps(paystack),
    )
    expect(retry.status).toBe(200)
    expect(paystack.initialize).toHaveBeenCalledTimes(2)
    const wrong = await handleCheckout(
      post({
        action: 'retry_payment',
        order_number: first.order_number,
        token: crypto.randomUUID(),
      }),
      checkoutDeps(paystack),
    )
    expect(wrong.status).toBe(404)
  })
})

describe('Paystack webhook', () => {
  async function pendingOrder() {
    const paystack = fakePaystack()
    const response = await handleCheckout(
      post({ action: 'create', ...checkoutPayload() }),
      checkoutDeps(paystack),
    )
    const body = (await response.json()) as { order_number: string; reference: string }
    return body
  }

  async function orderStatus(orderNumber: string) {
    const { rows } = await db.query<{ status: string; payment_status: string }>(
      'select status, payment_status from public.orders where order_number = $1',
      [orderNumber],
    )
    return rows[0]
  }

  it('rejects unsigned or wrongly signed requests without recording them', async () => {
    const deps = { rpc: pgRpc(db), paystack: fakePaystack(), secretKey: SECRET }
    const res = await handlePaystackWebhook(
      webhookRequest({ event: 'charge.success', data: { id: 1, reference: 'X' } }, 'bad'),
      deps,
    )
    expect(res.status).toBe(401)
    const { rows } = await db.query('select * from public.payment_events')
    expect(rows).toHaveLength(0)
  })

  it('marks the order paid only after re-verifying with Paystack', async () => {
    const { order_number, reference } = await pendingOrder()
    const paystack = fakePaystack()
    const deps = { rpc: pgRpc(db), paystack, secretKey: SECRET }
    // Webhook payload claims a tiny amount; the verified transaction is what counts.
    const res = await handlePaystackWebhook(
      webhookRequest({ event: 'charge.success', data: { id: 555, reference, amount: 1 } }),
      deps,
    )
    expect(res.status).toBe(200)
    expect(paystack.verify).toHaveBeenCalledWith(reference)
    expect(await orderStatus(order_number)).toEqual({
      status: 'payment_confirmed',
      payment_status: 'paid',
    })
  })

  it('processes duplicate webhooks only once', async () => {
    const { reference } = await pendingOrder()
    const paystack = fakePaystack()
    const deps = { rpc: pgRpc(db), paystack, secretKey: SECRET }
    const event = { event: 'charge.success', data: { id: 777, reference } }
    await handlePaystackWebhook(webhookRequest(event), deps)
    const second = await handlePaystackWebhook(webhookRequest(event), deps)
    expect(await second.json()).toMatchObject({ duplicate: true })
    expect(paystack.verify).toHaveBeenCalledTimes(1)
    const events = await db.query('select * from public.payment_events')
    expect(events.rows).toHaveLength(1)
    const history = await db.query(
      `select * from public.order_status_history where to_status = 'payment_confirmed'`,
    )
    expect(history.rows).toHaveLength(1)
  })

  it('does not mark a failed transaction as paid', async () => {
    const { order_number, reference } = await pendingOrder()
    const deps = { rpc: pgRpc(db), paystack: fakePaystack({ status: 'failed' }), secretKey: SECRET }
    await handlePaystackWebhook(
      webhookRequest({ event: 'charge.success', data: { id: 1, reference } }),
      deps,
    )
    expect(await orderStatus(order_number)).toEqual({
      status: 'pending_payment',
      payment_status: 'unpaid',
    })
  })

  it('does not mark the order paid when the verified amount differs', async () => {
    const { order_number, reference } = await pendingOrder()
    const deps = { rpc: pgRpc(db), paystack: fakePaystack({ amount: 100 }), secretKey: SECRET }
    await handlePaystackWebhook(
      webhookRequest({ event: 'charge.success', data: { id: 2, reference } }),
      deps,
    )
    expect((await orderStatus(order_number))?.payment_status).toBe('unpaid')
  })

  it('returns 500 when verification fails so Paystack retries, then processes the retry', async () => {
    const { order_number, reference } = await pendingOrder()
    const flaky = fakePaystack()
    flaky.verify.mockRejectedValueOnce(new Error('network down'))
    const deps = { rpc: pgRpc(db), paystack: flaky, secretKey: SECRET }
    const event = { event: 'charge.success', data: { id: 3, reference } }
    expect((await handlePaystackWebhook(webhookRequest(event), deps)).status).toBe(500)
    expect((await handlePaystackWebhook(webhookRequest(event), deps)).status).toBe(200)
    expect((await orderStatus(order_number))?.payment_status).toBe('paid')
  })

  it('acknowledges non-charge events without changing orders', async () => {
    const deps = { rpc: pgRpc(db), paystack: fakePaystack(), secretKey: SECRET }
    const res = await handlePaystackWebhook(
      webhookRequest({ event: 'transfer.success', data: { id: 9, reference: 'TRF-1' } }),
      deps,
    )
    expect(await res.json()).toMatchObject({ outcome: 'ignored_event' })
  })
})
