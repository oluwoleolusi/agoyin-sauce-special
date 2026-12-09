// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { PRODUCT, createTestDb, createUser, newKey, rpc, user } from './helpers/db'

let db: PGlite
let operator: string
let mainland: string

beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
  const { rows } = await db.query<{ id: string }>(
    `select id from public.inventory_locations where code = 'lagos_mainland'`,
  )
  mainland = rows[0]?.id ?? ''
})

const JAR = 1_000_000 // ₦10,000

function sale(overrides: Record<string, unknown> = {}) {
  return {
    idempotency_key: newKey(),
    location_id: mainland,
    sold_at: new Date(Date.now() - 60_000).toISOString(),
    channel: 'instagram',
    payment_status: 'unpaid',
    customer: { name: 'TEST Customer' },
    items: [{ product_id: PRODUCT.sauce800g, quantity: 3, unit_price_kobo: JAR }],
    ...overrides,
  }
}

const record = (p: Record<string, unknown>) =>
  rpc<{ id: string }>(db, user(operator), 'admin_record_offline_sale', [p])
const fulfil = (id: string, to: string) =>
  rpc(db, user(operator), 'admin_set_offline_fulfilment', [id, to, null])
const pay = (id: string, kobo: number, method = 'cash', reference: string | null = null) =>
  rpc<string>(db, user(operator), 'admin_record_offline_payment', [
    id,
    kobo,
    method,
    null,
    reference,
  ])

interface Detail {
  payment_status: string
  amount_paid_kobo: number
  fulfilment_status: string
  payment_method: string | null
  sold_quantity: number
  returned_quantity: number
  refund_owed_kobo: number
  refunded_kobo: number
  items: { id: string; returned_quantity: number }[]
  payments: {
    amount_kobo: number
    payment_method: string
    reference: string | null
    voided_at: string | null
  }[]
  refunds: { amount_kobo: number; payment_method: string | null }[]
}

const detail = (id: string) => rpc<Detail>(db, user(operator), 'admin_offline_sale', [id])

describe('payment and fulfilment statuses', () => {
  it('never lets an unpaid or part-paid order be completed', async () => {
    await expect(record(sale({ fulfilment_status: 'completed' }))).rejects.toThrow(
      /only be recorded as completed once it is fully paid/,
    )
    const s = await record(sale())
    await fulfil(s.id, 'preparing')
    await fulfil(s.id, 'dispatched')
    await fulfil(s.id, 'delivered') // pay on delivery: delivered before payment is fine
    await expect(fulfil(s.id, 'completed')).rejects.toThrow(
      'This order still has ₦30,000 to pay. Record the payment before completing it.',
    )
    await pay(s.id, 1_000_000)
    expect(await detail(s.id)).toMatchObject({
      payment_status: 'part_paid',
      fulfilment_status: 'delivered',
    })
    await expect(fulfil(s.id, 'completed')).rejects.toThrow(/still has ₦20,000 to pay/)
    await pay(s.id, 2_000_000, 'bank_transfer')
    await fulfil(s.id, 'completed')
    expect(await detail(s.id)).toMatchObject({
      payment_status: 'paid',
      fulfilment_status: 'completed',
    })
    // The database itself refuses the contradiction.
    const other = await record(sale())
    await expect(
      db.query(`update public.offline_sales set fulfilment_status = 'completed' where id = $1`, [
        other.id,
      ]),
    ).rejects.toThrow(/offline_sales_completed_is_paid/)
  })

  it('keeps payment and fulfilment independent: a paid order is still awaiting processing', async () => {
    const s = await record(sale())
    await pay(s.id, 3_000_000)
    expect(await detail(s.id)).toMatchObject({
      payment_status: 'paid',
      fulfilment_status: 'recorded',
    })
  })
})

describe('payment records', () => {
  it('records no payment method for an unpaid order and one per instalment otherwise', async () => {
    const unpaid = await record(sale({ payment_method: 'cash' })) // ignored: nothing was received
    expect(await detail(unpaid.id)).toMatchObject({ payment_method: null, payments: [] })
    await expect(
      record(sale({ payment_status: 'paid', payment_method: undefined })),
    ).rejects.toThrow(/how the customer paid/)
    await pay(unpaid.id, 500_000, 'cash')
    await pay(unpaid.id, 1_500_000, 'pos', 'POS-778812')
    const d = await detail(unpaid.id)
    expect(d.payments.map((p) => [p.amount_kobo, p.payment_method, p.reference])).toEqual([
      [500_000, 'cash', null],
      [1_500_000, 'pos', 'POS-778812'],
    ])
    expect(d).toMatchObject({ payment_status: 'part_paid', amount_paid_kobo: 2_000_000 })

    const partAtSale = await record(
      sale({
        payment_status: 'part_paid',
        payment_method: 'bank_transfer',
        amount_paid_kobo: 1_000_000,
      }),
    )
    expect((await detail(partAtSale.id)).payments).toMatchObject([
      { amount_kobo: 1_000_000, payment_method: 'bank_transfer' },
    ])
  })

  it('names the excess when staff enter more than is owed', async () => {
    const s = await record(sale())
    await pay(s.id, 1_000_000)
    await expect(pay(s.id, 2_200_000)).rejects.toThrow(
      'The customer has paid ₦2,000 more than the outstanding balance of ₦20,000. Please check the amount entered.',
    )
    await expect(
      record(
        sale({ payment_status: 'part_paid', payment_method: 'cash', amount_paid_kobo: 3_050_000 }),
      ),
    ).rejects.toThrow(
      'The customer has paid ₦500 more than the order total of ₦30,000. Please check the amount entered.',
    )
    await pay(s.id, 2_000_000)
    await expect(pay(s.id, 1)).rejects.toThrow(/already fully paid/)
  })

  it('cancels a mistaken payment with a reason, keeping it on record', async () => {
    const s = await record(sale())
    const id = await pay(s.id, 1_000_000)
    const cancel = (reason: string) =>
      rpc(db, user(operator), 'admin_void_offline_payment', [id, reason])
    await expect(cancel('')).rejects.toThrow(/reason is required/)
    await cancel('Entered on the wrong order')
    const d = await detail(s.id)
    expect(d).toMatchObject({ payment_status: 'unpaid', amount_paid_kobo: 0 })
    expect(d.payments[0]?.voided_at).not.toBeNull()
    await expect(cancel('Again')).rejects.toThrow(/already cancelled/)
    await expect(db.query('delete from public.offline_sale_payments')).rejects.toThrow(
      /append-only/,
    )
    // Completed orders keep their payments.
    const done = await record(
      sale({ payment_status: 'paid', payment_method: 'cash', fulfilment_status: 'completed' }),
    )
    const paid = (await detail(done.id)).payments
    expect(paid).toHaveLength(1)
    const { rows } = await db.query<{ id: string }>(
      'select id from public.offline_sale_payments where sale_id = $1',
      [done.id],
    )
    await expect(
      rpc(db, user(operator), 'admin_void_offline_payment', [rows[0]?.id, 'Mistake']),
    ).rejects.toThrow(/completed/)
  })
})

describe('returns and refunds', () => {
  async function paidSale(paidKobo = 3_000_000) {
    const s = await record(
      paidKobo === 3_000_000
        ? sale({ payment_status: 'paid', payment_method: 'cash' })
        : sale({ payment_status: 'part_paid', payment_method: 'cash', amount_paid_kobo: paidKobo }),
    )
    return { id: s.id, item: (await detail(s.id)).items[0]?.id ?? '' }
  }
  const suggestion = (item: string, qty: number) =>
    rpc<{ suggested_kobo: number; max_kobo: number }>(
      db,
      user(operator),
      'admin_offline_refund_suggestion',
      [item, qty],
    )
  const giveBack = (
    item: string,
    qty: number,
    refund: number | null,
    paid = false,
    method: string | null = paid ? 'bank_transfer' : null,
  ) =>
    rpc(db, user(operator), 'admin_return_offline_sale_item', [
      item,
      qty,
      true,
      refund,
      'Customer returned it',
      paid,
      method,
    ])

  it('suggests the amount actually paid for the returned quantity', async () => {
    const full = await paidSale()
    expect(await suggestion(full.item, 1)).toEqual({
      suggested_kobo: 1_000_000,
      max_kobo: 3_000_000,
    })
    const half = await paidSale(1_500_000) // paid half of ₦30,000
    expect(await suggestion(half.item, 1)).toEqual({ suggested_kobo: 500_000, max_kobo: 1_500_000 })
    await giveBack(half.item, 2, null) // default: ₦10,000 owed back
    expect(await suggestion(half.item, 1)).toEqual({ suggested_kobo: 500_000, max_kobo: 500_000 })
    await expect(giveBack(half.item, 1, 600_000)).rejects.toThrow(
      'The refund is ₦1,000 more than the customer paid and has not already been refunded (₦5,000). Please check the amount entered.',
    )
  })

  it('tracks partial and full returns and partial and full refunds separately', async () => {
    const s = await paidSale()
    await giveBack(s.item, 1, null, true)
    expect(await detail(s.id)).toMatchObject({
      sold_quantity: 3,
      returned_quantity: 1,
      refund_owed_kobo: 1_000_000,
      refunded_kobo: 1_000_000,
    })
    await giveBack(s.item, 2, null) // goods back, refund still to pay
    expect(await detail(s.id)).toMatchObject({
      returned_quantity: 3,
      refund_owed_kobo: 3_000_000,
      refunded_kobo: 1_000_000,
    })
    const refund = (kobo: number) =>
      rpc(db, user(operator), 'admin_record_offline_refund', [
        s.id,
        kobo,
        'bank_transfer',
        'TRF-1',
        null,
      ])
    await refund(1_500_000)
    await expect(refund(600_000)).rejects.toThrow(
      'That is ₦1,000 more than the refund still owed (₦5,000). Please check the amount entered.',
    )
    await refund(500_000)
    const d = await detail(s.id)
    expect(d).toMatchObject({
      refund_owed_kobo: 3_000_000,
      refunded_kobo: 3_000_000,
      fulfilment_status: 'recorded',
    })
    expect(d.refunds.map((r) => r.amount_kobo)).toEqual([1_000_000, 1_500_000, 500_000])
    await expect(refund(1)).rejects.toThrow(/No refund is owed/)
    // The original sale and its history stay; voiding is still refused.
    await expect(
      rpc(db, user(operator), 'admin_void_offline_sale', [s.id, 'Undo']),
    ).rejects.toThrow(/has returns recorded/)
  })

  it('needs a refund method when the refund is paid at once', async () => {
    const s = await paidSale()
    await expect(giveBack(s.item, 1, null, true, null)).rejects.toThrow(/how the refund was paid/)
  })
})

describe('open offline orders list', () => {
  it('lists only orders with something outstanding', async () => {
    const done = await record(
      sale({ payment_status: 'paid', payment_method: 'cash', fulfilment_status: 'completed' }),
    )
    const open = await record(sale())
    const list = await rpc<{ id: string }[]>(db, user(operator), 'admin_offline_sales', [
      null,
      50,
      true,
    ])
    expect(list.map((r) => r.id)).toEqual([open.id])
    const all = await rpc<{ id: string }[]>(db, user(operator), 'admin_offline_sales', [
      null,
      50,
      false,
    ])
    expect(all.map((r) => r.id).sort()).toEqual([done.id, open.id].sort())
  })
})
