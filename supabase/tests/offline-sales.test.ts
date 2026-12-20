// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PRODUCT,
  TEST_OPENING_STOCK,
  anon,
  as,
  checkoutPayload,
  createOrder,
  createTestDb,
  createUser,
  newKey,
  rpc,
  setLagosStock,
  supplyFrom,
  user,
} from './helpers/db'

let db: PGlite
let operator: string
let catalogue: string
let lagos: string // Lagos Mainland: offline sales take stock from a physical place
let holder: string // "Lagos (unassigned)": the old Lagos location
let abuja: string

beforeEach(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
  catalogue = await createUser(db, { roles: ['catalogue_manager'] })
  const { rows } = await db.query<{ id: string; code: string }>(
    'select id, code from public.inventory_locations',
  )
  lagos = rows.find((r) => r.code === 'lagos_mainland')?.id ?? ''
  holder = rows.find((r) => r.code === 'lagos')?.id ?? ''
  abuja = rows.find((r) => r.code === 'abuja')?.id ?? ''
})

interface Line {
  product_id: string
  quantity: number
  unit_price_kobo: number
  options?: Record<string, string>
}

function sale(items: Line[], overrides: Record<string, unknown> = {}) {
  return {
    idempotency_key: newKey(),
    location_id: lagos,
    sold_at: new Date(Date.now() - 60_000).toISOString(),
    channel: 'whatsapp',
    payment_method: 'bank_transfer',
    payment_status: 'paid',
    customer: { name: 'TEST Customer' },
    items,
    ...overrides,
  }
}

const line = (
  product_id: string,
  quantity: number,
  unit_price_kobo = 1_000_000,
  options?: Record<string, string>,
): Line => ({ product_id, quantity, unit_price_kobo, ...(options ? { options } : {}) })

async function record(p: Record<string, unknown>, actor = operator) {
  return rpc<{ id: string; reference: string; duplicate: boolean }>(
    db,
    user(actor),
    'admin_record_offline_sale',
    [p],
  )
}

async function available(productId: string, locationId = lagos): Promise<number> {
  const { rows } = await db.query<{ a: number }>('select public.available_stock($1, $2) as a', [
    productId,
    locationId,
  ])
  return rows[0]?.a ?? NaN
}

async function saleRow(id: string) {
  const { rows } = await db.query<Record<string, unknown>>(
    'select * from public.offline_sales where id = $1',
    [id],
  )
  return rows[0] ?? {}
}

async function itemId(saleId: string, productId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    'select id from public.offline_sale_items where sale_id = $1 and product_id = $2',
    [saleId, productId],
  )
  return rows[0]?.id ?? ''
}

describe('recording offline sales', () => {
  it('records a multi-product sale with a reference, totals and stock deductions', async () => {
    const s = await record(
      sale([line(PRODUCT.sauce800g, 3, 1_200_000), line(PRODUCT.oil, 2, 750_000)], {
        customer: { name: ' Bola ', phone: '0803 000 0000' },
        note: 'Collected at the kitchen',
      }),
    )
    expect(s.reference).toMatch(/^OFS-\d+$/)
    const row = await saleRow(s.id)
    expect(Number(row.total_kobo)).toBe(3 * 1_200_000 + 2 * 750_000)
    expect(Number(row.amount_paid_kobo)).toBe(Number(row.total_kobo))
    expect(row.customer_name).toBe('Bola')
    expect(row.recorded_by).toBe(operator)
    expect(await available(PRODUCT.sauce800g)).toBe(TEST_OPENING_STOCK - 3)
    expect(await available(PRODUCT.oil)).toBe(TEST_OPENING_STOCK - 2)
    const { rows } = await db.query<{ reason: string; quantity_delta: number }>(
      'select reason::text, quantity_delta from public.inventory_movements where offline_sale_id = $1 order by product_id',
      [s.id],
    )
    expect(rows).toEqual([
      { reason: 'offline_sale', quantity_delta: -3 },
      { reason: 'offline_sale', quantity_delta: -2 },
    ])
  })

  it('draws bundles from their components and moves no stock for made-to-order Kitchen Power', async () => {
    const s = await record(sale([line(PRODUCT.threeJarBundle, 2), line(PRODUCT.sauceLitre, 10)]))
    expect(await available(PRODUCT.sauce800g)).toBe(TEST_OPENING_STOCK - 6)
    const { rows } = await db.query<{ product_id: string }>(
      'select product_id from public.inventory_movements where offline_sale_id = $1',
      [s.id],
    )
    expect(rows.map((r) => r.product_id)).toEqual([PRODUCT.sauce800g])
  })

  it('reduces what online customers can buy (one shared stock)', async () => {
    await setLagosStock(db, PRODUCT.oil, 3)
    await record(sale([line(PRODUCT.oil, 2)]))
    const order = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.oil, quantity: 2 }] }),
    )
    expect(order.ok).toBe(false)
    expect(order.errors?.map((e) => e.code)).toContain('insufficient_stock')
  })

  it('refuses a sale larger than available stock and records nothing', async () => {
    await setLagosStock(db, PRODUCT.oil, 2)
    await expect(record(sale([line(PRODUCT.sauce800g, 1), line(PRODUCT.oil, 3)]))).rejects.toThrow(
      /Not enough stock: Spicy Ewa Agoyin Oil — 1 Litre needs 3, but only 2 available/,
    )
    expect(await available(PRODUCT.sauce800g)).toBe(TEST_OPENING_STOCK) // rolled back
    const { rows } = await db.query('select 1 from public.offline_sales')
    expect(rows).toHaveLength(0)
  })

  it('counts stock held for unpaid online orders as unavailable', async () => {
    await setLagosStock(db, PRODUCT.oil, 3)
    const order = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.oil, quantity: 2 }] }),
    )
    expect(order.ok).toBe(true)
    await expect(record(sale([line(PRODUCT.oil, 2)]))).rejects.toThrow(/only 1 available/)
    await record(sale([line(PRODUCT.oil, 1)]))
  })

  it('serialises competing sales for the last units on the shared stock lock', async () => {
    await setLagosStock(db, PRODUCT.oil, 2)
    // The lock is the one checkout and adjustments take for this product and
    // region: for any Lagos place it is keyed on the region's holder.
    const locked = await as(db, user(operator), async (tx) => {
      await tx.query('select public.admin_record_offline_sale($1)', [sale([line(PRODUCT.oil, 2)])])
      const { rows } = await tx.query<{ n: number }>(
        `select count(*)::int as n from pg_locks
          where locktype = 'advisory' and pid = pg_backend_pid()
            and ((classid::bigint << 32) | objid::bigint)
                = (hashtextextended($1::text || $2::text, 0) & x'ffffffffffffffff'::bigint)`,
        [PRODUCT.oil, holder],
      )
      return rows[0]?.n ?? 0
    })
    expect(locked).toBe(1)
    // The second buyer of the same units is refused once the first commits.
    await expect(record(sale([line(PRODUCT.oil, 1)]))).rejects.toThrow(/Not enough stock/)
    expect(await available(PRODUCT.oil)).toBe(0)
  })

  it('takes stock from the chosen location only', async () => {
    await expect(record(sale([line(PRODUCT.oil, 1)], { location_id: abuja }))).rejects.toThrow(
      /only 0 available in Abuja/,
    )
    await db.query(
      `insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note)
       values ($1, $2, 5, 'opening_balance', 'Abuja stock')`,
      [PRODUCT.oil, abuja],
    )
    await record(sale([line(PRODUCT.oil, 2)], { location_id: abuja }))
    expect(await available(PRODUCT.oil, abuja)).toBe(3)
    expect(await available(PRODUCT.oil, lagos)).toBe(TEST_OPENING_STOCK)
  })

  it('keeps the actual sale date separately from when it was recorded', async () => {
    const soldAt = '2026-11-02T15:30:00+01:00'
    const s = await record(sale([line(PRODUCT.oil, 1)], { sold_at: soldAt }))
    const row = await saleRow(s.id)
    expect(new Date(row.sold_at as string).toISOString()).toBe(new Date(soldAt).toISOString())
    expect(Date.now() - new Date(row.created_at as string).getTime()).toBeLessThan(60_000)
  })

  it('rejects future sale dates and invalid input', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    await expect(record(sale([line(PRODUCT.oil, 1)], { sold_at: future }))).rejects.toThrow(
      /cannot be in the future/,
    )
    await expect(record(sale([]))).rejects.toThrow(/at least one product/)
    await expect(record(sale([line(PRODUCT.oil, 0)]))).rejects.toThrow(/whole-number quantity/)
    await expect(record(sale([{ product_id: PRODUCT.oil, quantity: 1 } as Line]))).rejects.toThrow(
      /price/,
    )
    await expect(record(sale([line(PRODUCT.oil, 1), line(PRODUCT.oil, 2)]))).rejects.toThrow(
      /appears twice/,
    )
    await expect(record(sale([line(PRODUCT.oil, 1)], { channel: 'fax' }))).rejects.toThrow(
      /how the sale was made/,
    )
    await expect(
      record(sale([line(PRODUCT.oil, 1)], { payment_status: 'part_paid' })),
    ).rejects.toThrow(/amount the customer has paid/)
    await expect(record(sale([line(PRODUCT.oil, 1)], { location_id: holder }))).rejects.toThrow(
      /Lagos Mainland or Lagos Island/,
    )
  })

  it('records part payments and unpaid sales', async () => {
    const part = await record(
      sale([line(PRODUCT.oil, 2, 500_000)], {
        payment_status: 'part_paid',
        amount_paid_kobo: 400_000,
      }),
    )
    expect(Number((await saleRow(part.id)).amount_paid_kobo)).toBe(400_000)
    const unpaid = await record(sale([line(PRODUCT.oil, 1)], { payment_status: 'unpaid' }))
    expect(Number((await saleRow(unpaid.id)).amount_paid_kobo)).toBe(0)
  })

  it('returns the same sale when the form is submitted twice', async () => {
    const p = sale([line(PRODUCT.oil, 2)])
    const first = await record(p)
    const again = await record(p)
    expect(again).toEqual({ ...first, duplicate: true })
    expect(await available(PRODUCT.oil)).toBe(TEST_OPENING_STOCK - 2)
  })
})

describe('returns, voids and corrections', () => {
  it('restocks returned goods (bundle returns restock components) and caps the quantity', async () => {
    const s = await record(sale([line(PRODUCT.tasteOfHome, 2), line(PRODUCT.oil, 3)]))
    const toh = await itemId(s.id, PRODUCT.tasteOfHome)
    await rpc(db, user(operator), 'admin_return_offline_sale_item', [
      toh,
      1,
      true,
      500_000,
      'Customer changed mind',
    ])
    // Taste of Home = 1 jar + 1 oil: one bundle back restores one of each.
    expect(await available(PRODUCT.sauce800g)).toBe(TEST_OPENING_STOCK - 1)
    expect(await available(PRODUCT.oil)).toBe(TEST_OPENING_STOCK - 4)
    await expect(
      rpc(db, user(operator), 'admin_return_offline_sale_item', [toh, 2, true, 0, 'Too many']),
    ).rejects.toThrow(/between 1 and 1/)
  })

  it('records written-off returns without restocking', async () => {
    const s = await record(sale([line(PRODUCT.oil, 3)]))
    await rpc(db, user(operator), 'admin_return_offline_sale_item', [
      await itemId(s.id, PRODUCT.oil),
      1,
      false,
      785_000,
      'Bottle arrived broken',
    ])
    expect(await available(PRODUCT.oil)).toBe(TEST_OPENING_STOCK - 3)
    const detail = await rpc<{ items: { returned_quantity: number }[] }>(
      db,
      user(operator),
      'admin_offline_sale',
      [s.id],
    )
    expect(detail.items[0]?.returned_quantity).toBe(1)
  })

  it('voids a sale: kept on record, stock restored exactly, no second void', async () => {
    const s = await record(
      sale([
        line(PRODUCT.completeBundle, 1, 1_000_000, { bean_type: 'drum' }),
        line(PRODUCT.oil, 2),
      ]),
    )
    expect(await available(PRODUCT.sauce800g)).toBeLessThan(TEST_OPENING_STOCK)
    await rpc(db, user(operator), 'admin_void_offline_sale', [s.id, 'Entered twice by mistake'])
    for (const p of [PRODUCT.sauce800g, PRODUCT.oil]) {
      expect(await available(p)).toBe(TEST_OPENING_STOCK)
    }
    expect(await available(PRODUCT.beans)).toBe(0) // procured to order: never moved
    const row = await saleRow(s.id)
    expect(row.status).toBe('voided')
    expect(row.void_reason).toBe('Entered twice by mistake')
    // Original movements are still there, reversed by new ones.
    const { rows } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.inventory_movements where offline_sale_id = $1',
      [s.id],
    )
    expect(rows[0]?.n).toBe(4) // sauce and oil, each sold then reversed
    await expect(
      rpc(db, user(operator), 'admin_void_offline_sale', [s.id, 'Again']),
    ).rejects.toThrow(/already voided/)
    await expect(
      rpc(db, user(operator), 'admin_correct_offline_sale', [s.id, { note: 'x' }, 'Fix note']),
    ).rejects.toThrow(/voided sale cannot be changed/)
  })

  it('refuses to void a sale that has returns', async () => {
    const s = await record(sale([line(PRODUCT.oil, 2)]))
    await rpc(db, user(operator), 'admin_return_offline_sale_item', [
      await itemId(s.id, PRODUCT.oil),
      1,
      true,
      0,
      'Returned unopened',
    ])
    await expect(
      rpc(db, user(operator), 'admin_void_offline_sale', [s.id, 'Mistake']),
    ).rejects.toThrow(/has returns recorded/)
  })

  it('corrects details with a reason and keeps before and after in the history', async () => {
    const s = await record(sale([line(PRODUCT.oil, 2, 500_000)], { payment_status: 'unpaid' }))
    // Payments are records of their own now, not editable sale details.
    await expect(
      rpc(db, user(operator), 'admin_correct_offline_sale', [
        s.id,
        { payment_status: 'paid', payment_method: 'cash' },
        'Customer paid cash on collection',
      ]),
    ).rejects.toThrow(/Record payment/)
    await rpc(db, user(operator), 'admin_correct_offline_sale', [
      s.id,
      { channel: 'phone', sold_at: '2026-11-20T10:00:00+01:00' },
      'Customer phoned the order in',
    ])
    const row = await saleRow(s.id)
    expect(row.channel).toBe('phone')
    const detail = await rpc<{
      history: { action: string; before: Record<string, unknown> | null; reason: string | null }[]
    }>(db, user(operator), 'admin_offline_sale', [s.id])
    expect(detail.history.map((h) => h.action)).toEqual([
      'offline_sale_recorded',
      'offline_sale_corrected',
    ])
    expect(detail.history[1]?.before?.channel).toBe('whatsapp')
    expect(detail.history[1]?.reason).toBe('Customer phoned the order in')
    await expect(
      rpc(db, user(operator), 'admin_correct_offline_sale', [s.id, { total_kobo: 1 }, 'Cheaper']),
    ).rejects.toThrow(/cannot be corrected/)
    await expect(
      rpc(db, user(operator), 'admin_correct_offline_sale', [s.id, { note: 'n' }, '']),
    ).rejects.toThrow(/reason is required/)
  })

  it('never deletes or edits sale lines, returns or stock history', async () => {
    const s = await record(sale([line(PRODUCT.oil, 1)]))
    await expect(
      db.query('delete from public.offline_sales where id = $1', [s.id]),
    ).rejects.toThrow(/append-only/)
    await expect(db.query('update public.offline_sale_items set quantity = 5')).rejects.toThrow(
      /append-only/,
    )
    await expect(
      db.query('delete from public.inventory_movements where offline_sale_id = $1', [s.id]),
    ).rejects.toThrow(/append-only/)
  })

  it('keeps offline-sale movements out of manual stock adjustments', async () => {
    await expect(
      rpc(db, user(catalogue), 'admin_adjust_stock', [
        PRODUCT.oil,
        lagos,
        -1,
        'offline_sale',
        'Sold on WhatsApp',
      ]),
    ).rejects.toThrow(/recording, returning or voiding an offline sale/)
  })
})

describe('offline sales access', () => {
  it('lets only order operators (and super admins) record, correct or void', async () => {
    const customer = await createUser(db)
    const finance = await createUser(db, { roles: ['finance_operator'] })
    for (const actor of [customer, finance, catalogue]) {
      await expect(record(sale([line(PRODUCT.oil, 1)]), actor)).rejects.toThrow(/Not authorised/)
    }
    await expect(
      rpc(db, anon, 'admin_record_offline_sale', [sale([line(PRODUCT.oil, 1)])]),
    ).rejects.toThrow(/permission denied/)
    const admin = await createUser(db, { roles: ['super_admin'] })
    const s = await record(sale([line(PRODUCT.oil, 1)]), admin)
    await expect(
      rpc(db, user(finance), 'admin_void_offline_sale', [s.id, 'Not mine to void']),
    ).rejects.toThrow(/Not authorised/)
  })

  it('lets sales and finance staff read sales; hides them from others; blocks direct writes', async () => {
    const s = await record(sale([line(PRODUCT.oil, 1)]))
    const finance = await createUser(db, { roles: ['finance_operator'] })
    const customer = await createUser(db)
    const visible = async (actor: string) =>
      (await as(db, user(actor), (tx) => tx.query('select id from public.offline_sales'))).rows
        .length
    expect(await visible(operator)).toBe(1)
    expect(await visible(finance)).toBe(1)
    expect(await visible(customer)).toBe(0)
    expect(await visible(catalogue)).toBe(0)
    const list = await rpc<{ reference: string }[]>(db, user(finance), 'admin_offline_sales', [
      null,
      50,
    ])
    expect(list.map((r) => r.reference)).toEqual([s.reference])
    // No write policies: direct edits and inserts touch nothing; changes go through the functions.
    const edited = await as(db, user(operator), (tx) =>
      tx.query("update public.offline_sales set note = 'edited' where id = $1 returning id", [
        s.id,
      ]),
    )
    expect(edited.rows).toHaveLength(0)
    await expect(
      as(db, user(operator), (tx) =>
        tx.query(
          `insert into public.offline_sale_items (sale_id, product_id, product_name, product_kind, quantity, unit_price_kobo)
           values ($1, $2, 'x', 'standard', 1, 1)`,
          [s.id, PRODUCT.oil],
        ),
      ),
    ).rejects.toThrow(/row-level security/)
    const anonRows = await as(db, anon, (tx) => tx.query('select id from public.offline_sales'))
    expect(anonRows.rows).toHaveLength(0)
  })
})

interface StockStatus {
  product_id: string
  location_id: string
  on_hand: number
  reserved: number
  available: number
  low_stock_level: number | null
  restock_to_level: number | null
  stock_state: string
  recommended_restock: number | null
}

async function status(productId: string, locationId = lagos): Promise<StockStatus | undefined> {
  const rows = await as(db, user(catalogue), (tx) =>
    tx.query<StockStatus>('select * from public.admin_stock_status()'),
  )
  return rows.rows.find((r) => r.product_id === productId && r.location_id === locationId)
}

const setThreshold = (productId: string, low: number | null, to: number | null, loc = lagos) =>
  rpc(db, user(catalogue), 'admin_set_stock_threshold', [productId, loc, low, to])

describe('availability models, varieties and customer details', () => {
  it('requires the customer name; phone and email stay optional', async () => {
    await expect(
      record(sale([line(PRODUCT.oil, 1)], { customer: { name: '  ' } })),
    ).rejects.toThrow(/customer's name/)
    await expect(record(sale([line(PRODUCT.oil, 1)], { customer: undefined }))).rejects.toThrow(
      /customer's name/,
    )
    const s = await record(sale([line(PRODUCT.oil, 1)], { customer: { name: 'Ada' } }))
    const row = await saleRow(s.id)
    expect(row).toMatchObject({ customer_name: 'Ada', customer_phone: null, customer_email: null })
    await expect(
      rpc(db, user(operator), 'admin_correct_offline_sale', [s.id, { customer_name: '' }, 'Typo']),
    ).rejects.toThrow(/customer's name/)
  })

  it('requires a Beans variety and keeps Honey and Drum Beans as separate lines', async () => {
    await expect(record(sale([line(PRODUCT.beans, 2)]))).rejects.toThrow(/Choose the bean type/)
    await expect(
      record(sale([line(PRODUCT.beans, 2, 900_000, { bean_type: 'kidney' })])),
    ).rejects.toThrow(/not available/)
    await expect(
      record(sale([line(PRODUCT.survivalBundle, 1)])), // bundles containing beans too
    ).rejects.toThrow(/Choose the bean type/)
    const s = await record(
      sale([
        line(PRODUCT.beans, 2, 900_000, { bean_type: 'oloyin' }),
        line(PRODUCT.beans, 1, 900_000, { bean_type: 'drum' }),
      ]),
    )
    const { rows } = await db.query<{
      option_key: string
      quantity: number
      selected_options: unknown
    }>(
      'select option_key, quantity, selected_options from public.offline_sale_items where sale_id = $1 order by option_key',
      [s.id],
    )
    expect(rows.map((r) => [r.option_key, r.quantity])).toEqual([
      ['bean_type=drum', 1],
      ['bean_type=oloyin', 2],
    ])
    expect(rows[1]?.selected_options).toEqual([
      {
        code: 'bean_type',
        label: 'Bean type',
        value: 'oloyin',
        value_label: 'Oloyin (Honey) Beans',
      },
    ])
    const audit = await db.query<{ after_data: { items: { options: unknown[] }[] } }>(
      `select after_data from public.admin_audit_log where action = 'offline_sale_recorded' and entity_id = $1`,
      [s.id],
    )
    expect(audit.rows[0]?.after_data.items.every((i) => i.options.length === 1)).toBe(true)
    await expect(
      record(
        sale([
          line(PRODUCT.beans, 1, 900_000, { bean_type: 'drum' }),
          line(PRODUCT.beans, 1, 900_000, { bean_type: 'drum' }),
        ]),
      ),
    ).rejects.toThrow(/appears twice/)
  })

  it('sells procure-to-order beans at zero stock but refuses stock-tracked products at zero', async () => {
    expect(await available(PRODUCT.beans)).toBe(0)
    const s = await record(sale([line(PRODUCT.beans, 5, 900_000, { bean_type: 'drum' })]))
    expect(await available(PRODUCT.beans)).toBe(0)
    const moves = await db.query<{ n: number }>(
      'select count(*)::int as n from public.inventory_movements where offline_sale_id = $1',
      [s.id],
    )
    expect(moves.rows[0]?.n).toBe(0)

    await setLagosStock(db, PRODUCT.oil, 0)
    await expect(record(sale([line(PRODUCT.oil, 1)]))).rejects.toThrow(/Not enough stock/)
    const none = await db.query<{ n: number }>(
      `select count(*)::int as n from public.offline_sales s
         join public.offline_sale_items i on i.sale_id = s.id where i.product_id = $1`,
      [PRODUCT.oil],
    )
    expect(none.rows[0]?.n).toBe(0) // nothing half-recorded
  })
})

describe('offline order fulfilment and payments', () => {
  it('moves an order forward through fulfilment independently of payment', async () => {
    const s = await record(
      sale([line(PRODUCT.sauceLitre, 4, 1_565_000)], {
        payment_status: 'unpaid',
        fulfilment_status: 'recorded',
        channel: 'instagram',
      }),
    )
    expect((await saleRow(s.id)).fulfilment_status).toBe('recorded')
    const move = (to: string) =>
      rpc(db, user(operator), 'admin_set_offline_fulfilment', [s.id, to, null])
    await move('preparing')
    await move('ready_for_dispatch')
    await expect(move('preparing')).rejects.toThrow(/reason is required/)
    await expect(move('shipped')).rejects.toThrow(/Unknown order status/)
    await move('delivered') // dispatched may be skipped
    const row = await saleRow(s.id)
    expect(row).toMatchObject({ fulfilment_status: 'delivered', payment_status: 'unpaid' })
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.admin_audit_log
        where action = 'offline_fulfilment_changed' and entity_id = $1`,
      [s.id],
    )
    expect(rows[0]?.n).toBe(3)
  })

  it('records walk-in sales as completed at once; older sales count as completed', async () => {
    const s = await record(
      sale([line(PRODUCT.oil, 1)], { channel: 'walk_in', fulfilment_status: 'completed' }),
    )
    expect((await saleRow(s.id)).fulfilment_status).toBe('completed')
    await expect(
      rpc(db, user(operator), 'admin_set_offline_fulfilment', [s.id, 'completed', null]),
    ).rejects.toThrow(/already completed/)
  })

  it('records part payments towards the balance without allowing overpayment', async () => {
    const s = await record(sale([line(PRODUCT.oil, 2, 750_000)], { payment_status: 'unpaid' }))
    const pay = (kobo: number) =>
      rpc(db, user(operator), 'admin_record_offline_payment', [s.id, kobo, 'cash', 'Deposit'])
    await pay(500_000)
    expect(await saleRow(s.id)).toMatchObject({
      payment_status: 'part_paid',
      amount_paid_kobo: 500_000,
    })
    await expect(pay(1_000_001)).rejects.toThrow(
      'The customer has paid ₦0.01 more than the outstanding balance of ₦10,000. Please check the amount entered.',
    )
    await expect(pay(0)).rejects.toThrow(/amount received/)
    await pay(1_000_000)
    expect(await saleRow(s.id)).toMatchObject({
      payment_status: 'paid',
      amount_paid_kobo: 1_500_000,
      payment_method: null, // methods belong to the payment records
      fulfilment_status: 'recorded',
    })
    const { rows } = await db.query<{ amount_kobo: number; payment_method: string }>(
      'select amount_kobo, payment_method::text from public.offline_sale_payments where sale_id = $1 order by created_at',
      [s.id],
    )
    expect(rows).toEqual([
      { amount_kobo: 500_000, payment_method: 'cash' },
      { amount_kobo: 1_000_000, payment_method: 'cash' },
    ])
  })

  it('refuses fulfilment and payment changes to voided sales and to other roles', async () => {
    const s = await record(sale([line(PRODUCT.oil, 1)], { payment_status: 'unpaid' }))
    for (const role of [
      catalogue,
      await createUser(db, { roles: ['finance_operator'] }),
      await createUser(db),
    ]) {
      await expect(
        rpc(db, user(role), 'admin_set_offline_fulfilment', [s.id, 'preparing', null]),
      ).rejects.toThrow(/Not authorised/)
      await expect(
        rpc(db, user(role), 'admin_record_offline_payment', [s.id, 100, 'cash', null]),
      ).rejects.toThrow(/Not authorised/)
    }
    await expect(
      as(db, anon, (tx) =>
        tx.query(`select public.admin_set_offline_fulfilment($1, 'preparing', null)`, [s.id]),
      ),
    ).rejects.toThrow(/permission denied|Not authorised/)
    await rpc(db, user(operator), 'admin_void_offline_sale', [s.id, 'Wrong customer'])
    await expect(
      rpc(db, user(operator), 'admin_set_offline_fulfilment', [s.id, 'preparing', null]),
    ).rejects.toThrow(/voided/)
    await expect(
      rpc(db, user(operator), 'admin_record_offline_payment', [s.id, 100, 'cash', null]),
    ).rejects.toThrow(/voided/)
  })
})

describe('stock thresholds', () => {
  it('classifies healthy, low and out-of-stock against available stock', async () => {
    await setThreshold(PRODUCT.oil, 10, 40)
    await setLagosStock(db, PRODUCT.oil, 25)
    expect((await status(PRODUCT.oil))?.stock_state).toBe('healthy')
    await setLagosStock(db, PRODUCT.oil, 10)
    expect(await status(PRODUCT.oil)).toMatchObject({
      stock_state: 'low',
      available: 10,
      recommended_restock: 30,
    })
    await setLagosStock(db, PRODUCT.oil, 0)
    expect(await status(PRODUCT.oil)).toMatchObject({
      stock_state: 'out_of_stock',
      recommended_restock: 40,
    })
  })

  it('separates physical stock from stock held for orders', async () => {
    await setThreshold(PRODUCT.oil, 5, 20)
    await setLagosStock(db, PRODUCT.oil, 8)
    const order = await createOrder(
      db,
      checkoutPayload({ items: [{ product_id: PRODUCT.oil, quantity: 4 }] }),
    )
    expect(order.ok).toBe(true)
    await supplyFrom(db, order.order_id) // the order's stock is now held at Mainland
    expect(await status(PRODUCT.oil)).toMatchObject({
      on_hand: 8,
      reserved: 4,
      available: 4,
      stock_state: 'low',
      recommended_restock: 16,
    })
  })

  it('works per location and does not alert for places a product was never stocked', async () => {
    expect((await status(PRODUCT.oil, abuja))?.stock_state).toBe('not_stocked')
    await setThreshold(PRODUCT.oil, 2, 10, abuja)
    expect((await status(PRODUCT.oil, abuja))?.stock_state).toBe('out_of_stock')
    expect((await status(PRODUCT.oil, lagos))?.stock_state).toBe('no_threshold')
  })

  it('has no stock thresholds for made-to-order Kitchen Power or bundles', async () => {
    await expect(setThreshold(PRODUCT.sauceLitre, 5, 10)).rejects.toThrow(/does not track stock/)
    await expect(setThreshold(PRODUCT.tasteOfHome, 5, 10)).rejects.toThrow(/does not track stock/)
    const rows = await as(db, user(catalogue), (tx) =>
      tx.query<StockStatus>('select * from public.admin_stock_status()'),
    )
    const ids = new Set(rows.rows.map((r) => r.product_id))
    expect(ids.has(PRODUCT.sauceLitre)).toBe(false)
    expect(ids.has(PRODUCT.tasteOfHome)).toBe(false)
  })

  it('validates levels, clears thresholds and audits each change', async () => {
    await expect(setThreshold(PRODUCT.oil, 10, 10)).rejects.toThrow(/higher than the low-stock/)
    await setThreshold(PRODUCT.oil, 10, 30)
    await setThreshold(PRODUCT.oil, 12, 36)
    await setThreshold(PRODUCT.oil, null, null)
    expect((await status(PRODUCT.oil))?.low_stock_level).toBeNull()
    const { rows } = await db.query<{ before_data: unknown; after_data: unknown }>(
      `select before_data, after_data from public.admin_audit_log
        where action = 'stock_threshold_set' order by id`,
    )
    expect(rows).toHaveLength(3)
    expect(rows[1]?.before_data).toEqual({ low_stock_level: 10, restock_to_level: 30 })
    expect(rows[2]?.after_data).toBeNull()
  })

  it('lets only catalogue managers set thresholds; order staff may read status', async () => {
    await expect(
      rpc(db, user(operator), 'admin_set_stock_threshold', [PRODUCT.oil, lagos, 1, 5]),
    ).rejects.toThrow(/Not authorised/)
    const customer = await createUser(db)
    await expect(
      as(db, user(customer), (tx) => tx.query('select * from public.admin_stock_status()')),
    ).rejects.toThrow(/Not authorised/)
    const rows = await as(db, user(operator), (tx) =>
      tx.query('select * from public.admin_stock_status()'),
    )
    expect(rows.rows.length).toBeGreaterThan(0)
  })
})
