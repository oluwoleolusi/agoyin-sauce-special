import { Route, Routes } from 'react-router'
import { NotFoundPage } from '../../pages/NotFoundPage'
import { AdminAudit, AdminSettings } from './AdminAudit'
import { AdminDelivery } from './AdminDelivery'
import { AdminInventory } from './AdminInventory'
import { AdminHome, AdminLayout } from './AdminLayout'
import { AdminOrderDetail, AdminOrders } from './AdminOrders'
import { AdminPod } from './AdminPod'
import { AdminProducts } from './AdminProducts'

/** Admin route tree. Loaded lazily so shoppers never download admin code. */
export default function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<AdminHome />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="orders/:orderId" element={<AdminOrderDetail />} />
        <Route path="products" element={<AdminProducts />} />
        <Route path="inventory" element={<AdminInventory />} />
        <Route path="delivery" element={<AdminDelivery />} />
        <Route path="pod-restrictions" element={<AdminPod />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="audit" element={<AdminAudit />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
