import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { useAuth } from '../features/auth/auth-context'
import { ORDER_STATUS_LABELS, type OrderStatus } from '../features/orders/status'
import { useAsync } from '../hooks/useAsync'
import { formatLagosDateTime } from '../lib/dates'
import { formatNaira } from '../lib/money'
import { callRpc, rowsOf, supabase } from '../lib/supabase'

export function SignInForm({
  redirectPath,
  initialEmail = '',
}: {
  redirectPath: string
  initialEmail?: string
}) {
  const auth = useAuth()
  const [email, setEmail] = useState(initialEmail)
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      className="max-w-md space-y-5 rounded-[2rem] bg-surface p-6 ring-1 ring-ink/10 sm:p-8"
      onSubmit={(e) => {
        e.preventDefault()
        setState('sending')
        auth
          .sendMagicLink(email.trim(), redirectPath)
          .then(() => {
            setState('sent')
          })
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : 'Could not send link')
            setState('error')
          })
      }}
    >
      <div>
        <p className="text-title font-bold text-ink">Sign in</p>
        <p className="mt-2 text-ink-muted">We’ll email you a link. No password needed.</p>
      </div>
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">Email</span>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
          }}
          className="w-full rounded-2xl border-2 border-ink/15 bg-cream px-4 py-3.5 text-base text-ink hover:border-ink/35 focus:border-ink focus:ring-4 focus:ring-gold/40 focus:outline-none"
        />
      </label>
      <Button type="submit" size="lg" className="w-full" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
      </Button>
      {state === 'sent' && <Notice tone="success">Check your email for a sign-in link.</Notice>}
      {state === 'error' && <Notice tone="error">{error}</Notice>}
    </form>
  )
}

function MyOrders() {
  const orders = useAsync(async () => {
    if (!supabase) return []
    return rowsOf<{
      order_number: string
      status: OrderStatus
      total_kobo: number
      created_at: string
    }>(
      supabase
        .from('orders')
        .select('order_number, status, total_kobo, created_at')
        .order('created_at', { ascending: false })
        .limit(50),
    )
  }, [])

  if (orders.status === 'loading') return <Spinner label="Loading orders" />
  if (orders.status === 'error') return <Notice tone="error">{orders.error}</Notice>
  if (orders.data.length === 0)
    return <p className="text-ink-muted">You have no orders on this account yet.</p>
  return (
    <ul className="divide-y-2 divide-ink/10 border-y-2 border-ink">
      {orders.data.map((o) => (
        <li
          key={o.order_number}
          className="flex flex-wrap justify-between gap-2 py-4 text-[0.95rem]"
        >
          <span>
            <span className="text-lg font-bold text-ink">{o.order_number}</span>
            <span className="block text-ink-muted">{formatLagosDateTime(o.created_at)}</span>
          </span>
          <span className="text-right">
            <span className="block font-semibold text-ink">{formatNaira(o.total_kobo)}</span>
            <span className="text-ink-muted">{ORDER_STATUS_LABELS[o.status]}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Email marketing preference (separate from order emails, which always send). */
function MarketingPreference() {
  const status = useAsync(async () => {
    if (!supabase) return null
    const rows = await rowsOf<{ status: string }>(
      supabase.from('marketing_subscriptions').select('status').eq('channel', 'email').limit(1),
    )
    return rows[0]?.status === 'subscribed'
  }, [])
  const [message, setMessage] = useState<string | null>(null)
  if (status.status !== 'ready') return null
  const subscribed = status.data === true
  return (
    <div className="space-y-3 rounded-[2rem] bg-stone p-6 sm:p-8">
      <h2 className="text-title">Email preferences</h2>
      <p className="text-sm text-ink-soft">
        {subscribed
          ? 'You receive occasional news and offers by email.'
          : 'You do not receive marketing emails.'}{' '}
        Emails about your orders are sent either way.
      </p>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          callRpc<string>('set_my_marketing_email', { p_subscribed: !subscribed })
            .then(() => {
              setMessage(subscribed ? 'You have been unsubscribed.' : 'You are subscribed.')
              status.reload()
            })
            .catch((e: unknown) => {
              setMessage(e instanceof Error ? e.message : 'Could not update your preference.')
            })
        }}
      >
        {subscribed ? 'Unsubscribe from marketing emails' : 'Subscribe to news and offers'}
      </Button>
      {message && (
        <p role="status" className="text-sm text-ink-muted">
          {message}
        </p>
      )}
    </div>
  )
}

export function AccountPage() {
  const auth = useAuth()
  const [params] = useSearchParams()

  return (
    <>
      <PageHeader eyebrow="Account" title="Your account" tone="cocoa" size="md">
        You can always check out as a guest. An account lets you see your orders in one place.
      </PageHeader>
      <section className="container-page space-y-10 py-12 sm:py-16">
        {!auth.available && (
          <Notice tone="warning" title="Accounts are not available in preview mode">
            The store backend is not connected yet.
          </Notice>
        )}
        {auth.available && auth.loading && <Spinner />}
        {auth.available && !auth.loading && !auth.session && (
          <SignInForm redirectPath="/account" initialEmail={params.get('email') ?? ''} />
        )}
        {auth.session && (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-ink-soft">
                Signed in as <strong>{auth.session.user.email}</strong>
              </p>
              <Button variant="secondary" size="sm" onClick={() => void auth.signOut()}>
                Sign out
              </Button>
              {auth.roles.length > 0 && (
                <ButtonLink to="/admin" size="sm">
                  Admin
                </ButtonLink>
              )}
            </div>
            <div>
              <h2 className="mb-5 text-title">Your orders</h2>
              <MyOrders />
              <p className="mt-3 text-xs text-ink-muted">
                Orders placed as a guest with this email are not linked automatically.{' '}
                <Link to="/contact" className="underline">
                  Contact us
                </Link>{' '}
                if you need help with one.
              </p>
            </div>
            <MarketingPreference />
          </>
        )}
      </section>
    </>
  )
}
