// @vitest-environment node
import type { PGliteInterface as PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { anon, as, createTestDb, createUser, rpc, user } from './helpers/db'

let db: PGlite
let admin: string

beforeEach(async () => {
  db = await createTestDb()
  admin = await createUser(db, { roles: ['super_admin'] })
})

const BUSINESS_INBOX = 'agoyinsaucespecial@gmail.com' // owner-confirmed setting

const APPLICATION = {
  primary_platform: 'youtube',
  primary_profile_url: 'https://www.youtube.com/@testcook',
  audience_size: '12000',
  promotion_plan: 'Weekly cooking videos featuring the sauce, with my link in the description.',
  additional_channels: [{ platform: 'instagram', url: 'https://instagram.com/testcook' }],
}

const submit = (userId: string, p: Record<string, unknown> = APPLICATION) =>
  rpc<string>(db, user(userId), 'submit_affiliate_application', [p])

interface Event {
  event_type: string
  recipient: string
  payload: Record<string, unknown>
  idempotency_key: string
  order_id: string | null
}

async function events(type?: string): Promise<Event[]> {
  const { rows } = await db.query<Event>(
    `select event_type, recipient, payload, idempotency_key, order_id from public.notification_events
      where ($1::text is null or event_type = $1) order by id`,
    [type ?? null],
  )
  return rows
}

async function affiliateId(userId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    'select id from public.affiliate_profiles where user_id = $1',
    [userId],
  )
  return rows[0]?.id ?? ''
}

describe('affiliate application details', () => {
  it('stores platform, profile link, audience, plan and extra channels for review', async () => {
    const applicant = await createUser(db, { email: 'cook@example.test' })
    expect(await submit(applicant)).toBe('pending')
    const list = await rpc<Record<string, unknown>[]>(db, user(admin), 'admin_list_affiliates', [])
    expect(list[0]).toMatchObject({
      email: 'cook@example.test',
      status: 'pending',
      primary_platform: 'youtube',
      primary_profile_url: 'https://www.youtube.com/@testcook',
      audience_size: 12000,
      promotion_plan: APPLICATION.promotion_plan,
      additional_channels: [
        { platform: 'instagram', url: 'https://instagram.com/testcook', other: null },
      ],
    })
  })

  it('needs a platform, a link for web platforms, a description for Other and a short plan', async () => {
    const applicant = await createUser(db)
    await expect(submit(applicant, { ...APPLICATION, primary_platform: null })).rejects.toThrow(
      /Choose the main platform/,
    )
    await expect(submit(applicant, { ...APPLICATION, primary_profile_url: '' })).rejects.toThrow(
      /link to your main profile/,
    )
    await expect(
      submit(applicant, { ...APPLICATION, primary_profile_url: 'youtube.com/x' }),
    ).rejects.toThrow(/full web address/)
    await expect(
      submit(applicant, { ...APPLICATION, primary_platform: 'other', primary_profile_url: '' }),
    ).rejects.toThrow(/Describe the main channel/)
    await expect(submit(applicant, { ...APPLICATION, promotion_plan: 'Hi' })).rejects.toThrow(
      /how you will promote/,
    )
    await expect(submit(applicant, { ...APPLICATION, audience_size: 'lots' })).rejects.toThrow(
      /whole number/,
    )
    // WhatsApp and email lists need no public link; audience and extras are optional.
    expect(
      await submit(applicant, {
        primary_platform: 'whatsapp',
        promotion_plan: 'Sharing with my estate WhatsApp groups.',
      }),
    ).toBe('pending')
    await expect(submit(applicant)).rejects.toThrow(/already being reviewed/)
    await expect(
      as(db, anon, (tx) =>
        tx.query('select public.submit_affiliate_application($1)', [APPLICATION]),
      ),
    ).rejects.toThrow(/permission denied|Sign in/)
  })

  it('keeps approval manual: a submitted application stays pending', async () => {
    const applicant = await createUser(db)
    await submit(applicant)
    const { rows } = await db.query<{ status: string }>(
      'select status::text from public.affiliate_profiles where user_id = $1',
      [applicant],
    )
    expect(rows[0]?.status).toBe('pending')
  })
})

describe('affiliate application emails', () => {
  it('tells the business inbox about a new application, and the applicant about the decision', async () => {
    const applicant = await createUser(db, { email: 'cook@example.test' })
    await submit(applicant)
    const received = await events('affiliate_application_received')
    expect(received).toHaveLength(1)
    expect(received[0]).toMatchObject({
      recipient: BUSINESS_INBOX,
      order_id: null,
      payload: expect.objectContaining({
        email: 'cook@example.test',
        primary_platform: 'youtube',
      }) as unknown,
    })

    await rpc(db, user(admin), 'admin_review_affiliate', [
      await affiliateId(applicant),
      true,
      null,
      null,
    ])
    const approved = await events('affiliate_application_approved')
    expect(approved).toHaveLength(1)
    expect(approved[0]?.recipient).toBe('cook@example.test')
    expect(approved[0]?.payload.message).toBeNull()
  })

  it('sends the rejection reason the applicant already sees, and a new email on reapplying', async () => {
    const applicant = await createUser(db, { email: 'again@example.test' })
    await submit(applicant)
    const id = await affiliateId(applicant)
    await rpc(db, user(admin), 'admin_review_affiliate', [
      id,
      false,
      null,
      'Please add your channel link',
    ])
    const rejected = await events('affiliate_application_rejected')
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toMatchObject({
      recipient: 'again@example.test',
      payload: { name: null, message: 'Please add your channel link' },
    })
    await submit(applicant)
    expect(await events('affiliate_application_received')).toHaveLength(2)
  })

  it('queues nothing when a review fails, and nothing for the business when no inbox is set', async () => {
    const applicant = await createUser(db)
    await submit(applicant)
    const someone = await createUser(db)
    await expect(
      rpc(db, user(someone), 'admin_review_affiliate', [
        await affiliateId(applicant),
        true,
        null,
        null,
      ]),
    ).rejects.toThrow(/Not authorised/)
    expect(await events('affiliate_application_approved')).toHaveLength(0)

    await db.query(
      `update public.app_settings set value = '""' where key = 'business_notification_email'`,
    )
    await submit(await createUser(db))
    expect(await events('affiliate_application_received')).toHaveLength(1) // only the first one
  })
})

describe('wholesale application emails', () => {
  const BUSINESS = {
    business_name: 'TEST Mama Put Kitchen',
    applicant_name: 'Bisi Adeyemi',
    business_type: 'Restaurant',
    phone: '0803 555 0101',
    state: 'Lagos',
  }

  it('covers received, more information, resubmission, approval and rejection', async () => {
    const applicant = await createUser(db, { email: 'bisi@example.test' })
    const appId = await rpc<string>(db, user(applicant), 'apply_for_business', [BUSINESS])
    await rpc(db, user(admin), 'admin_review_business_application', [
      appId,
      'more_info',
      'Please send your CAC number',
    ])
    await rpc(db, user(applicant), 'apply_for_business', [
      { ...BUSINESS, registration_number: 'RC123456' },
    ])
    await rpc(db, user(admin), 'admin_review_business_application', [appId, 'approve', null])

    const all = await events()
    expect(all.map((e) => [e.event_type, e.recipient])).toEqual([
      ['business_application_received', BUSINESS_INBOX],
      ['business_application_more_info_requested', 'bisi@example.test'],
      ['business_application_received', BUSINESS_INBOX],
      ['business_application_approved', 'bisi@example.test'],
    ])
    expect(all[1]?.payload).toMatchObject({ message: 'Please send your CAC number' })
    expect(all[2]?.payload).toMatchObject({ resubmitted: true })
    expect(all[3]?.payload.message).toBeNull()
    expect(new Set(all.map((e) => e.idempotency_key)).size).toBe(4)

    const other = await createUser(db, { email: 'other@example.test' })
    const otherId = await rpc<string>(db, user(other), 'apply_for_business', [BUSINESS])
    await rpc(db, user(admin), 'admin_review_business_application', [
      otherId,
      'reject',
      'We only supply food businesses',
    ])
    const rejected = await events('business_application_rejected')
    expect(rejected).toEqual([
      expect.objectContaining({
        recipient: 'other@example.test',
        payload: expect.objectContaining({ message: 'We only supply food businesses' }) as unknown,
      }),
    ])
  })

  it('never queues the same notification twice', async () => {
    await db.query(
      `select public.queue_notification('business_application_approved', 'a@example.test', '{}', 'dup:1')`,
    )
    await db.query(
      `select public.queue_notification('business_application_approved', 'a@example.test', '{}', 'dup:1')`,
    )
    expect(await events('business_application_approved')).toHaveLength(1)
  })

  it('hands the payload to the sender and retries failures up to five attempts', async () => {
    await createUser(db).then((u) => rpc(db, user(u), 'apply_for_business', [BUSINESS]))
    // The previously deployed sender (claim_notification_events) cannot render
    // these, so it leaves them queued for the updated one.
    const old = await db.query<{ c: unknown[] }>('select public.claim_notification_events(10) as c')
    expect(old.rows[0]?.c).toEqual([])
    const claimed = (
      await db.query<{ c: { id: number; payload: Record<string, unknown> }[] }>(
        'select public.claim_notification_batch(10) as c',
      )
    ).rows[0]?.c
    expect(claimed?.[0]?.payload).toMatchObject({ business_name: 'TEST Mama Put Kitchen' })
    const id = claimed?.[0]?.id ?? 0
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await db.query(`select public.complete_notification_event($1, 'retry', 'timeout')`, [id])
      const { rows } = await db.query<{ status: string }>(
        'select status from public.notification_events where id = $1',
        [id],
      )
      expect(rows[0]?.status).toBe(attempt < 5 ? 'queued' : 'failed')
      if (attempt < 5) await db.query('select public.claim_notification_batch(10)')
    }
  })
})

describe('wholesale applications on the dashboard', () => {
  const BUSINESS = {
    business_name: 'TEST Canteen',
    applicant_name: 'Tola Ade',
    business_type: 'Caterer',
    phone: '0803 555 0102',
    state: 'Lagos',
  }
  // The dashboard counts pending applications straight from the table (RLS).
  const pending = async (actor: string) =>
    (
      await as(db, user(actor), (tx) =>
        tx.query<{ n: number }>(
          `select count(*)::int as n from public.business_applications where status = 'pending'`,
        ),
      )
    ).rows[0]?.n

  it('counts applications waiting for review, and the count falls as they are decided', async () => {
    const operator = await createUser(db, { roles: ['order_operator'] })
    const ids: string[] = []
    for (let i = 0; i < 3; i += 1) {
      const applicant = await createUser(db)
      ids.push(await rpc<string>(db, user(applicant), 'apply_for_business', [BUSINESS]))
    }
    expect(await pending(admin)).toBe(3)
    expect(await pending(operator)).toBe(3)
    await rpc(db, user(admin), 'admin_review_business_application', [ids[0], 'approve', null])
    await rpc(db, user(admin), 'admin_review_business_application', [
      ids[1],
      'reject',
      'Not a food business',
    ])
    await rpc(db, user(admin), 'admin_review_business_application', [
      ids[2],
      'more_info',
      'Send CAC',
    ])
    expect(await pending(admin)).toBe(0)
    const customer = await createUser(db)
    expect(await pending(customer)).toBe(0) // sees only their own
  })
})
