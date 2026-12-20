import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, ButtonLink } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import {
  AdminField,
  AdminFieldset,
  AdminTitle,
  DataTable,
  Select,
  TextArea,
  TextInput,
  Toggle,
} from './admin-ui'
import {
  CHANNEL_LABELS,
  FULFILMENT_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  buildSalePayload,
  lagosNow,
  lagosToIso,
  lineTotalKobo,
  offlineOrderState,
  overpaymentMessage,
  type OfflineOrderFigures,
  type SaleFormInput,
  type SaleLineInput,
} from './offline-sale-form'

interface SaleSummary extends OfflineOrderFigures {
  id: string
  reference: string
  sold_at: string
  created_at: string
  channel: string
  payment_status: string
  total_kobo: number
  amount_paid_kobo: number
  fulfilment_status: string
  status: 'completed' | 'voided'
  sold_quantity: number
  returned_quantity: number
  refund_owed_kobo: number
  refunded_kobo: number
  waiting_stock: number
  customer_name: string | null
  location_name: string
  items: string | null
}

function options(labels: Record<string, string>) {
  return Object.entries(labels).map(([v, l]) => (
    <option key={v} value={v}>
      {l}
    </option>
  ))
}

const TONE_CLASS = {
  neutral: 'text-ink-muted',
  info: 'text-ink',
  warning: 'text-brand-deep',
  success: 'text-ink',
} as const

/** The derived order status: what needs to happen, plus payment, return and stock flags. */
function OrderState({ s }: { s: OfflineOrderFigures }) {
  const st = offlineOrderState(s)
  return (
    <>
      <span className={`font-semibold ${TONE_CLASS[st.tone]}`}>{st.label}</span>
      {st.flags.length > 0 && (
        <span className="block text-xs text-ink-muted">{st.flags.join(' · ')}</span>
      )}
    </>
  )
}

/** Sales made outside the website, newest first. */
export function AdminOfflineSales() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [openOnly, setOpenOnly] = useState(
    () => new URLSearchParams(window.location.search).get('open') === '1',
  )
  const sales = useAsync(
    () =>
      callRpc<SaleSummary[]>('admin_offline_sales', {
        p_search: query || null,
        p_limit: 100,
        p_open_only: openOnly,
      }),
    [query, openOnly],
  )
  const auth = useAuth()
  return (
    <div className="space-y-6">
      <AdminTitle
        description="Sales and orders taken on WhatsApp, Instagram, in person and elsewhere. Recording one takes stock-tracked products out, exactly as an online order does; orders can then be moved through preparation, dispatch and delivery."
        action={
          auth.hasRole('order_operator') && (
            <ButtonLink to="/admin/offline-sales/new">Record offline sale</ButtonLink>
          )
        }
      >
        Offline sales
      </AdminTitle>
      <form
        role="search"
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setQuery(search.trim())
        }}
      >
        <div className="w-full max-w-xs">
          <AdminField label="Find a sale">
            <TextInput
              value={search}
              placeholder="Reference, customer name or phone"
              onChange={(e) => {
                setSearch(e.target.value)
              }}
            />
          </AdminField>
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
        <div className="pb-2">
          <Toggle
            label="Only orders with something outstanding"
            checked={openOnly}
            onChange={setOpenOnly}
          />
        </div>
      </form>
      {sales.status === 'loading' && <Spinner label="Loading sales" />}
      {sales.status === 'error' && <Notice tone="error">{sales.error}</Notice>}
      {sales.data && (
        <DataTable
          label="Offline sales"
          rows={sales.data}
          rowKey={(s) => s.id}
          empty={
            query
              ? 'No sales match that search.'
              : openOnly
                ? 'Nothing outstanding: every offline order is paid and completed.'
                : 'No offline sales recorded yet.'
          }
          columns={[
            {
              header: 'Sale',
              primary: true,
              cell: (s) => (
                <>
                  <Link
                    to={`/admin/offline-sales/${s.id}`}
                    className="font-semibold underline underline-offset-4"
                  >
                    {s.reference}
                  </Link>
                  <span className="block text-xs font-normal text-ink-muted">
                    {formatLagosDateTime(s.sold_at)} · {CHANNEL_LABELS[s.channel] ?? s.channel}
                  </span>
                </>
              ),
            },
            { header: 'Items', cell: (s) => s.items ?? '—' },
            { header: 'Customer', cell: (s) => s.customer_name ?? '—' },
            { header: 'From', cell: (s) => s.location_name },
            { header: 'Total', align: 'right', cell: (s) => formatNaira(s.total_kobo) },
            {
              header: 'Payment',
              cell: (s) => (s.status === 'voided' ? '—' : offlineOrderState(s).payment),
            },
            { header: 'Status', cell: (s) => <OrderState s={s} /> },
          ]}
        />
      )}
    </div>
  )
}

interface SellableProduct {
  id: string
  name: string
  kind: string
  unit_price_kobo: number
  unit_label: string
  track_inventory: boolean
  availability_model: string | null
}

interface ProductOption {
  id: string
  product_id: string
  code: string
  label: string
  is_required: boolean
  product_option_values: { code: string; label: string; is_active: boolean; sort_order: number }[]
}

const SUPPLY_NOTE: Record<string, string> = {
  procure_to_order: ' (procured to order)',
  made_to_order: ' (made to order)',
}

const blankLine = (): SaleLineInput => ({
  productId: '',
  quantity: '1',
  unitPrice: '',
  options: {},
})
const toNaira = (kobo: number) => String(kobo / 100)

/** The form for recording a sale or order taken outside the website. */
export function AdminOfflineSaleNew() {
  const navigate = useNavigate()
  const ref = useAsync(async () => {
    const c = requireSupabase()
    const [products, locations, productOptions, stock] = await Promise.all([
      rowsOf<SellableProduct>(
        c
          .from('products')
          .select(
            'id, name, kind, unit_price_kobo, unit_label, track_inventory, availability_model',
          )
          .eq('is_active', true)
          .order('sort_order'),
      ),
      rowsOf<{ id: string; name: string; code: string; holds_unassigned: boolean }>(
        c
          .from('inventory_locations')
          .select('id, name, code, holds_unassigned')
          .eq('is_active', true)
          .eq('holds_unassigned', false) // a sale always comes from a real place
          .order('name'),
      ),
      rowsOf<ProductOption>(
        c
          .from('product_options')
          .select(
            'id, product_id, code, label, is_required, product_option_values (code, label, is_active, sort_order)',
          )
          .order('sort_order'),
      ),
      callRpc<{ product_id: string; location_id: string; available: number }[] | null>(
        'admin_stock_status',
      ).then((r) => r ?? []),
    ])
    return { products, locations, productOptions, stock }
  }, [])
  const now = lagosNow()
  const [f, setF] = useState<SaleFormInput>({
    locationId: '',
    soldDate: now.date,
    soldTime: now.time,
    channel: 'whatsapp',
    paymentMethod: 'bank_transfer',
    paymentStatus: 'paid',
    amountPaid: '',
    paymentReference: '',
    allowShortfall: false,
    shortfallReason: '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    note: '',
    fulfilmentStatus: 'recorded',
    lines: [blankLine()],
  })
  // One key per form: a retried submit returns the same sale, never a second one.
  const [key] = useState(() => crypto.randomUUID())
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  // Set when the database refused the sale for lack of stock: staff may then decide to record it anyway.
  const [short, setShort] = useState<string | null>(null)

  const set = (patch: Partial<SaleFormInput>) => {
    setF((prev) => ({ ...prev, ...patch }))
    setError(null)
  }
  const setLine = (i: number, patch: Partial<SaleLineInput>) => {
    set({ lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  }
  const products = ref.data?.products ?? []
  const defaultId =
    ref.data?.locations.find((l) => l.code === 'lagos_mainland')?.id ??
    ref.data?.locations[0]?.id ??
    ''
  const locationId = f.locationId === '' ? defaultId : f.locationId
  const form = { ...f, locationId }
  const optionsOf = (productId: string) =>
    (ref.data?.productOptions ?? []).filter((o) => o.product_id === productId)
  const built = buildSalePayload(form, key, new Date(), (id) =>
    optionsOf(id).filter((o) => o.is_required),
  )
  const product = (id: string) => products.find((p) => p.id === id)
  const availableHere = (id: string) =>
    ref.data?.stock.find((r) => r.product_id === id && r.location_id === locationId)?.available ?? 0
  const optionText = (productId: string, chosen?: Record<string, string>) =>
    optionsOf(productId)
      .map((o) => o.product_option_values.find((v) => v.code === chosen?.[o.code])?.label)
      .filter(Boolean)
      .join(', ')

  async function save() {
    if (!built.ok) return
    setSaving(true)
    try {
      const r = await callRpc<{ id: string }>('admin_record_offline_sale', { p: built.payload })
      void navigate(`/admin/offline-sales/${r.id}`)
    } catch (e: unknown) {
      setConfirming(false)
      const text = e instanceof Error ? e.message : 'unknown error'
      if (text.startsWith('Not enough stock')) setShort(text)
      setError(`The sale was not recorded: ${text}`)
      ref.reload() // fresh stock figures after a refusal
    } finally {
      setSaving(false)
    }
  }

  if (ref.status === 'loading') return <Spinner label="Loading products" />
  if (ref.status === 'error') return <Notice tone="error">{ref.error}</Notice>

  return (
    <div className="space-y-6">
      <AdminTitle description="Record a sale or order taken outside the website. Stock-tracked products are taken from the place you choose, as an online order does, and the sale is refused if there is not enough. Beans (procured to order) and Kitchen Power (made to order) take no finished stock.">
        Record offline sale
      </AdminTitle>
      <form
        className="space-y-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (built.ok) setConfirming(true)
          else setError(built.error)
        }}
      >
        <AdminFieldset title="Products" className="space-y-3">
          {f.lines.map((l, i) => {
            const p = product(l.productId)
            const total = lineTotalKobo(l)
            const opts = optionsOf(l.productId)
            return (
              <div
                key={i}
                className="grid gap-3 border-b border-ink/10 pb-3 last:border-0 sm:grid-cols-[minmax(0,2fr)_6rem_9rem_8rem_auto] sm:items-end"
              >
                <AdminField label={`Product ${String(i + 1)}`}>
                  <Select
                    value={l.productId}
                    onChange={(e) => {
                      const next = product(e.target.value)
                      setLine(i, {
                        productId: e.target.value,
                        unitPrice: next ? toNaira(next.unit_price_kobo) : '',
                        options: {},
                      })
                    }}
                  >
                    <option value="">Choose…</option>
                    {products.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                        {SUPPLY_NOTE[x.availability_model ?? ''] ?? ''}
                      </option>
                    ))}
                  </Select>
                </AdminField>
                <AdminField label={p?.unit_label === 'litre' ? 'Litres' : 'Quantity'}>
                  <TextInput
                    inputMode="numeric"
                    value={l.quantity}
                    onChange={(e) => {
                      setLine(i, { quantity: e.target.value })
                    }}
                  />
                </AdminField>
                <AdminField label={`Price each (₦)`}>
                  <TextInput
                    inputMode="decimal"
                    value={l.unitPrice}
                    onChange={(e) => {
                      setLine(i, { unitPrice: e.target.value })
                    }}
                  />
                </AdminField>
                <p className="text-sm sm:pb-2 sm:text-right">
                  <span className="text-ink-muted sm:hidden">Line total: </span>
                  <strong className="tabular-nums">
                    {total === null ? '—' : formatNaira(total)}
                  </strong>
                </p>
                {f.lines.length > 1 ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      set({ lines: f.lines.filter((_, j) => j !== i) })
                    }}
                  >
                    Remove<span className="sr-only"> product {i + 1}</span>
                  </Button>
                ) : (
                  <span />
                )}
                {opts.map((o) => (
                  <div key={o.id} className="sm:col-span-2">
                    <AdminField label={`${o.label}${o.is_required ? ' (required)' : ''}`}>
                      <Select
                        value={l.options?.[o.code] ?? ''}
                        required={o.is_required}
                        aria-invalid={
                          o.is_required && !l.options?.[o.code] && error ? true : undefined
                        }
                        onChange={(e) => {
                          setLine(i, { options: { ...l.options, [o.code]: e.target.value } })
                        }}
                      >
                        <option value="">Choose…</option>
                        {o.product_option_values
                          .filter((v) => v.is_active)
                          .sort((a, b) => a.sort_order - b.sort_order)
                          .map((v) => (
                            <option key={v.code} value={v.code}>
                              {v.label}
                            </option>
                          ))}
                      </Select>
                    </AdminField>
                  </div>
                ))}
                {p?.track_inventory && (
                  <p className="text-xs text-ink-muted sm:col-span-5">
                    Stock tracked: {Math.max(availableHere(p.id), 0)} available at the chosen place
                    {availableHere(p.id) < 0 && ` (already ${String(-availableHere(p.id))} short)`}.
                  </p>
                )}
              </div>
            )
          })}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                set({ lines: [...f.lines, blankLine()] })
              }}
            >
              Add another product
            </Button>
            <p className="text-base">
              Total:{' '}
              <strong className="tabular-nums">
                {built.ok ? formatNaira(built.totalKobo) : '—'}
              </strong>
            </p>
          </div>
          <p className="text-xs text-ink-muted">
            Bundles take stock from the stock-tracked products inside them. For Beans, choose Honey
            (Oloyin) or Drum Beans on each line; add a second line for the other variety.
          </p>
        </AdminFieldset>

        <AdminFieldset title="Sale" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <AdminField label="Date of sale">
            <TextInput
              type="date"
              value={f.soldDate}
              max={now.date}
              onChange={(e) => {
                set({ soldDate: e.target.value })
              }}
            />
          </AdminField>
          <AdminField label="Time (Lagos)">
            <TextInput
              type="time"
              value={f.soldTime}
              onChange={(e) => {
                set({ soldTime: e.target.value })
              }}
            />
          </AdminField>
          <AdminField label="Stock taken from">
            <Select
              value={locationId}
              onChange={(e) => {
                set({ locationId: e.target.value })
              }}
            >
              {ref.data.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </AdminField>
          <AdminField label="Sold through">
            <Select
              value={f.channel}
              onChange={(e) => {
                // A walk-in sale is usually handed over at once.
                set({
                  channel: e.target.value,
                  ...(e.target.value === 'walk_in' && { fulfilmentStatus: 'completed' }),
                })
              }}
            >
              {options(CHANNEL_LABELS)}
            </Select>
          </AdminField>
          <AdminField label="Order status">
            <Select
              value={f.fulfilmentStatus}
              onChange={(e) => {
                set({ fulfilmentStatus: e.target.value })
              }}
            >
              {options(FULFILMENT_LABELS)}
            </Select>
          </AdminField>
          <AdminField label="Payment">
            <Select
              value={f.paymentStatus}
              onChange={(e) => {
                set({ paymentStatus: e.target.value })
              }}
            >
              {options(PAYMENT_STATUS_LABELS)}
            </Select>
          </AdminField>
          {f.paymentStatus !== 'unpaid' && (
            <AdminField label="Paid by">
              <Select
                value={f.paymentMethod}
                onChange={(e) => {
                  set({ paymentMethod: e.target.value })
                }}
              >
                {options(PAYMENT_METHOD_LABELS)}
              </Select>
            </AdminField>
          )}
          {f.paymentStatus !== 'unpaid' && (
            <AdminField label="Payment reference (optional)">
              <TextInput
                value={f.paymentReference}
                placeholder="Transfer or POS reference"
                onChange={(e) => {
                  set({ paymentReference: e.target.value })
                }}
              />
            </AdminField>
          )}
          {f.paymentStatus === 'part_paid' && (
            <AdminField label="Amount paid so far (₦)">
              <TextInput
                inputMode="decimal"
                value={f.amountPaid}
                onChange={(e) => {
                  set({ amountPaid: e.target.value })
                }}
              />
            </AdminField>
          )}
        </AdminFieldset>

        <AdminFieldset title="Customer" className="grid gap-4 sm:grid-cols-3">
          <AdminField label="Name (required)">
            <TextInput
              value={f.customerName}
              autoComplete="off"
              required
              aria-invalid={error && !f.customerName.trim() ? true : undefined}
              onChange={(e) => {
                set({ customerName: e.target.value })
              }}
            />
          </AdminField>
          <AdminField label="Phone (optional)">
            <TextInput
              type="tel"
              value={f.customerPhone}
              autoComplete="off"
              onChange={(e) => {
                set({ customerPhone: e.target.value })
              }}
            />
          </AdminField>
          <AdminField label="Email (optional)">
            <TextInput
              type="email"
              value={f.customerEmail}
              autoComplete="off"
              onChange={(e) => {
                set({ customerEmail: e.target.value })
              }}
            />
          </AdminField>
          <div className="sm:col-span-3">
            <AdminField label="Note (optional)">
              <TextArea
                value={f.note}
                maxLength={1000}
                onChange={(e) => {
                  set({ note: e.target.value })
                }}
              />
            </AdminField>
          </div>
        </AdminFieldset>

        {short && (
          <AdminFieldset title="Not enough stock" className="space-y-3">
            <p className="text-sm">
              {short} You can still record the sale, for example when this customer has paid and an
              unpaid order can wait. What is on the shelf is taken now; the rest is owed and shows
              as a shortage until it is restocked. The order cannot be marked ready until then.
            </p>
            <Toggle
              label="Record this sale although stock is short"
              checked={f.allowShortfall ?? false}
              onChange={(v) => {
                set({ allowShortfall: v })
              }}
            />
            {f.allowShortfall && (
              <AdminField label="Reason (required, kept in the audit log)">
                <TextInput
                  value={f.shortfallReason}
                  placeholder="e.g. Paid in full; the Pay on Delivery order can wait"
                  onChange={(e) => {
                    set({ shortfallReason: e.target.value })
                  }}
                />
              </AdminField>
            )}
          </AdminFieldset>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">Review sale</Button>
          <Link
            to="/admin/offline-sales"
            className="text-sm font-semibold underline underline-offset-4"
          >
            Cancel
          </Link>
          {error && (
            <span role="alert" className="text-sm font-semibold text-brand-deep">
              {error}
            </span>
          )}
        </div>
      </form>

      <ConfirmDialog
        open={confirming && built.ok}
        title="Record this sale?"
        confirmLabel={saving ? 'Recording…' : 'Record sale'}
        onCancel={() => {
          setConfirming(false)
        }}
        onConfirm={save}
      >
        {built.ok && (
          <>
            <ul className="list-disc pl-5">
              {built.payload.items.map((i, n) => (
                <li key={n}>
                  {i.quantity} × {product(i.product_id)?.name}
                  {i.options && ` (${optionText(i.product_id, i.options)})`} at{' '}
                  {formatNaira(i.unit_price_kobo)}
                </li>
              ))}
            </ul>
            <p>
              Total <strong>{formatNaira(built.totalKobo)}</strong> for{' '}
              {built.payload.customer.name}, sold {formatLagosDateTime(built.payload.sold_at)}.
              Status: {FULFILMENT_LABELS[built.payload.fulfilment_status]}. Stock-tracked products
              come out of {ref.data.locations.find((l) => l.id === locationId)?.name}.
            </p>
            {built.payload.allow_shortfall && (
              <p>
                <strong>Stock is short.</strong> The missing quantity will show as a shortage until
                it is restocked. Reason: “{built.payload.shortfall_reason}”.
              </p>
            )}
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}

interface SaleItem {
  id: string
  product_id: string
  product_name: string
  quantity: number
  unit_price_kobo: number
  line_total_kobo: number
  returned_quantity: number
  selected_options: { label: string; value_label: string }[]
}

interface SalePayment {
  id: string
  amount_kobo: number
  payment_method: string
  reference: string | null
  note: string | null
  received_at: string
  recorded_by_email: string | null
  voided_at: string | null
  void_reason: string | null
}

interface SaleRefund {
  id: string
  amount_kobo: number
  payment_method: string | null
  reference: string | null
  note: string | null
  refunded_at: string
  recorded_by_email: string | null
}

interface SaleDetail extends Omit<SaleSummary, 'items'> {
  payment_method: string | null
  pricing_context: 'retail' | 'wholesale'
  location_id: string
  customer_phone: string | null
  customer_email: string | null
  note: string | null
  recorded_by_email: string | null
  void_reason: string | null
  voided_at: string | null
  items: SaleItem[]
  payments: SalePayment[]
  refunds: SaleRefund[]
  waiting: { product_name: string; quantity: number; location_name: string; on_hand: number }[]
  returns: {
    id: number
    product_name: string
    quantity: number
    restocked: boolean
    refund_kobo: number
    reason: string
    created_at: string
    actor_email: string | null
  }[]
  movements: {
    id: number
    product_name: string
    quantity_delta: number
    reason: string
    location_name: string
  }[]
  history: {
    action: string
    before: Record<string, unknown> | null
    after: Record<string, unknown> | null
    reason: string | null
    created_at: string
    actor_email: string | null
  }[]
}

const ACTION_LABELS: Record<string, string> = {
  offline_sale_recorded: 'Recorded',
  offline_fulfilment_changed: 'Order status changed',
  offline_payment_recorded: 'Payment received',
  offline_payment_voided: 'Payment cancelled',
  offline_sale_corrected: 'Details corrected',
  offline_sale_return: 'Return recorded',
  offline_refund_recorded: 'Refund paid',
  offline_location_changed: 'Stock location corrected',
  offline_sale_voided: 'Voided',
}

const MOVEMENT_LABELS: Record<string, string> = {
  offline_sale: 'sold',
  offline_sale_return: 'back in stock',
  location_correction: 'location corrected',
}

const FIELD_LABELS: Record<string, string> = {
  channel: 'Sold through',
  payment_method: 'Payment method',
  payment_status: 'Payment',
  amount_paid_kobo: 'Amount paid',
  customer_name: 'Customer name',
  customer_phone: 'Customer phone',
  customer_email: 'Customer email',
  note: 'Note',
  sold_at: 'Date of sale',
  fulfilment_status: 'Order status',
  location_name: 'Stock from',
}

function fieldValue(k: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (k === 'amount_paid_kobo') return formatNaira(Number(v))
  if (typeof v !== 'string') return JSON.stringify(v)
  if (k === 'sold_at') return formatLagosDateTime(v)
  if (k === 'channel') return CHANNEL_LABELS[v] ?? v
  if (k === 'payment_method') return PAYMENT_METHOD_LABELS[v] ?? v
  if (k === 'payment_status') return PAYMENT_STATUS_LABELS[v] ?? v
  if (k === 'fulfilment_status') return FULFILMENT_LABELS[v] ?? v
  return v
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
      <h2 className="text-base font-bold text-ink">{title}</h2>
      {children}
    </section>
  )
}

type Dialog =
  | { kind: 'return'; item: SaleItem }
  | { kind: 'void' }
  | { kind: 'correct' }
  | { kind: 'fulfilment' }
  | { kind: 'payment' }
  | { kind: 'void_payment'; payment: SalePayment }
  | { kind: 'refund' }
  | { kind: 'location' }
  | null

const FULFILMENT_ORDER = Object.keys(FULFILMENT_LABELS)
const OPTIONAL_NOTE: Exclude<Dialog, null>['kind'][] = ['fulfilment', 'payment', 'refund']

/** One sale: what was sold, payments, stock, returns, refunds, corrections and voiding. */
export function AdminOfflineSaleDetail() {
  const { saleId = '' } = useParams()
  const auth = useAuth()
  const canEdit = auth.hasRole('order_operator')
  const sale = useAsync(
    () => callRpc<SaleDetail>('admin_offline_sale', { p_sale_id: saleId }),
    [saleId],
  )
  const [dialog, setDialog] = useState<Dialog>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  // Dialog fields
  const [reason, setReason] = useState('')
  const [qty, setQty] = useState('1')
  const [restock, setRestock] = useState(true)
  const [refund, setRefund] = useState('0')
  const [refundMax, setRefundMax] = useState<number | null>(null)
  const [refundPaid, setRefundPaid] = useState(false)
  const [edit, setEdit] = useState<Record<string, string>>({})
  const optionProducts = useAsync(
    async () =>
      new Set(
        (
          await rowsOf<{ product_id: string }>(
            requireSupabase().from('product_options').select('product_id'),
          )
        ).map((r) => r.product_id),
      ),
    [],
  )
  const places = useAsync(
    () =>
      rowsOf<{ id: string; name: string }>(
        requireSupabase()
          .from('inventory_locations')
          .select('id, name')
          .eq('is_active', true)
          .eq('holds_unassigned', false)
          .order('name'),
      ),
    [],
  )

  if (sale.status === 'loading') return <Spinner label="Loading sale" />
  if (sale.status === 'error') return <Notice tone="error">{sale.error}</Notice>
  const s = sale.data
  const open = s.status === 'completed'
  const hasReturns = s.returns.length > 0
  const owed = s.total_kobo - s.amount_paid_kobo
  const refundDue = s.refund_owed_kobo - s.refunded_kobo
  const state = offlineOrderState(s)
  // Any stage, forward or back (moving back needs a reason; completed needs full payment).
  const nextStages = FULFILMENT_ORDER.filter(
    (st) => st !== s.fulfilment_status && (st !== 'completed' || s.payment_status === 'paid'),
  )
  const isBack = (to: string) =>
    FULFILMENT_ORDER.indexOf(to) < FULFILMENT_ORDER.indexOf(s.fulfilment_status)

  async function suggestRefund(item: SaleItem, quantity: number) {
    try {
      const r = await callRpc<{ suggested_kobo: number; max_kobo: number }>(
        'admin_offline_refund_suggestion',
        { p_sale_item_id: item.id, p_quantity: quantity },
      )
      setRefund(String(r.suggested_kobo / 100))
      setRefundMax(r.max_kobo)
    } catch {
      setRefundMax(null) // the database still checks on save
    }
  }

  function start(d: Exclude<Dialog, null>) {
    setReason('')
    setQty('1')
    setRestock(true)
    setRefund('0')
    setRefundMax(null)
    setRefundPaid(false)
    setDialogError(null)
    setMessage(null)
    setEdit({})
    if (d.kind === 'fulfilment') setEdit({ to: nextStages[0] ?? '' })
    if (d.kind === 'payment') setEdit({ amount: String(owed / 100), method: 'bank_transfer' })
    if (d.kind === 'refund') setEdit({ amount: String(refundDue / 100), method: 'bank_transfer' })
    if (d.kind === 'location') setEdit({ to: s.location_id })
    if (d.kind === 'return') {
      setEdit({ method: 'bank_transfer' })
      void suggestRefund(d.item, 1)
    }
    if (d.kind === 'correct') {
      const sold = new Date(new Date(s.sold_at).getTime() + 3_600_000).toISOString()
      setEdit({
        channel: s.channel,
        customer_name: s.customer_name ?? '',
        customer_phone: s.customer_phone ?? '',
        customer_email: s.customer_email ?? '',
        note: s.note ?? '',
        sold_date: sold.slice(0, 10),
        sold_time: sold.slice(11, 16),
      })
    }
    setDialog(d)
  }

  async function run(fn: string, args: Record<string, unknown>, done: string) {
    try {
      await callRpc(fn, args)
      setDialog(null)
      setMessage({ ok: true, text: done })
      sale.reload()
    } catch (e: unknown) {
      setDialogError(e instanceof Error ? e.message : 'Something went wrong')
    }
  }

  async function confirm() {
    if (dialog?.kind === 'fulfilment') {
      if (!edit.to) return
      if (isBack(edit.to) && reason.trim().length < 3) {
        setDialogError('Moving an order back needs a reason (at least 3 characters).')
        return
      }
      await run(
        'admin_set_offline_fulfilment',
        { p_sale_id: s.id, p_status: edit.to, p_note: reason.trim() || null },
        `Order status: ${FULFILMENT_LABELS[edit.to] ?? edit.to}.`,
      )
      return
    }
    if (dialog?.kind === 'payment' || dialog?.kind === 'refund') {
      const kobo = parseNairaToKobo(edit.amount ?? '')
      const limit = dialog.kind === 'payment' ? owed : refundDue
      if (kobo === null || kobo <= 0) {
        setDialogError('Enter an amount above ₦0.')
        return
      }
      if (kobo > limit) {
        setDialogError(
          dialog.kind === 'payment'
            ? overpaymentMessage(kobo, limit)
            : `That is ${formatNaira(kobo - limit)} more than the refund still owed (${formatNaira(limit)}). Please check the amount entered.`,
        )
        return
      }
      if (dialog.kind === 'payment') {
        await run(
          'admin_record_offline_payment',
          {
            p_sale_id: s.id,
            p_amount_kobo: kobo,
            p_payment_method: edit.method,
            p_note: reason.trim() || null,
            p_reference: edit.reference?.trim() ? edit.reference.trim() : null,
          },
          kobo === owed ? 'Payment recorded: paid in full.' : 'Part payment recorded.',
        )
      } else {
        await run(
          'admin_record_offline_refund',
          {
            p_sale_id: s.id,
            p_amount_kobo: kobo,
            p_payment_method: edit.method,
            p_reference: edit.reference?.trim() ? edit.reference.trim() : null,
            p_note: reason.trim() || null,
          },
          kobo === limit ? 'Refund recorded: nothing more is owed.' : 'Part refund recorded.',
        )
      }
      return
    }
    if (reason.trim().length < 3) {
      setDialogError('Add a short reason (at least 3 characters).')
      return
    }
    if (dialog?.kind === 'void') {
      await run(
        'admin_void_offline_sale',
        { p_sale_id: s.id, p_reason: reason },
        'Sale voided; its stock is back.',
      )
    } else if (dialog?.kind === 'void_payment') {
      await run(
        'admin_void_offline_payment',
        { p_payment_id: dialog.payment.id, p_reason: reason },
        'Payment cancelled; it stays on record.',
      )
    } else if (dialog?.kind === 'location') {
      if (!edit.to || edit.to === s.location_id) {
        setDialogError('Choose a different place.')
        return
      }
      await run(
        'admin_set_offline_location',
        { p_sale_id: s.id, p_location_id: edit.to, p_reason: reason },
        'Stock location corrected; the stock was moved between places.',
      )
    } else if (dialog?.kind === 'return') {
      const q = /^\d+$/.test(qty.trim()) ? Number(qty.trim()) : NaN
      const left = dialog.item.quantity - dialog.item.returned_quantity
      if (!(q >= 1 && q <= left)) {
        setDialogError(`Enter a quantity from 1 to ${String(left)}.`)
        return
      }
      const refundKobo = parseNairaToKobo(refund || '0')
      if (refundKobo === null) {
        setDialogError('Enter the refund in naira, or 0.')
        return
      }
      if (refundMax !== null && refundKobo > refundMax) {
        setDialogError(
          `The refund is ${formatNaira(refundKobo - refundMax)} more than the customer paid and has not already been refunded (${formatNaira(refundMax)}). Please check the amount entered.`,
        )
        return
      }
      await run(
        'admin_return_offline_sale_item',
        {
          p_sale_item_id: dialog.item.id,
          p_quantity: q,
          p_restock: restock,
          p_refund_kobo: refundKobo,
          p_reason: reason,
          p_refund_paid: refundPaid && refundKobo > 0,
          p_refund_method: refundPaid && refundKobo > 0 ? edit.method : null,
        },
        restock
          ? 'Return recorded; the stock is back.'
          : 'Return recorded (written off, not restocked).',
      )
    } else if (dialog?.kind === 'correct') {
      const changes: Record<string, unknown> = {}
      const was: Record<string, unknown> = {
        channel: s.channel,
        customer_name: s.customer_name ?? '',
        customer_phone: s.customer_phone ?? '',
        customer_email: s.customer_email ?? '',
        note: s.note ?? '',
      }
      for (const k of Object.keys(was)) if ((edit[k] ?? '') !== was[k]) changes[k] = edit[k]
      const soldAt = lagosToIso(edit.sold_date ?? '', edit.sold_time ?? '')
      if (!soldAt) {
        setDialogError('Enter the date and time of the sale.')
        return
      }
      if (new Date(soldAt).getTime() !== new Date(s.sold_at).getTime()) changes.sold_at = soldAt
      if (Object.keys(changes).length === 0) {
        setDialogError('Nothing has changed.')
        return
      }
      await run(
        'admin_correct_offline_sale',
        { p_sale_id: s.id, p_changes: changes, p_reason: reason },
        'Sale details corrected.',
      )
    }
  }

  const setField = (k: string, v: string) => {
    setEdit({ ...edit, [k]: v })
    setDialogError(null)
  }
  const editField = (k: string, label: string, input?: ReactNode) => (
    <AdminField label={label}>
      {input ?? (
        <TextInput
          value={edit[k] ?? ''}
          onChange={(e) => {
            setField(k, e.target.value)
          }}
        />
      )}
    </AdminField>
  )
  const editSelect = (k: string, labels: Record<string, string>) => (
    <Select
      value={edit[k] ?? ''}
      onChange={(e) => {
        setField(k, e.target.value)
      }}
    >
      {options(labels)}
    </Select>
  )
  const moneyFields = (amountLabel: string) => (
    <div className="grid gap-3 sm:grid-cols-2">
      {editField('amount', amountLabel)}
      {editField('method', 'Paid by', editSelect('method', PAYMENT_METHOD_LABELS))}
      <div className="sm:col-span-2">{editField('reference', 'Reference (optional)')}</div>
    </div>
  )
  const titles: Record<Exclude<Dialog, null>['kind'], [string, string]> = {
    void: [`Void ${s.reference}?`, 'Void sale'],
    return: [
      dialog?.kind === 'return' ? `Return of ${dialog.item.product_name}` : '',
      'Record return',
    ],
    fulfilment: [`Update ${s.reference}`, 'Update status'],
    payment: [`Payment for ${s.reference}`, 'Record payment'],
    void_payment: ['Cancel this payment?', 'Cancel payment'],
    refund: [`Refund for ${s.reference}`, 'Record refund'],
    location: ['Correct where the stock came from', 'Move the stock'],
    correct: ['Correct sale details', 'Save correction'],
  }

  return (
    <div className="space-y-6">
      <AdminTitle
        description={
          <>
            <Link to="/admin/offline-sales" className="underline underline-offset-4">
              Offline sales
            </Link>{' '}
            · Recorded {formatLagosDateTime(s.created_at)} by {s.recorded_by_email ?? 'staff'}
          </>
        }
        action={
          canEdit &&
          open && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  start({ kind: 'correct' })
                }}
              >
                Correct details
              </Button>
              {!hasReturns && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    start({ kind: 'location' })
                  }}
                >
                  Correct stock location
                </Button>
              )}
              {!hasReturns && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    start({ kind: 'void' })
                  }}
                >
                  Void sale
                </Button>
              )}
            </div>
          )
        }
      >
        {s.reference}
      </AdminTitle>
      {message && <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>}
      {!open && (
        <Notice tone="error" title="This sale is voided">
          Voided {s.voided_at ? formatLagosDateTime(s.voided_at) : ''}: “{s.void_reason}”. Its stock
          was put back. It stays on record.
        </Notice>
      )}
      {open && s.waiting.length > 0 && (
        <Notice tone="warning" title="Waiting for stock">
          Still to come:{' '}
          {s.waiting
            .map(
              (w) =>
                `${String(w.quantity)} × ${w.product_name} at ${w.location_name} (${String(w.on_hand)} on hand)`,
            )
            .join('; ')}
          . Restock it before marking the order ready for dispatch; it is taken then.
        </Notice>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <DataTable
            label="Products sold"
            rows={s.items}
            rowKey={(i) => i.id}
            columns={[
              {
                header: 'Product',
                primary: true,
                cell: (i) => (
                  <>
                    {i.product_name}
                    {i.selected_options.length > 0 ? (
                      <span className="block text-xs text-ink-muted">
                        {i.selected_options.map((o) => `${o.label}: ${o.value_label}`).join(', ')}
                      </span>
                    ) : (
                      optionProducts.data?.has(i.product_id) && (
                        <span className="block text-xs text-ink-muted">
                          Variety not recorded (sold before varieties were captured)
                        </span>
                      )
                    )}
                  </>
                ),
              },
              { header: 'Qty', align: 'right', cell: (i) => i.quantity },
              { header: 'Price each', align: 'right', cell: (i) => formatNaira(i.unit_price_kobo) },
              { header: 'Total', align: 'right', cell: (i) => formatNaira(i.line_total_kobo) },
              { header: 'Returned', align: 'right', cell: (i) => i.returned_quantity || '—' },
              {
                header: 'Return',
                align: 'right',
                cell: (i) =>
                  canEdit && open && s.waiting.length === 0 && i.returned_quantity < i.quantity ? (
                    <button
                      type="button"
                      className="font-semibold underline underline-offset-4"
                      onClick={() => {
                        start({ kind: 'return', item: i })
                      }}
                    >
                      Record return<span className="sr-only"> of {i.product_name}</span>
                    </button>
                  ) : (
                    '—'
                  ),
              },
            ]}
          />
          <p className="text-right text-base">
            Total <strong>{formatNaira(s.total_kobo)}</strong>
          </p>
          {s.returns.length > 0 && (
            <Panel title="Returns">
              <ul className="space-y-2">
                {s.returns.map((r) => (
                  <li key={r.id}>
                    <strong>
                      {r.quantity} × {r.product_name}
                    </strong>{' '}
                    {r.restocked ? 'back in stock' : 'written off'}
                    {r.refund_kobo > 0 && `, refund owed ${formatNaira(r.refund_kobo)}`} · “
                    {r.reason}”
                    <span className="block text-xs text-ink-muted">
                      {formatLagosDateTime(r.created_at)} · {r.actor_email ?? 'staff'}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {(s.refunds.length > 0 || refundDue > 0) && (
            <Panel title="Refunds">
              <p>
                Owed {formatNaira(s.refund_owed_kobo)} · paid {formatNaira(s.refunded_kobo)}
                {refundDue > 0 && (
                  <>
                    {' '}
                    · <strong>{formatNaira(refundDue)} still to refund</strong>
                  </>
                )}
              </p>
              {s.refunds.length > 0 && (
                <ul className="space-y-2">
                  {s.refunds.map((r) => (
                    <li key={r.id}>
                      <strong>{formatNaira(r.amount_kobo)}</strong>{' '}
                      {r.payment_method
                        ? (PAYMENT_METHOD_LABELS[r.payment_method] ?? r.payment_method)
                        : '(method not recorded)'}
                      {r.reference && ` · ref ${r.reference}`}
                      {r.note && ` · “${r.note}”`}
                      <span className="block text-xs text-ink-muted">
                        {formatLagosDateTime(r.refunded_at)} · {r.recorded_by_email ?? 'staff'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {canEdit && refundDue > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    start({ kind: 'refund' })
                  }}
                >
                  Record refund paid
                </Button>
              )}
            </Panel>
          )}
          <Panel title="History">
            <ol className="space-y-3 border-l-2 border-ink/10 pl-4">
              {s.history.map((h, i) => (
                <li key={i}>
                  <span className="font-semibold text-ink">
                    {ACTION_LABELS[h.action] ?? h.action}
                  </span>
                  <span className="block text-xs text-ink-muted">
                    {formatLagosDateTime(h.created_at)} · {h.actor_email ?? 'System'}
                  </span>
                  {(h.action === 'offline_sale_corrected' ||
                    h.action === 'offline_location_changed') &&
                    h.before &&
                    h.after && (
                      <ul className="mt-1 text-xs">
                        {Object.keys(FIELD_LABELS)
                          .filter(
                            (k) =>
                              h.after !== null &&
                              k in h.after &&
                              JSON.stringify(h.before?.[k]) !== JSON.stringify(h.after[k]),
                          )
                          .map((k) => (
                            <li key={k}>
                              {FIELD_LABELS[k]}: {fieldValue(k, h.before?.[k])} →{' '}
                              {fieldValue(k, h.after?.[k])}
                            </li>
                          ))}
                      </ul>
                    )}
                  {h.reason && <span className="block">“{h.reason}”</span>}
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <div className="min-w-0 space-y-5">
          <Panel title="Status">
            <p className="text-base font-semibold">{state.label}</p>
            {state.flags.length > 0 && <p className="text-ink-muted">{state.flags.join(' · ')}</p>}
            {open && (
              <p className="text-ink-muted">
                Fulfilment: {FULFILMENT_LABELS[s.fulfilment_status] ?? s.fulfilment_status}
              </p>
            )}
            {open && canEdit && nextStages.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  start({ kind: 'fulfilment' })
                }}
              >
                Update order status
              </Button>
            )}
            {open && s.fulfilment_status !== 'completed' && s.payment_status !== 'paid' && (
              <p className="text-xs">It can be completed once it is fully paid.</p>
            )}
          </Panel>
          <Panel title="Payment">
            <p>
              Paid {formatNaira(s.amount_paid_kobo)} of {formatNaira(s.total_kobo)}
              {owed > 0 && (
                <>
                  {' '}
                  · <strong>{formatNaira(owed)} outstanding</strong>
                </>
              )}
            </p>
            {s.payments.length === 0 ? (
              <p className="text-ink-muted">No payment received yet.</p>
            ) : (
              <ul className="space-y-2">
                {s.payments.map((p) => (
                  <li key={p.id} className={p.voided_at ? 'text-ink-muted line-through' : ''}>
                    <strong>{formatNaira(p.amount_kobo)}</strong>{' '}
                    {PAYMENT_METHOD_LABELS[p.payment_method] ?? p.payment_method}
                    {p.reference && ` · ref ${p.reference}`}
                    <span className="block text-xs text-ink-muted no-underline">
                      {formatLagosDateTime(p.received_at)} · {p.recorded_by_email ?? 'staff'}
                      {p.note && ` · “${p.note}”`}
                    </span>
                    {p.voided_at && (
                      <span className="block text-xs">Cancelled: “{p.void_reason}”</span>
                    )}
                    {canEdit && open && !p.voided_at && s.fulfilment_status !== 'completed' && (
                      <button
                        type="button"
                        className="text-xs font-semibold underline underline-offset-4"
                        onClick={() => {
                          start({ kind: 'void_payment', payment: p })
                        }}
                      >
                        Cancel this payment
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canEdit && open && owed > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  start({ kind: 'payment' })
                }}
              >
                Record payment received
              </Button>
            )}
          </Panel>
          <Panel title="Sale">
            <dl className="space-y-1">
              {(
                [
                  ['sold_at', s.sold_at],
                  ['channel', s.channel],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="inline text-ink-muted">{FIELD_LABELS[k]}: </dt>
                  <dd className="inline">{fieldValue(k, v)}</dd>
                </div>
              ))}
              <div>
                <dt className="inline text-ink-muted">Stock from: </dt>
                <dd className="inline">{s.location_name}</dd>
              </div>
            </dl>
          </Panel>
          <Panel title="Customer">
            <p>
              {s.customer_name ?? 'No name recorded'}
              {s.customer_phone && (
                <>
                  <br />
                  {s.customer_phone}
                </>
              )}
              {s.customer_email && (
                <>
                  <br />
                  {s.customer_email}
                </>
              )}
            </p>
            {s.note && <p>“{s.note}”</p>}
          </Panel>
          <OfflineGiftPanel
            saleId={s.id}
            canEdit={canEdit && open}
            wholesale={s.pricing_context === 'wholesale'}
            onSaved={(text) => {
              setMessage({ ok: true, text })
              sale.reload()
            }}
          />
          <Panel title="Stock movements">
            {s.movements.length === 0 ? (
              <p className="text-ink-muted">
                None: nothing has been taken from stock for this sale.
              </p>
            ) : (
              <ul className="space-y-1">
                {s.movements.map((m) => (
                  <li key={m.id}>
                    <strong className="tabular-nums">
                      {m.quantity_delta > 0 ? `+${String(m.quantity_delta)}` : m.quantity_delta}
                    </strong>{' '}
                    {m.product_name}
                    <span className="text-ink-muted">
                      {' '}
                      · {m.location_name} · {MOVEMENT_LABELS[m.reason] ?? m.reason}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={dialog !== null}
        destructive={dialog?.kind === 'void' || dialog?.kind === 'void_payment'}
        title={dialog ? titles[dialog.kind][0] : ''}
        confirmLabel={dialog ? titles[dialog.kind][1] : ''}
        onCancel={() => {
          setDialog(null)
        }}
        onConfirm={confirm}
      >
        {dialog?.kind === 'void' && (
          <p>
            Use this for a sale recorded by mistake. It stays on record, marked voided, and all its
            stock goes back. To take back only some goods, record a return instead.
          </p>
        )}
        {dialog?.kind === 'void_payment' && (
          <p>
            {formatNaira(dialog.payment.amount_kobo)} by{' '}
            {PAYMENT_METHOD_LABELS[dialog.payment.payment_method] ?? dialog.payment.payment_method}{' '}
            will no longer count towards this order. It stays on record, marked cancelled.
          </p>
        )}
        {dialog?.kind === 'location' && (
          <>
            {editField(
              'to',
              'Stock actually came from',
              <Select
                value={edit.to ?? ''}
                onChange={(e) => {
                  setField('to', e.target.value)
                }}
              >
                {(places.data ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>,
            )}
            <p className="text-xs">
              What this sale took is put back at {s.location_name} and taken from the new place
              instead. Refused if the new place does not have it.
            </p>
          </>
        )}
        {dialog?.kind === 'return' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {editField(
              'qty',
              `How many (up to ${String(dialog.item.quantity - dialog.item.returned_quantity)})`,
              <TextInput
                inputMode="numeric"
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value)
                  setDialogError(null)
                  const q = Number(e.target.value)
                  if (Number.isInteger(q) && q >= 1) void suggestRefund(dialog.item, q)
                }}
              />,
            )}
            {editField(
              'refund',
              'Refund owed (₦)',
              <TextInput
                inputMode="decimal"
                value={refund}
                onChange={(e) => {
                  setRefund(e.target.value)
                  setDialogError(null)
                }}
              />,
            )}
            <p className="text-xs sm:col-span-2">
              Suggested from what the customer actually paid for these items
              {refundMax !== null && `; at most ${formatNaira(refundMax)} can still be refunded`}.
              Change it if you agreed a different amount.
            </p>
            <div className="sm:col-span-2">
              <Toggle
                label="Put back into stock (untick if damaged or not resellable)"
                checked={restock}
                onChange={setRestock}
              />
            </div>
            <div className="sm:col-span-2">
              <Toggle
                label="The refund has been paid to the customer now"
                checked={refundPaid}
                onChange={setRefundPaid}
              />
            </div>
            {refundPaid &&
              editField('method', 'Refunded by', editSelect('method', PAYMENT_METHOD_LABELS))}
          </div>
        )}
        {dialog?.kind === 'fulfilment' && (
          <>
            {editField(
              'to',
              'Move to',
              <Select
                value={edit.to ?? ''}
                onChange={(e) => {
                  setField('to', e.target.value)
                }}
              >
                {nextStages.map((st) => (
                  <option key={st} value={st}>
                    {FULFILMENT_LABELS[st]}
                  </option>
                ))}
              </Select>,
            )}
            <p className="text-xs">
              Any stage can be chosen. Moving back needs a reason. Payment is recorded separately;
              an order can be completed only once it is fully paid. With a customer email, the
              customer is emailed the first time the order is being prepared, dispatched or
              delivered.
            </p>
          </>
        )}
        {dialog?.kind === 'payment' &&
          moneyFields(`Amount received (₦, ${formatNaira(owed)} outstanding)`)}
        {dialog?.kind === 'refund' &&
          moneyFields(`Amount refunded (₦, ${formatNaira(refundDue)} still owed)`)}
        {dialog?.kind === 'correct' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {editField(
              'sold_date',
              'Date of sale',
              <TextInput
                type="date"
                value={edit.sold_date ?? ''}
                onChange={(e) => {
                  setField('sold_date', e.target.value)
                }}
              />,
            )}
            {editField(
              'sold_time',
              'Time (Lagos)',
              <TextInput
                type="time"
                value={edit.sold_time ?? ''}
                onChange={(e) => {
                  setField('sold_time', e.target.value)
                }}
              />,
            )}
            {editField('channel', 'Sold through', editSelect('channel', CHANNEL_LABELS))}
            {editField('customer_name', 'Customer name')}
            {editField('customer_phone', 'Customer phone')}
            {editField('customer_email', 'Customer email')}
            {editField('note', 'Note')}
            <p className="text-xs sm:col-span-2">
              Payments are recorded or cancelled in the Payment panel. Products, quantities and
              prices can’t be edited: void the sale and record it again.
            </p>
          </div>
        )}
        <label className="block">
          <span className="mb-1 block font-semibold text-ink">
            {dialog &&
            OPTIONAL_NOTE.includes(dialog.kind) &&
            !(dialog.kind === 'fulfilment' && edit.to && isBack(edit.to))
              ? 'Note (optional)'
              : 'Reason (required)'}
          </span>
          <TextInput
            value={reason}
            aria-invalid={dialogError ? true : undefined}
            onChange={(e) => {
              setReason(e.target.value)
              setDialogError(null)
            }}
          />
        </label>
        {dialogError && <p className="font-semibold text-brand-deep">{dialogError}</p>}
      </ConfirmDialog>
    </div>
  )
}

/** Gift details and wholesale marking for an offline order (staff-recorded). */
function OfflineGiftPanel({
  saleId,
  canEdit,
  wholesale,
  onSaved,
}: {
  saleId: string
  canEdit: boolean
  wholesale: boolean
  onSaved: (text: string) => void
}) {
  const gift = useAsync(async () => {
    const { data, error } = await requireSupabase()
      .from('offline_sale_gift_details')
      .select('recipient_name, recipient_phone_e164, message')
      .eq('sale_id', saleId)
      .maybeSingle<{
        recipient_name: string
        recipient_phone_e164: string | null
        message: string | null
      }>()
    if (error) throw error
    return data
  }, [saleId])
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ name: '', phone: '', message: '' })
  const [error, setError] = useState<string | null>(null)

  async function save(remove = false) {
    try {
      await callRpc('admin_set_offline_gift', {
        p_sale_id: saleId,
        p_recipient_name: remove ? null : form.name,
        p_recipient_phone: remove ? null : form.phone,
        p_message: remove ? null : form.message,
      })
      setEditing(false)
      setError(null)
      gift.reload()
      onSaved(remove ? 'No longer a gift.' : 'Gift details saved.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    }
  }
  async function setWholesale(on: boolean) {
    try {
      await callRpc('admin_set_offline_pricing_context', {
        p_sale_id: saleId,
        p_context: on ? 'wholesale' : 'retail',
      })
      onSaved(on ? 'Marked as a wholesale sale.' : 'Marked as a retail sale.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    }
  }

  const g = gift.data
  return (
    <Panel title="Gift and sale type">
      {g ? (
        <p>
          Gift for <strong>{g.recipient_name}</strong>
          {g.recipient_phone_e164 ? ` · ${g.recipient_phone_e164}` : ''}
          {g.message && <span className="mt-1 block whitespace-pre-wrap">Card: “{g.message}”</span>}
        </p>
      ) : (
        <p className="text-ink-muted">Not a gift.</p>
      )}
      {canEdit && !editing && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setForm({
              name: g?.recipient_name ?? '',
              phone: g?.recipient_phone_e164 ?? '',
              message: g?.message ?? '',
            })
            setEditing(true)
          }}
        >
          {g ? 'Edit gift details' : 'Mark as a gift'}
        </Button>
      )}
      {editing && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <AdminField label="Recipient name">
            <TextInput
              value={form.name}
              onChange={(e) => {
                setForm((f) => ({ ...f, name: e.target.value }))
              }}
            />
          </AdminField>
          <AdminField label="Recipient phone (optional)">
            <TextInput
              type="tel"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }))
              }}
            />
          </AdminField>
          <AdminField label="Card message (optional, up to 600 characters)">
            <TextArea
              rows={3}
              maxLength={600}
              value={form.message}
              onChange={(e) => {
                setForm((f) => ({ ...f, message: e.target.value }))
              }}
            />
          </AdminField>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" type="submit">
              Save gift details
            </Button>
            {g && (
              <Button size="sm" variant="secondary" type="button" onClick={() => void save(true)}>
                Not a gift
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              type="button"
              onClick={() => {
                setEditing(false)
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="accent-brand"
          checked={wholesale}
          disabled={!canEdit}
          onChange={(e) => void setWholesale(e.target.checked)}
        />
        Wholesale sale (for financial reports)
      </label>
      {error && (
        <p role="alert" className="font-semibold text-brand-deep">
          {error}
        </p>
      )}
    </Panel>
  )
}
