import { PGlite, type PGliteInterface, type Transaction } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const supabaseDir = join(import.meta.dirname, '..', '..')
const migrationsDir = join(supabaseDir, 'migrations')

export const migrationFiles = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()

/** In-memory Postgres with the Supabase shim and every migration applied. */
export async function migrateFreshDb(): Promise<PGlite> {
  const db = await PGlite.create()
  await db.exec(readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8'))
  for (const file of migrationFiles) {
    try {
      await db.exec(readFileSync(join(migrationsDir, file), 'utf8'))
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${String(error)}`, { cause: error })
    }
  }
  return db
}

let template: Promise<PGlite> | undefined

/** Independent copy of a migrated database (migrations run once per test file). */
export async function createTestDb(): Promise<PGliteInterface> {
  template ??= migrateFreshDb()
  return (await template).clone()
}

export type DbRole = 'anon' | 'authenticated' | 'service_role'

export interface Actor {
  role: DbRole
  userId?: string
}

export const anon: Actor = { role: 'anon' }
export const service: Actor = { role: 'service_role' }
export const user = (userId: string): Actor => ({ role: 'authenticated', userId })

/**
 * Runs fn inside a transaction as the given PostgREST-style role, the same
 * way Supabase applies a request's JWT. Rolls back if fn throws.
 */
export async function as<T>(
  db: PGliteInterface,
  actor: Actor,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify({ role: actor.role, sub: actor.userId ?? '' })
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
    await tx.exec(`set local role ${actor.role}`)
    return fn(tx)
  })
}

/** Calls a SQL function and returns its single result value. */
export async function rpc<T = unknown>(
  db: PGliteInterface,
  actor: Actor,
  fn: string,
  args: unknown[] = [],
): Promise<T> {
  return as(db, actor, async (tx) => {
    const placeholders = args.map((_, i) => `$${String(i + 1)}`).join(', ')
    const result = await tx.query<{ r: T }>(`select public.${fn}(${placeholders}) as r`, args)
    return result.rows[0]?.r as T
  })
}

let userCounter = 0

/** Creates an auth user (profile is created by trigger) and optionally staff roles. */
export async function createUser(
  db: PGliteInterface,
  opts: { email?: string; roles?: string[]; phone?: string } = {},
): Promise<string> {
  userCounter += 1
  const email = opts.email ?? `user${String(userCounter)}@example.test`
  const { rows } = await db.query<{ id: string }>(
    'insert into auth.users (email) values ($1) returning id',
    [email],
  )
  const id = rows[0]?.id
  if (!id) throw new Error('user insert failed')
  for (const role of opts.roles ?? []) {
    await db.query('insert into public.user_roles (user_id, role) values ($1, $2)', [id, role])
  }
  if (opts.phone) {
    await db.query('update public.profiles set phone_e164 = $2 where id = $1', [id, opts.phone])
  }
  return id
}

/** Creates an active affiliate with a referral code; returns ids. */
export async function createAffiliate(
  db: PGliteInterface,
  code: string,
  opts: { email?: string; phone?: string } = {},
): Promise<{ userId: string; affiliateId: string }> {
  const admin = await createUser(db, { roles: ['super_admin'] })
  const userId = await createUser(db, opts)
  const { rows } = await db.query<{ email: string }>('select email from auth.users where id = $1', [
    userId,
  ])
  const affiliateId = await rpc<string>(db, user(admin), 'admin_create_affiliate', [
    rows[0]?.email,
    code,
  ])
  return { userId, affiliateId }
}

export const PRODUCT = {
  sauce800g: '00000000-0000-4000-8000-000000000001',
  sauceLitre: '00000000-0000-4000-8000-000000000002',
  tasteOfHome: '00000000-0000-4000-8000-000000000003',
  survivalBundle: '00000000-0000-4000-8000-000000000004',
  completeBundle: '00000000-0000-4000-8000-000000000005',
  threeJarBundle: '00000000-0000-4000-8000-000000000006',
  beans: '00000000-0000-4000-8000-000000000008',
  oil: '00000000-0000-4000-8000-000000000009',
} as const

export function newKey(): string {
  return crypto.randomUUID()
}

export function checkoutPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    idempotency_key: newKey(),
    items: [{ product_id: PRODUCT.sauce800g, quantity: 2 }],
    contact: { name: 'Ada Customer', email: 'ada@example.test', phone: '0803 123 4567' },
    delivery: { state: 'Lagos', area: 'Yaba', address_line1: '12 Example Street' },
    payment_method: 'paystack',
    ...overrides,
  }
}

export interface QuoteError {
  code: string
  product_id?: string
  message: string
  reason?: string
}

export interface OrderResult {
  ok: boolean
  duplicate?: boolean
  order_id?: string
  order_number?: string
  total_kobo?: number
  errors?: QuoteError[]
}

export async function createOrder(
  db: PGliteInterface,
  payload: Record<string, unknown>,
  customerId: string | null = null,
): Promise<OrderResult> {
  return rpc<OrderResult>(db, service, 'create_order', [payload, customerId])
}
