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
  it('lets finance and super admins read the report, and nobody else', async () => {
    const catalogue = await createUser(db, { roles: ['catalogue_manager'] })
    const customer = await createUser(db)
    for (const who of [operator, catalogue, customer]) {
      await expect(report(null, null, who)).rejects.toThrow(/Not authorised/)
    }
    await expect(
      rpc(db, anon, 'admin_finance_report', [today, today, null, null, 'month']),
    ).rejects.toThrow(/permission denied/)
    await expect(report(null, null, finance)).resolves.toBeTruthy()
    await expect(report()).resolves.toBeTruthy()
  })

  it('never shows costs to staff without finance access or the public', async () => {
    await saveCost(PRODUCT.sauce800g, 400_000)
    const read = (who: typeof anon) =>
      as(db, who, async (tx) => (await tx.query('select * from public.product_costs')).rows)
    expect(await read(user(operator))).toEqual([])
    expect(await read(user(finance))).toHaveLength(1)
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

describe('finance role: view only, enforced by the database', () => {
  const expense = {
    category_code: 'rent',
    description: 'Shop rent',
    amount_kobo: 5_000_000,
    spent_on: today,
    payment_method: 'cash',
  }
  const costArgs = (id: string | null) => [
    PRODUCT.sauce800g,
    '',
    1,
    '2026-02-01',
    false,
    null,
    id,
    null,
  ]

  it('refuses every finance change through the functions', async () => {
    const costId = await saveCost(PRODUCT.sauce800g, 400_000)
    const expenseId = await rpc<string>(db, user(admin), 'admin_save_expense', [expense])
    for (const who of [finance, operator]) {
      for (const [fn, args] of [
        ['admin_save_product_cost', costArgs(null)],
        ['admin_save_product_cost', costArgs(String(costId))],
        ['admin_backfill_sale_costs', []],
        ['admin_save_expense', [expense]],
        ['admin_save_expense', [{ ...expense, id: expenseId }]],
        ['admin_archive_expense', [expenseId, 'No longer needed']],
      ] as [string, unknown[]][]) {
        await expect(rpc(db, user(who), fn, args)).rejects.toThrow(/Not authorised/)
      }
    }
  })

  it('refuses direct table writes, settings and self-granted permissions', async () => {
    await saveCost(PRODUCT.sauce800g, 400_000)
    await rpc(db, user(admin), 'admin_save_expense', [expense])
    const count = (sql: string) =>
      as(db, user(finance), async (tx) => (await tx.query(sql)).rows.length)
    expect(await count('select * from public.expenses')).toBe(1)
    // Rows without a write policy are untouched, whatever the filter.
    expect(await count('update public.product_costs set unit_cost_kobo = 1 returning id')).toBe(0)
    expect(await count('delete from public.product_costs returning id')).toBe(0)
    expect(await count('update public.expenses set amount_kobo = 1 returning id')).toBe(0)
    expect(await count("update public.app_settings set value = 'true' returning key")).toBe(0)
    expect(await count('delete from public.role_permissions returning role')).toBe(0)
    await expect(
      count(
        "insert into public.role_permissions (role, permission) values ('finance_operator', 'expenses.edit')",
      ),
    ).rejects.toThrow(/row-level security/)
    await expect(rpc(db, user(finance), 'admin_list_staff')).rejects.toThrow(/Only a super admin/)
  })

  it('opens private receipts but cannot add or remove them; others see none', async () => {
    await db.query(
      "insert into storage.objects (bucket_id, name) values ('expense-receipts', 'a/receipt.pdf')",
    )
    const run = (who: typeof anon, sql: string) =>
      as(db, who, async (tx) => (await tx.query(sql)).rows.length)
    const read = "select name from storage.objects where bucket_id = 'expense-receipts'"
    const upload =
      "insert into storage.objects (bucket_id, name) values ('expense-receipts', 'b/x.pdf')"
    expect(await run(user(finance), read)).toBe(1)
    expect(await run(user(operator), read)).toBe(0)
    expect(await run(anon, read)).toBe(0)
    await expect(run(user(finance), upload)).rejects.toThrow(/row-level security/)
    expect(await run(user(finance), 'delete from storage.objects returning name')).toBe(0)
    await run(user(admin), upload)
    expect(await run(user(admin), read)).toBe(2)
  })

  it('holds exactly the documented permissions, and loses them at once when changed', async () => {
    const mine = async (who: string) =>
      (
        await as(db, user(who), (tx) =>
          tx.query<{ p: string }>('select public.my_permissions() as p'),
        )
      ).rows
        .map((r) => r.p)
        .sort()
    expect(await mine(finance)).toEqual([
      'expenses.view',
      'expenses.view_receipts',
      'finance_reports.view',
      'product_costs.view',
    ])
    expect(await mine(operator)).toEqual([])
    const { rows } = await db.query('select distinct role from public.role_permissions')
    expect(rows).toEqual([{ role: 'finance_operator' }])
    // Unknown permissions are refused; managing the team cannot be handed to another role.
    expect(await rpc(db, user(finance), 'has_permission', ['nope.nothing'])).toBe(false)
    await expect(
      db.query("insert into public.role_permissions values ('finance_operator', 'team.invite')"),
    ).rejects.toThrow(/team_is_super_admin_only/)

    await rpc(db, user(admin), 'admin_set_staff_roles', [finance, ['order_operator'], 'Moved'])
    await expect(report(null, null, finance)).rejects.toThrow(/Not authorised/)
    await rpc(db, user(admin), 'admin_set_staff_roles', [finance, ['finance_operator'], 'Back'])
    await expect(report(null, null, finance)).resolves.toBeTruthy()
    await rpc(db, user(admin), 'admin_suspend_staff', [finance, 'On leave'])
    await expect(report(null, null, finance)).rejects.toThrow(/Not authorised/)
    expect(await mine(finance)).toEqual([])
  })
})

describe('editing a product cost', () => {
  const edit = (
    id: string,
    kobo: number,
    {
      product = PRODUCT.sauce800g,
      option = '',
      from = '2026-01-01',
      reason = '',
    }: { product?: string; option?: string; from?: string; reason?: string } = {},
  ) =>
    rpc<string>(db, user(admin), 'admin_save_product_cost', [
      product,
      option,
      kobo,
      from,
      false,
      'Corrected',
      id,
      reason || null,
    ])
  const costs = async () =>
    (await db.query('select * from public.sale_line_costs order by id')).rows

  it('changes the record and later sales, never the costs of sales already made', async () => {
    const id = (await saveCost(PRODUCT.sauce800g, 400_000)) as string
    await offlineSale(1_000_000, 1_000_000)
    const before = { lines: await costs(), report: await report() }
    expect(before.report.cogs_kobo).toBe(400_000)

    expect(await edit(id, 450_000, { from: '2026-01-15', reason: 'Supplier invoice' })).toBe(id)
    expect(await costs()).toEqual(before.lines)
    expect(await report()).toEqual(before.report)
    // Backfilling afterwards does not touch them either.
    expect(await rpc<number>(db, user(admin), 'admin_backfill_sale_costs')).toBe(0)
    expect(await costs()).toEqual(before.lines)

    await offlineSale(1_000_000, 1_000_000)
    expect((await report()).cogs_kobo).toBe(400_000 + 450_000)

    const { rows } = await db.query(
      `select actor_id, reason, before_data ->> 'unit_cost_kobo' as was, after_data ->> 'unit_cost_kobo' as now,
              before_data ->> 'effective_from' as was_from, after_data ->> 'effective_from' as now_from
         from public.admin_audit_log where action = 'product_cost_updated' and entity_id = $1`,
      [id],
    )
    expect(rows).toEqual([
      {
        actor_id: admin,
        reason: 'Supplier invoice',
        was: '400000',
        now: '450000',
        was_from: '2026-01-01',
        now_from: '2026-01-15',
      },
    ])
  })

  it('follows the effective date: a cost moved to the future waits for it', async () => {
    await saveCost(PRODUCT.sauce800g, 400_000)
    const later = await rpc<string>(db, user(admin), 'admin_save_product_cost', [
      PRODUCT.sauce800g,
      '',
      500_000,
      '2026-02-01',
      false,
      null,
    ])
    await edit(later, 500_000, { from: '2999-01-01' })
    await offlineSale(1_000_000, 1_000_000)
    expect((await report()).cogs_kobo).toBe(400_000)
  })

  it('can move a record to another product and variant, and checks the values', async () => {
    const id = (await saveCost(PRODUCT.sauce800g, 400_000)) as string
    await edit(id, 300_000, { product: PRODUCT.beans, option: 'oloyin' })
    const { rows } = await db.query(
      'select product_id, option_value, unit_cost_kobo::int, note, created_by from public.product_costs',
    )
    expect(rows).toEqual([
      {
        product_id: PRODUCT.beans,
        option_value: 'oloyin',
        unit_cost_kobo: 300_000,
        note: 'Corrected',
        created_by: admin,
      },
    ])
    const same = { product: PRODUCT.beans, option: 'oloyin' }
    await expect(edit(id, 300_000, same)).rejects.toThrow(/Nothing to change/)
    await expect(edit(id, -1, same)).rejects.toThrow(/₦0 or more/)
    await expect(edit(id, 1, { option: 'not-a-variant' })).rejects.toThrow(/does not belong/)
    await expect(edit(newKey(), 1)).rejects.toThrow(/Unknown product cost/)
    // One record per product, variant and date: neither adding nor editing overwrites another.
    const other = (await saveCost(PRODUCT.beans, 200_000, 'drum')) as string
    await expect(edit(other, 1, same)).rejects.toThrow(/already on record/)
    await expect(saveCost(PRODUCT.beans, 1, 'drum')).rejects.toThrow(/already on record/)
  })
})
