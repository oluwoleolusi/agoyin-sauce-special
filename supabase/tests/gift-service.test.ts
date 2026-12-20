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
  newKey,
  rpc,
  service,
  user,
} from './helpers/db'

let db: PGlite
beforeEach(async () => {
  db = await createTestDb()
})

interface Quote {
  ok: boolean
  errors: { code: string }[]
  total_kobo: number | null
  delivery_fee_kobo: number | null
  gift_fee_kobo: number
  payment_options: { pay_on_delivery: boolean; pay_on_delivery_reason: string }
}
const quote = (p: Record<string, unknown>) => rpc<Quote>(db, anon, 'quote_order', [p])
const GIFT = {
  deliver_to: 'recipient',
  recipient_name: 'Mrs Bello',
  recipient_phone: '0802 000 1111',
  sender_name: 'Ada',
  message: '',
  message_help: false,
}

describe('Christmas campaign has ended', () => {
  it('has no gift-set products and no live offers', async () => {
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.products where sku like 'GIFT-%'",
    )
    expect(rows[0]?.n).toBe(0)
    const { rows: offers } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.campaign_offers where is_active',
    )
    expect(offers[0]?.n).toBe(0)
  })

  it('charges retail prices and normal delivery even if an old offer is switched back on', async () => {
    await db.query(
      "update public.campaign_offers set is_active = true, starts_at = now() - interval '1 day', ends_at = now() + interval '1 day'",
    )
    const q = await quote(
      checkoutPayload({ items: [{ product_id: PRODUCT.sauceLitre, quantity: 8 }] }),
    )
    const { rows } = await db.query<{ p: number }>(
      'select unit_price_kobo::int as p from public.products where id = $1',
      [PRODUCT.sauceLitre],
    )
    expect(q.total_kobo).toBe(8 * (rows[0]?.p ?? 0) + (q.delivery_fee_kobo ?? 0))
    expect(q.delivery_fee_kobo).toBeGreaterThan(0)
  })
})

describe('Gift Service', () => {
  it('adds the flat fee set by the server and refuses Pay on Delivery', async () => {
    const plain = await quote(checkoutPayload())
    const gift = await quote(checkoutPayload({ gift: true }))
    expect(plain.gift_fee_kobo).toBe(0)
    expect(gift.gift_fee_kobo).toBe(800_000)
    expect(gift.total_kobo).toBe((plain.total_kobo ?? 0) + 800_000)
    expect(gift.payment_options).toMatchObject({
      pay_on_delivery: false,
      pay_on_delivery_reason: 'gift_order',
    })
    const pod = await quote(checkoutPayload({ gift: true, payment_method: 'pay_on_delivery' }))
    expect(pod.errors.map((e) => e.code)).toContain('gift_requires_online_payment')
  })

  it('uses the admin setting for the fee', async () => {
    await db.query(
      "update public.app_settings set value = '1000000'::jsonb where key = 'gift_service_fee_kobo'",
    )
    expect((await quote(checkoutPayload({ gift: true }))).gift_fee_kobo).toBe(1_000_000)
  })

  it('stores the fee, the details and a Paystack amount that includes it', async () => {
    const plain = await quote(checkoutPayload())
    const o = await createOrder(db, checkoutPayload({ gift: GIFT }))
    expect(o.ok).toBe(true)
    expect(o.total_kobo).toBe((plain.total_kobo ?? 0) + 800_000)
    const { rows } = await db.query<{ gift_fee_kobo: number; total_kobo: number }>(
      'select gift_fee_kobo::int, total_kobo::int from public.orders where id = $1',
      [o.order_id],
    )
    expect(rows[0]).toEqual({ gift_fee_kobo: 800_000, total_kobo: o.total_kobo })
    const { rows: gift } = await db.query<{ recipient_name: string; message: string | null }>(
      'select recipient_name, message from public.order_gift_details where order_id = $1',
      [o.order_id],
    )
    expect(gift).toEqual([{ recipient_name: 'Mrs Bello', message: null }])
    const attempt = await rpc<{ amount_kobo: number }>(db, service, 'create_payment_attempt', [
      o.order_id,
      'AGY-REF-gift0001',
    ])
    expect(attempt.amount_kobo).toBe(o.total_kobo)
  })

  it('refuses gift orders paid on delivery or with missing recipient details', async () => {
    const pod = await createOrder(
      db,
      checkoutPayload({ gift: GIFT, payment_method: 'pay_on_delivery' }),
    )
    expect(pod.errors?.map((e) => e.code)).toContain('gift_requires_online_payment')
    const bad = await createOrder(db, checkoutPayload({ gift: { ...GIFT, recipient_phone: '' } }))
    expect(bad.errors?.map((e) => e.code)).toContain('gift_invalid')
  })

  it('is not offered on wholesale orders', async () => {
    const q = await quote(checkoutPayload({ gift: true, pricing_context: 'wholesale' }))
    expect(q.ok).toBe(false)
  })

  it('shows the fee and the gift on the customer confirmation', async () => {
    const o = await createOrder(db, checkoutPayload({ gift: GIFT, idempotency_key: newKey() }))
    const key = (
      await db.query<{ k: string }>(
        'select idempotency_key as k from public.orders where id = $1',
        [o.order_id],
      )
    ).rows[0]?.k
    const summary = await rpc<{ gift_fee_kobo: number; gift: { recipient_name: string } }>(
      db,
      anon,
      'get_order_summary',
      [o.order_number, key],
    )
    expect(summary.gift_fee_kobo).toBe(800_000)
    expect(summary.gift.recipient_name).toBe('Mrs Bello')
  })

  it('lets staff record an offline order as a gift', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const { rows } = await db.query<{ id: string }>(
      "select id from public.inventory_locations where code = 'lagos_mainland'",
    )
    const sale = await rpc<{ id: string }>(db, user(operator), 'admin_record_offline_sale', [
      {
        idempotency_key: newKey(),
        location_id: rows[0]?.id,
        sold_at: new Date().toISOString(),
        channel: 'whatsapp',
        payment_status: 'unpaid',
        customer: { name: 'TEST' },
        items: [{ product_id: PRODUCT.sauce800g, quantity: 1, unit_price_kobo: 1_000_000 }],
      },
    ])
    await rpc(db, user(operator), 'admin_set_offline_gift', [
      sale.id,
      'Uncle Femi',
      '0803 111 2222',
      'Happy birthday',
    ])
    const { rows: gift } = await db.query(
      'select recipient_name, recipient_phone_e164, message from public.offline_sale_gift_details',
    )
    expect(gift).toEqual([
      {
        recipient_name: 'Uncle Femi',
        recipient_phone_e164: '+2348031112222',
        message: 'Happy birthday',
      },
    ])
    await expect(
      rpc(db, user(operator), 'admin_set_offline_gift', [sale.id, 'X', null, null]),
    ).rejects.toThrow(/recipient/)
  })
})

describe('abandoned-cart email to the business', () => {
  const track = (cartId: string, p: Record<string, unknown>) =>
    rpc<string>(db, anon, 'track_cart', [cartId, p])
  const abandon = async (cartId: string) => {
    await db.query(
      "update public.carts set last_activity_at = now() - interval '2 hours' where id = $1",
      [cartId],
    )
    await rpc(db, service, 'classify_abandoned_carts')
  }
  const queued = async () =>
    (
      await db.query<{
        recipient: string
        payload: Record<string, unknown>
        idempotency_key: string
      }>(
        "select recipient, payload, idempotency_key from public.notification_events where event_type = 'business_abandoned_cart'",
      )
    ).rows
  const items = [{ product_id: PRODUCT.sauce800g, quantity: 2 }]

  it('queues one email with the cart and what the shopper typed', async () => {
    const cart = newKey()
    await track(cart, {
      items,
      stage: 'contact',
      contact: { name: 'Tolu', email: 'tolu@example.test', phone: '' },
      marketing_opt_in: true,
    })
    await abandon(cart)
    await abandon(cart)
    const rows = await queued()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.recipient).toBe('agoyinsaucespecial@gmail.com')
    expect(rows[0]?.idempotency_key).toBe(`business_abandoned_cart:${cart}`)
    expect(rows[0]?.payload).toMatchObject({
      cart_id: cart,
      contact_name: 'Tolu',
      email: 'tolu@example.test',
      stage: 'contact',
      marketing_opt_in: true,
    })
  })

  it('sends nothing for a cart without contact details', async () => {
    const cart = newKey()
    await track(cart, { items })
    await abandon(cart)
    expect(await queued()).toEqual([])
  })
})
