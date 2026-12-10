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
const AccountLayout = page(() => import('./features/account/AccountLayout'), 'AccountLayout')
const AccountOverview = page(() => import('./features/account/AccountPages'), 'AccountOverview')
const AccountOrders = page(() => import('./features/account/AccountPages'), 'AccountOrders')
const AccountProfile = page(() => import('./features/account/AccountPages'), 'AccountProfile')
const AccountAddresses = page(() => import('./features/account/AccountPages'), 'AccountAddresses')
const AccountEmail = page(() => import('./features/account/AccountPages'), 'AccountEmail')
const AccountAffiliate = page(() => import('./features/account/AccountPages'), 'AccountAffiliate')
const AccountBusiness = page(() => import('./features/business/BusinessPage'), 'AccountBusiness')
const WholesaleCheckout = page(
  () => import('./features/business/WholesaleCheckout'),
  'WholesaleCheckout',
)
const ChristmasSalePage = page(() => import('./pages/ChristmasPages'), 'ChristmasSalePage')
const ChristmasGiftsPage = page(() => import('./pages/ChristmasPages'), 'ChristmasGiftsPage')
const ChristmasKitchenPowerPage = page(
  () => import('./pages/ChristmasPages'),
  'ChristmasKitchenPowerPage',
)
const AboutPage = page(() => import('./pages/ContentPages'), 'AboutPage')
const WholesalePage = page(() => import('./pages/ContentPages'), 'WholesalePage')
const ContactPage = page(() => import('./pages/ContentPages'), 'ContactPage')
const DeliveryPage = page(() => import('./pages/ContentPages'), 'DeliveryPage')
const FaqPage = page(() => import('./pages/FaqPage'), 'FaqPage')
const PrivacyPage = page(() => import('./pages/PolicyPages'), 'PrivacyPage')
const TermsPage = page(() => import('./pages/PolicyPages'), 'TermsPage')
const AffiliateTermsPage = page(() => import('./pages/PolicyPages'), 'AffiliateTermsPage')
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
        path: 'christmas-sale',
        element: (
          <Loading>
            <ChristmasSalePage />
          </Loading>
        ),
      },
      {
        path: 'christmas-kitchen-power',
        element: (
          <Loading>
            <ChristmasKitchenPowerPage />
          </Loading>
        ),
      },
      {
        path: 'christmas-gifts',
        element: (
          <Loading>
            <ChristmasGiftsPage />
          </Loading>
        ),
      },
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
        path: 'business/checkout',
        element: (
          <Loading>
            <WholesaleCheckout />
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
        path: 'affiliate-terms',
        element: (
          <Loading>
            <AffiliateTermsPage />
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
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  // The account and admin areas have their own layouts (no storefront chrome
  // in admin; a simplified header and footer in the account).
  {
    path: '/account',
    element: (
      <Loading>
        <AccountLayout />
      </Loading>
    ),
    children: [
      {
        index: true,
        element: (
          <Loading>
            <AccountOverview />
          </Loading>
        ),
      },
      {
        path: 'orders',
        element: (
          <Loading>
            <AccountOrders />
          </Loading>
        ),
      },
      {
        path: 'profile',
        element: (
          <Loading>
            <AccountProfile />
          </Loading>
        ),
      },
      {
        path: 'addresses',
        element: (
          <Loading>
            <AccountAddresses />
          </Loading>
        ),
      },
      {
        path: 'email',
        element: (
          <Loading>
            <AccountEmail />
          </Loading>
        ),
      },
      {
        path: 'affiliate',
        element: (
          <Loading>
            <AccountAffiliate />
          </Loading>
        ),
      },
      {
        path: 'business',
        element: (
          <Loading>
            <AccountBusiness />
          </Loading>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: '/admin/*',
    element: (
      <Suspense fallback={<Spinner label="Loading admin" />}>
        <AdminApp />
      </Suspense>
    ),
  },
]

export const router = createBrowserRouter(routes)
