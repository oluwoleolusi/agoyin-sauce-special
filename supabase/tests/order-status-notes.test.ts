// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { orderActions, statusChangeReason } from '../../src/features/admin/order-actions'
import { checkoutPayload, createOrder, createTestDb, createUser, rpc, user } from './helpers/db'

let db: PGlite
let operator: string
beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
})

/** Advances a Pay on Delivery order (it starts in Processing) the way the admin page does. */
async function advance(note: string) {
  const order = await createOrder(db, checkoutPayload({ payment_method: 'pay_on_delivery' }))
  const step = orderActions('processing', false).find((a) => a.kind === 'primary')
  if (!order.order_id || !step) throw new Error('setup failed')
  const change = statusChangeReason(step, note)
  if ('error' in change) throw new Error(change.error)
  await rpc(db, user(operator), 'admin_update_order_status', [
    order.order_id,
    step.to,
    change.reason,
  ])
  const { rows } = await db.query<{ to_status: string; reason: string | null }>(
    `select to_status, reason from public.order_status_history
      where order_id = $1 and actor_type = 'staff'`,
    [order.order_id],
  )
  return rows
}

describe('advancing an order from the admin page', () => {
  it('works without a note (blank or spaces)', async () => {
    expect(await advance('')).toEqual([
      { to_status: 'ready_for_dispatch', reason: 'Mark ready for dispatch' },
    ])
    expect(await advance('   ')).toEqual([
      { to_status: 'ready_for_dispatch', reason: 'Mark ready for dispatch' },
    ])
  })

  it('saves a note when one is written, trimmed', async () => {
    expect(await advance('  Rider booked for 3pm  ')).toEqual([
      { to_status: 'ready_for_dispatch', reason: 'Rider booked for 3pm' },
    ])
  })
})
