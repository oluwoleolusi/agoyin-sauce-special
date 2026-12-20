import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc, requireSupabase } from '../../lib/supabase'
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  statusChangeNeedsReason,
  type OrderStatus,
} from '../orders/status'
import { FULFILMENT_ROUTE_TEXT, attentionText, fulfilmentRoute } from './order-actions'
import { ItemThumb } from '../catalogue/ProductImage'
import { stateLabel } from '../checkout/nigerian-states'
import { StatusBadge, type BadgeTone } from '../../components/StatusBadge'
import { AdminField, AdminTitle, DataTable, Select, TextInput } from './admin-ui'

interface OrderRow {
  id: string
  order_number: string
  status: OrderStatus
  payment_method: 'paystack' | 'pay_on_delivery'
  payment_status: string
  pricing_context: 'retail' | 'wholesale'
  business_quote_id: string | null
  pod_collection_status: string
  contact_name: string
  email: string
  phone_e164: string
  address_line1: string
  address_line2: string | null
  area: string
  state: string
  delivery_notes: string | null
  waybill_terminal: string | null
  delivery_snapshot: {
    zone_name?: string
    requires_confirmation?: boolean
    method?: string
    estimated_weight_grams?: number | null
  }
  subtotal_kobo: number
  delivery_fee_kobo: number
  gift_fee_kobo: number
  total_kobo: number
  needs_attention: string | null
  fulfilment_location_id: string | null
  created_at: string
}

function statusTone(status: OrderStatus): BadgeTone {
  if (status === 'cancelled' || status === 'refunded') return 'danger'
  if (status === 'completed') return 'success'
  if (status === 'pending_payment') return 'warning'
  return 'info'
}

/** One row of admin_all_orders(): an online (AGY-) or offline (OFS-) order. */
interface ListRow {
  kind: 'online' | 'offline'
  id: string
  reference: string
  placed_at: string
  customer_name: string | null
  customer_phone: string | null
  state: string | null
  status: string
  shared_status: SharedStatus
  payment_method: string | null
  payment_status: string
  pricing_context: 'retail' | 'wholesale'
  total_kobo: number
  needs_attention: string | null
  is_gift: boolean
  needs_preparation: boolean
  needs_procurement: boolean
  channel: string | null
}

/** Statuses shared by both kinds of order (see admin_all_orders). */
const SHARED_STATUSES = [
  ['awaiting_payment', 'Awaiting payment'],
  ['received', 'Received'],
  ['processing', 'Processing'],
  ['ready_for_dispatch', 'Ready for dispatch'],
  ['dispatched', 'Dispatched'],
  ['delivered', 'Delivered'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
  ['refunded', 'Refunded'],
] as const
type SharedStatus = (typeof SHARED_STATUSES)[number][0]
const SHARED_LABELS = Object.fromEntries(SHARED_STATUSES) as Record<SharedStatus, string>

function sharedTone(status: SharedStatus): BadgeTone {
  if (status === 'cancelled' || status === 'refunded') return 'danger'
  if (status === 'completed') return 'success'
  if (status === 'awaiting_payment') return 'warning'
  return 'info'
}

/** What Processing means for this order: prepare, procure, or both. */
function workLabel(o: Pick<ListRow, 'needs_preparation' | 'needs_procurement'>): string | null {
  if (o.needs_preparation && o.needs_procurement) return 'Procure and prepare'
  if (o.needs_preparation) return 'Prepare'
  if (o.needs_procurement) return 'Procure'
  return null
}

const OFFLINE_PAYMENT_LABELS: Record<string, string> = {
  paid: 'Paid',
  part_paid: 'Part-paid',
  unpaid: 'Not paid',
}

export function AdminOrders() {
  const [status, setStatus] = useState<SharedStatus | ''>('')
  const [kind, setKind] = useState<'' | 'online' | 'offline'>('')
  const [attentionOnly, setAttentionOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const orders = useAsync(
    () =>
      callRpc<ListRow[]>('admin_all_orders', {
        p_search: term.trim() || null,
        p_status: status || null,
        p_kind: kind || null,
        p_attention_only: attentionOnly,
        p_limit: 200,
      }),
    [status, kind, attentionOnly, term],
  )

  return (
    <div>
      <AdminTitle
        description="Online (AGY-) and offline (OFS-) orders together, newest first. Open one to see everything about it and change its status."
        action={
          <Link to="/admin/offline-sales" className="text-sm font-semibold underline">
            Record an offline sale
          </Link>
        }
      >
        Orders
      </AdminTitle>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <form
          role="search"
          className="flex w-full items-end gap-2 sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault()
            setTerm(search)
          }}
        >
          <AdminField label="Find an order">
            <TextInput
              type="search"
              placeholder="Order number, name, phone or email"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                if (!e.target.value) setTerm('')
              }}
              className="sm:w-72"
            />
          </AdminField>
          <Button type="submit" size="sm" variant="secondary">
            Search
          </Button>
        </form>
        <AdminField label="Status">
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as SharedStatus | '')
            }}
          >
            <option value="">All</option>
            {SHARED_STATUSES.map(([s, label]) => (
              <option key={s} value={s}>
                {label}
              </option>
            ))}
          </Select>
        </AdminField>
        <AdminField label="Type">
          <Select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as '' | 'online' | 'offline')
            }}
          >
            <option value="">Online and offline</option>
            <option value="online">Online only</option>
            <option value="offline">Offline only</option>
          </Select>
        </AdminField>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-brand"
            checked={attentionOnly}
            onChange={(e) => {
              setAttentionOnly(e.target.checked)
            }}
          />
          Needs attention only
        </label>
      </div>
      {orders.status === 'loading' && <Spinner />}
      {orders.status === 'error' && <Notice tone="error">{orders.error}</Notice>}
      {orders.data && (
        <DataTable
          label="Orders"
          rows={orders.data}
          rowKey={(o) => `${o.kind}:${o.id}`}
          empty="No orders match these filters."
          columns={[
            {
              header: 'Order',
              primary: true,
              cell: (o) => (
                <>
                  <Link
                    to={
                      o.kind === 'online' ? `/admin/orders/${o.id}` : `/admin/offline-sales/${o.id}`
                    }
                    className="font-semibold text-ink underline"
                  >
                    {o.reference}
                  </Link>
                  <span className="block text-xs font-normal text-ink-muted">
                    {o.kind === 'online'
                      ? 'Online'
                      : `Offline · ${o.channel?.replace(/_/g, ' ') ?? ''}`}{' '}
                    · {formatLagosDateTime(o.placed_at)}
                  </span>
                </>
              ),
            },
            {
              header: 'Customer',
              cell: (o) => (
                <>
                  {o.customer_name ?? '—'}
                  <span className="block text-xs text-ink-muted">
                    {[o.customer_phone, o.state ? stateLabel(o.state) : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </>
              ),
            },
            {
              header: 'Status',
              cell: (o) => {
                const work = o.shared_status === 'processing' ? workLabel(o) : null
                return (
                  <>
                    <StatusBadge tone={sharedTone(o.shared_status)}>
                      {SHARED_LABELS[o.shared_status]}
                      {work ? ` · ${work}` : ''}
                    </StatusBadge>
                    {o.pricing_context === 'wholesale' && (
                      <span className="ml-1">
                        <StatusBadge tone="info">Wholesale</StatusBadge>
                      </span>
                    )}
                    {o.is_gift && (
                      <span className="ml-1">
                        <StatusBadge tone="info">Gift</StatusBadge>
                      </span>
                    )}
                    {o.needs_attention && (
                      <span className="mt-1 block text-xs font-semibold text-brand-deep">
                        Needs attention: {attentionText(o.needs_attention)}
                      </span>
                    )}
                  </>
                )
              },
            },
            {
              header: 'Payment',
              cell: (o) =>
                o.kind === 'online'
                  ? `${o.payment_method === 'paystack' ? 'Online' : 'Pay on Delivery'} · ${PAYMENT_LABELS[o.payment_status] ?? o.payment_status}`
                  : (OFFLINE_PAYMENT_LABELS[o.payment_status] ?? o.payment_status),
            },
            {
              header: 'Total',
              align: 'right',
              cell: (o) => <span className="font-semibold">{formatNaira(o.total_kobo)}</span>,
            },
          ]}
        />
      )}
    </div>
  )
}

interface Detail {
  order: OrderRow
  places: { id: string; name: string; holds_unassigned: boolean }[]
  items: {
    id: string
    product_name: string
    sku: string
    quantity: number
    unit_label: string
    unit_price_kobo: number
    line_total_kobo: number
    selected_options: { code: string; label: string; value_label: string }[]
    product_kind: string
    /** Snapshot of the product image at order time (absent on older orders). */
    image_path?: string | null
    products: { availability_model: string | null } | null
  }[]
  gift: {
    deliver_to: 'recipient' | 'sender'
    recipient_name: string
    recipient_phone_e164: string | null
    sender_name: string
    message: string | null
    message_help: boolean
    help_relationship: string | null
    help_message: string | null
    help_occasion: string | null
  } | null
  history: {
    id: number
    from_status: OrderStatus | null
    to_status: OrderStatus
    actor_type: string
    reason: string | null
    created_at: string
  }[]
  payments: {
    id: string
    reference: string
    status: string
    amount_kobo: number
    channel: string | null
    paid_at: string | null
    created_at: string
  }[]
  attribution: {
    referral_code: string
    outcome: string
    eligible_for_commission: boolean
    source: string
  } | null
}

const PAYMENT_LABELS: Record<string, string> = {
  unpaid: 'Not paid',
  paid: 'Paid',
  refunded: 'Refunded',
}
const COLLECTION_LABELS: Record<string, string> = {
  not_applicable: '',
  pending: 'Cash not yet collected',
  collected: 'Cash collected',
  failed: 'Collection failed',
}
const ATTEMPT_LABELS: Record<string, string> = {
  initialized: 'Started, not completed',
  success: 'Successful',
  failed: 'Failed',
  abandoned: 'Abandoned by customer',
  reversed: 'Reversed',
}
const ACTOR_LABELS: Record<string, string> = {
  system: 'System',
  customer: 'Customer',
  staff: 'Staff',
  payment_provider: 'Paystack',
}
const OUTCOME_LABELS: Record<string, string> = {
  attributed: 'Earns commission',
  rejected_self_referral: 'No commission: the affiliate referred themselves',
  rejected_affiliate_inactive: 'No commission: the affiliate was not active',
  rejected_expired: 'No commission: the referral had expired',
}
const SOURCE_LABELS: Record<string, string> = {
  customer_record: 'customer was referred earlier',
  visitor_record: 'came through a referral link',
  checkout_code: 'code entered at checkout',
}
const METHOD_LABELS: Record<string, string> = {
  doorstep: 'Doorstep delivery',
  waybill: 'Waybill: customer collects at a terminal',
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
      <h2 className="text-base font-bold text-ink">{title}</h2>
      {children}
    </section>
  )
}

export function AdminOrderDetail() {
  const { orderId = '' } = useParams()
  const [action, setAction] = useState<{ to: OrderStatus } | 'collected' | 'failed' | null>(null)
  const [target, setTarget] = useState<OrderStatus | ''>('')
  // Asked when the order has left the building and is moved back or cancelled.
  const [goodsAsked, setGoodsAsked] = useState(false)
  const [goodsBack, setGoodsBack] = useState<'' | 'yes' | 'no'>('')
  const [returnPlace, setReturnPlace] = useState('')
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const detail = useAsync(async (): Promise<Detail> => {
    const client = requireSupabase()
    const [order, items, history, payments, attribution, places, gift] = await Promise.all([
      client.from('orders').select('*').eq('id', orderId).single(),
      client.from('order_items').select('*, products(availability_model)').eq('order_id', orderId),
      client.from('order_status_history').select('*').eq('order_id', orderId).order('id'),
      client.from('payments').select('*').eq('order_id', orderId).order('created_at'),
      client
        .from('order_attributions')
        .select('referral_code, outcome, eligible_for_commission, source')
        .eq('order_id', orderId)
        .maybeSingle(),
      client
        .from('inventory_locations')
        .select('id, name, holds_unassigned')
        .eq('is_active', true)
        .order('name'),
      client.from('order_gift_details').select('*').eq('order_id', orderId).maybeSingle(),
    ])
    for (const r of [order, items, history, payments, attribution, places, gift])
      if (r.error) throw r.error
    return {
      order: order.data as OrderRow,
      items: items.data as Detail['items'],
      history: history.data as Detail['history'],
      payments: payments.data as Detail['payments'],
      attribution: attribution.data,
      places: places.data as Detail['places'],
      gift: gift.data as Detail['gift'],
    }
  }, [orderId])
  const [place, setPlace] = useState('')
  const [placeReason, setPlaceReason] = useState('')
  const [placeError, setPlaceError] = useState<string | null>(null)

  async function savePlace(currentIsReal: boolean) {
    if (!place) return
    if (currentIsReal && placeReason.trim().length < 3) {
      setPlaceError('Give a short reason for changing the place.')
      return
    }
    const { error } = await requireSupabase().rpc('admin_set_order_location', {
      p_order_id: orderId,
      p_location_id: place,
      p_reason: placeReason.trim() || null,
    })
    if (error) {
      setPlaceError(error.message)
      return
    }
    setPlace('')
    setPlaceReason('')
    setPlaceError(null)
    setMessage({ ok: true, text: 'Supply place saved.' })
    detail.reload()
  }

  function open(a: { to: OrderStatus } | 'collected' | 'failed') {
    setAction(a)
    setNote('')
    setNoteError(null)
    setMessage(null)
    setGoodsAsked(false)
    setGoodsBack('')
    setReturnPlace('')
  }

  async function confirm(from: OrderStatus) {
    if (!action) return
    const reason = note.trim()
    if (typeof action === 'object') {
      if (statusChangeNeedsReason(from, action.to) && reason.length < 3) {
        setNoteError('Please give a reason (at least 3 characters).')
        return
      }
      if (goodsAsked && !goodsBack) {
        setNoteError('Say whether the goods came back.')
        return
      }
    }
    const client = requireSupabase()
    const { error } =
      typeof action === 'object'
        ? await client.rpc('admin_update_order_status', {
            p_order_id: orderId,
            p_to: action.to,
            p_reason: reason || null,
            p_goods_returned: goodsAsked ? goodsBack === 'yes' : null,
            p_return_location:
              goodsAsked && goodsBack === 'yes' && returnPlace ? returnPlace : null,
          })
        : await client.rpc('admin_record_pod_collection', {
            p_order_id: orderId,
            p_status: action,
            p_note: note,
          })
    if (error && 'hint' in error && error.hint === 'confirm_goods_return') {
      setGoodsAsked(true)
      setNoteError(null)
      return
    }
    const done =
      typeof action === 'object'
        ? `Order moved to “${ORDER_STATUS_LABELS[action.to]}”.`
        : action === 'collected'
          ? 'Cash collection recorded.'
          : 'Failed collection recorded.'
    setAction(null)
    setMessage(
      error
        ? { ok: false, text: `Nothing was changed: ${error.message}` }
        : { ok: true, text: done },
    )
    if (!error) detail.reload()
  }

  if (detail.status === 'loading') return <Spinner label="Loading order" />
  if (detail.status === 'error')
    return (
      <div className="space-y-4">
        <Link to="/admin/orders" className="text-sm font-semibold text-ink-muted hover:text-ink">
          <span aria-hidden="true">←</span> Orders
        </Link>
        <Notice tone="error">{detail.error}</Notice>
      </div>
    )
  const { order, items, history, payments, attribution, gift } = detail.data
  const paid = order.payment_status === 'paid'
  const route = fulfilmentRoute(items, gift !== null)
  const pod = order.payment_method === 'pay_on_delivery'
  const canCollect =
    pod &&
    ['dispatched', 'delivered'].includes(order.status) &&
    order.pod_collection_status !== 'collected'
  const needsNote =
    typeof action === 'object' &&
    action !== null &&
    statusChangeNeedsReason(order.status, action.to)
  const current = detail.data.places.find((p) => p.id === order.fulfilment_location_id)
  const currentIsReal = current !== undefined && !current.holds_unassigned
  const canPlace = !['cancelled', 'refunded'].includes(order.status)

  return (
    <div className="space-y-5">
      <Link
        to="/admin/orders"
        className="inline-flex items-center gap-1 text-sm font-semibold text-ink-muted hover:text-ink"
      >
        <span aria-hidden="true">←</span> Orders
      </Link>
      <AdminTitle
        description={`Placed ${formatLagosDateTime(order.created_at)} · ${pod ? 'Pay on Delivery' : 'Paid online (Paystack)'}`}
        action={
          <div className="flex flex-wrap gap-2">
            {order.pricing_context === 'wholesale' && (
              <StatusBadge tone="info">
                {order.business_quote_id ? 'Wholesale · from a quotation' : 'Wholesale'}
              </StatusBadge>
            )}
            <StatusBadge tone={statusTone(order.status)}>
              {ORDER_STATUS_LABELS[order.status]}
            </StatusBadge>
            <StatusBadge tone={paid ? 'success' : 'warning'}>
              {PAYMENT_LABELS[order.payment_status] ?? order.payment_status}
            </StatusBadge>
          </div>
        }
      >
        Order {order.order_number}
      </AdminTitle>
      {order.needs_attention && (
        <Notice tone="error" title="Needs attention">
          {attentionText(order.needs_attention)}
        </Notice>
      )}
      {message && (
        <div role={message.ok ? 'status' : 'alert'}>
          <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Panel title="Next step">
            {['payment_confirmed', 'processing', 'ready_for_dispatch'].includes(order.status) && (
              <p className="mb-3 text-sm text-ink-muted">{FULFILMENT_ROUTE_TEXT[route]}</p>
            )}
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (target) open({ to: target })
              }}
            >
              <AdminField label="Change status to">
                <Select
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value as OrderStatus | '')
                  }}
                >
                  <option value="">Choose…</option>
                  {ORDER_STATUSES.filter((s) => s !== order.status).map((s) => (
                    <option key={s} value={s}>
                      {ORDER_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </AdminField>
              <Button type="submit" size="sm" disabled={!target}>
                Change status
              </Button>
              {canCollect && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    type="button"
                    onClick={() => {
                      open('collected')
                    }}
                  >
                    Cash collected
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    type="button"
                    onClick={() => {
                      open('failed')
                    }}
                  >
                    Collection failed
                  </Button>
                </>
              )}
            </form>
            <p className="text-xs text-ink-muted">
              Any status can be chosen, forward or back. Moving back, cancelling, refunding or
              reopening needs a reason. Completed needs full payment. Recording a refund never sends
              money: refund in Paystack or by transfer first.
            </p>
            {order.status === 'delivered' && !paid && (
              <p className="text-warning">
                The order can be completed once payment is received
                {pod ? ' (record the cash collection first)' : ''}.
              </p>
            )}
          </Panel>

          <Panel title={`Items (${String(items.length)})`}>
            <ul className="divide-y divide-ink/10">
              {items.map((i) => (
                <li key={i.id} className="flex items-start gap-x-3 gap-y-1 py-2.5">
                  <ItemThumb src={i.image_path} />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-ink">{i.product_name}</span>
                    {i.selected_options.map((o) => (
                      <span key={o.code} className="block">
                        {o.label}: {o.value_label}
                      </span>
                    ))}
                    <span className="block text-xs text-ink-muted">
                      {i.quantity}
                      {i.unit_label === 'litre' ? ' litres' : ''} × {formatNaira(i.unit_price_kobo)}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatNaira(i.line_total_kobo)}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-ink/10 pt-3">
              <div className="flex justify-between">
                <dt>Items</dt>
                <dd className="tabular-nums">{formatNaira(order.subtotal_kobo)}</dd>
              </div>
              {order.subtotal_kobo + order.delivery_fee_kobo + order.gift_fee_kobo !==
                order.total_kobo && (
                <div className="flex justify-between">
                  <dt>Discount</dt>
                  <dd className="tabular-nums">
                    −
                    {formatNaira(
                      order.subtotal_kobo +
                        order.delivery_fee_kobo +
                        order.gift_fee_kobo -
                        order.total_kobo,
                    )}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>Delivery</dt>
                <dd className="tabular-nums">{formatNaira(order.delivery_fee_kobo)}</dd>
              </div>
              {order.gift_fee_kobo > 0 && (
                <div className="flex justify-between">
                  <dt>Gift Service</dt>
                  <dd className="tabular-nums">{formatNaira(order.gift_fee_kobo)}</dd>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-ink">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatNaira(order.total_kobo)}</dd>
              </div>
            </dl>
          </Panel>

          <Panel title="Payment">
            <p>
              {pod ? 'Pay on Delivery' : 'Online payment (Paystack)'} ·{' '}
              <strong>{PAYMENT_LABELS[order.payment_status] ?? order.payment_status}</strong>
              {pod && COLLECTION_LABELS[order.pod_collection_status]
                ? ` · ${COLLECTION_LABELS[order.pod_collection_status] ?? ''}`
                : ''}
            </p>
            {!pod &&
              (payments.length === 0 ? (
                <p className="text-ink-muted">The customer has not started a payment.</p>
              ) : (
                <ul className="space-y-2">
                  {payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap justify-between gap-x-4">
                      <span>
                        {ATTEMPT_LABELS[p.status] ?? p.status}
                        {p.channel ? ` · ${p.channel}` : ''}
                        <span className="block text-xs text-ink-muted">
                          {formatLagosDateTime(p.paid_at ?? p.created_at)} · reference {p.reference}
                        </span>
                      </span>
                      <span className="tabular-nums">{formatNaira(p.amount_kobo)}</span>
                    </li>
                  ))}
                </ul>
              ))}
          </Panel>

          <Panel title="History">
            <ol className="space-y-3 border-l-2 border-ink/10 pl-4">
              {[...history].reverse().map((h) => (
                <li key={h.id}>
                  <span className="font-semibold text-ink">
                    {h.from_status ? `${ORDER_STATUS_LABELS[h.from_status]} → ` : ''}
                    {ORDER_STATUS_LABELS[h.to_status]}
                  </span>
                  <span className="block text-xs text-ink-muted">
                    {formatLagosDateTime(h.created_at)} ·{' '}
                    {ACTOR_LABELS[h.actor_type] ?? h.actor_type}
                  </span>
                  {h.reason && <span className="block">“{h.reason}”</span>}
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="min-w-0 space-y-5">
          <Panel title="Supplied from">
            <p className="text-base font-semibold">
              {currentIsReal ? current.name : 'Not chosen yet'}
            </p>
            {canPlace && (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void savePlace(currentIsReal)
                }}
              >
                <AdminField label={currentIsReal ? 'Change to' : 'Choose the place'}>
                  <Select
                    value={place}
                    onChange={(e) => {
                      setPlace(e.target.value)
                      setPlaceError(null)
                    }}
                  >
                    <option value="">Choose…</option>
                    {detail.data.places
                      .filter((p) => !p.holds_unassigned && p.id !== order.fulfilment_location_id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </AdminField>
                {currentIsReal && place && (
                  <AdminField label="Reason for the change (required)">
                    <TextInput
                      value={placeReason}
                      onChange={(e) => {
                        setPlaceReason(e.target.value)
                        setPlaceError(null)
                      }}
                    />
                  </AdminField>
                )}
                {place && (
                  <Button type="submit" size="sm" variant="secondary">
                    Save place
                  </Button>
                )}
                {placeError && (
                  <p role="alert" className="font-semibold text-brand-deep">
                    {placeError}
                  </p>
                )}
              </form>
            )}
            <p className="text-xs text-ink-muted">
              Staff choose this; it is never worked out from the address. Paid orders take their
              stock from here at once; others when dispatched. A change moves any stock already
              taken and is kept in the audit log.
            </p>
          </Panel>
          {gift && (
            <Panel title="Gift Service">
              <dl className="space-y-1">
                <div>
                  <dt className="inline text-ink-muted">Deliver to: </dt>
                  <dd className="inline font-semibold">
                    {gift.deliver_to === 'recipient'
                      ? 'The recipient (delivery address below)'
                      : 'The customer, who will present it'}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-ink-muted">Recipient: </dt>
                  <dd className="inline">
                    {gift.recipient_name}
                    {gift.recipient_phone_e164 && (
                      <>
                        {' · '}
                        <a href={`tel:${gift.recipient_phone_e164}`} className="underline">
                          {gift.recipient_phone_e164}
                        </a>
                      </>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-ink-muted">From: </dt>
                  <dd className="inline">{gift.sender_name}</dd>
                </div>
              </dl>
              {gift.message && (
                <div>
                  <p className="text-ink-muted">Card message (write exactly as given):</p>
                  <p className="mt-1 rounded-xl bg-stone p-3 whitespace-pre-wrap text-ink">
                    {gift.message}
                  </p>
                </div>
              )}
              {gift.message_help && (
                <Notice tone="warning" title="Customer asked for help writing the message">
                  Who the recipient is: {gift.help_relationship}
                  <br />
                  What to say: {gift.help_message}
                  {gift.help_occasion && (
                    <>
                      <br />
                      Occasion: {gift.help_occasion}
                    </>
                  )}
                </Notice>
              )}
            </Panel>
          )}
          <Panel title="Customer">
            <p>
              <strong className="text-ink">{order.contact_name}</strong>
              <br />
              <a href={`mailto:${order.email}`} className="underline">
                {order.email}
              </a>
              <br />
              <a href={`tel:${order.phone_e164}`} className="underline">
                {order.phone_e164}
              </a>
            </p>
          </Panel>
          <Panel title="Delivery">
            <p>
              {order.address_line1}
              {order.address_line2 ? `, ${order.address_line2}` : ''}
              <br />
              {order.area}, {stateLabel(order.state)}
            </p>
            <dl className="space-y-1">
              {order.delivery_snapshot.method && (
                <div>
                  <dt className="inline text-ink-muted">Method: </dt>
                  <dd className="inline">
                    {METHOD_LABELS[order.delivery_snapshot.method] ??
                      order.delivery_snapshot.method}
                  </dd>
                </div>
              )}
              {order.waybill_terminal && (
                <div>
                  <dt className="inline text-ink-muted">Terminal: </dt>
                  <dd className="inline font-semibold">{order.waybill_terminal}</dd>
                </div>
              )}
              <div>
                <dt className="inline text-ink-muted">Delivery area: </dt>
                <dd className="inline">{order.delivery_snapshot.zone_name ?? 'Not recorded'}</dd>
              </div>
              <div>
                <dt className="inline text-ink-muted">Estimated weight: </dt>
                <dd className="inline">
                  {order.delivery_snapshot.estimated_weight_grams != null
                    ? `${String(order.delivery_snapshot.estimated_weight_grams / 1000)} kg (from product weights)`
                    : 'Unknown'}
                </dd>
              </div>
            </dl>
            {order.delivery_snapshot.requires_confirmation && (
              <p className="text-warning">
                Confirm delivery arrangements and fee with the customer.
              </p>
            )}
            {order.delivery_notes && (
              <p>
                <span className="text-ink-muted">Customer note: </span>
                {order.delivery_notes}
              </p>
            )}
          </Panel>
          <Panel title="Referral">
            {attribution ? (
              <p>
                Code <strong>{attribution.referral_code}</strong> (
                {SOURCE_LABELS[attribution.source] ?? attribution.source})
                <br />
                {OUTCOME_LABELS[attribution.outcome] ?? attribution.outcome}
              </p>
            ) : (
              <p className="text-ink-muted">No affiliate referral.</p>
            )}
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={action !== null}
        title={
          typeof action === 'object' && action
            ? `Move this order to “${ORDER_STATUS_LABELS[action.to]}”?`
            : action === 'collected'
              ? 'Record cash collected?'
              : 'Record failed collection?'
        }
        confirmLabel={typeof action === 'object' && action ? 'Change status' : 'Record'}
        // Corrections, cancellations and refunds are never confirmed by Enter.
        destructive={needsNote}
        onCancel={() => {
          setAction(null)
        }}
        onConfirm={() => void confirm(order.status)}
      >
        <p>
          {typeof action === 'object' && action
            ? action.to === 'refunded'
              ? 'Records that the customer’s money has been returned. This does not send money: make the refund in Paystack or by transfer first.'
              : action.to === 'cancelled'
                ? 'Cancels the order and releases any stock held for it.'
                : `From “${ORDER_STATUS_LABELS[order.status]}”. The customer gets the email for this status only the first time the order reaches it.`
            : action === 'collected'
              ? `Confirms that ${formatNaira(order.total_kobo)} was collected from the customer.`
              : 'Records that the rider could not collect payment.'}
        </p>
        {goodsAsked && (
          <fieldset className="space-y-2 rounded-xl bg-stone p-3">
            <legend className="font-semibold text-ink">
              This order left with the rider or customer. Did the goods physically come back?
            </legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="goods-back"
                className="accent-brand"
                checked={goodsBack === 'yes'}
                onChange={() => {
                  setGoodsBack('yes')
                  setNoteError(null)
                }}
              />
              Yes, put them back in stock
            </label>
            {goodsBack === 'yes' && (
              <AdminField label="Back into stock at">
                <Select
                  value={returnPlace}
                  onChange={(e) => {
                    setReturnPlace(e.target.value)
                  }}
                >
                  <option value="">Where it was supplied from</option>
                  {detail.data.places
                    .filter((p) => !p.holds_unassigned)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </Select>
              </AdminField>
            )}
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="goods-back"
                className="accent-brand"
                checked={goodsBack === 'no'}
                onChange={() => {
                  setGoodsBack('no')
                  setNoteError(null)
                }}
              />
              No, stock stays as it is
            </label>
          </fieldset>
        )}
        <label className="block">
          <span className="mb-1 block font-semibold text-ink">
            {typeof action === 'object' && action ? 'Reason' : 'Note'}{' '}
            {needsNote ? '(required)' : '(optional)'}
          </span>
          <TextInput
            value={note}
            aria-invalid={noteError ? true : undefined}
            onChange={(e) => {
              setNote(e.target.value)
              setNoteError(null)
            }}
          />
        </label>
        {noteError && <p className="font-semibold text-brand-deep">{noteError}</p>}
      </ConfirmDialog>
    </div>
  )
}
