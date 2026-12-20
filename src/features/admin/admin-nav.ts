import type { StaffRole } from '../auth/auth-context'

export interface AdminNavItem {
  to: string
  label: string
  /** Role needed ('staff' = any staff role; a list = any of them); super_admin implies every role. */
  role: StaffRole | StaffRole[] | 'staff'
  end?: boolean
}

/**
 * Admin sections, grouped. The roles mirror what the database allows for
 * each module; the database remains the authority.
 */
export const ADMIN_NAV: { label: string; items: AdminNavItem[] }[] = [
  {
    label: 'Overview',
    items: [{ to: '/admin', label: 'Dashboard', role: 'staff', end: true }],
  },
  {
    label: 'Sales',
    items: [
      { to: '/admin/orders', label: 'Orders', role: 'order_operator' },
      { to: '/admin/wholesale', label: 'Wholesale', role: 'order_operator' },
      // Finance may read sales and payments; only order operators change them.
      {
        to: '/admin/offline-sales',
        label: 'Offline Sales',
        role: ['order_operator', 'finance_operator'],
      },
      { to: '/admin/abandoned-carts', label: 'Abandoned carts', role: 'order_operator' },
      { to: '/admin/purchase-attempts', label: 'Out-of-stock attempts', role: 'order_operator' },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      { to: '/admin/products', label: 'Products', role: 'catalogue_manager' },
      { to: '/admin/inventory', label: 'Inventory', role: 'catalogue_manager' },
    ],
  },
  {
    label: 'Fulfilment',
    items: [
      { to: '/admin/delivery', label: 'Delivery & POD', role: 'order_operator' },
      { to: '/admin/pod-restrictions', label: 'POD restrictions', role: 'order_operator' },
    ],
  },
  {
    label: 'Growth',
    items: [
      { to: '/admin/affiliates', label: 'Affiliates', role: 'finance_operator' },
      { to: '/admin/commissions', label: 'Commissions', role: 'finance_operator' },
      { to: '/admin/subscribers', label: 'Email subscribers', role: 'super_admin' },
    ],
  },
  {
    label: 'Finance',
    items: [{ to: '/admin/finance', label: 'Financial reports', role: 'super_admin' }],
  },
  {
    label: 'Administration',
    items: [
      { to: '/admin/settings', label: 'Settings', role: 'super_admin', end: true },
      { to: '/admin/settings/team', label: 'Team & Permissions', role: 'super_admin' },
      { to: '/admin/audit', label: 'Audit log', role: 'finance_operator' },
    ],
  },
]

export const ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: 'Super admin',
  finance_operator: 'Finance',
  order_operator: 'Orders',
  catalogue_manager: 'Catalogue',
}

/** The nav group and item for a path (orders/:id belongs to Orders). */
export function sectionFor(pathname: string): { group?: string; item?: AdminNavItem } {
  let best: { group?: string; item?: AdminNavItem } = {}
  for (const group of ADMIN_NAV) {
    for (const item of group.items) {
      const match = item.end
        ? pathname.replace(/\/$/, '') === item.to
        : pathname === item.to || pathname.startsWith(`${item.to}/`)
      if (match && (!best.item || item.to.length > best.item.to.length)) {
        best = { group: group.label, item }
      }
    }
  }
  return best
}

/** Whether someone with these roles may open a section. */
export function canOpen(
  item: Pick<AdminNavItem, 'role'>,
  roles: readonly StaffRole[],
  hasRole: (r: StaffRole) => boolean,
): boolean {
  if (item.role === 'staff') return roles.length > 0
  return Array.isArray(item.role) ? item.role.some(hasRole) : hasRole(item.role)
}
