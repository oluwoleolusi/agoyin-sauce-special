import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { whatsappLink } from '../config/business'
import { leadTimeLabel } from '../features/catalogue/format'
import { ItemThumb } from '../features/catalogue/ProductImage'
import { retryPayment } from '../features/checkout/checkout-api'
import { stateLabel } from '../features/checkout/nigerian-states'
import { recallOrderToken, rememberOrderToken } from '../features/orders/order-tokens'
import { ORDER_STATUS_LABELS } from '../features/orders/status'
import { useAsync } from '../hooks/useAsync'
import { formatLagosDateTime } from '../lib/dates'
import { formatNaira } from '../lib/money'
import { callRpc, supabase } from '../lib/supabase'

interface OrderSummary {
  order_number: string
  status: keyof typeof ORDER_STATUS_LABELS
  payment_method: 'paystack' | 'pay_on_delivery'
  payment_status: 'unpaid' | 'paid' | 'refunded'
  contact_name: string
  email: string
  phone_e164: string
  address_line1: string
  address_line2: string | null
  area: string
  state: string
  waybill_terminal: string | null
  delivery: {
    zone_name?: string
    requires_confirmation?: boolean
    method?: 'doorstep' | 'waybill' | null
    transit_min?: number | null
    transit_max?: number | null
    transit_unit?: 'hours' | 'working_days' | null
  } | null
  subtotal_kobo: number
  discount_kobo: number
  delivery_fee_kobo: number
  /** Gift Service charge (absent on older orders). */
  gift_fee_kobo?: number
  gift?: {
    deliver_to: 'recipient' | 'sender'
    recipient_name: string
    sender_name: string
    message: string | null
    message_help: boolean
  } | null
  total_kobo: number
  created_at: string
  items: {
    name: string
    unit_label: string
    quantity: number
    line_total_kobo: number
    options: { code: string; label: string; value_label: string }[] | null
    /** Snapshot of the product image at order time (absent on older orders). */
    image_path?: string | null
    production_lead_time_min_days: number | null
    production_lead_time_max_days: number | null
  }[]
}

const POLL_MS = 5000
const POLL_LIMIT = 24

export function OrderConfirmationPage() {
  const { orderNumber = '' } = useParams()
  const [params] = useSearchParams()
  const token = params.get('token') ?? recallOrderToken(orderNumber)
  const [polls, setPolls] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState<string | null>(null)

  useEffect(() => {
    if (token) rememberOrderToken(orderNumber, token)
  }, [orderNumber, token])

  const order = useAsync(async () => {
    if (!supabase) throw new Error('The store backend is not connected.')
    if (!token) return null
    return callRpc<OrderSummary | null>('get_order_summary', {
      p_order_number: orderNumber,
      p_token: token,
    })
  }, [orderNumber, token, polls])

  const awaitingPayment =
    order.data?.payment_method === 'paystack' && order.data.status === 'pending_payment'

  // Payment confirmation arrives by webhook; poll briefly after returning from Paystack.
  useEffect(() => {
    if (!awaitingPayment || polls >= POLL_LIMIT) return
    const timer = window.setTimeout(() => {
      setPolls((n) => n + 1)
    }, POLL_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [awaitingPayment, polls])

  if (order.status === 'loading' && polls === 0)
    return (
      <div className="container-page min-h-[60svh]">
        <Spinner label="Loading your order" />
      </div>
    )
  if (order.status === 'error') {
    return (
      <div className="container-page py-10">
        <Notice tone="error" title="We could not load this order">
          {order.error}
        </Notice>
      </div>
    )
  }
  const summary = order.data
  if (!summary) {
    return (
      <div className="container-page py-14">
        <Notice title="Order not found">
          We could not find this order on this device. Please check the link in your confirmation,
          or{' '}
          <Link to="/contact" className="underline">
            contact us
          </Link>{' '}
          with your order number.
        </Notice>
      </div>
    )
  }

  const lead = summary.items.reduce<{ minDays: number; maxDays: number } | null>((acc, i) => {
    if (i.production_lead_time_max_days === null || i.production_lead_time_min_days === null)
      return acc
    return {
      minDays: Math.max(acc?.minDays ?? 0, i.production_lead_time_min_days),
      maxDays: Math.max(acc?.maxDays ?? 0, i.production_lead_time_max_days),
    }
  }, null)
  const support = whatsappLink(`Hello, I have a question about order ${summary.order_number}.`)

  async function payNow() {
    if (!token) return
    setRetrying(true)
    setRetryError(null)
    try {
      const result = await retryPayment(summary?.order_number ?? orderNumber, token)
      if (result.authorization_url) {
        window.location.assign(result.authorization_url)
        return
      }
      if (result.next === 'confirmation') {
        setPolls((n) => n + 1)
        return
      }
      setRetryError('We could not start the payment. Please try again shortly.')
    } catch (e) {
      setRetryError(e instanceof Error ? e.message : 'We could not start the payment.')
    } finally {
      setRetrying(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={`Order ${summary.order_number}`}
        title={awaitingPayment ? 'Almost done' : 'Thank you for your order'}
        tone={awaitingPayment ? 'stone' : 'gold'}
      >
        Placed {formatLagosDateTime(summary.created_at)} · Status:{' '}
        <strong>{ORDER_STATUS_LABELS[summary.status]}</strong>
      </PageHeader>
      <div className="container-page grid gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
        <div className="space-y-6">
          {awaitingPayment && (
            <Notice tone="warning" title="Waiting for payment confirmation">
              {polls < POLL_LIMIT
                ? 'If you have just paid, this page will update once Paystack confirms the payment.'
                : 'We have not received a payment confirmation yet.'}{' '}
              If you did not complete payment, you can pay now.
              <div className="mt-3">
                <Button size="sm" onClick={() => void payNow()} disabled={retrying}>
                  {retrying ? 'Opening Paystack…' : 'Pay now'}
                </Button>
              </div>
              {retryError && <p className="mt-2 text-brand-deep">{retryError}</p>}
            </Notice>
          )}
          {summary.payment_status === 'paid' && summary.payment_method === 'paystack' && (
            <Notice tone="success" title="Payment received">
              We have confirmed your payment.
            </Notice>
          )}
          {summary.payment_method === 'pay_on_delivery' && (
            <Notice title="Pay on Delivery">
              Please have {formatNaira(summary.total_kobo)} ready when your order arrives. We will
              call {summary.phone_e164} to arrange delivery.
            </Notice>
          )}
          {lead && <Notice>{leadTimeLabel(lead)}</Notice>}

          <section className="rounded-[2rem] bg-surface p-6 ring-1 ring-ink/10 sm:p-8">
            <h2 className="text-title">Delivery to</h2>
            <p className="mt-3 text-lg text-ink-soft">
              {summary.contact_name}
              <br />
              {summary.address_line1}
              {summary.address_line2 ? `, ${summary.address_line2}` : ''}
              <br />
              {summary.area}, {stateLabel(summary.state)}
            </p>
            {summary.waybill_terminal && (
              <p className="mt-2 text-ink-soft">
                <strong>Waybill pickup:</strong> {summary.waybill_terminal}
              </p>
            )}
            {summary.delivery?.method && summary.delivery.transit_min != null && (
              <p className="mt-2 text-sm text-ink-muted">
                {summary.delivery.method === 'doorstep'
                  ? 'Doorstep delivery'
                  : 'Sent by waybill to your chosen terminal'}
                , usually within {summary.delivery.transit_min}–{summary.delivery.transit_max}{' '}
                {summary.delivery.transit_unit === 'hours' ? 'hours' : 'working days'}
                {lead ? ' after production' : ''}.
              </p>
            )}
            {summary.delivery?.requires_confirmation && (
              <p className="mt-2 text-sm text-ink-muted">
                We will confirm that a dispatch rider can deliver to this area.
              </p>
            )}
            <p className="mt-2 text-sm text-ink-muted">
              We will contact you to confirm dispatch timing.
            </p>
          </section>

          {summary.gift && (
            <section className="rounded-[2rem] bg-surface p-6 ring-1 ring-ink/10 sm:p-8">
              <h2 className="text-title">Gift Service</h2>
              <p className="mt-3 text-ink-soft">
                For <strong>{summary.gift.recipient_name}</strong>, from {summary.gift.sender_name}.{' '}
                {summary.gift.deliver_to === 'recipient'
                  ? 'We will deliver it to them.'
                  : 'Delivered to you to present personally.'}
              </p>
              <p className="mt-2 text-ink-soft">
                {summary.gift.message
                  ? `Card message: “${summary.gift.message}”`
                  : summary.gift.message_help
                    ? 'We will help write your card message and contact you if we need anything.'
                    : 'No card message: the card will carry your name.'}
              </p>
            </section>
          )}

          <div className="flex flex-wrap gap-3">
            <ButtonLink to="/shop" variant="primary">
              Continue shopping
            </ButtonLink>
            <ButtonLink
              to={`/account?email=${encodeURIComponent(summary.email)}&claim=${encodeURIComponent(summary.order_number)}`}
              variant="secondary"
            >
              Create an account to track orders
            </ButtonLink>
            {support && (
              <a
                href={support}
                target="_blank"
                rel="noreferrer"
                className="self-center text-sm font-semibold underline"
              >
                Questions? WhatsApp us
              </a>
            )}
          </div>
        </div>

        <aside className="h-fit space-y-4 rounded-[2rem] bg-stone p-6 sm:p-7">
          <h2 className="text-title">Summary</h2>
          <ul className="space-y-2 text-sm">
            {summary.items.map((i, index) => (
              <li key={`${i.name}-${String(index)}`} className="flex items-start gap-3">
                <ItemThumb src={i.image_path} />
                <span className="flex-1">
                  {i.name}{' '}
                  <span className="text-ink-muted">
                    {i.unit_label === 'litre'
                      ? `· ${String(i.quantity)} L`
                      : `× ${String(i.quantity)}`}
                  </span>
                  {(i.options ?? []).map((o) => (
                    <span key={o.code} className="block text-xs text-ink-muted">
                      {o.label}: {o.value_label}
                    </span>
                  ))}
                </span>
                <span className="font-semibold text-ink">{formatNaira(i.line_total_kobo)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-2.5 border-t-2 border-ink pt-4 text-[0.95rem]">
            <div className="flex justify-between">
              <dt>Products</dt>
              <dd>{formatNaira(summary.subtotal_kobo)}</dd>
            </div>
            {summary.discount_kobo > 0 && (
              <div className="flex justify-between">
                <dt>Discounts</dt>
                <dd>−{formatNaira(summary.discount_kobo)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt>Delivery</dt>
              <dd>{formatNaira(summary.delivery_fee_kobo)}</dd>
            </div>
            {(summary.gift_fee_kobo ?? 0) > 0 && (
              <div className="flex justify-between">
                <dt>Gift Service</dt>
                <dd>{formatNaira(summary.gift_fee_kobo ?? 0)}</dd>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-ink/15 pt-3 text-2xl font-extrabold text-ink tabular-nums">
              <dt>Total</dt>
              <dd>{formatNaira(summary.total_kobo)}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  )
}
