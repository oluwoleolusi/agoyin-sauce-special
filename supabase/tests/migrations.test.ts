// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { migrateFreshDb as createTestDb, migrationFiles } from './helpers/db'

describe('migrations', () => {
  it('apply cleanly to an empty database', async () => {
    const db = await createTestDb()
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_tables where schemaname = 'public'`,
    )
    expect(migrationFiles.length).toBeGreaterThan(0)
    expect(rows[0]?.n).toBeGreaterThan(20)
  })

  it('enable RLS on every public table', async () => {
    const db = await createTestDb()
    const { rows } = await db.query<{ tablename: string }>(
      `select c.relname as tablename from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    )
    expect(rows).toEqual([])
  })
})
