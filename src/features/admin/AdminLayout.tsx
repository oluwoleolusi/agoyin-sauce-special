import { NavLink, Outlet } from 'react-router'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { SignInForm } from '../../pages/AccountPage'
import { useAuth, type StaffRole } from '../auth/auth-context'

const sections: { to: string; label: string; role: StaffRole }[] = [
  { to: '/admin/orders', label: 'Orders', role: 'order_operator' },
  { to: '/admin/products', label: 'Products', role: 'catalogue_manager' },
  { to: '/admin/inventory', label: 'Inventory', role: 'catalogue_manager' },
  { to: '/admin/delivery', label: 'Delivery & POD', role: 'order_operator' },
  { to: '/admin/pod-restrictions', label: 'POD restrictions', role: 'order_operator' },
  { to: '/admin/settings', label: 'Settings', role: 'super_admin' },
  { to: '/admin/audit', label: 'Audit log', role: 'finance_operator' },
]

/**
 * Admin shell. Hiding screens here is a convenience only: every admin query
 * and action is authorised again by RLS policies and database functions.
 */
export function AdminLayout() {
  const auth = useAuth()

  if (!auth.available) {
    return (
      <div className="container-page py-12">
        <Notice tone="warning" title="Admin is unavailable in preview mode">
          Connect a Supabase project to use the admin area.
        </Notice>
      </div>
    )
  }
  if (auth.loading) return <Spinner />
  if (!auth.session) {
    return (
      <div className="container-page space-y-6 py-12">
        <h1 className="text-3xl font-semibold">Staff sign in</h1>
        <SignInForm redirectPath="/admin" />
      </div>
    )
  }
  if (auth.roles.length === 0) {
    return (
      <div className="container-page py-12">
        <Notice tone="error" title="No admin access">
          This account does not have a staff role.
        </Notice>
      </div>
    )
  }

  const visible = sections.filter((s) => auth.hasRole(s.role))
  return (
    <div className="container-page grid gap-8 py-8 lg:grid-cols-[13rem_1fr]">
      <nav aria-label="Admin" className="lg:sticky lg:top-28 lg:h-fit">
        <p className="mb-3 text-xs font-semibold tracking-[0.18em] text-brand uppercase">Admin</p>
        <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
          {visible.map((s) => (
            <li key={s.to}>
              <NavLink
                to={s.to}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-ink text-white' : 'text-ink hover:bg-stone'}`
                }
              >
                {s.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-ink-muted">Roles: {auth.roles.join(', ')}</p>
      </nav>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  )
}

export function AdminHome() {
  return (
    <div className="space-y-3">
      <h1 className="text-3xl font-semibold">Admin</h1>
      <p className="text-ink-muted">Choose a section. All changes are recorded in the audit log.</p>
    </div>
  )
}
