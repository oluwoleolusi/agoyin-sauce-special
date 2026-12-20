import { formatNaira, parseNairaToKobo } from '../../lib/money'

export type ApprovalStatus = 'confirmed' | 'proposed' | 'pending_owner_approval'
export type SettingKind = 'days' | 'minutes' | 'naira' | 'email' | 'locked'

export interface SettingDef {
  key: string
  section: SectionId
  label: string
  help: string
  kind: SettingKind
  /** For locked settings: the value in words, and why it cannot be changed here. */
  describe?: (value: unknown) => string
  lockedReason?: string
}

export type SectionId = 'affiliate' | 'checkout' | 'delivery' | 'notifications'

export const SECTIONS: { id: SectionId; title: string; intro: string }[] = [
  {
    id: 'affiliate',
    title: 'Affiliate programme',
    intro: 'How referrals are credited and when affiliates may withdraw commission.',
  },
  {
    id: 'checkout',
    title: 'Orders and checkout',
    intro: 'How checkout holds stock for customers.',
  },
  {
    id: 'delivery',
    title: 'Delivery and fulfilment',
    intro:
      'Delivery fees and areas are managed in Delivery & POD; customer restrictions in POD restrictions.',
  },
  { id: 'notifications', title: 'Notifications', intro: 'Business emails sent by the system.' },
]

export const STATUS_LABELS: Record<ApprovalStatus, string> = {
  confirmed: 'Confirmed',
  proposed: 'Proposed',
  pending_owner_approval: 'Pending owner approval',
}

/**
 * Every setting the screen knows. Keys are the database keys; they are
 * never shown to administrators.
 */
export const SETTING_DEFS: SettingDef[] = [
  {
    key: 'attribution_model',
    section: 'affiliate',
    label: 'Who gets credit for a referral',
    help: 'When a customer has opened more than one affiliate link, this decides which affiliate is credited.',
    kind: 'locked',
    describe: (v) =>
      v === 'first_touch'
        ? 'First referral wins: a later link does not replace an earlier valid one'
        : String(v),
    lockedReason: 'This is the only model the system supports. Changing it needs development work.',
  },
  {
    key: 'attribution_window_days',
    section: 'affiliate',
    label: 'Referral duration',
    help: 'How long, in days, a referral stays valid after the customer opens an affiliate link. Applies to new referrals.',
    kind: 'days',
  },
  {
    key: 'affiliate_withdrawal_minimum_kobo',
    section: 'affiliate',
    label: 'Minimum withdrawal',
    help: 'The smallest amount, in naira, an affiliate may withdraw. Setting it does not open withdrawals.',
    kind: 'naira',
  },
  {
    key: 'affiliate_withdrawals_enabled',
    section: 'affiliate',
    label: 'Withdrawals',
    help: 'Whether affiliates may request payment of their available commission.',
    kind: 'locked',
    describe: (v) => (v === true ? 'Open' : 'Closed: affiliates cannot request withdrawals'),
    lockedReason:
      'Stays closed until the owner approves the payout policy: minimum, schedule, bank details, fees and approval time.',
  },
  {
    key: 'affiliate_level_progression_enabled',
    section: 'affiliate',
    label: 'Automatic level changes',
    help: 'Whether affiliates move up a level automatically when their qualifying sales reach the threshold (Level 2 ₦120,000, Level 3 ₦360,000).',
    kind: 'locked',
    describe: (v) =>
      v === true ? 'On' : 'Off: levels are changed by a super admin on the Affiliates page',
    lockedReason:
      'Waiting for the owner to approve what counts as a qualifying sale and what happens after a refund.',
  },
  {
    key: 'affiliate_qualifying_sales_rule',
    section: 'affiliate',
    label: 'What counts as a qualifying sale',
    help: 'Product totals (never delivery) of orders credited to the affiliate. Cancelled and refunded orders never count.',
    kind: 'locked',
    describe: (v) => {
      const r = (v ?? {}) as { include_bundles?: boolean; include_wholesale?: boolean }
      return [
        'Completed, fully paid orders',
        r.include_bundles === false ? 'bundles excluded' : 'bundles included',
        r.include_wholesale ? 'wholesale included' : 'wholesale excluded',
      ].join(', ')
    },
    lockedReason:
      'Proposed definition, waiting for the owner. Changing it needs a recorded decision.',
  },
  {
    key: 'checkout_reservation_minutes',
    section: 'checkout',
    label: 'Stock hold for online payment',
    help: 'Minutes that stock is reserved for a customer paying online before an unpaid order is released.',
    kind: 'minutes',
  },
  {
    key: 'gift_service_fee_kobo',
    section: 'checkout',
    label: 'Gift Service charge',
    help: 'Flat charge per retail order for gift packaging and a personalised card. Added to the order total; gift orders are paid online.',
    kind: 'naira',
  },
  {
    key: 'abandoned_cart_minutes',
    section: 'checkout',
    label: 'Abandoned cart after',
    help: 'Minutes without cart activity before a cart counts as abandoned (5 to 10,080). The business inbox gets one email per abandoned cart that left contact details; shoppers get none.',
    kind: 'minutes',
  },
  {
    key: 'pod_restriction_matching',
    section: 'delivery',
    label: 'Pay on Delivery restrictions',
    help: 'Whether customers recorded in POD restrictions are blocked from paying on delivery, and how they are recognised.',
    kind: 'locked',
    describe: (v) =>
      ({
        not_enforced: 'Not enforced: restrictions are recorded but do not block anyone',
        account: 'Enforced for the restricted customer account',
        account_or_phone: 'Enforced by customer account or phone number',
      })[String(v)] ?? String(v),
    lockedReason: 'Waiting for an owner decision on whether and how to enforce restrictions.',
  },
  {
    key: 'business_notification_email',
    section: 'notifications',
    label: 'New-order email address',
    help: 'The inbox that receives an email for every new order. Leave empty to send none.',
    kind: 'email',
  },
]

export const defFor = (key: string) => SETTING_DEFS.find((d) => d.key === key)

/** The value as shown in the form field. Naira settings show naira, stored as kobo. */
export function toInput(kind: SettingKind, value: unknown): string {
  if (value === null || value === undefined) return ''
  if (kind === 'naira') return typeof value === 'number' ? String(value / 100) : ''
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

/** The value in words for the "current value" line. */
export function toDisplay(def: SettingDef, value: unknown): string {
  if (def.describe) return def.describe(value)
  if (value === null || value === undefined || value === '') {
    return def.kind === 'email' ? 'None' : 'Not set'
  }
  if (def.kind === 'naira' && typeof value === 'number') return formatNaira(value)
  if (def.kind === 'days' && typeof value === 'number')
    return `${String(value)} ${value === 1 ? 'day' : 'days'}`
  if (def.kind === 'minutes' && typeof value === 'number') return `${String(value)} minutes`
  return typeof value === 'string' ? value : JSON.stringify(value)
}

/** Converts the form field to the stored value, or explains what is wrong. */
export function fromInput(
  kind: SettingKind,
  input: string,
): { ok: true; value: unknown } | { ok: false; error: string } {
  const text = input.trim()
  if (kind === 'naira') {
    if (text === '') return { ok: true, value: null }
    const kobo = parseNairaToKobo(text)
    if (kobo === null || kobo < 100)
      return { ok: false, error: 'Enter an amount in naira, for example 10000.' }
    return { ok: true, value: kobo }
  }
  if (kind === 'days' || kind === 'minutes') {
    if (!/^\d+$/.test(text)) return { ok: false, error: 'Enter a whole number.' }
    return { ok: true, value: Number(text) }
  }
  if (kind === 'email') {
    if (text !== '' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text)) {
      return { ok: false, error: 'Enter a valid email address, or leave it empty.' }
    }
    return { ok: true, value: text }
  }
  return { ok: false, error: 'This setting cannot be changed here.' }
}
