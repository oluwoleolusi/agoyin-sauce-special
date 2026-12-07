// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { as, createTestDb, createUser, user } from './helpers/db'

let db: PGlite
let operator: string
let customer: string

beforeAll(async () => {
  db = await createTestDb()
  operator = await createUser(db, { roles: ['order_operator'] })
  customer = await createUser(db)
})

const preview = (actor: string, state: string, area: string, grams: number | null) =>
  as(db, user(actor), (tx) =>
    tx.query<{ method: string; status: string; fee_kobo: number | null; pod_enabled: boolean }>(
      'select * from public.admin_delivery_preview($1, $2, $3)',
      [state, area, grams],
    ),
  )

describe('admin delivery preview', () => {
  it('shows staff the same options checkout uses', async () => {
    const staff = await preview(operator, 'Lagos', 'Yaba', 800)
    const direct = await db.query<{ method: string; status: string; fee_kobo: number | null }>(
      "select method, status, fee_kobo from public.delivery_methods_for('Lagos', 'Yaba', 800)",
    )
    expect(staff.rows.length).toBeGreaterThan(0)
    expect(staff.rows.map((r) => [r.method, r.status, r.fee_kobo])).toEqual(
      direct.rows.map((r) => [r.method, r.status, r.fee_kobo]),
    )
  })

  it('is refused to customers', async () => {
    await expect(preview(customer, 'Lagos', '', 800)).rejects.toThrow(/Not authorised/)
  })
})
