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
  user,
} from './helpers/db'

const REFUSED = /could not be added to your account/

let db: PGlite
beforeEach(async () => {
  db = await createTestDb()
})

/** A guest order (no account) placed with this email; returns its number and token. */
async function guestOrder(email = 'ada@example.test') {
  const payload = checkoutPayload({
    payment_method: 'pay_on_delivery',
    contact: { name: 'Ada Customer', email, phone: '0803 123 4567' },
  })
  const result = await createOrder(db, payload)
  if (!result.order_number) throw new Error('order not created')
  return { number: result.order_number, token: payload.idempotency_key as string }
}

/** The order numbers the signed-in customer sees, exactly as the account page reads them. */
async function myOrders(userId: string) {
  return as(db, user(userId), async (tx) => {
    const { rows } = await tx.query<{ order_number: string }>(
      'select order_number from public.orders where customer_id = $1 order by order_number',
      [userId],
    )
    return rows.map((r) => r.order_number)
  })
}

const claim = (userId: string, number: string, token: string) =>
  rpc<string>(db, user(userId), 'claim_guest_order', [number, token])

describe('claiming a guest order', () => {
  it('links the order to the new account with the same verified email and the order token', async () => {
    const order = await guestOrder()
    const ada = await createUser(db, { email: 'Ada@Example.test' })
    expect(await myOrders(ada)).toEqual([])
    expect(await claim(ada, order.number, order.token)).toBe('linked')
    expect(await myOrders(ada)).toEqual([order.number])
  })

  it('is single-use: repeating it is a no-op, and no other account can take it after', async () => {
    const order = await guestOrder()
    const ada = await createUser(db, { email: 'ada@example.test' })
    await claim(ada, order.number, order.token)
    expect(await claim(ada, order.number, order.token)).toBe('already_linked')
    // Even someone holding the token whose (second) account uses the same email.
    await db.query("update auth.users set email = 'old-ada@example.test' where id = $1", [ada])
    const other = await createUser(db, { email: 'ada@example.test' })
    await expect(claim(other, order.number, order.token)).rejects.toThrow(REFUSED)
    expect(await myOrders(other)).toEqual([])
  })

  it('refuses a wrong token, even with the matching email', async () => {
    const order = await guestOrder()
    const ada = await createUser(db, { email: 'ada@example.test' })
    await expect(claim(ada, order.number, crypto.randomUUID())).rejects.toThrow(REFUSED)
    await expect(claim(ada, order.number, '')).rejects.toThrow(REFUSED)
    expect(await myOrders(ada)).toEqual([])
  })

  it("refuses another customer's order even with its token (email does not match)", async () => {
    const order = await guestOrder('ada@example.test')
    const bola = await createUser(db, { email: 'bola@example.test' })
    await expect(claim(bola, order.number, order.token)).rejects.toThrow(REFUSED)
    expect(await myOrders(bola)).toEqual([])
  })

  it('refuses an unverified email address', async () => {
    const order = await guestOrder()
    const ada = await createUser(db, { email: 'ada@example.test' })
    await db.query('update auth.users set email_confirmed_at = null where id = $1', [ada])
    await expect(claim(ada, order.number, order.token)).rejects.toThrow(REFUSED)
  })

  it('refuses after the 30-day claim window (expired)', async () => {
    const order = await guestOrder()
    await db.query(
      "update public.orders set created_at = now() - interval '31 days' where order_number = $1",
      [order.number],
    )
    const ada = await createUser(db, { email: 'ada@example.test' })
    await expect(claim(ada, order.number, order.token)).rejects.toThrow(REFUSED)
  })

  it('refuses an order that already belongs to an account', async () => {
    // Placed by a signed-in account using ada@ as the contact email.
    const owner = await createUser(db, { email: 'owner@example.test' })
    const payload = checkoutPayload({ payment_method: 'pay_on_delivery' })
    const placed = await createOrder(db, payload, owner)
    const other = await createUser(db, { email: 'ada@example.test' })
    await expect(
      claim(other, placed.order_number ?? '', payload.idempotency_key as string),
    ).rejects.toThrow(REFUSED)
  })

  it('cannot be called signed out, and reveals nothing to anyone else', async () => {
    const order = await guestOrder()
    await expect(rpc(db, anon, 'claim_guest_order', [order.number, order.token])).rejects.toThrow(
      /permission denied/,
    )
    // A signed-in stranger cannot read the guest order directly either.
    const bola = await createUser(db, { email: 'bola@example.test' })
    const seen = await as(db, user(bola), (tx) =>
      tx.query('select 1 from public.orders where order_number = $1', [order.number]),
    )
    expect(seen.rows).toHaveLength(0)
  })

  it('records the claim in the audit log', async () => {
    const order = await guestOrder()
    const ada = await createUser(db, { email: 'ada@example.test' })
    await claim(ada, order.number, order.token)
    const { rows } = await db.query<{ actor_id: string }>(
      "select actor_id from public.admin_audit_log where action = 'guest_order_claimed'",
    )
    expect(rows).toEqual([{ actor_id: ada }])
  })
})

describe('orders placed while signed in', () => {
  it('appear in the account history with no claim, next to a claimed guest order', async () => {
    const guest = await guestOrder()
    const ada = await createUser(db, { email: 'ada@example.test' })
    await claim(ada, guest.number, guest.token)
    // Checkout passes the signed-in user's id (the checkout Edge Function does this).
    const later = await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }), ada)
    expect(await myOrders(ada)).toEqual([guest.number, later.order_number].sort())
  })
})
