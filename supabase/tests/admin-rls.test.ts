// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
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

describe('catalogue access', () => {
  it('lets anyone read active products but not inactive ones', async () => {
    await db.query('update public.products set is_active = false where id = $1', [PRODUCT.beans])
    const rows = await as(db, anon, (tx) =>
      tx.query<{ id: string }>('select id from public.products'),
    )
    expect(rows.rows).toHaveLength(7)
    expect(rows.rows.map((r) => r.id)).not.toContain(PRODUCT.beans)
  })

  it('prevents customers and anonymous users from changing prices', async () => {
    const customer = await createUser(db)
    for (const actor of [anon, user(customer)]) {
      const result = await as(db, actor, (tx) =>
        tx.query('update public.products set unit_price_kobo = 100 where id = $1 returning id', [
          PRODUCT.sauce800g,
        ]),
      )
      expect(result.rows).toHaveLength(0)
    }
    const price = await db.query<{ p: number }>(
      'select unit_price_kobo::int as p from public.products where id = $1',
      [PRODUCT.sauce800g],
    )
    expect(price.rows[0]?.p).toBe(1253000)
  })

  it('lets catalogue managers edit products, with an audit entry', async () => {
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    await as(db, user(manager), async (tx) => {
      await tx.query(`select set_config('app.audit_reason', 'Owner approved new price', true)`)
      await tx.query('update public.products set unit_price_kobo = 1300000 where id = $1', [
        PRODUCT.sauce800g,
      ])
    })
    const audit = await db.query<{
      actor_id: string
      reason: string
      before: number
      after: number
    }>(
      `select actor_id, reason, (before_data->>'unit_price_kobo')::int as before, (after_data->>'unit_price_kobo')::int as after
         from public.admin_audit_log where entity_type = 'products' and action = 'update'`,
    )
    expect(audit.rows).toEqual([
      { actor_id: manager, reason: 'Owner approved new price', before: 1253000, after: 1300000 },
    ])
  })

  it('shows confirmed bundle contents and hides them when unconfirmed', async () => {
    const contents = () =>
      as(db, anon, (tx) =>
        tx.query('select * from public.bundle_components where bundle_product_id = $1', [
          PRODUCT.tasteOfHome,
        ]),
      )
    expect((await contents()).rows).toHaveLength(2)
    await db.query('update public.products set bundle_contents_confirmed = false where id = $1', [
      PRODUCT.tasteOfHome,
    ])
    expect((await contents()).rows).toHaveLength(0)
  })

  it('publishes product options only for active products, managed by catalogue managers', async () => {
    const read = (actor: typeof anon) =>
      as(db, actor, (tx) =>
        tx.query<{ label: string }>(
          `select v.label from public.product_option_values v
             join public.product_options o on o.id = v.option_id
            where o.product_id = $1 order by v.sort_order`,
          [PRODUCT.survivalBundle],
        ),
      )
    expect((await read(anon)).rows.map((r) => r.label)).toEqual([
      'Oloyin (Honey) Beans',
      'Drum Beans',
    ])
    const customer = await createUser(db)
    const changed = await as(db, user(customer), (tx) =>
      tx.query(`update public.product_option_values set label = 'x' returning id`),
    )
    expect(changed.rows).toHaveLength(0)
    await db.query('update public.products set is_active = false where id = $1', [
      PRODUCT.survivalBundle,
    ])
    expect((await read(anon)).rows).toHaveLength(0)
  })

  it('does not expose commission rules or settings to the public', async () => {
    const customer = await createUser(db)
    for (const actor of [anon, user(customer)]) {
      const rules = await as(db, actor, (tx) => tx.query('select * from public.commission_rules'))
      const settings = await as(db, actor, (tx) => tx.query('select * from public.app_settings'))
      expect(rules.rows).toHaveLength(0)
      expect(settings.rows).toHaveLength(0)
    }
  })
})

describe('order privacy', () => {
  it('lets customers see only their own orders and hides all orders from anon', async () => {
    const alice = await createUser(db)
    const bob = await createUser(db)
    await createOrder(db, checkoutPayload(), alice)
    await createOrder(db, checkoutPayload(), bob)
    await createOrder(db, checkoutPayload())

    const aliceRows = await as(db, user(alice), (tx) =>
      tx.query<{ customer_id: string }>('select customer_id from public.orders'),
    )
    expect(aliceRows.rows).toEqual([{ customer_id: alice }])
    const anonRows = await as(db, anon, (tx) => tx.query('select * from public.orders'))
    expect(anonRows.rows).toHaveLength(0)
    const items = await as(db, user(alice), (tx) => tx.query('select * from public.order_items'))
    expect(items.rows).toHaveLength(1)
  })

  it('prevents clients inserting orders or payments directly', async () => {
    const customer = await createUser(db)
    await expect(
      as(db, user(customer), (tx) =>
        tx.query(
          `insert into public.payments (order_id, reference, amount_kobo) values (gen_random_uuid(), 'AGY-HACK-1', 1)`,
        ),
      ),
    ).rejects.toThrow(/row-level security/)
    await expect(
      as(db, anon, (tx) => tx.query(`update public.orders set payment_status = 'paid'`)),
    ).resolves.toMatchObject({ affectedRows: 0 })
  })

  it('lets order operators see all orders', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    await createOrder(db, checkoutPayload())
    await createOrder(db, checkoutPayload())
    const rows = await as(db, user(operator), (tx) => tx.query('select * from public.orders'))
    expect(rows.rows).toHaveLength(2)
  })
})

describe('staff roles', () => {
  it('prevents users granting themselves roles', async () => {
    const customer = await createUser(db)
    await expect(
      as(db, user(customer), (tx) =>
        tx.query(`insert into public.user_roles (user_id, role) values ($1, 'super_admin')`, [
          customer,
        ]),
      ),
    ).rejects.toThrow(/row-level security/)
    expect(
      await as(db, user(customer), (tx) => tx.query('select public.my_roles()')),
    ).toMatchObject({ rows: [] })
  })

  it('super admin implies every role', async () => {
    const admin = await createUser(db, { roles: ['super_admin'] })
    const result = await rpc<boolean>(db, user(admin), 'has_role', ['finance_operator'])
    expect(result).toBe(true)
  })

  it('keeps the audit log append-only', async () => {
    await db.query(
      `update public.app_settings set value = '14' where key = 'attribution_window_days'`,
    )
    await expect(db.query('delete from public.admin_audit_log')).rejects.toThrow(/append-only/)
    await expect(db.query(`update public.admin_audit_log set reason = 'x'`)).rejects.toThrow(
      /append-only/,
    )
  })
})

describe('order status workflow', () => {
  async function paidOrder() {
    const order = await createOrder(db, checkoutPayload())
    await rpc(db, service, 'create_payment_attempt', [
      order.order_id,
      `AGY-REF-${crypto.randomUUID().slice(0, 8)}`,
    ])
    const { rows } = await db.query<{ reference: string }>(
      'select reference from public.payments where order_id = $1',
      [order.order_id],
    )
    await rpc(db, service, 'apply_paystack_verification', [
      rows[0]?.reference,
      'success',
      3006000,
      'NGN',
      null,
      'card',
      'ok',
      '1',
    ])
    return order.order_id
  }

  const move = (
    actor: string,
    orderId: string | undefined,
    to: string,
    reason = 'Routine update',
  ) => rpc(db, user(actor), 'admin_update_order_status', [orderId, to, reason])

  it('requires the order operator role', async () => {
    const customer = await createUser(db)
    const orderId = await paidOrder()
    await expect(move(customer, orderId, 'processing')).rejects.toThrow(/Not authorised/)
  })

  it('walks a paid order through to completion', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const orderId = await paidOrder()
    for (const to of ['processing', 'ready_for_dispatch', 'dispatched', 'delivered', 'completed']) {
      await move(operator, orderId, to)
    }
    const history = await db.query<{ to_status: string }>(
      'select to_status from public.order_status_history where order_id = $1 order by id',
      [orderId],
    )
    expect(history.rows.map((r) => r.to_status)).toEqual([
      'pending_payment',
      'payment_confirmed',
      'processing',
      'ready_for_dispatch',
      'dispatched',
      'delivered',
      'completed',
    ])
  })

  it('rejects invalid transitions and staff confirmation of payment', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const order = await createOrder(db, checkoutPayload())
    await expect(move(operator, order.order_id, 'payment_confirmed')).rejects.toThrow(/Cannot move/)
    await expect(move(operator, order.order_id, 'delivered')).rejects.toThrow(/Cannot move/)
    const paid = await paidOrder()
    await expect(move(operator, paid, 'cancelled', 'Customer asked')).rejects.toThrow(/Cannot move/)
    await move(operator, paid, 'processing')
    await expect(move(operator, paid, 'cancelled', 'Customer asked')).rejects.toThrow(/refund/)
  })

  it('does not complete a delivered POD order until payment is collected', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const order = await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }))
    for (const to of ['ready_for_dispatch', 'dispatched', 'delivered']) {
      await move(operator, order.order_id, to)
    }
    await expect(move(operator, order.order_id, 'completed')).rejects.toThrow(
      /payment is confirmed or collected/,
    )
    await rpc(db, user(operator), 'admin_record_pod_collection', [
      order.order_id,
      'collected',
      'Cash collected by rider',
    ])
    await move(operator, order.order_id, 'completed')
    const state = await db.query<{ status: string; payment_status: string }>(
      'select status, payment_status from public.orders where id = $1',
      [order.order_id],
    )
    expect(state.rows[0]).toEqual({ status: 'completed', payment_status: 'paid' })
  })

  it('releases reserved stock when an unpaid order is cancelled', async () => {
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    const operator = await createUser(db, { roles: ['order_operator'] })
    await db.query('update public.products set track_inventory = true where id = $1', [
      PRODUCT.sauce800g,
    ])
    const loc = await db.query<{ id: string }>(
      `select id from public.inventory_locations where code = 'lagos'`,
    )
    await rpc(db, user(manager), 'admin_adjust_stock', [
      PRODUCT.sauce800g,
      loc.rows[0]?.id,
      2,
      'opening_balance',
      'Count',
    ])
    const order = await createOrder(db, checkoutPayload())
    expect((await createOrder(db, checkoutPayload())).ok).toBe(false)
    await move(operator, order.order_id, 'cancelled', 'Customer changed mind')
    expect((await createOrder(db, checkoutPayload())).ok).toBe(true)
  })

  it('returns committed stock when a paid order is refunded before dispatch', async () => {
    const manager = await createUser(db, { roles: ['catalogue_manager'] })
    const operator = await createUser(db, { roles: ['order_operator'] })
    await db.query('update public.products set track_inventory = true where id = $1', [
      PRODUCT.sauce800g,
    ])
    const loc = await db.query<{ id: string }>(
      `select id from public.inventory_locations where code = 'lagos'`,
    )
    await rpc(db, user(manager), 'admin_adjust_stock', [
      PRODUCT.sauce800g,
      loc.rows[0]?.id,
      5,
      'opening_balance',
      'Count',
    ])
    const orderId = await paidOrder()
    await move(operator, orderId, 'refunded', 'Refunded via Paystack dashboard')
    const level = await db.query<{ on_hand: number }>(
      `select on_hand from public.inventory_levels where product_id = $1 and location_code = 'lagos'`,
      [PRODUCT.sauce800g],
    )
    expect(level.rows[0]?.on_hand).toBe(5)
  })
})
