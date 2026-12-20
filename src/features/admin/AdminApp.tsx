import type { ReactNode } from 'react'
import { Route, Routes } from 'react-router'
import { Notice } from '../../components/Notice'
import { useAuth, type StaffRole } from '../auth/auth-context'
import { AdminAffiliates } from './AdminAffiliates'
import { AdminWholesale } from './AdminWholesale'
import { AdminAuditLog } from './AdminAuditLog'
import { AdminCommissions } from './AdminCommissions'
import { AdminDashboard } from './AdminDashboard'
import { AdminDelivery } from './AdminDelivery'
import { AdminFinance } from './AdminFinance'
import { AdminInventory } from './AdminInventory'
import { AdminLayout } from './AdminLayout'
import {
  AdminAbandonedCartDetail,
  AdminAbandonedCarts,
  AdminPurchaseAttempts,
} from './AdminLostDemand'
import { AdminOfflineSaleDetail, AdminOfflineSaleNew, AdminOfflineSales } from './AdminOfflineSales'
import { AdminOrderDetail, AdminOrders } from './AdminOrders'
import { AdminPod } from './AdminPod'
import { AdminProductEdit } from './AdminProductEdit'
import { AdminProducts } from './AdminProducts'
import { AdminSettings } from './AdminSettings'
import { AdminSubscribers } from './AdminSubscribers'
import { AdminTeam } from './AdminTeam'
import { ROLE_LABELS } from './admin-nav'

/**
 * Shows a section only to roles allowed to use it. A convenience: the
 * database refuses the same people anyway.
 */
function RequireRole({ role, children }: { role: StaffRole | StaffRole[]; children: ReactNode }) {
  const auth = useAuth()
  const roles = Array.isArray(role) ? role : [role]
  if (roles.some(auth.hasRole)) return children
  return (
    <Notice tone="error" title="You don’t have access to this section">
      It needs the {roles.map((r) => ROLE_LABELS[r]).join(' or ')} role. Ask a super admin if you
      need it.
    </Notice>
  )
}

const guarded = (role: StaffRole | StaffRole[], el: ReactNode) => (
  <RequireRole role={role}>{el}</RequireRole>
)
const offlineReaders: StaffRole[] = ['order_operator', 'finance_operator']

function AdminNotFound() {
  return <Notice title="Page not found">This admin page does not exist.</Notice>
}

/** Admin route tree. Loaded lazily so shoppers never download admin code. */
export default function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="orders" element={guarded('order_operator', <AdminOrders />)} />
        <Route path="orders/:orderId" element={guarded('order_operator', <AdminOrderDetail />)} />
        <Route path="offline-sales" element={guarded(offlineReaders, <AdminOfflineSales />)} />
        <Route
          path="offline-sales/new"
          element={guarded('order_operator', <AdminOfflineSaleNew />)}
        />
        <Route
          path="offline-sales/:saleId"
          element={guarded(offlineReaders, <AdminOfflineSaleDetail />)}
        />
        <Route path="wholesale" element={guarded('order_operator', <AdminWholesale />)} />
        <Route
          path="abandoned-carts"
          element={guarded('order_operator', <AdminAbandonedCarts />)}
        />
        <Route
          path="abandoned-carts/:cartId"
          element={guarded('order_operator', <AdminAbandonedCartDetail />)}
        />
        <Route
          path="purchase-attempts"
          element={guarded('order_operator', <AdminPurchaseAttempts />)}
        />
        <Route path="products" element={guarded('catalogue_manager', <AdminProducts />)} />
        <Route
          path="products/:productId"
          element={guarded('catalogue_manager', <AdminProductEdit />)}
        />
        <Route path="inventory" element={guarded('catalogue_manager', <AdminInventory />)} />
        <Route path="delivery" element={guarded('order_operator', <AdminDelivery />)} />
        <Route path="pod-restrictions" element={guarded('order_operator', <AdminPod />)} />
        <Route path="affiliates" element={guarded('finance_operator', <AdminAffiliates />)} />
        <Route path="commissions" element={guarded('finance_operator', <AdminCommissions />)} />
        <Route path="subscribers" element={guarded('super_admin', <AdminSubscribers />)} />
        <Route path="settings" element={guarded('super_admin', <AdminSettings />)} />
        <Route path="settings/team" element={guarded('super_admin', <AdminTeam />)} />
        {/* Super admins only for now (has_finance_access() in the database). */}
        <Route path="finance" element={guarded('super_admin', <AdminFinance />)} />
        <Route path="audit" element={guarded('finance_operator', <AdminAuditLog />)} />
        <Route path="*" element={<AdminNotFound />} />
      </Route>
    </Routes>
  )
}
