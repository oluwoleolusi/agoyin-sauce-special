import { Link, NavLink, Outlet, useSearchParams } from 'react-router'
import { Wordmark } from '../../components/Brand'
import { Button } from '../../components/Button'
import { Logo } from '../../components/Logo'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { business, whatsappLink } from '../../config/business'
import { useAsync } from '../../hooks/useAsync'
import { callRpc } from '../../lib/supabase'
import { ReferralCapture } from '../attribution/ReferralCapture'
import { useAuth } from '../auth/auth-context'
import { useCart } from '../cart/cart-context'
import { recallOrderToken } from '../orders/order-tokens'
import { ScrollToTop } from '../../layouts/RootLayout'
import { CartIcon } from '../../layouts/SiteHeader'
import { SignInForm } from '../../pages/AccountPage'

const ACCOUNT_NAV = [
  { to: '/account', label: 'Overview', end: true },
  { to: '/account/orders', label: 'Orders', end: false },
  { to: '/account/profile', label: 'Profile', end: false },
  { to: '/account/addresses', label: 'Addresses', end: false },
  { to: '/account/email', label: 'Email preferences', end: false },
  { to: '/account/affiliate', label: 'Affiliate programme', end: false },
  { to: '/account/business', label: 'Business account', end: false },
]

/** Compact storefront header: brand, shop, cart and (staff only) admin. */
function AccountHeader() {
  const { lines } = useCart()
  const auth = useAuth()
  const count = lines.length
  return (
    <header className="border-b border-ink/10 bg-cream">
      <div className="container-page flex min-h-16 items-center gap-4 py-2">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2.5"
          aria-label={`${business.name} home`}
        >
          <span aria-hidden="true">
            <Logo className="h-10" />
          </span>
          <Wordmark className="hidden text-lg text-ink sm:inline" />
        </Link>
        <nav aria-label="Store" className="ml-auto flex items-center gap-2 sm:gap-4">
          {/* Staff only: roles come from the server (my_roles); the admin area
              and every admin action are checked again by the database. */}
          {auth.roles.length > 0 && (
            <Link
              to="/admin"
              className="rounded-full px-3 py-1.5 text-xs font-bold tracking-wide text-ink-muted uppercase ring-1 ring-ink/20 hover:text-ink hover:ring-ink/40"
            >
              Staff admin
            </Link>
          )}
          <Link
            to="/shop"
            className="px-1 text-[0.95rem] font-semibold text-ink-soft hover:text-ink"
          >
            Shop
          </Link>
          <Link
            to="/cart"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-brand pr-2 pl-3.5 text-[0.95rem] font-semibold text-white transition-colors hover:bg-brand-deep"
          >
            <CartIcon />
            <span className="sr-only sm:not-sr-only">Cart</span>
            <span
              className="grid size-7 place-items-center rounded-full bg-cream text-xs font-extrabold text-ink"
              aria-label={`${String(count)} ${count === 1 ? 'product' : 'products'} in cart`}
            >
              {count}
            </span>
          </Link>
        </nav>
      </div>
    </header>
  )
}

function AccountFooter() {
  const whatsapp = whatsappLink('Hello, I need help with my account.')
  return (
    <footer className="border-t border-ink/10 bg-cream">
      <div className="container-page flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-6 text-sm text-ink-muted">
        <p>
          Need help?{' '}
          {whatsapp ? (
            <a href={whatsapp} className="font-semibold text-ink underline underline-offset-4">
              Message us on WhatsApp
            </a>
          ) : (
            <Link to="/contact" className="font-semibold text-ink underline underline-offset-4">
              Contact us
            </Link>
          )}
        </p>
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          <li>
            <Link to="/faq" className="hover:text-ink">
              FAQ
            </Link>
          </li>
          <li>
            <Link to="/delivery" className="hover:text-ink">
              Delivery & payment
            </Link>
          </li>
          <li>
            <Link to="/returns" className="hover:text-ink">
              Returns & refunds
            </Link>
          </li>
          <li>
            <Link to="/privacy" className="hover:text-ink">
              Privacy Policy
            </Link>
          </li>
        </ul>
        <p className="w-full text-xs">
          © {new Date().getFullYear()} {business.name}. All rights reserved.
        </p>
      </div>
    </footer>
  )
}

function AccountNav() {
  return (
    <nav aria-label="Account">
      <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0">
        {ACCOUNT_NAV.map((item) => (
          <li key={item.to} className="shrink-0">
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `block rounded-full px-4 py-2 text-sm font-bold whitespace-nowrap transition-colors lg:rounded-xl lg:px-3 lg:py-2.5 lg:text-[0.95rem] ${
                  isActive
                    ? 'bg-ink text-cream'
                    : 'bg-stone/70 text-ink hover:bg-stone lg:bg-transparent'
                }`
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * The customer account: a focused part of the store with its own navigation.
 * Every query is limited to the signed-in customer's own records.
 */
export function AccountLayout() {
  const auth = useAuth()
  const [params] = useSearchParams()
  // ?claim=<order number>: add that guest order to this account. The server checks
  // the order's secret token (kept on the device that placed it) and that the
  // signed-in, verified email is the order's email.
  const claimNumber = params.get('claim')
  const userId = auth.session?.user.id
  const claim = useAsync(async () => {
    if (!claimNumber || !userId) return null
    const token = recallOrderToken(claimNumber)
    if (!token) {
      return {
        ok: false,
        text: `To add order ${claimNumber} to your account, open this page on the device and browser you placed the order with.`,
      }
    }
    try {
      await callRpc<string>('claim_guest_order', { p_order_number: claimNumber, p_token: token })
      return { ok: true, text: `Order ${claimNumber} is now in your account.` }
    } catch {
      return {
        ok: false,
        text: `Order ${claimNumber} could not be added to this account. Sign in with the email address used for the order, within 30 days of ordering; contact us if you need help.`,
      }
    }
  }, [claimNumber, userId])

  let body
  if (!auth.available) {
    body = (
      <div className="container-page py-12">
        <h1 className="mb-6 text-title">Your account</h1>
        <Notice tone="warning" title="Accounts are not available in preview mode">
          The store backend is not connected yet. The sign-in form below is shown for review only.
        </Notice>
        <div className="mt-8">
          <SignInForm
            redirectPath="/account"
            offerNewsletter
            initialMode={params.get('mode') === 'register' ? 'register' : 'signin'}
          />
        </div>
      </div>
    )
  } else if (auth.loading) {
    body = (
      <div className="container-page">
        <Spinner />
      </div>
    )
  } else if (!auth.session) {
    body = (
      <div className="container-page grid gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:items-start">
        <div className="max-w-xl space-y-4">
          <p className="eyebrow text-brand-deep">Your account</p>
          <h1 className="text-headline">Sign in to your account</h1>
          <p className="text-lg text-ink-soft">
            See your orders in one place, check out faster, manage your email preferences and join
            the affiliate programme. New here? Choose “Create account”.
          </p>
          <p className="text-ink-muted">You can always check out as a guest without an account.</p>
        </div>
        <SignInForm
          redirectPath={
            claimNumber ? `/account?claim=${encodeURIComponent(claimNumber)}` : '/account'
          }
          initialEmail={params.get('email') ?? ''}
          offerNewsletter
          initialMode={params.get('mode') === 'register' ? 'register' : 'signin'}
        />
      </div>
    )
  } else {
    body = (
      <>
        <div className="border-b border-ink/10 bg-stone/60">
          <div className="container-page flex flex-wrap items-center justify-between gap-3 py-5">
            <p className="min-w-0 text-sm text-ink-soft">
              <span className="block text-xs font-bold tracking-[0.14em] text-brand-deep uppercase">
                Your account
              </span>
              <span className="break-all">
                Signed in as <strong className="text-ink">{auth.session.user.email}</strong>
              </span>
            </p>
            <Button variant="secondary" size="sm" onClick={() => void auth.signOut()}>
              Sign out
            </Button>
          </div>
        </div>
        <div className="container-page grid grid-cols-[minmax(0,1fr)] gap-6 py-6 sm:py-8 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12 lg:py-12">
          <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
            <AccountNav />
          </div>
          <div className="min-w-0 space-y-6">
            {claim.data && (
              <div role={claim.data.ok ? 'status' : 'alert'}>
                <Notice tone={claim.data.ok ? 'success' : 'warning'}>{claim.data.text}</Notice>
              </div>
            )}
            {/* Reloads the page's order lists once a claim succeeds. */}
            <Outlet key={claim.data?.ok ? 'claimed' : 'account'} />
          </div>
        </div>
      </>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-ink px-5 py-3 font-semibold text-cream focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <AccountHeader />
      <ScrollToTop />
      <ReferralCapture />
      <main id="main" className="flex-1">
        {body}
      </main>
      <AccountFooter />
    </div>
  )
}
