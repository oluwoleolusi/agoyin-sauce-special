import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc } from '../../lib/supabase'
import { AdminSection, AdminTitle, DataTable, Select } from './admin-ui'
import {
  CART_STAGE_LABELS,
  CUSTOMER_KIND_LABELS,
  type AbandonedCart,
  type LostCustomer,
  type PurchaseAttempt,
  itemsText,
} from './lost-demand'

function Customer({ c }: { c: LostCustomer }) {
  return (
    <>
      {c.name ?? CUSTOMER_KIND_LABELS[c.kind]}
      <span className="block text-xs font-normal text-ink-muted">
        {[c.email, c.phone].filter(Boolean).join(' · ') || CUSTOMER_KIND_LABELS[c.kind]}
      </span>
    </>
  )
}

const STATUS_LABELS: Record<AbandonedCart['status'], string> = {
  abandoned: 'Abandoned',
  returned: 'Came back, not ordered yet',
  converted: 'Later ordered',
}

/** Carts left without an order (idle past the threshold). Not the same as out-of-stock attempts. */
export function AdminAbandonedCarts() {
  const [status, setStatus] = useState<'open' | 'converted' | ''>('open')
  const carts = useAsync(
    () =>
      callRpc<AbandonedCart[] | null>('admin_abandoned_carts', {
        p_status: status || null,
        p_limit: 200,
      }).then((r) => r ?? []),
    [status],
  )
  return (
    <div className="space-y-6">
      <AdminTitle description="Carts with products in them that were left without an order for longer than the abandonment time (one hour by default). Each cart counts once. Contact details are shown only when the customer was signed in or typed them at checkout. Nothing is emailed automatically; follow up by hand only where you have a lawful reason, and send marketing only with consent.">
        Abandoned carts
      </AdminTitle>
      <div className="w-full max-w-xs">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold text-ink-muted uppercase">Show</span>
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status)
            }}
          >
            <option value="open">Not ordered</option>
            <option value="converted">Later ordered</option>
            <option value="">All</option>
          </Select>
        </label>
      </div>
      {carts.status === 'loading' && <Spinner label="Loading carts" />}
      {carts.status === 'error' && <Notice tone="error">{carts.error}</Notice>}
      {carts.data && (
        <DataTable
          label="Abandoned carts"
          rows={carts.data}
          rowKey={(c) => c.id}
          empty="No abandoned carts."
          columns={[
            {
              header: 'Cart',
              primary: true,
              cell: (c) => (
                <>
                  <Link
                    to={`/admin/abandoned-carts/${c.id}`}
                    className="font-semibold underline underline-offset-4"
                  >
                    {c.abandoned_at ? formatLagosDateTime(c.abandoned_at) : '—'}
                  </Link>
                  <span className="block text-xs font-normal text-ink-muted">
                    {STATUS_LABELS[c.status]}
                    {c.order_number && ` · ${c.order_number}`}
                  </span>
                </>
              ),
            },
            { header: 'Customer', cell: (c) => <Customer c={c.customer} /> },
            { header: 'Products', cell: (c) => itemsText(c.items) },
            { header: 'Reached', cell: (c) => CART_STAGE_LABELS[c.stage] ?? c.stage },
            { header: 'Cart value', align: 'right', cell: (c) => formatNaira(c.value_kobo) },
          ]}
        />
      )}
    </div>
  )
}

interface CartDetail extends AbandonedCart {
  created_at: string
  threshold_minutes: number
  current_items: AbandonedCart['items']
  current_value_kobo: number
}

export function AdminAbandonedCartDetail() {
  const { cartId = '' } = useParams()
  const cart = useAsync(
    () => callRpc<CartDetail>('admin_abandoned_cart', { p_cart_id: cartId }),
    [cartId],
  )
  if (cart.status === 'loading') return <Spinner label="Loading cart" />
  if (cart.status === 'error') return <Notice tone="error">{cart.error}</Notice>
  const c = cart.data
  return (
    <div className="space-y-6">
      <AdminTitle
        description={
          <>
            <Link to="/admin/abandoned-carts" className="underline underline-offset-4">
              Abandoned carts
            </Link>{' '}
            · {STATUS_LABELS[c.status]}
          </>
        }
      >
        Cart left {c.abandoned_at ? formatLagosDateTime(c.abandoned_at) : ''}
      </AdminTitle>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <AdminSection title="When it was abandoned">
          <DataTable
            label="Products in the cart"
            rows={c.items}
            rowKey={(i) => i.product_id + JSON.stringify(i.options)}
            columns={[
              {
                header: 'Product',
                primary: true,
                cell: (i) => (
                  <>
                    {i.name}
                    {i.options.length > 0 && (
                      <span className="block text-xs text-ink-muted">
                        {i.options.map((o) => `${o.label}: ${o.value_label}`).join(', ')}
                      </span>
                    )}
                  </>
                ),
              },
              { header: 'Qty', align: 'right', cell: (i) => i.quantity },
              {
                header: 'Price each',
                align: 'right',
                cell: (i) => formatNaira(i.unit_price_kobo),
              },
              { header: 'Total', align: 'right', cell: (i) => formatNaira(i.line_total_kobo) },
            ]}
          />
          <p className="text-right text-sm">
            Estimated cart value <strong>{formatNaira(c.value_kobo)}</strong> (retail prices, before
            delivery; not guaranteed lost revenue)
          </p>
        </AdminSection>
        <AdminSection title="Customer">
          <div className="space-y-1 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
            <p className="font-semibold">{CUSTOMER_KIND_LABELS[c.customer.kind]}</p>
            {c.customer.name && <p>{c.customer.name}</p>}
            {c.customer.email && <p>{c.customer.email}</p>}
            {c.customer.phone && <p>{c.customer.phone}</p>}
            <p className="text-ink-muted">
              Marketing consent at checkout: {c.customer.marketing_opt_in ? 'yes' : 'no'}
            </p>
            <p className="text-ink-muted">
              Reached: {CART_STAGE_LABELS[c.stage] ?? c.stage}. Last activity{' '}
              {formatLagosDateTime(c.last_activity_at)}; counted as abandoned after{' '}
              {c.threshold_minutes} minutes without activity.
            </p>
            {c.returned_at && <p>Came back to the cart {formatLagosDateTime(c.returned_at)}.</p>}
            {c.converted_at && (
              <p>
                Ordered {formatLagosDateTime(c.converted_at)}
                {c.order_id && (
                  <>
                    {' '}
                    ·{' '}
                    <Link
                      to={`/admin/orders/${c.order_id}`}
                      className="font-semibold underline underline-offset-4"
                    >
                      {c.order_number}
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        </AdminSection>
      </div>
    </div>
  )
}

/** Checkouts refused because stock was short. Grouped: retries of the same purchase count once. */
export function AdminPurchaseAttempts() {
  const rows = useAsync(
    () =>
      callRpc<PurchaseAttempt[] | null>('admin_unfulfilled_attempts', { p_limit: 200 }).then(
        (r) => r ?? [],
      ),
    [],
  )
  const [message, setMessage] = useState<string | null>(null)
  const unreviewed = rows.data?.filter((r) => !r.reviewed_at) ?? []
  async function review() {
    const n = await callRpc<number>('admin_review_unfulfilled_attempts', {
      p_ids: unreviewed.map((r) => r.id),
    })
    setMessage(`${String(n)} marked as seen.`)
    rows.reload()
  }
  return (
    <div className="space-y-6">
      <AdminTitle
        description="Customers who tried to buy online but were refused because there was not enough stock. No order was created, no stock was held and no payment was started. The same purchase retried by the same person on the same day is one row; “times” counts separate occasions."
        action={
          unreviewed.length > 0 && (
            <Button variant="secondary" onClick={() => void review()}>
              Mark all as seen
            </Button>
          )
        }
      >
        Out-of-stock purchase attempts
      </AdminTitle>
      {message && <Notice tone="success">{message}</Notice>}
      {rows.status === 'loading' && <Spinner label="Loading attempts" />}
      {rows.status === 'error' && <Notice tone="error">{rows.error}</Notice>}
      {rows.data && (
        <DataTable
          label="Out-of-stock purchase attempts"
          rows={rows.data}
          rowKey={(r) => r.id}
          empty="No purchase has been refused for stock."
          columns={[
            {
              header: 'When',
              primary: true,
              cell: (r) => (
                <>
                  {formatLagosDateTime(r.last_seen_at)}
                  {!r.reviewed_at && (
                    <span className="ml-2 text-xs font-semibold text-brand-deep">New</span>
                  )}
                  <span className="block text-xs font-normal text-ink-muted">
                    {r.submitted ? 'Pressed “Place order”' : 'Refused at checkout'}
                    {r.delivery_state && ` · ${r.delivery_state}`}
                  </span>
                </>
              ),
            },
            { header: 'Customer', cell: (r) => <Customer c={r.customer} /> },
            { header: 'Wanted', cell: (r) => itemsText(r.items) },
            {
              header: 'Short',
              cell: (r) =>
                r.short_products
                  .map(
                    (s) =>
                      `${s.name ?? 'Product'} (${String(Math.max(s.available ?? 0, 0))} available)`,
                  )
                  .join(', '),
            },
            { header: 'Times', align: 'right', cell: (r) => r.occurrences },
          ]}
        />
      )}
    </div>
  )
}
