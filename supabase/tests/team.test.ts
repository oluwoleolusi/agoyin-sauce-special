// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { anon, as, createTestDb, createUser, rpc, user } from './helpers/db'

let db: PGlite
let owner: string

beforeEach(async () => {
  db = await createTestDb()
  owner = await createUser(db, { email: 'owner@example.test', roles: ['super_admin'] })
})

interface Staff {
  members: {
    user_id: string
    email: string
    roles: string[]
    suspended: boolean
    is_you: boolean
  }[]
  invitations: { id: string; email: string; roles: string[] }[]
  active_super_admins: number
}

const list = (actor = owner) => rpc<Staff>(db, user(actor), 'admin_list_staff')
const invite = (email: string, roles: string[], actor = owner) =>
  rpc<string>(db, user(actor), 'admin_invite_staff', [email, roles])
const setRoles = (target: string, roles: string[], actor = owner) =>
  rpc(db, user(actor), 'admin_set_staff_roles', [target, roles, 'Test change'])
const accept = (actor: string) => rpc<number>(db, user(actor), 'accept_staff_invitations')
const myRoles = async (actor: string) =>
  (
    await as(db, user(actor), (tx) => tx.query<{ r: string }>('select public.my_roles() as r'))
  ).rows.map((r) => r.r)

describe('team list and access', () => {
  it('is for super admins only, enforced by the database', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    expect((await list()).members.map((m) => [m.email, m.roles, m.is_you])).toEqual([
      ['owner@example.test', ['super_admin'], true],
      [expect.stringMatching(/@example\.test$/), ['order_operator'], false],
    ])
    await expect(list(operator)).rejects.toThrow(/Only a super admin/)
    await expect(invite('x@example.test', ['order_operator'], operator)).rejects.toThrow(
      /Only a super admin/,
    )
    // No self-promotion, by function or by writing the table directly.
    await expect(setRoles(operator, ['order_operator', 'super_admin'], operator)).rejects.toThrow(
      /Only a super admin/,
    )
    await expect(
      as(db, user(operator), (tx) =>
        tx.query(`insert into public.user_roles (user_id, role) values ($1, 'super_admin')`, [
          operator,
        ]),
      ),
    ).rejects.toThrow(/row-level security/)
    await expect(
      as(db, anon, (tx) => tx.query('select public.admin_list_staff()')),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('invitations', () => {
  it('invites by email; roles are granted when that confirmed address signs in', async () => {
    const id = await invite(' New.Person@Example.test ', ['order_operator', 'finance_operator'])
    const { rows } = await db.query<{
      event_type: string
      recipient: string
      idempotency_key: string
    }>('select event_type, recipient, idempotency_key from public.notification_events')
    expect(rows).toEqual([
      {
        event_type: 'staff_invitation',
        recipient: 'new.person@example.test',
        idempotency_key: `staff_invitation:${id}`,
      },
    ])
    expect((await list()).invitations.map((i) => [i.email, i.roles])).toEqual([
      ['new.person@example.test', ['order_operator', 'finance_operator']],
    ])

    const stranger = await createUser(db, { email: 'someone.else@example.test' })
    expect(await accept(stranger)).toBe(0)
    const invited = await createUser(db, { email: 'new.person@example.test' })
    expect(await accept(invited)).toBe(1)
    expect((await myRoles(invited)).sort()).toEqual(['finance_operator', 'order_operator'])
    expect(await accept(invited)).toBe(0) // used once
    expect((await list()).invitations).toEqual([])
    await expect(invite('new.person@example.test', ['order_operator'])).rejects.toThrow(
      /already on the team/,
    )
  })

  it('ignores unconfirmed, expired and revoked invitations; a new invitation replaces the old', async () => {
    await invite('late@example.test', ['catalogue_manager'])
    await db.query(`update public.staff_invitations set expires_at = now() - interval '1 minute'`)
    const late = await createUser(db, { email: 'late@example.test' })
    expect(await accept(late)).toBe(0)

    const first = await invite('twice@example.test', ['order_operator'])
    await invite('twice@example.test', ['finance_operator'])
    const open = (await list()).invitations.filter((i) => i.email === 'twice@example.test')
    expect(open.map((i) => i.roles)).toEqual([['finance_operator']])
    expect(open[0]?.id).not.toBe(first)

    const revoked = await invite('revoked@example.test', ['order_operator'])
    await rpc(db, user(owner), 'admin_revoke_staff_invitation', [revoked])
    const r = await createUser(db, { email: 'revoked@example.test' })
    expect(await accept(r)).toBe(0)

    await invite('unconfirmed@example.test', ['order_operator'])
    const u = await createUser(db, { email: 'unconfirmed@example.test' })
    await db.query('update auth.users set email_confirmed_at = null where id = $1', [u])
    expect(await accept(u)).toBe(0)
    await expect(invite('not-an-email', ['order_operator'])).rejects.toThrow(/valid email/)
    await expect(invite('a@example.test', [])).rejects.toThrow(/at least one role/)
    await expect(invite('a@example.test', ['owner'])).rejects.toThrow(/Unknown role/)
  })
})

describe('roles, suspension and the last super admin', () => {
  it('changes roles with an audit entry', async () => {
    const staff = await createUser(db, { email: 'staff@example.test', roles: ['order_operator'] })
    await setRoles(staff, ['catalogue_manager'])
    expect(await myRoles(staff)).toEqual(['catalogue_manager'])
    const { rows } = await db.query<{
      before_data: { roles: string[] }
      after_data: { roles: string[] }
    }>(
      `select before_data, after_data from public.admin_audit_log where action = 'staff_roles_changed'`,
    )
    expect(rows[0]).toMatchObject({
      before_data: { roles: ['order_operator'] },
      after_data: { roles: ['catalogue_manager'] },
    })
    await expect(setRoles(staff, ['catalogue_manager'])).rejects.toThrow(/Nothing to change/)
    const customer = await createUser(db)
    await expect(setRoles(customer, ['order_operator'])).rejects.toThrow(/invite them/)
  })

  it('never removes, demotes or suspends the last active super admin', async () => {
    await expect(setRoles(owner, ['order_operator'])).rejects.toThrow(
      /At least one active super admin/,
    )
    await expect(
      db.query('delete from public.user_roles where user_id = $1', [owner]),
    ).rejects.toThrow(/At least one active super admin/)
    await expect(
      as(db, user(owner), (tx) =>
        tx.query('delete from public.user_roles where user_id = $1', [owner]),
      ),
    ).rejects.toThrow(/At least one active super admin/)
    await expect(rpc(db, user(owner), 'admin_suspend_staff', [owner, 'Testing'])).rejects.toThrow(
      /your own account/,
    )

    const second = await createUser(db, { roles: ['super_admin'] })
    await setRoles(owner, ['order_operator', 'super_admin'])
    await rpc(db, user(second), 'admin_set_staff_roles', [
      owner,
      ['order_operator'],
      'Stepping back',
    ])
    expect((await list(second)).active_super_admins).toBe(1)
    await expect(
      rpc(db, user(second), 'admin_set_staff_roles', [second, ['finance_operator'], 'Oops']),
    ).rejects.toThrow(/At least one active super admin/)
  })

  it('suspends and reinstates: a suspended account loses access everywhere', async () => {
    const staff = await createUser(db, { roles: ['order_operator'] })
    await expect(rpc(db, user(owner), 'admin_suspend_staff', [staff, ''])).rejects.toThrow(/reason/)
    await rpc(db, user(owner), 'admin_suspend_staff', [staff, 'Left the business'])
    expect(await myRoles(staff)).toEqual([])
    await expect(rpc(db, user(staff), 'admin_offline_sales', [null, 50, false])).rejects.toThrow(
      /Not authorised/,
    )
    const seen = await as(db, user(staff), (tx) => tx.query('select id from public.orders'))
    expect(seen.rows).toEqual([])
    expect((await list()).members.find((m) => m.user_id === staff)).toMatchObject({
      suspended: true,
      roles: ['order_operator'],
    })
    await expect(rpc(db, user(owner), 'admin_suspend_staff', [staff, 'Again'])).rejects.toThrow(
      /already suspended/,
    )
    await rpc(db, user(owner), 'admin_reinstate_staff', [staff, 'Returned'])
    expect(await myRoles(staff)).toEqual(['order_operator'])
    const actions = await db.query<{ action: string }>(
      `select action from public.admin_audit_log where entity_type = 'staff' order by id`,
    )
    expect(actions.rows.map((r) => r.action)).toEqual(['staff_suspended', 'staff_reinstated'])
  })

  it('cannot suspend the last other super admin into a lockout', async () => {
    const second = await createUser(db, { roles: ['super_admin'] })
    await rpc(db, user(owner), 'admin_suspend_staff', [second, 'Temporary'])
    expect((await list()).active_super_admins).toBe(1)
    // The remaining super admin cannot be suspended by the suspended one.
    await expect(rpc(db, user(second), 'admin_suspend_staff', [owner, 'Revenge'])).rejects.toThrow(
      /Only a super admin/,
    )
  })
})
