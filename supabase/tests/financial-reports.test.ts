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
  newKey,
  rpc,
  service,
  supplyFrom,
  user,
} from './helpers/db'

let db: PGlite
let admin: string
let operator: string
let finance: string
let mainland: string
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' })

beforeEach(async () => {
  db = await createTestDb()
  admin = await createUser(db, { roles: ['super_admin'] })
  operator = await createUser(db, { roles: ['order_operator'] })
  finance = await createUser(db, { roles: ['finance_operator'] })
  const { rows } = await db.query<{ id: string }>(
    "select id from public.inventory_locations where code = 'lagos_mainland'",
  )
  mainland = rows[0]?.id ?? ''
})

interface Report {
  gross_sales_kobo: number
  product_sales_kobo: number
  delivery_income_kobo: number
  gift_income_kobo: number
  refunds_kobo: number
  net_sales_kobo: number
  cogs_kobo: number
  gross_profit_kobo: number
  operating_expenses_kobo: number | null
  net_operating_profit_kobo: number | null
  paystack_fees_kobo: number
  orders: number
  cash_received_kobo: number
  outstanding_kobo: number
  cost_coverage_percent: number | null
  estimated_cost_percent: number | null
  periods: { period: string }[]
}
const report = (kind: string | null = null, context: string | null = null, who = admin) =>
  rpc<Report>(db, user(who), 'admin_finance_report', [today, today, kind, context, 'month'])
const saveCost = (product: string, kobo: number, option = '', estimate = false) =>
  rpc(db, user(admin), 'admin_save_product_cost', [
    product,
    option,
    kobo,
    '2026-01-01',
    estimate,
    null,
  ])

async function offlineSale(total: number, paid: number) {
  return rpc<{ id: string }>(db, user(operator), 'admin_record_offline_sale', [
    {
      idempotency_key: newKey(),
      location_id: mainland,
      sold_at: new Date().toISOString(),
      channel: 'walk_in',
      payment_status: paid === 0 ? 'unpaid' : paid < total ? 'part_paid' : 'paid',
      ...(paid > 0 ? { payment_method: 'cash', amount_paid_kobo: paid } : {}),
      customer: { name: 'TEST' },
      items: [{ product_id: PRODUCT.sauce800g, quantity: 1, unit_price_kobo: total }],
    },
  ])
}

describe('access', () => {
  it('is for super admins only until finance operators are switched on', async () => {
    await expect(report(null, null, operator)).rejects.toThrow(/Not authorised/)
    await expect(report(null, null, finance)).rejects.toThrow(/Not authorised/)
    await expect(
      rpc(db, anon, 'admin_finance_report', [today, today, null, null, 'month']),
    ).rejects.toThrow()
    await db.query(
      "update public.app_settings set value = 'true'::jsonb where key = 'finance_reports_for_finance_operators'",
    )
    await expect(report(null, null, finance)).resolves.toBeTruthy()
  })

  it('never shows costs to staff without finance access or the public', async () => {
    await saveCost(PRODUCT.sauce800g, 400_000)
    const read = (who: typeof anon) =>
      as(db, who, async (tx) => (await tx.query('select * from public.product_costs')).rows)
    expect(await read(user(operator))).toEqual([])
    expect(await read(user(finance))).toEqual([])
    expect(await read(anon)).toEqual([])
    await expect(
      as(db, user(operator), (tx) =>
        tx.query(
          "insert into public.expenses (category_code, description, amount_kobo, spent_on, payment_method) values ('rent', 'x', 1, current_date, 'cash')",
        ),
      ),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('admin screen reads', () => {
  it('lets a super admin run the Finance screen queries (as AdminFinance.tsx does)', async () => {
    const reads = await as(db, user(admin), async (tx) => {
      const q = (sql: string) => tx.query(sql).then((r) => r.rows.length)
      return [
        await q('select id, name, unit_label, kind from public.products order by sort_order'),
        await q('select code, label from public.product_option_values'),
        await q('select * from public.product_costs order by effective_from desc'),
        await q('select code, name from public.expense_categories order by sort_order'),
        await q(
          "select * from public.expenses where spent_on >= '2026-01-01' and archived_at is null order by spent_on desc",
        ),
      ]
    })
    expect(reads[0]).toBeGreaterThan(0)
    expect(reads[1]).toBeGreaterThan(0)
    expect(reads[3]).toBe(11)
  })
})

describe('sales, cash and outstanding', () => {
  it('counts an offline sale at its date, with cash received and the balance kept apart', async () => {
    await offlineSale(10_000_000, 6_000_000)
    const r = await report()
    expect(r).toMatchObject({
      gross_sales_kobo: 10_000_000,
      cash_received_kobo: 6_000_000,
      outstanding_kobo: 4_000_000,
      orders: 1,
    })
  })

  it('counts an online order only once its payment is verified, with delivery and gift income split out', async () => {
    const o = await createOrder(
      db,
      checkoutPayload({
        gift: {
          deliver_to: 'sender',
          recipient_name: 'Bisi',
          sender_name: 'Ada',
          message_help: false,
        },
      }),
    )
    expect((await report()).orders).toBe(0)
    await rpc(db, service, 'create_payment_attempt', [o.order_id, 'AGY-REF-fin00001'])
    await db.query(
      `insert into public.payment_events (idempotency_key, event_type, reference, signature_valid, payload)
       values ('evt-1', 'charge.success', 'AGY-REF-fin00001', true, '{"data":{"fees":45000}}'),
              ('evt-2', 'charge.success', 'AGY-REF-fin00001', true, '{"data":{"fees":45000}}')`,
    )
    await rpc(db, service, 'apply_paystack_verification', [
      'AGY-REF-fin00001',
      'success',
      o.total_kobo,
      'NGN',
      new Date().toISOString(),
      'card',
      'ok',
      '1',
    ])
    const r = await report()
    expect(r.orders).toBe(1)
    expect(r.gift_income_kobo).toBe(800_000)
    expect(r.delivery_income_kobo).toBeGreaterThan(0)
    expect(r.gross_sales_kobo).toBe(o.total_kobo)
    // One fee per payment, however many times Paystack sent the event.
    expect(r.paystack_fees_kobo).toBe(45_000)
    expect(await report('offline')).toMatchObject({ orders: 0, operating_expenses_kobo: null })
  })

  it('subtracts refunds and leaves voided sales out', async () => {
    const { id } = await offlineSale(5_000_000, 0)
    await rpc(db, user(operator), 'admin_void_offline_sale', [id, 'Entered twice'])
    expect((await report()).orders).toBe(0)

    const o = await createOrder(db, checkoutPayload())
    await supplyFrom(db, o.order_id)
    await rpc(db, service, 'create_payment_attempt', [o.order_id, 'AGY-REF-fin00002'])
    await rpc(db, service, 'apply_paystack_verification', [
      'AGY-REF-fin00002',
      'success',
      o.total_kobo,
      'NGN',
      new Date().toISOString(),
      'card',
      'ok',
      '1',
    ])
    await rpc(db, user(operator), 'admin_update_order_status', [
      o.order_id,
      'refunded',
      'Damaged',
      null,
      null,
    ])
    const r = await report()
    expect(r.refunds_kobo).toBe(o.total_kobo)
    expect(r.net_sales_kobo).toBe(0)
  })
})

describe('costs and profit', () => {
  it('snapshots costs on new sales, reports coverage, and never invents a cost', async () => {
    await offlineSale(1_000_000, 1_000_000) // no cost yet: uncosted
    await saveCost(PRODUCT.sauce800g, 400_000)
    await offlineSale(1_000_000, 1_000_000)
    let r = await report()
    expect(r.cogs_kobo).toBe(400_000)
    expect(r.cost_coverage_percent).toBe(50)

    // A later price change never rewrites the snapshot.
    await rpc(db, user(admin), 'admin_save_product_cost', [
      PRODUCT.sauce800g,
      '',
      999_999,
      today,
      false,
      null,
    ])
    expect((await report()).cogs_kobo).toBe(400_000)

    // Backfill fills the old line, marked as an estimate.
    expect(await rpc<number>(db, user(admin), 'admin_backfill_sale_costs')).toBe(1)
    r = await report()
    expect(r.cost_coverage_percent).toBe(100)
    expect(r.estimated_cost_percent).toBe(50)
  })

  it('costs bean types separately and bundles from their components', async () => {
    await saveCost(PRODUCT.beans, 300_000, 'oloyin')
    await saveCost(PRODUCT.beans, 200_000, 'drum')
    const { rows } = await db.query<{ unit_cost_kobo: number }>(
      `select unit_cost_kobo::int from public.line_unit_cost($1, 'bean_type=drum', current_date)`,
      [PRODUCT.beans],
    )
    expect(rows[0]?.unit_cost_kobo).toBe(200_000)
    const { rows: bundle } = await db.query(
      `select * from public.line_unit_cost($1, 'bean_type=oloyin', current_date)`,
      [PRODUCT.survivalBundle],
    )
    // Not every component has a cost yet, so the bundle stays uncosted.
    expect(bundle).toEqual([])
  })

  it('takes expenses off the profit, but not archived ones', async () => {
    await offlineSale(10_000_000, 10_000_000)
    const save = (amount: number) =>
      rpc<string>(db, user(admin), 'admin_save_expense', [
        {
          category_code: 'packaging',
          description: 'Jars',
          amount_kobo: amount,
          spent_on: today,
          payment_method: 'cash',
        },
      ])
    await save(1_000_000)
    const gone = await save(2_000_000)
    await expect(rpc(db, user(admin), 'admin_archive_expense', [gone, ''])).rejects.toThrow(
      /reason/,
    )
    await rpc(db, user(admin), 'admin_archive_expense', [gone, 'Duplicate entry'])
    const r = await report()
    expect(r.operating_expenses_kobo).toBe(1_000_000)
    expect(r.net_operating_profit_kobo).toBe(10_000_000 - 1_000_000)
    await expect(
      rpc(db, user(operator), 'admin_save_expense', [
        {
          category_code: 'rent',
          description: 'x',
          amount_kobo: 1,
          spent_on: today,
          payment_method: 'cash',
        },
      ]),
    ).rejects.toThrow(/Not authorised/)
  })
})
