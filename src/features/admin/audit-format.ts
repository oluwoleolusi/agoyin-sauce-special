import type { StaffRole } from '../auth/auth-context'
import { ROLE_LABELS } from './admin-nav'
import { SETTING_DEFS } from './settings-config'
/** Human-readable presentation of admin_audit_log rows. */

export interface AuditEvent {
  id: number
  created_at: string
  action: string
  entity_type: string
  entity_id: string | null
  reason: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  actor_id: string | null
  actor_email: string | null
}

const ENTITY_LABELS: Record<string, string> = {
  orders: 'Order',
  products: 'Product',
  product_images: 'Product image',
  product_options: 'Product option',
  product_option_values: 'Product option value',
  product_categories: 'Product category',
  bundle_components: 'Bundle contents',
  inventory_movements: 'Stock',
  inventory_thresholds: 'Stock threshold',
  offline_sales: 'Offline sale',
  business_applications: 'Business application',
  business_profiles: 'Business account',
  business_quotes: 'Quotation',
  wholesale_categories: 'Wholesale product',
  wholesale_tiers: 'Wholesale price tier',
  delivery_zones: 'Delivery zone',
  delivery_services: 'Delivery service',
  delivery_destinations: 'Delivery destination',
  delivery_rate_bands: 'Delivery rate band',
  delivery_area_overrides: 'Delivery area override',
  delivery_method_overrides: 'Delivery method override',
  affiliate_profiles: 'Affiliate',
  referral_codes: 'Referral code',
  commission_rules: 'Commission rule',
  commission_ledger: 'Commission',
  withdrawal_requests: 'Withdrawal',
  app_settings: 'Setting',
  user_roles: 'Staff role',
  staff: 'Team member',
  staff_suspensions: 'Staff suspension',
  role_permissions: 'Role permission',
  product_costs: 'Product cost',
  sale_line_costs: 'Sale costs',
  expenses: 'Expense',
}

/** Filter categories → the entity types they cover. */
export const AUDIT_CATEGORIES: { value: string; label: string; types: string[] }[] = [
  { value: 'orders', label: 'Orders and payments', types: ['orders', 'offline_sales'] },
  {
    value: 'catalogue',
    label: 'Catalogue and stock',
    types: [
      'products',
      'product_images',
      'product_options',
      'product_option_values',
      'product_categories',
      'bundle_components',
      'inventory_movements',
      'inventory_thresholds',
    ],
  },
  {
    value: 'delivery',
    label: 'Delivery',
    types: [
      'delivery_zones',
      'delivery_services',
      'delivery_destinations',
      'delivery_rate_bands',
      'delivery_area_overrides',
      'delivery_method_overrides',
    ],
  },
  {
    value: 'affiliates',
    label: 'Affiliates and commission',
    types: [
      'affiliate_profiles',
      'referral_codes',
      'commission_rules',
      'commission_ledger',
      'withdrawal_requests',
    ],
  },
  {
    value: 'wholesale',
    label: 'Wholesale',
    types: [
      'business_applications',
      'business_profiles',
      'business_quotes',
      'wholesale_categories',
      'wholesale_tiers',
    ],
  },
  {
    value: 'access',
    label: 'Settings and staff access',
    types: ['app_settings', 'user_roles', 'staff', 'staff_suspensions', 'role_permissions'],
  },
  {
    value: 'finance',
    label: 'Costs and expenses',
    types: ['product_costs', 'sale_line_costs', 'expenses'],
  },
]

const ACTION_TEXT: Record<string, string> = {
  affiliate_approved: 'Affiliate application approved',
  affiliate_rejected: 'Affiliate application rejected',
  affiliate_status_change: 'Affiliate status changed',
  business_status_changed: 'Business account suspended or reinstated',
  commission_adjustment: 'Commission adjustment recorded',
  offline_sale_corrected: 'Offline sale corrected',
  offline_sale_recorded: 'Offline sale recorded',
  offline_sale_return: 'Offline sale return recorded',
  offline_sale_voided: 'Offline sale voided',
  offline_fulfilment_changed: 'Offline order status changed',
  offline_payment_recorded: 'Offline order payment received',
  offline_payment_voided: 'Offline order payment cancelled',
  offline_refund_recorded: 'Offline order refund paid',
  offline_location_changed: 'Offline sale stock location corrected',
  order_location_set: 'Order supply place chosen',
  stock_transfer: 'Stock moved between places',
  staff_invited: 'Team member invited',
  staff_invitation_revoked: 'Team invitation withdrawn',
  staff_invitation_accepted: 'Team invitation accepted',
  staff_roles_changed: 'Team member roles changed',
  staff_suspended: 'Team member suspended',
  staff_reinstated: 'Team member reinstated',
  order_status_change: 'Order status changed',
  product_cost_saved: 'Product cost recorded',
  product_cost_created: 'Product cost recorded',
  product_cost_updated: 'Product cost edited',
  sale_costs_backfilled: 'Older sales filled with estimated costs',
  expense_created: 'Expense recorded',
  expense_updated: 'Expense edited',
  expense_archived: 'Expense archived',
  pod_collection: 'Pay on Delivery collection recorded',
  stock_adjustment: 'Stock adjusted',
  stock_threshold_set: 'Stock threshold changed',
  withdrawal_paid: 'Withdrawal payout recorded',
  wholesale_pricing_changed: 'Wholesale pricing changed',
}

const VERBS: Record<string, string> = { insert: 'added', update: 'updated', delete: 'removed' }

/** Words for a raw field or value name: "unit_price_kobo" → "unit price". */
export function humanise(key: string): string {
  return key.replace(/_kobo$/, '').replaceAll('_', ' ')
}

function subject(e: AuditEvent): string | null {
  const d = e.after ?? e.before
  if (!d) return null
  if (e.entity_type === 'offline_sales' && typeof d.reference === 'string') return d.reference
  const pick = [
    'name',
    'business_name',
    'quote_number',
    'order_number',
    'code',
    'label',
    'state_name',
    'area',
    'role',
    'key',
  ]
  for (const k of pick) {
    const v = d[k]
    if (typeof v !== 'string' || !v) continue
    if (e.entity_type === 'app_settings' && k === 'key')
      return SETTING_DEFS.find((def) => def.key === v)?.label ?? humanise(v)
    if (k === 'role') return v in ROLE_LABELS ? ROLE_LABELS[v as StaffRole] : humanise(v)
    return v
  }
  return null
}

/** One-line description, e.g. "Product updated: Ewa Agoyin Sauce — 800g". */
export function describeEvent(e: AuditEvent): string {
  const base =
    ACTION_TEXT[e.action] ??
    `${ENTITY_LABELS[e.entity_type] ?? humanise(e.entity_type)} ${VERBS[e.action] ?? humanise(e.action)}`
  const s = subject(e)
  return s ? `${base}: ${s}` : base
}

const HIDDEN = new Set(['updated_at', 'created_at', 'id'])

/** Fields whose values differ between before and after (or all fields of an insert). */
export function changedFields(e: AuditEvent): { field: string; before: unknown; after: unknown }[] {
  const before = e.before ?? {}
  const after = e.after ?? {}
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys]
    .filter((k) => !HIDDEN.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((k) => ({ field: k, before: before[k], after: after[k] }))
}

/** Display for one changed value: money fields in naira, empty values named. */
export function formatAuditValue(
  field: string,
  value: unknown,
  naira: (kobo: number) => string,
): string {
  if (value === null || value === undefined || value === '') return '—'
  if (field.endsWith('_kobo') && typeof value === 'number') return naira(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  return JSON.stringify(value)
}
