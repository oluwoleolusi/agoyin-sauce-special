import type { AuthContextValue, Permission, StaffRole } from '../auth/auth-context'

/**
 * What a section needs: a permission, or a role ('staff' = any staff role; a
 * list = any of them). super_admin implies every role and permission.
 */
export type Needs =
  | { permission: Permission; role?: undefined }
  | { role: StaffRole | StaffRole[] | 'staff'; permission?: undefined }

export type AdminNavItem = { to: string; label: string; end?: boolean } & Needs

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
    items: [
      { to: '/admin/finance', label: 'Financial reports', permission: 'finance_reports.view' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/admin/settings', label: 'Settings', role: 'super_admin', end: true },
      { to: '/admin/settings/team', label: 'Team & Permissions', permission: 'team.view' },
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

/** Whether someone with this access may open a section. */
export function canOpen(
  needs: Needs,
  auth: Pick<AuthContextValue, 'roles' | 'hasRole' | 'hasPermission'>,
): boolean {
  if (needs.permission) return auth.hasPermission(needs.permission)
  if (needs.role === 'staff') return auth.roles.length > 0
  return Array.isArray(needs.role) ? needs.role.some(auth.hasRole) : auth.hasRole(needs.role)
}
