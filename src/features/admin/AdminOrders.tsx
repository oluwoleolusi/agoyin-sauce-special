import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { requireSupabase } from '../../lib/supabase'
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  STAFF_TRANSITIONS,
  type OrderStatus,
} from '../orders/status'
import { AdminField, AdminTitle, Select, TextInput } from './admin-ui'

interface OrderRow {
  id: string
  order_number: string
  status: OrderStatus
  payment_method: 'paystack' | 'pay_on_delivery'
  payment_status: string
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
  total_kobo: number
  needs_attention: string | null
  created_at: string
}

export function AdminOrders() {
  const [status, setStatus] = useState<OrderStatus | ''>('')
  const [attentionOnly, setAttentionOnly] = useState(false)
  const orders = useAsync(async () => {
    let query = requireSupabase()
      .from('orders')
      .select(
        'id, order_number, status, payment_method, payment_status, contact_name, phone_e164, state, total_kobo, needs_attention, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(100)
    if (status) query = query.eq('status', status)
    if (attentionOnly) query = query.not('needs_attention', 'is', null)
    const { data, error } = await query
    if (error) throw error
    return data as OrderRow[]
  }, [status, attentionOnly])

  return (
    <div>
      <AdminTitle>Orders</AdminTitle>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <AdminField label="Status">
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as OrderStatus | '')
            }}
          >
            <option value="">All</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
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
        <div className="overflow-x-auto rounded-xl border border-stone bg-white">
          <table className="w-full text-sm">
            <thead className="bg-cream text-left text-xs text-ink-muted uppercase">
              <tr>
                <th className="p-3">Order</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Status</th>
                <th className="p-3">Payment</th>
                <th className="p-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone">
              {orders.data.map((o) => (
                <tr key={o.id} className="hover:bg-cream/60">
                  <td className="p-3">
                    <Link to={`/admin/orders/${o.id}`} className="font-semibold text-ink underline">
                      {o.order_number}
                    </Link>
                    <span className="block text-xs text-ink-muted">
                      {formatLagosDateTime(o.created_at)}
                    </span>
                  </td>
                  <td className="p-3">
                    {o.contact_name}
                    <span className="block text-xs text-ink-muted">
                      {o.phone_e164} · {o.state}
                    </span>
                  </td>
                  <td className="p-3">
                    {ORDER_STATUS_LABELS[o.status]}
                    {o.needs_attention && (
                      <span className="mt-1 block rounded bg-brand-tint px-1.5 text-xs text-brand-deep">
                        {o.needs_attention}
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    {o.payment_method === 'paystack' ? 'Paystack' : 'POD'} · {o.payment_status}
                  </td>
                  <td className="p-3 text-right font-semibold">{formatNaira(o.total_kobo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {orders.data.length === 0 && <p className="p-4 text-ink-muted">No orders found.</p>}
        </div>
      )}
    </div>
  )
}

interface Detail {
  order: OrderRow
  items: {
    id: string
    product_name: string
    sku: string
    quantity: number
    unit_label: string
    unit_price_kobo: number
    line_total_kobo: number
    selected_options: { code: string; label: string; value_label: string }[]
  }[]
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

export function AdminOrderDetail() {
  const { orderId = '' } = useParams()
  const [to, setTo] = useState<OrderStatus | ''>('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const detail = useAsync(async (): Promise<Detail> => {
    const client = requireSupabase()
    const [order, items, history, payments, attribution] = await Promise.all([
      client.from('orders').select('*').eq('id', orderId).single(),
      client.from('order_items').select('*').eq('order_id', orderId),
      client.from('order_status_history').select('*').eq('order_id', orderId).order('id'),
      client.from('payments').select('*').eq('order_id', orderId).order('created_at'),
      client
        .from('order_attributions')
        .select('referral_code, outcome, eligible_for_commission, source')
        .eq('order_id', orderId)
        .maybeSingle(),
    ])
    for (const r of [order, items, history, payments, attribution]) if (r.error) throw r.error
    return {
      order: order.data as OrderRow,
      items: items.data as Detail['items'],
      history: history.data as Detail['history'],
      payments: payments.data as Detail['payments'],
      attribution: attribution.data,
    }
  }, [orderId])

  async function changeStatus() {
    if (!to) return
    const { error } = await requireSupabase().rpc('admin_update_order_status', {
      p_order_id: orderId,
      p_to: to,
      p_reason: reason,
    })
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Status updated.' })
    if (!error) {
      setTo('')
      setReason('')
      detail.reload()
    }
  }

  async function recordCollection(status: 'collected' | 'failed') {
    const { error } = await requireSupabase().rpc('admin_record_pod_collection', {
      p_order_id: orderId,
      p_status: status,
      p_note: reason,
    })
    setMessage(
      error ? { ok: false, text: error.message } : { ok: true, text: 'Collection recorded.' },
    )
    if (!error) detail.reload()
  }

  if (detail.status === 'loading') return <Spinner />
  if (detail.status === 'error') return <Notice tone="error">{detail.error}</Notice>
  const { order, items, history, payments, attribution } = detail.data
  const next = STAFF_TRANSITIONS[order.status]

  return (
    <div className="space-y-6">
      <AdminTitle
        action={
          <Link to="/admin/orders" className="text-sm underline">
            All orders
          </Link>
        }
      >
        {order.order_number}
      </AdminTitle>
      {order.needs_attention && (
        <Notice tone="error" title="Needs attention">
          {order.needs_attention}
        </Notice>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-stone bg-white p-4 text-sm">
          <h2 className="mb-2 text-lg font-semibold">Customer & delivery</h2>
          <p>
            {order.contact_name}
            <br />
            {order.email}
            <br />
            {order.phone_e164}
          </p>
          <p className="mt-2">
            {order.address_line1}
            {order.address_line2 ? `, ${order.address_line2}` : ''}
            <br />
            {order.area}, {order.state}
          </p>
          {order.waybill_terminal && (
            <p className="mt-2 font-semibold">Waybill terminal: {order.waybill_terminal}</p>
          )}
          {order.delivery_notes && (
            <p className="mt-2 text-ink-muted">Notes: {order.delivery_notes}</p>
          )}
          <p className="mt-2 text-ink-muted">
            Category: {order.delivery_snapshot.zone_name ?? '—'}
            {order.delivery_snapshot.method ? ` · ${order.delivery_snapshot.method}` : ''}
            {order.delivery_snapshot.requires_confirmation ? ' (confirm arrangements)' : ''}
            {' · estimated weight '}
            {order.delivery_snapshot.estimated_weight_grams != null
              ? `${String(order.delivery_snapshot.estimated_weight_grams / 1000)} kg (from product weights, not weighed)`
              : 'unknown'}
          </p>
        </section>
        <section className="rounded-xl border border-stone bg-white p-4 text-sm">
          <h2 className="mb-2 text-lg font-semibold">Status</h2>
          <p>
            <strong>{ORDER_STATUS_LABELS[order.status]}</strong> ·{' '}
            {order.payment_method === 'paystack' ? 'Paystack' : 'Pay on Delivery'} · payment{' '}
            {order.payment_status}
            {order.payment_method === 'pay_on_delivery'
              ? ` · collection ${order.pod_collection_status}`
              : ''}
          </p>
          <div className="mt-3 space-y-3">
            <AdminField label="Move to">
              <Select
                value={to}
                onChange={(e) => {
                  setTo(e.target.value as OrderStatus)
                }}
              >
                <option value="">Choose…</option>
                {next.map((s) => (
                  <option key={s} value={s}>
                    {ORDER_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </AdminField>
            <AdminField label="Reason / note">
              <TextInput
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                }}
              />
            </AdminField>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void changeStatus()} disabled={!to}>
                Update status
              </Button>
              {order.payment_method === 'pay_on_delivery' &&
                ['dispatched', 'delivered'].includes(order.status) &&
                order.pod_collection_status !== 'collected' && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void recordCollection('collected')}
                    >
                      Payment collected
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void recordCollection('failed')}
                    >
                      Collection failed
                    </Button>
                  </>
                )}
            </div>
            {order.status === 'delivered' && order.payment_status !== 'paid' && (
              <p className="text-xs text-warning">
                Completion requires confirmed or collected payment.
              </p>
            )}
            {message && (
              <p className={message.ok ? 'text-success' : 'text-brand-deep'}>{message.text}</p>
            )}
          </div>
        </section>
      </div>

      <section className="overflow-x-auto rounded-xl border border-stone bg-white">
        <table className="w-full text-sm">
          <thead className="bg-cream text-left text-xs text-ink-muted uppercase">
            <tr>
              <th className="p-3">Item</th>
              <th className="p-3 text-right">Qty</th>
              <th className="p-3 text-right">Unit</th>
              <th className="p-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone">
            {items.map((i) => (
              <tr key={i.id}>
                <td className="p-3">
                  {i.product_name}
                  {i.selected_options.map((o) => (
                    <span key={o.code} className="block font-semibold">
                      {o.label}: {o.value_label}
                    </span>
                  ))}
                  <span className="block text-xs text-ink-muted">{i.sku}</span>
                </td>
                <td className="p-3 text-right">
                  {i.quantity}
                  {i.unit_label === 'litre' ? ' L' : ''}
                </td>
                <td className="p-3 text-right">{formatNaira(i.unit_price_kobo)}</td>
                <td className="p-3 text-right">{formatNaira(i.line_total_kobo)}</td>
              </tr>
            ))}
            <tr>
              <td className="p-3" colSpan={3}>
                Delivery
              </td>
              <td className="p-3 text-right">{formatNaira(order.delivery_fee_kobo)}</td>
            </tr>
            <tr className="font-bold">
              <td className="p-3" colSpan={3}>
                Total
              </td>
              <td className="p-3 text-right">{formatNaira(order.total_kobo)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-stone bg-white p-4 text-sm">
          <h2 className="mb-2 text-lg font-semibold">Payments</h2>
          {payments.length === 0 && <p className="text-ink-muted">No payment attempts.</p>}
          <ul className="space-y-2">
            {payments.map((p) => (
              <li key={p.id}>
                {p.reference} · <strong>{p.status}</strong> · {formatNaira(p.amount_kobo)}
                {p.channel ? ` · ${p.channel}` : ''}
                <span className="block text-xs text-ink-muted">
                  {formatLagosDateTime(p.paid_at ?? p.created_at)}
                </span>
              </li>
            ))}
          </ul>
          <h2 className="mt-4 mb-2 text-lg font-semibold">Referral</h2>
          {attribution ? (
            <p>
              {attribution.referral_code} · {attribution.outcome.replaceAll('_', ' ')} (
              {attribution.source.replace('_', ' ')})
              {attribution.eligible_for_commission ? '' : ' · not eligible'}
            </p>
          ) : (
            <p className="text-ink-muted">No referral.</p>
          )}
        </section>
        <section className="rounded-xl border border-stone bg-white p-4 text-sm">
          <h2 className="mb-2 text-lg font-semibold">History</h2>
          <ol className="space-y-2">
            {history.map((h) => (
              <li key={h.id}>
                {ORDER_STATUS_LABELS[h.to_status]}{' '}
                <span className="text-ink-muted">
                  · {h.actor_type}
                  {h.reason ? ` · ${h.reason}` : ''}
                </span>
                <span className="block text-xs text-ink-muted">
                  {formatLagosDateTime(h.created_at)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}
