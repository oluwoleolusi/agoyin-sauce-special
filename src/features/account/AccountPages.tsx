import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button, ButtonLink } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { StatusBadge, type BadgeTone } from '../../components/StatusBadge'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { normaliseNgPhone } from '../../lib/phone'
import { callRpc, rowsOf, supabase } from '../../lib/supabase'
import { AffiliateSection } from '../affiliate/AffiliateSection'
import { useAuth } from '../auth/auth-context'
import { ItemThumb } from '../catalogue/ProductImage'
import { SignInMethods } from './AccountSecurity'
import { stateLabel } from '../checkout/nigerian-states'
import { ORDER_STATUS_LABELS, type OrderStatus } from '../orders/status'

const field =
  'w-full rounded-2xl border-2 border-ink/15 bg-surface px-4 py-3 text-base text-ink hover:border-ink/35 focus:border-ink focus:ring-4 focus:ring-gold/40 focus:outline-none'

function AccountHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 border-b-2 border-ink pb-4">
      <h1 className="text-headline">{title}</h1>
      {children && <p className="mt-2 max-w-2xl text-ink-soft">{children}</p>}
    </div>
  )
}

function useUserId(): string {
  const auth = useAuth()
  // AccountLayout renders these pages only for a signed-in customer.
  return auth.session?.user.id ?? ''
}

interface MyOrder {
  order_number: string
  status: OrderStatus
  payment_method: 'paystack' | 'pay_on_delivery'
  payment_status: string
  pricing_context: 'retail' | 'wholesale'
  subtotal_kobo: number
  discount_kobo: number
  delivery_fee_kobo: number
  total_kobo: number
  created_at: string
  contact_name: string
  address_line1: string
  address_line2: string | null
  area: string
  state: string
  order_items: {
    product_name: string
    quantity: number
    unit_label: string
    line_total_kobo: number
    image_path: string | null
  }[]
}

/**
 * The customer's own orders. Filtered by customer_id explicitly: RLS also
 * lets order and finance staff read every order, and staff have accounts too.
 */
function useMyOrders(userId: string, limit = 50) {
  return useAsync(async () => {
    if (!supabase || !userId) return []
    return rowsOf<MyOrder>(
      supabase
        .from('orders')
        .select(
          'order_number, status, payment_method, payment_status, pricing_context, subtotal_kobo, discount_kobo, delivery_fee_kobo, total_kobo, created_at, contact_name, address_line1, address_line2, area, state, order_items(product_name, quantity, unit_label, line_total_kobo, image_path)',
        )
        .eq('customer_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit),
    )
  }, [userId, limit])
}

function useMarketing(userId: string) {
  return useAsync(async () => {
    if (!supabase || !userId) return false
    const rows = await rowsOf<{ status: string }>(
      supabase
        .from('marketing_subscriptions')
        .select('status')
        .eq('channel', 'email')
        .eq('customer_id', userId),
    )
    return rows[0]?.status === 'subscribed'
  }, [userId])
}

function useProfile(userId: string) {
  return useAsync(async () => {
    if (!supabase || !userId) return null
    const rows = await rowsOf<{ full_name: string | null; phone_e164: string | null }>(
      supabase.from('profiles').select('full_name, phone_e164').eq('id', userId),
    )
    return rows[0] ?? null
  }, [userId])
}

const AFFILIATE_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Application under review', tone: 'warning' },
  rejected: { label: 'Not approved', tone: 'danger' },
  active: { label: 'Active', tone: 'success' },
  suspended: { label: 'Suspended', tone: 'danger' },
  terminated: { label: 'Closed', tone: 'neutral' },
}

function orderTone(status: OrderStatus): BadgeTone {
  if (status === 'cancelled' || status === 'refunded') return 'danger'
  if (status === 'completed' || status === 'delivered') return 'success'
  if (status === 'pending_payment') return 'warning'
  return 'info'
}

function OrderSummaryRow({ o }: { o: MyOrder }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <span>
        <span className="text-lg font-bold text-ink">{o.order_number}</span>
        <span className="block text-sm text-ink-muted">{formatLagosDateTime(o.created_at)}</span>
      </span>
      <span className="flex flex-wrap items-center gap-3">
        {o.pricing_context === 'wholesale' && <StatusBadge tone="info">Wholesale</StatusBadge>}
        <StatusBadge tone={orderTone(o.status)}>{ORDER_STATUS_LABELS[o.status]}</StatusBadge>
        <span className="font-bold text-ink tabular-nums">{formatNaira(o.total_kobo)}</span>
      </span>
    </div>
  )
}

function GuestOrdersNote() {
  return (
    <p className="mt-4 text-sm text-ink-muted">
      Orders placed as a guest are not linked automatically. To add one, use “Create an account to
      track orders” on its confirmation page, on the device you ordered with.{' '}
      <Link to="/contact" className="underline underline-offset-4">
        Contact us
      </Link>{' '}
      if you need help with one.
    </p>
  )
}

export function AccountOverview() {
  const auth = useAuth()
  const userId = useUserId()
  const orders = useMyOrders(userId, 3)
  const marketing = useMarketing(userId)
  const profile = useProfile(userId)
  const affiliate = useAsync(async () => {
    if (!supabase || !userId) return null
    const rows = await rowsOf<{ status: string; current_level: number }>(
      supabase.from('affiliate_profiles').select('status, current_level').eq('user_id', userId),
    )
    return rows[0] ?? null
  }, [userId])

  const name = profile.data?.full_name?.split(' ')[0]
  const aff = affiliate.data ? AFFILIATE_STATUS[affiliate.data.status] : null

  return (
    <div className="space-y-10">
      <AccountHeading title={name ? `Hello, ${name}` : 'Your account'}>
        Your orders, details and preferences in one place.
      </AccountHeading>

      <dl className="grid gap-x-8 gap-y-5 border-b border-ink/10 pb-8 sm:grid-cols-3">
        <div>
          <dt className="text-sm font-semibold text-ink-muted">Email</dt>
          <dd className="mt-1 font-bold break-all text-ink">{auth.session?.user.email}</dd>
          <dd className="text-sm">
            <Link to="/account/profile" className="underline underline-offset-4">
              {profile.data?.full_name ? 'Edit profile' : 'Add your name and phone'}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-ink-muted">News and offers</dt>
          <dd className="mt-1 font-bold text-ink">
            {marketing.status === 'ready'
              ? marketing.data
                ? 'Subscribed'
                : 'Not subscribed'
              : marketing.status === 'error'
                ? 'Unavailable'
                : '…'}
          </dd>
          <dd className="text-sm">
            <Link to="/account/email" className="underline underline-offset-4">
              Email preferences
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-ink-muted">Affiliate programme</dt>
          <dd className="mt-1 font-bold text-ink">
            {affiliate.status === 'ready'
              ? aff
                ? `${aff.label}${affiliate.data?.status === 'active' ? ` · Level ${String(affiliate.data.current_level)}` : ''}`
                : 'Not joined'
              : affiliate.status === 'error'
                ? 'Unavailable'
                : '…'}
          </dd>
          <dd className="text-sm">
            <Link to="/account/affiliate" className="underline underline-offset-4">
              {affiliate.data ? 'Open affiliate dashboard' : 'Learn more and apply'}
            </Link>
          </dd>
        </div>
      </dl>

      <section aria-labelledby="recent-orders">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="recent-orders" className="text-title">
            Recent orders
          </h2>
          <Link to="/account/orders" className="text-sm font-semibold underline underline-offset-4">
            All orders
          </Link>
        </div>
        {orders.status === 'loading' && <Spinner label="Loading orders" />}
        {orders.status === 'error' && <Notice tone="error">{orders.error}</Notice>}
        {orders.data?.length === 0 && (
          <EmptyState
            title="No orders yet"
            action={
              <ButtonLink to="/shop" size="sm">
                Browse the shop
              </ButtonLink>
            }
          >
            Orders you place while signed in appear here.
          </EmptyState>
        )}
        {orders.data && orders.data.length > 0 && (
          <ul className="divide-y divide-ink/10 border-y border-ink/10">
            {orders.data.map((o) => (
              <li key={o.order_number} className="py-4">
                <OrderSummaryRow o={o} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export function AccountOrders({ wholesaleOnly = false }: { wholesaleOnly?: boolean } = {}) {
  const all = useMyOrders(useUserId())
  const orders = wholesaleOnly
    ? { ...all, data: all.data?.filter((o) => o.pricing_context === 'wholesale') ?? null }
    : all
  return (
    <div>
      {wholesaleOnly ? (
        <h2 className="mb-3 text-title">Wholesale orders</h2>
      ) : (
        <AccountHeading title="Orders">
          Orders placed while signed in to this account, newest first.
        </AccountHeading>
      )}
      {orders.status === 'loading' && <Spinner label="Loading orders" />}
      {orders.status === 'error' && <Notice tone="error">{orders.error}</Notice>}
      {orders.data?.length === 0 && (
        <EmptyState
          title="No orders yet"
          action={
            <ButtonLink to="/shop" size="sm">
              Browse the shop
            </ButtonLink>
          }
        />
      )}
      {orders.data && orders.data.length > 0 && (
        <ul className="divide-y divide-ink/10 border-y border-ink/10">
          {orders.data.map((o) => (
            <li key={o.order_number}>
              <details className="group py-4">
                <summary className="cursor-pointer list-none">
                  <OrderSummaryRow o={o} />
                  <span className="mt-1 inline-block text-sm font-semibold text-ink-soft underline underline-offset-4">
                    <span className="group-open:hidden">Show details</span>
                    <span className="hidden group-open:inline">Hide details</span>
                  </span>
                </summary>
                <div className="mt-4 grid gap-6 rounded-2xl bg-stone/50 p-4 text-sm sm:grid-cols-2 sm:p-5">
                  <div>
                    <h2 className="text-base font-bold text-ink">Items</h2>
                    <ul className="mt-2 space-y-1">
                      {o.order_items.map((i, n) => (
                        <li key={n} className="flex items-center gap-3">
                          <ItemThumb src={i.image_path} />
                          <span className="flex-1">
                            {i.product_name} × {i.quantity} {i.unit_label}
                          </span>
                          <span className="tabular-nums">{formatNaira(i.line_total_kobo)}</span>
                        </li>
                      ))}
                    </ul>
                    <dl className="mt-3 space-y-1 border-t border-ink/10 pt-3">
                      {o.discount_kobo > 0 && (
                        <div className="flex justify-between">
                          <dt>
                            {o.pricing_context === 'wholesale' ? 'Wholesale saving' : 'Discount'}{' '}
                            (included)
                          </dt>
                          <dd className="tabular-nums">{formatNaira(o.discount_kobo)}</dd>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <dt>Delivery</dt>
                        <dd className="tabular-nums">{formatNaira(o.delivery_fee_kobo)}</dd>
                      </div>
                      <div className="flex justify-between font-bold text-ink">
                        <dt>Total</dt>
                        <dd className="tabular-nums">{formatNaira(o.total_kobo)}</dd>
                      </div>
                    </dl>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <h2 className="text-base font-bold text-ink">Payment</h2>
                      <p>
                        {o.payment_method === 'paystack' ? 'Paid online' : 'Pay on Delivery'} ·{' '}
                        {o.payment_status.replaceAll('_', ' ')}
                      </p>
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-ink">Delivery to</h2>
                      <p>
                        {o.contact_name}
                        <br />
                        {o.address_line1}
                        {o.address_line2 && `, ${o.address_line2}`}
                        <br />
                        {o.area}, {stateLabel(o.state)}
                      </p>
                    </div>
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <GuestOrdersNote />
    </div>
  )
}

export function AccountProfile() {
  const auth = useAuth()
  const userId = useUserId()
  const profile = useProfile(userId)
  return (
    <div>
      <AccountHeading title="Profile">
        Your name and phone help us when we contact you about an order.
      </AccountHeading>
      {profile.status === 'loading' && <Spinner />}
      {profile.status === 'error' && <Notice tone="error">{profile.error}</Notice>}
      {profile.status === 'ready' && (
        <ProfileForm
          key={JSON.stringify(profile.data)}
          userId={userId}
          email={auth.session?.user.email ?? ''}
          initial={profile.data}
          onSaved={profile.reload}
        />
      )}
      <SignInMethods />
    </div>
  )
}

function ProfileForm({
  userId,
  email,
  initial,
  onSaved,
}: {
  userId: string
  email: string
  initial: { full_name: string | null; phone_e164: string | null } | null
  onSaved: () => void
}) {
  const [name, setName] = useState(initial?.full_name ?? '')
  const [phone, setPhone] = useState(initial?.phone_e164 ?? '')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <form
      className="max-w-lg space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        const phoneE164 = phone.trim() ? normaliseNgPhone(phone) : null
        if (phone.trim() && !phoneE164) {
          setMessage({
            ok: false,
            text: 'Enter a Nigerian mobile number, for example 0803 123 4567.',
          })
          return
        }
        if (!supabase) return
        setSaving(true)
        setMessage(null)
        void supabase
          .from('profiles')
          .update({ full_name: name.trim() || null, phone_e164: phoneE164 })
          .eq('id', userId)
          .then(({ error }) => {
            setSaving(false)
            if (error) setMessage({ ok: false, text: error.message })
            else {
              setMessage({ ok: true, text: 'Your profile has been saved.' })
              onSaved()
            }
          })
      }}
    >
      <div>
        <p className="mb-2 text-sm font-bold text-ink">Email</p>
        <p className="break-all text-ink">{email}</p>
        <p className="mt-1 text-sm text-ink-muted">
          This is how you sign in. To change it,{' '}
          <Link to="/contact" className="underline underline-offset-4">
            contact us
          </Link>
          .
        </p>
      </div>
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">Full name</span>
        <input
          value={name}
          maxLength={200}
          autoComplete="name"
          onChange={(e) => {
            setName(e.target.value)
          }}
          className={field}
        />
      </label>
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">Phone (optional)</span>
        <input
          value={phone}
          type="tel"
          autoComplete="tel"
          onChange={(e) => {
            setPhone(e.target.value)
          }}
          className={field}
        />
      </label>
      <Button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save profile'}
      </Button>
      {message && <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>}
    </form>
  )
}

export function AccountAddresses() {
  const orders = useMyOrders(useUserId())
  const addresses = (orders.data ?? []).reduce<MyOrder[]>((list, o) => {
    const key = (x: MyOrder) =>
      `${x.address_line1}|${x.address_line2 ?? ''}|${x.area}|${x.state}`.toLowerCase()
    return list.some((x) => key(x) === key(o)) ? list : [...list, o]
  }, [])
  return (
    <div>
      <AccountHeading title="Addresses">
        You enter a delivery address at checkout. These are the addresses used on your orders.
      </AccountHeading>
      {orders.status === 'loading' && <Spinner />}
      {orders.status === 'error' && <Notice tone="error">{orders.error}</Notice>}
      {orders.status === 'ready' && addresses.length === 0 && (
        <EmptyState title="No addresses yet">
          The address from your first order will appear here.
        </EmptyState>
      )}
      {addresses.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((a) => (
            <li key={a.order_number} className="rounded-2xl bg-stone/50 p-5">
              <p className="font-bold text-ink">{a.contact_name}</p>
              <p className="text-ink-soft">
                {a.address_line1}
                {a.address_line2 && (
                  <>
                    <br />
                    {a.address_line2}
                  </>
                )}
                <br />
                {a.area}, {stateLabel(a.state)}
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                Last used on {a.order_number}, {formatLagosDateTime(a.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-sm text-ink-muted">
        Saving addresses to your account for faster checkout is not available yet.
      </p>
    </div>
  )
}

export function AccountEmail() {
  const marketing = useMarketing(useUserId())
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const subscribed = marketing.data === true
  return (
    <div className="space-y-6">
      <AccountHeading title="Email preferences">
        Choose whether we send you news and offers. Emails about your orders are always sent.
      </AccountHeading>
      {marketing.status === 'loading' && <Spinner />}
      {marketing.status === 'error' && (
        <Notice tone="error">Your preference could not be loaded. Please try again later.</Notice>
      )}
      {marketing.status === 'ready' && (
        <div className="max-w-2xl divide-y divide-ink/10 border-y border-ink/10">
          <div className="flex flex-wrap items-center justify-between gap-4 py-5">
            <div className="min-w-0">
              <p className="font-bold text-ink">News and offers</p>
              <p className="text-sm text-ink-muted">
                New products and restocks, offers and news from our kitchen.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge tone={subscribed ? 'success' : 'neutral'}>
                {subscribed ? 'Subscribed' : 'Not subscribed'}
              </StatusBadge>
              <Button
                variant="secondary"
                size="sm"
                disabled={saving}
                onClick={() => {
                  setSaving(true)
                  callRpc<string>('set_my_marketing_email', { p_subscribed: !subscribed })
                    .then(() => {
                      setMessage({
                        ok: true,
                        text: subscribed ? 'You have been unsubscribed.' : 'You are subscribed.',
                      })
                      marketing.reload()
                    })
                    .catch((e: unknown) => {
                      setMessage({
                        ok: false,
                        text: e instanceof Error ? e.message : 'Could not update your preference.',
                      })
                    })
                    .finally(() => {
                      setSaving(false)
                    })
                }}
              >
                {subscribed ? 'Unsubscribe' : 'Subscribe'}
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 py-5">
            <div className="min-w-0">
              <p className="font-bold text-ink">Order and account emails</p>
              <p className="text-sm text-ink-muted">
                Confirmations, payment, delivery and sign-in emails. Needed to run your orders.
              </p>
            </div>
            <StatusBadge tone="info">Always on</StatusBadge>
          </div>
        </div>
      )}
      {message && <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>}
      <p className="text-sm text-ink-muted">
        How we use your email is explained in our{' '}
        <Link to="/privacy" className="underline underline-offset-4">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  )
}

export function AccountAffiliate() {
  return (
    <div>
      <AccountHeading title="Affiliate programme">
        Recommend Agoyin Sauce Special and earn commission on orders made through your link.
      </AccountHeading>
      <AffiliateSection userId={useUserId()} />
    </div>
  )
}
