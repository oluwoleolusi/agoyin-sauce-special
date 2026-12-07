// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  anon,
  as,
  checkoutPayload,
  createAffiliate,
  createOrder,
  createTestDb,
  createUser,
  rpc,
  user,
} from './helpers/db'

let db: PGlite
let admin: string

beforeEach(async () => {
  db = await createTestDb()
  admin = await createUser(db, { roles: ['super_admin'] })
})

const apply = (userId: string, code: string | null = null, note: string | null = null) =>
  rpc<string>(db, user(userId), 'apply_as_affiliate', [code, note])

const review = (
  affiliateId: string,
  approve: boolean,
  code: string | null,
  reason: string | null,
) =>
  rpc<string | null>(db, user(admin), 'admin_review_affiliate', [
    affiliateId,
    approve,
    code,
    reason,
  ])

const capture = (code: string) =>
  rpc<{ status: string }>(db, anon, 'capture_referral', [code, crypto.randomUUID(), '/'])

async function profileOf(userId: string) {
  const { rows } = await db.query<{ id: string; status: string; review_note: string | null }>(
    'select id, status, review_note from public.affiliate_profiles where user_id = $1',
    [userId],
  )
  const row = rows[0]
  if (!row) throw new Error('no affiliate profile')
  return row
}

async function codesOf(affiliateId: string) {
  const { rows } = await db.query<{ code: string }>(
    'select code from public.referral_codes where affiliate_id = $1',
    [affiliateId],
  )
  return rows.map((r) => r.code)
}

describe('affiliate application', () => {
  it('records a pending application with no referral code yet', async () => {
    const applicant = await createUser(db)
    expect(await apply(applicant, 'chef-ada', 'I cook for my office')).toBe('pending')
    const profile = await profileOf(applicant)
    expect(profile.status).toBe('pending')
    expect(await codesOf(profile.id)).toEqual([])
    // The requested code does not work as a referral link until approved.
    expect((await capture('CHEF-ADA')).status).toBe('invalid')
  })

  it('requires a signed-in user and a well-formed, free code', async () => {
    await expect(rpc(db, anon, 'apply_as_affiliate', [null, null])).rejects.toThrow()
    const applicant = await createUser(db)
    await expect(apply(applicant, 'no spaces!')).rejects.toThrow(/Referral codes are/)
    await createAffiliate(db, 'TAKEN')
    await expect(apply(applicant, 'taken')).rejects.toThrow(/already taken/)
  })

  it('prevents a second application while one is pending or approved', async () => {
    const applicant = await createUser(db)
    await apply(applicant)
    await expect(apply(applicant)).rejects.toThrow(/already being reviewed/)
    await review((await profileOf(applicant)).id, true, null, null)
    await expect(apply(applicant)).rejects.toThrow(/already in the affiliate programme/)
  })

  it('does not let applicants approve themselves', async () => {
    const applicant = await createUser(db)
    await apply(applicant)
    const { id } = await profileOf(applicant)
    await expect(
      rpc(db, user(applicant), 'admin_review_affiliate', [id, true, null, null]),
    ).rejects.toThrow(/Not authorised/)
    await as(db, user(applicant), (tx) =>
      tx.query(`update public.affiliate_profiles set status = 'active' where id = $1`, [id]),
    )
    expect((await profileOf(applicant)).status).toBe('pending')
  })
})

describe('affiliate approval', () => {
  it('issues the requested code, records Level 1 and makes the link work', async () => {
    const applicant = await createUser(db)
    await apply(applicant, 'chef-ada')
    const { id } = await profileOf(applicant)
    expect(await review(id, true, null, null)).toBe('CHEF-ADA')
    expect((await profileOf(applicant)).status).toBe('active')
    expect(await codesOf(id)).toEqual(['CHEF-ADA'])
    const history = await db.query<{ to_level: number }>(
      'select to_level from public.affiliate_level_history where affiliate_id = $1',
      [id],
    )
    expect(history.rows).toEqual([{ to_level: 1 }])
    expect((await capture('chef-ada')).status).toBe('attributed')
    const audit = await db.query(
      `select 1 from public.admin_audit_log where action = 'affiliate_approved' and entity_id = $1`,
      [id],
    )
    expect(audit.rows).toHaveLength(1)
  })

  it('generates an unambiguous 8-character code when none is requested', async () => {
    const applicant = await createUser(db)
    await apply(applicant)
    const code = await review((await profileOf(applicant)).id, true, null, null)
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
  })

  it('lets the admin override the code, and refuses a code taken in the meantime', async () => {
    const first = await createUser(db)
    const second = await createUser(db)
    await apply(first, 'SAME')
    await apply(second, 'SAME')
    await review((await profileOf(first)).id, true, null, null)
    const { id } = await profileOf(second)
    await expect(review(id, true, null, null)).rejects.toThrow(/already taken/)
    expect(await review(id, true, 'same-two', null)).toBe('SAME-TWO')
  })

  it('rejects with a reason, and lets the applicant apply again', async () => {
    const applicant = await createUser(db)
    await apply(applicant)
    const { id } = await profileOf(applicant)
    await expect(review(id, false, null, '')).rejects.toThrow(/reason is required/)
    await review(id, false, null, 'Please add your social handle')
    expect(await profileOf(applicant)).toMatchObject({
      status: 'rejected',
      review_note: 'Please add your social handle',
    })
    expect(await codesOf(id)).toEqual([])
    await expect(review(id, true, null, null)).rejects.toThrow(/Only pending/)
    expect(await apply(applicant, null, 'Instagram: @ada')).toBe('pending')
    expect((await profileOf(applicant)).review_note).toBeNull()
  })
})

describe('affiliate status changes', () => {
  it('suspension stops new attribution and orders; reinstatement restores it', async () => {
    const { affiliateId } = await createAffiliate(db, 'PAUSE')
    const setStatus = (status: string) =>
      rpc(db, user(admin), 'admin_set_affiliate_status', [affiliateId, status, 'Owner request'])

    await setStatus('suspended')
    expect((await capture('PAUSE')).status).toBe('invalid')
    const order = await createOrder(db, checkoutPayload({ referral_code: 'PAUSE' }))
    // Recorded for disputes, but never eligible for commission.
    const { rows } = await db.query(
      'select outcome, eligible_for_commission from public.order_attributions where order_id = $1',
      [order.order_id],
    )
    expect(rows).toEqual([
      { outcome: 'rejected_affiliate_inactive', eligible_for_commission: false },
    ])

    await setStatus('active')
    expect((await capture('PAUSE')).status).toBe('attributed')
  })

  it('requires a reason, allows only valid moves and treats termination as final', async () => {
    const { affiliateId } = await createAffiliate(db, 'ENDING')
    await expect(
      rpc(db, user(admin), 'admin_set_affiliate_status', [affiliateId, 'suspended', '']),
    ).rejects.toThrow(/reason is required/)
    await expect(
      rpc(db, user(admin), 'admin_set_affiliate_status', [affiliateId, 'pending', 'Because']),
    ).rejects.toThrow(/Cannot move/)
    await rpc(db, user(admin), 'admin_set_affiliate_status', [affiliateId, 'terminated', 'Fraud'])
    await expect(
      rpc(db, user(admin), 'admin_set_affiliate_status', [affiliateId, 'active', 'Undo']),
    ).rejects.toThrow(/Cannot move/)
  })

  it('is restricted to super admins', async () => {
    const { affiliateId } = await createAffiliate(db, 'GUARDED')
    const finance = await createUser(db, { roles: ['finance_operator'] })
    await expect(
      rpc(db, user(finance), 'admin_set_affiliate_status', [affiliateId, 'suspended', 'Test']),
    ).rejects.toThrow(/Not authorised/)
  })
})

describe('admin affiliate list', () => {
  it('lists pending applications first with contact details, for admin and finance only', async () => {
    await createAffiliate(db, 'ACTIVE1', { email: 'active@example.test' })
    const applicant = await createUser(db, { email: 'applicant@example.test' })
    await apply(applicant, 'NEWBIE', 'Food blogger')

    const list = await rpc<{ email: string; status: string; codes: string[] }[]>(
      db,
      user(admin),
      'admin_list_affiliates',
    )
    expect(list.map((a) => [a.email, a.status, a.codes])).toEqual([
      ['applicant@example.test', 'pending', []],
      ['active@example.test', 'active', ['ACTIVE1']],
    ])

    const finance = await createUser(db, { roles: ['finance_operator'] })
    expect(await rpc<unknown[]>(db, user(finance), 'admin_list_affiliates')).toHaveLength(2)
    await expect(rpc(db, user(applicant), 'admin_list_affiliates')).rejects.toThrow(
      /Not authorised/,
    )
  })

  it('keeps the internal code generator off the API', async () => {
    await expect(rpc(db, user(admin), 'generate_referral_code')).rejects.toThrow()
  })
})
