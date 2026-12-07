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
import { AdminField, AdminTitle, DataTable, Select, TextArea, TextInput, Toggle } from './admin-ui'
import {
  CHANNEL_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  buildSalePayload,
  lagosNow,
  lagosToIso,
  lineTotalKobo,
  type SaleFormInput,
  type SaleLineInput,
} from './offline-sale-form'

interface SaleSummary {
  id: string
  reference: string
  sold_at: string
  created_at: string
  channel: string
  payment_status: string
  total_kobo: number
  status: 'completed' | 'voided'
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

function StatusText({ s }: { s: Pick<SaleSummary, 'status' | 'payment_status'> }) {
  if (s.status === 'voided') return <span className="font-semibold text-brand-deep">Voided</span>
  return <>{PAYMENT_STATUS_LABELS[s.payment_status] ?? s.payment_status}</>
}

/** Sales made outside the website, newest first. */
export function AdminOfflineSales() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const sales = useAsync(
    () => callRpc<SaleSummary[]>('admin_offline_sales', { p_search: query || null, p_limit: 100 }),
    [query],
  )
  const auth = useAuth()
  return (
    <div className="space-y-6">
      <AdminTitle
        description="Sales made on WhatsApp, Instagram, in person and elsewhere. Recording one takes the stock out, exactly as an online order does."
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
      </form>
      {sales.status === 'loading' && <Spinner label="Loading sales" />}
      {sales.status === 'error' && <Notice tone="error">{sales.error}</Notice>}
      {sales.data && (
        <DataTable
          label="Offline sales"
          rows={sales.data}
          rowKey={(s) => s.id}
          empty={query ? 'No sales match that search.' : 'No offline sales recorded yet.'}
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
            { header: 'Status', cell: (s) => <StatusText s={s} /> },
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
}

const blankLine = (): SaleLineInput => ({ productId: '', quantity: '1', unitPrice: '' })
const toNaira = (kobo: number) => String(kobo / 100)

/** The form for recording a sale made outside the website. */
export function AdminOfflineSaleNew() {
  const navigate = useNavigate()
  const ref = useAsync(async () => {
    const c = requireSupabase()
    const [products, locations] = await Promise.all([
      rowsOf<SellableProduct>(
        c
          .from('products')
          .select('id, name, kind, unit_price_kobo, unit_label, track_inventory')
          .eq('is_active', true)
          .order('sort_order'),
      ),
      rowsOf<{ id: string; name: string; code: string }>(
        c.from('inventory_locations').select('id, name, code').eq('is_active', true).order('name'),
      ),
    ])
    return { products, locations }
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
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    note: '',
    lines: [blankLine()],
  })
  // One key per form: a retried submit returns the same sale, never a second one.
  const [key] = useState(() => crypto.randomUUID())
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)

  const set = (patch: Partial<SaleFormInput>) => {
    setF((prev) => ({ ...prev, ...patch }))
    setError(null)
  }
  const setLine = (i: number, patch: Partial<SaleLineInput>) => {
    set({ lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  }
  const products = ref.data?.products ?? []
  const lagosId = ref.data?.locations.find((l) => l.code === 'lagos')?.id ?? ''
  const locationId = f.locationId === '' ? lagosId : f.locationId
  const form = { ...f, locationId }
  const built = buildSalePayload(form, key)
  const product = (id: string) => products.find((p) => p.id === id)

  async function save() {
    if (!built.ok) return
    setSaving(true)
    try {
      const r = await callRpc<{ id: string }>('admin_record_offline_sale', { p: built.payload })
      void navigate(`/admin/offline-sales/${r.id}`)
    } catch (e: unknown) {
      setConfirming(false)
      setError(`The sale was not recorded: ${e instanceof Error ? e.message : 'unknown error'}`)
    } finally {
      setSaving(false)
    }
  }

  if (ref.status === 'loading') return <Spinner label="Loading products" />
  if (ref.status === 'error') return <Notice tone="error">{ref.error}</Notice>

  return (
    <div className="space-y-6">
      <AdminTitle description="Record a sale made outside the website. Stock is taken from the place you choose, in the same way as an online order; the sale is refused if there is not enough.">
        Record offline sale
      </AdminTitle>
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (built.ok) setConfirming(true)
          else setError(built.error)
        }}
      >
        <fieldset className="space-y-3 rounded-2xl bg-surface p-5 ring-1 ring-ink/10">
          <legend className="px-1 text-base font-bold text-ink">Products</legend>
          {f.lines.map((l, i) => {
            const p = product(l.productId)
            const total = lineTotalKobo(l)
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
                      })
                    }}
                  >
                    <option value="">Choose…</option>
                    {products.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                        {x.kind === 'custom_litre' ? ' (made to order)' : ''}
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
            Bundles take stock from the products inside them. Kitchen Power is made to order, so it
            takes no stock.
          </p>
        </fieldset>

        <fieldset className="grid gap-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="px-1 text-base font-bold text-ink">Sale</legend>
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
                set({ channel: e.target.value })
              }}
            >
              {options(CHANNEL_LABELS)}
            </Select>
          </AdminField>
          <AdminField label="Payment method">
            <Select
              value={f.paymentMethod}
              onChange={(e) => {
                set({ paymentMethod: e.target.value })
              }}
            >
              {options(PAYMENT_METHOD_LABELS)}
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
        </fieldset>

        <fieldset className="grid gap-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:grid-cols-3">
          <legend className="px-1 text-base font-bold text-ink">Customer (optional)</legend>
          <AdminField label="Name">
            <TextInput
              value={f.customerName}
              autoComplete="off"
              onChange={(e) => {
                set({ customerName: e.target.value })
              }}
            />
          </AdminField>
          <AdminField label="Phone">
            <TextInput
              type="tel"
              value={f.customerPhone}
              autoComplete="off"
              onChange={(e) => {
                set({ customerPhone: e.target.value })
              }}
            />
          </AdminField>
          <AdminField label="Email">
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
        </fieldset>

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
        onConfirm={() => {
          if (!saving) void save()
        }}
      >
        {built.ok && (
          <>
            <ul className="list-disc pl-5">
              {built.payload.items.map((i) => (
                <li key={i.product_id}>
                  {i.quantity} × {product(i.product_id)?.name} at {formatNaira(i.unit_price_kobo)}
                </li>
              ))}
            </ul>
            <p>
              Total <strong>{formatNaira(built.totalKobo)}</strong>, sold{' '}
              {formatLagosDateTime(built.payload.sold_at)}. Stock comes out of{' '}
              {ref.data.locations.find((l) => l.id === locationId)?.name}.
            </p>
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
}

interface SaleDetail extends Omit<SaleSummary, 'items'> {
  payment_method: string
  amount_paid_kobo: number
  customer_phone: string | null
  customer_email: string | null
  note: string | null
  recorded_by_email: string | null
  void_reason: string | null
  voided_at: string | null
  items: SaleItem[]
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
  movements: { id: number; product_name: string; quantity_delta: number; reason: string }[]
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
  offline_sale_corrected: 'Details corrected',
  offline_sale_return: 'Return recorded',
  offline_sale_voided: 'Voided',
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
}

function fieldValue(k: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (k === 'amount_paid_kobo') return formatNaira(Number(v))
  if (typeof v !== 'string') return JSON.stringify(v)
  if (k === 'sold_at') return formatLagosDateTime(v)
  if (k === 'channel') return CHANNEL_LABELS[v] ?? v
  if (k === 'payment_method') return PAYMENT_METHOD_LABELS[v] ?? v
  if (k === 'payment_status') return PAYMENT_STATUS_LABELS[v] ?? v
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

type Dialog = { kind: 'return'; item: SaleItem } | { kind: 'void' } | { kind: 'correct' } | null

/** One sale: what was sold, its stock movements, returns, corrections and voiding. */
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
  const [edit, setEdit] = useState<Record<string, string>>({})

  if (sale.status === 'loading') return <Spinner label="Loading sale" />
  if (sale.status === 'error') return <Notice tone="error">{sale.error}</Notice>
  const s = sale.data
  const open = s.status === 'completed'

  function start(d: Exclude<Dialog, null>) {
    setReason('')
    setQty('1')
    setRestock(true)
    setRefund('0')
    setDialogError(null)
    setMessage(null)
    if (d.kind === 'correct') {
      const sold = new Date(new Date(s.sold_at).getTime() + 3_600_000).toISOString()
      setEdit({
        channel: s.channel,
        payment_method: s.payment_method,
        payment_status: s.payment_status,
        amount_paid: s.payment_status === 'part_paid' ? String(s.amount_paid_kobo / 100) : '',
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

  function confirm() {
    if (reason.trim().length < 3) {
      setDialogError('Add a short reason (at least 3 characters).')
      return
    }
    if (dialog?.kind === 'void') {
      void run(
        'admin_void_offline_sale',
        { p_sale_id: s.id, p_reason: reason },
        'Sale voided; its stock is back.',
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
      void run(
        'admin_return_offline_sale_item',
        {
          p_sale_item_id: dialog.item.id,
          p_quantity: q,
          p_restock: restock,
          p_refund_kobo: refundKobo,
          p_reason: reason,
        },
        restock
          ? 'Return recorded; the stock is back.'
          : 'Return recorded (written off, not restocked).',
      )
    } else if (dialog?.kind === 'correct') {
      const changes: Record<string, unknown> = {}
      const was: Record<string, unknown> = {
        channel: s.channel,
        payment_method: s.payment_method,
        customer_name: s.customer_name ?? '',
        customer_phone: s.customer_phone ?? '',
        customer_email: s.customer_email ?? '',
        note: s.note ?? '',
      }
      for (const k of Object.keys(was)) if ((edit[k] ?? '') !== was[k]) changes[k] = edit[k]
      const paidKobo = parseNairaToKobo(edit.amount_paid ?? '')
      if (edit.payment_status !== s.payment_status) changes.payment_status = edit.payment_status
      if (edit.payment_status === 'part_paid') {
        if (paidKobo === null) {
          setDialogError('Enter the amount paid so far.')
          return
        }
        if (paidKobo !== s.amount_paid_kobo) changes.amount_paid_kobo = paidKobo
      }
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
      void run(
        'admin_correct_offline_sale',
        { p_sale_id: s.id, p_changes: changes, p_reason: reason },
        'Sale details corrected.',
      )
    }
  }

  const editField = (k: string, label: string, input?: ReactNode) => (
    <AdminField label={label}>
      {input ?? (
        <TextInput
          value={edit[k] ?? ''}
          onChange={(e) => {
            setEdit({ ...edit, [k]: e.target.value })
            setDialogError(null)
          }}
        />
      )}
    </AdminField>
  )
  const editSelect = (k: string, labels: Record<string, string>) => (
    <Select
      value={edit[k] ?? ''}
      onChange={(e) => {
        setEdit({ ...edit, [k]: e.target.value })
        setDialogError(null)
      }}
    >
      {options(labels)}
    </Select>
  )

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
              <Button
                variant="secondary"
                onClick={() => {
                  start({ kind: 'void' })
                }}
              >
                Void sale
              </Button>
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
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <DataTable
            label="Products sold"
            rows={s.items}
            rowKey={(i) => i.id}
            columns={[
              { header: 'Product', primary: true, cell: (i) => i.product_name },
              { header: 'Qty', align: 'right', cell: (i) => i.quantity },
              { header: 'Price each', align: 'right', cell: (i) => formatNaira(i.unit_price_kobo) },
              { header: 'Total', align: 'right', cell: (i) => formatNaira(i.line_total_kobo) },
              { header: 'Returned', align: 'right', cell: (i) => i.returned_quantity || '—' },
              {
                header: 'Return',
                align: 'right',
                cell: (i) =>
                  canEdit && open && i.returned_quantity < i.quantity ? (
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
                    {r.refund_kobo > 0 && `, refunded ${formatNaira(r.refund_kobo)}`} · “{r.reason}”
                    <span className="block text-xs text-ink-muted">
                      {formatLagosDateTime(r.created_at)} · {r.actor_email ?? 'staff'}
                    </span>
                  </li>
                ))}
              </ul>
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
                  {h.action === 'offline_sale_corrected' && h.before && h.after && (
                    <ul className="mt-1 text-xs">
                      {Object.keys(FIELD_LABELS)
                        .filter(
                          (k) => JSON.stringify(h.before?.[k]) !== JSON.stringify(h.after?.[k]),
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
          <Panel title="Sale">
            <dl className="space-y-1">
              {(
                [
                  ['sold_at', s.sold_at],
                  ['channel', s.channel],
                  ['payment_method', s.payment_method],
                  ['payment_status', s.payment_status],
                  ['amount_paid_kobo', s.amount_paid_kobo],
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
          <Panel title="Stock movements">
            {s.movements.length === 0 ? (
              <p className="text-ink-muted">None: nothing in this sale tracks stock.</p>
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
                      · {m.reason === 'offline_sale' ? 'sold' : 'returned to stock'}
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
        title={
          dialog?.kind === 'void'
            ? `Void ${s.reference}?`
            : dialog?.kind === 'return'
              ? `Return of ${dialog.item.product_name}`
              : 'Correct sale details'
        }
        confirmLabel={
          dialog?.kind === 'void'
            ? 'Void sale'
            : dialog?.kind === 'return'
              ? 'Record return'
              : 'Save correction'
        }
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
                }}
              />,
            )}
            {editField(
              'refund',
              'Refund given (₦)',
              <TextInput
                inputMode="decimal"
                value={refund}
                onChange={(e) => {
                  setRefund(e.target.value)
                  setDialogError(null)
                }}
              />,
            )}
            <div className="sm:col-span-2">
              <Toggle
                label="Put back into stock (untick if damaged or not resellable)"
                checked={restock}
                onChange={setRestock}
              />
            </div>
          </div>
        )}
        {dialog?.kind === 'correct' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {editField(
              'sold_date',
              'Date of sale',
              <TextInput
                type="date"
                value={edit.sold_date ?? ''}
                onChange={(e) => {
                  setEdit({ ...edit, sold_date: e.target.value })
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
                  setEdit({ ...edit, sold_time: e.target.value })
                }}
              />,
            )}
            {editField('channel', 'Sold through', editSelect('channel', CHANNEL_LABELS))}
            {editField(
              'payment_method',
              'Payment method',
              editSelect('payment_method', PAYMENT_METHOD_LABELS),
            )}
            {editField(
              'payment_status',
              'Payment',
              editSelect('payment_status', PAYMENT_STATUS_LABELS),
            )}
            {edit.payment_status === 'part_paid' &&
              editField('amount_paid', 'Amount paid so far (₦)')}
            {editField('customer_name', 'Customer name')}
            {editField('customer_phone', 'Customer phone')}
            {editField('customer_email', 'Customer email')}
            {editField('note', 'Note')}
            <p className="text-xs sm:col-span-2">
              Products, quantities and prices can’t be edited: void the sale and record it again.
            </p>
          </div>
        )}
        <label className="block">
          <span className="mb-1 block font-semibold text-ink">Reason (required)</span>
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
