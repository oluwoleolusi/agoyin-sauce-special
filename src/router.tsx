import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { Spinner } from './components/Spinner'
import { RootLayout } from './layouts/RootLayout'
import { CartPage } from './pages/CartPage'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProductPage } from './pages/ProductPage'
import { ShopPage } from './pages/ShopPage'

const AdminApp = lazy(() => import('./features/admin/AdminApp'))

// The shopping path (home, shop, product, cart) is in the main bundle; the
// other pages load on first visit, which keeps the first download small.
function page<K extends string, T extends Record<K, ComponentType>>(
  load: () => Promise<T>,
  name: K,
) {
  return lazy(() => load().then((m) => ({ default: m[name] })))
}
const CheckoutPage = page(() => import('./pages/CheckoutPage'), 'CheckoutPage')
const OrderConfirmationPage = page(
  () => import('./pages/OrderConfirmationPage'),
  'OrderConfirmationPage',
)
const AccountPage = page(() => import('./pages/AccountPage'), 'AccountPage')
const AboutPage = page(() => import('./pages/ContentPages'), 'AboutPage')
const WholesalePage = page(() => import('./pages/ContentPages'), 'WholesalePage')
const ContactPage = page(() => import('./pages/ContentPages'), 'ContactPage')
const DeliveryPage = page(() => import('./pages/ContentPages'), 'DeliveryPage')
const FaqPage = page(() => import('./pages/FaqPage'), 'FaqPage')
const PrivacyPage = page(() => import('./pages/PolicyPages'), 'PrivacyPage')
const TermsPage = page(() => import('./pages/PolicyPages'), 'TermsPage')
const ReturnsPage = page(() => import('./pages/PolicyPages'), 'ReturnsPage')
const UnsubscribePage = page(() => import('./pages/PolicyPages'), 'UnsubscribePage')

/** Full-height while a page chunk loads, so the footer doesn't jump. */
function Loading({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="container-page min-h-[100svh]">
          <Spinner />
        </div>
      }
    >
      {children}
    </Suspense>
  )
}

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'shop', element: <ShopPage /> },
      { path: 'products/:slug', element: <ProductPage /> },
      { path: 'cart', element: <CartPage /> },
      {
        path: 'checkout',
        element: (
          <Loading>
            <CheckoutPage />
          </Loading>
        ),
      },
      {
        path: 'order/:orderNumber',
        element: (
          <Loading>
            <OrderConfirmationPage />
          </Loading>
        ),
      },
      {
        path: 'about',
        element: (
          <Loading>
            <AboutPage />
          </Loading>
        ),
      },
      {
        path: 'wholesale',
        element: (
          <Loading>
            <WholesalePage />
          </Loading>
        ),
      },
      {
        path: 'contact',
        element: (
          <Loading>
            <ContactPage />
          </Loading>
        ),
      },
      {
        path: 'delivery',
        element: (
          <Loading>
            <DeliveryPage />
          </Loading>
        ),
      },
      {
        path: 'faq',
        element: (
          <Loading>
            <FaqPage />
          </Loading>
        ),
      },
      {
        path: 'privacy',
        element: (
          <Loading>
            <PrivacyPage />
          </Loading>
        ),
      },
      {
        path: 'terms',
        element: (
          <Loading>
            <TermsPage />
          </Loading>
        ),
      },
      {
        path: 'returns',
        element: (
          <Loading>
            <ReturnsPage />
          </Loading>
        ),
      },
      {
        path: 'unsubscribe',
        element: (
          <Loading>
            <UnsubscribePage />
          </Loading>
        ),
      },
      {
        path: 'account',
        element: (
          <Loading>
            <AccountPage />
          </Loading>
        ),
      },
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
