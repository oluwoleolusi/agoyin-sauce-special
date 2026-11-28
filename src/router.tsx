import { lazy, Suspense } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { Spinner } from './components/Spinner'
import { RootLayout } from './layouts/RootLayout'
import { AccountPage } from './pages/AccountPage'
import { CartPage } from './pages/CartPage'
import { CheckoutPage } from './pages/CheckoutPage'
import {
  AboutPage,
  ContactPage,
  DeliveryPage,
  PolicyPlaceholderPage,
  WholesalePage,
} from './pages/ContentPages'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OrderConfirmationPage } from './pages/OrderConfirmationPage'
import { ProductPage } from './pages/ProductPage'
import { ShopPage } from './pages/ShopPage'

const AdminApp = lazy(() => import('./features/admin/AdminApp'))

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'shop', element: <ShopPage /> },
      { path: 'products/:slug', element: <ProductPage /> },
      { path: 'cart', element: <CartPage /> },
      { path: 'checkout', element: <CheckoutPage /> },
      { path: 'order/:orderNumber', element: <OrderConfirmationPage /> },
      { path: 'about', element: <AboutPage /> },
      { path: 'wholesale', element: <WholesalePage /> },
      { path: 'contact', element: <ContactPage /> },
      { path: 'delivery', element: <DeliveryPage /> },
      { path: 'privacy', element: <PolicyPlaceholderPage title="Privacy & cookies" /> },
      { path: 'terms', element: <PolicyPlaceholderPage title="Terms" /> },
      { path: 'account', element: <AccountPage /> },
      {
        path: 'admin/*',
        element: (
          <Suspense fallback={<Spinner label="Loading admin" />}>
            <AdminApp />
          </Suspense>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
