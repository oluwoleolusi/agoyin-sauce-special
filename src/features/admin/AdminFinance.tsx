import { useState } from 'react'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { useAuth, type Permission } from '../auth/auth-context'
import { lagosToday, periodLabel, periodRange, toCsv, type PeriodKind } from '../finance/periods'
import {
  AdminField,
  AdminSection,
  AdminTitle,
  DataTable,
  Select,
  TextArea,
  TextInput,
} from './admin-ui'

interface Report {
  filtered: boolean
  product_sales_kobo: number
  delivery_income_kobo: number
  gift_income_kobo: number
  gross_sales_kobo: number
  refunds_kobo: number
  net_sales_kobo: number
  cogs_kobo: number
  gross_profit_kobo: number
  operating_expenses_kobo: number | null
  net_operating_profit_kobo: number | null
  paystack_fees_kobo: number
  orders: number
  average_order_value_kobo: number | null
  cash_received_kobo: number
  outstanding_kobo: number
  cost_coverage_percent: number | null
  estimated_cost_percent: number | null
  expenses_by_category: { code: string; name: string; amount_kobo: number }[]
  periods: {
    period: string
    gross_sales_kobo: number
    net_sales_kobo: number
    cogs_kobo: number
    operating_expenses_kobo: number | null
    net_operating_profit_kobo: number | null
  }[]
}

const PERIODS: [PeriodKind, string][] = [
  ['today', 'Today'],
  ['week', 'This week'],
  ['month', 'This month'],
  ['quarter', 'This quarter'],
  ['year', 'This year'],
  ['custom', 'Custom dates'],
]

const PAYMENT_METHODS: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  pos: 'POS',
  card: 'Card',
  other: 'Other',
}

const money = (k: number | null) => (k === null ? '—' : formatNaira(k))

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-surface p-4 ring-1 ring-ink/10">
      <p className="text-sm font-semibold text-ink-muted">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold text-ink tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </div>
  )
}

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

const TABS: { id: 'overview' | 'costs' | 'expenses'; label: string; permission: Permission }[] = [
  { id: 'overview', label: 'Overview', permission: 'finance_reports.view' },
  { id: 'costs', label: 'Product costs', permission: 'product_costs.view' },
  { id: 'expenses', label: 'Expenses', permission: 'expenses.view' },
]

/**
 * Financial reports, product costs and expenses. Forms and actions appear only
 * for people allowed to use them; the database checks every one again.
 */
export function AdminFinance() {
  const auth = useAuth()
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('overview')
  const viewOnly = !(
    ['product_costs.create', 'product_costs.edit', 'expenses.create', 'expenses.edit'] as const
  ).some(auth.hasPermission)
  return (
    <div className="space-y-5">
      <AdminTitle
        description={`Sales, costs, expenses and profit, in Lagos time.${viewOnly ? ' You have view-only access.' : ''}`}
      >
        Finance
      </AdminTitle>
      <div role="tablist" className="flex flex-wrap gap-2">
        {TABS.filter((t) => auth.hasPermission(t.permission)).map(({ id, label }) => (
          <Button
            key={id}
            role="tab"
            aria-selected={tab === id}
            size="sm"
            variant={tab === id ? 'primary' : 'secondary'}
            onClick={() => {
              setTab(id)
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'costs' && <Costs />}
      {tab === 'expenses' && <Expenses />}
    </div>
  )
}

function Overview() {
  const { hasPermission } = useAuth()
  const [period, setPeriod] = useState<PeriodKind>('month')
  const [custom, setCustom] = useState(() => ({ from: lagosToday(), to: lagosToday() }))
  const [kind, setKind] = useState('')
  const [context, setContext] = useState('')
  const [group, setGroup] = useState<'month' | 'quarter' | 'year'>('month')
  const range = period === 'custom' ? custom : periodRange(period)
  const report = useAsync(
    () =>
      callRpc<Report>('admin_finance_report', {
        p_from: range.from,
        p_to: range.to,
        p_kind: kind || null,
        p_context: context || null,
        p_group: group,
      }),
    [range.from, range.to, kind, context, group],
  )
  const r = report.data
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <AdminField label="Period">
          <Select
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value as PeriodKind)
            }}
          >
            {PERIODS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </AdminField>
        {period === 'custom' && (
          <>
            <AdminField label="From">
              <TextInput
                type="date"
                value={custom.from}
                onChange={(e) => {
                  setCustom((c) => ({ ...c, from: e.target.value }))
                }}
              />
            </AdminField>
            <AdminField label="To">
              <TextInput
                type="date"
                value={custom.to}
                onChange={(e) => {
                  setCustom((c) => ({ ...c, to: e.target.value }))
                }}
              />
            </AdminField>
          </>
        )}
        <AdminField label="Orders">
          <Select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value)
            }}
          >
            <option value="">Online and offline</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </Select>
        </AdminField>
        <AdminField label="Prices">
          <Select
            value={context}
            onChange={(e) => {
              setContext(e.target.value)
            }}
          >
            <option value="">Retail and wholesale</option>
            <option value="retail">Retail</option>
            <option value="wholesale">Wholesale</option>
          </Select>
        </AdminField>
        <AdminField label="Break down by">
          <Select
            value={group}
            onChange={(e) => {
              setGroup(e.target.value as 'month' | 'quarter' | 'year')
            }}
          >
            <option value="month">Month</option>
            <option value="quarter">Quarter</option>
            <option value="year">Year</option>
          </Select>
        </AdminField>
      </div>
      <p className="text-xs text-ink-muted">
        {range.from} to {range.to}. Online sales count when payment is verified (Paystack, or Pay on
        Delivery cash recorded as collected); offline sales on their sale date, paid or not.
      </p>
      {report.status === 'loading' && <Spinner />}
      {report.status === 'error' && <Notice tone="error">{report.error}</Notice>}
      {r && (
        <>
          {r.cost_coverage_percent !== null && r.cost_coverage_percent < 100 && (
            <Notice tone="warning" title="Cost of goods is incomplete">
              Only {r.cost_coverage_percent}% of product sales have a known cost, so cost of goods
              and profit are understated by the rest.
              {hasPermission('product_costs.create') && ' Add costs under Product costs.'}
            </Notice>
          )}
          {(r.estimated_cost_percent ?? 0) > 0 && (
            <Notice tone="info">
              {r.estimated_cost_percent}% of product sales use estimated costs.
            </Notice>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Figure
              label="Gross sales"
              value={money(r.gross_sales_kobo)}
              hint={`Products ${money(r.product_sales_kobo)} · delivery ${money(r.delivery_income_kobo)} · gift service ${money(r.gift_income_kobo)}`}
            />
            <Figure
              label="Net sales"
              value={money(r.net_sales_kobo)}
              hint={`After refunds of ${money(r.refunds_kobo)}`}
            />
            <Figure
              label="Cost of goods"
              value={money(r.cogs_kobo)}
              hint={
                r.cost_coverage_percent === null
                  ? undefined
                  : `Cost coverage ${String(r.cost_coverage_percent)}%`
              }
            />
            <Figure label="Gross profit" value={money(r.gross_profit_kobo)} />
            <Figure
              label="Operating expenses"
              value={money(r.operating_expenses_kobo)}
              hint={
                r.filtered
                  ? 'Not split by channel: clear the filters to see it'
                  : `Includes Paystack fees of ${money(r.paystack_fees_kobo)}`
              }
            />
            <Figure label="Net operating profit" value={money(r.net_operating_profit_kobo)} />
            <Figure
              label="Orders"
              value={String(r.orders)}
              hint={`Average order ${money(r.average_order_value_kobo)}`}
            />
            <Figure
              label="Cash received"
              value={money(r.cash_received_kobo)}
              hint={`Outstanding on these sales: ${money(r.outstanding_kobo)}`}
            />
          </div>
          <AdminSection title="By period">
            <DataTable
              label="Results by period"
              rows={r.periods}
              rowKey={(p) => p.period}
              empty="Nothing in this period."
              columns={[
                { header: 'Period', primary: true, cell: (p) => periodLabel(p.period, group) },
                { header: 'Gross sales', align: 'right', cell: (p) => money(p.gross_sales_kobo) },
                { header: 'Net sales', align: 'right', cell: (p) => money(p.net_sales_kobo) },
                { header: 'Cost of goods', align: 'right', cell: (p) => money(p.cogs_kobo) },
                {
                  header: 'Expenses',
                  align: 'right',
                  cell: (p) => money(p.operating_expenses_kobo),
                },
                {
                  header: 'Net profit',
                  align: 'right',
                  cell: (p) => money(p.net_operating_profit_kobo),
                },
              ]}
            />
          </AdminSection>
          {!r.filtered && (
            <AdminSection title="Expenses by category">
              <DataTable
                label="Expenses by category"
                rows={r.expenses_by_category}
                rowKey={(c) => c.code}
                empty="No expenses in this period."
                columns={[
                  { header: 'Category', primary: true, cell: (c) => c.name },
                  { header: 'Amount', align: 'right', cell: (c) => money(c.amount_kobo) },
                ]}
              />
            </AdminSection>
          )}
          <p className="text-xs text-ink-muted">
            Refunded online orders keep their cost of goods. Returned offline goods put back into
            stock take their cost back out. Record delivery subsidies as a Logistics expense, and do
            not record Paystack fees by hand: they are added automatically.
          </p>
        </>
      )}
    </>
  )
}

interface CostRow {
  id: string
  product_id: string
  option_value: string
  unit_cost_kobo: number
  effective_from: string
  is_estimate: boolean
  note: string | null
}

interface CostForm {
  product: string
  option: string
  amount: string
  from: string
  estimate: boolean
  note: string
}
interface CostProduct {
  id: string
  name: string
  unit_label: string
  kind: string
}

const emptyCost = (): CostForm => ({
  product: '',
  option: '',
  amount: '',
  from: lagosToday(),
  estimate: false,
  note: '',
})

/** The fields of one cost record, for recording and for editing. */
function CostFields({
  form,
  onChange,
  products,
  values,
}: {
  form: CostForm
  onChange: (change: Partial<CostForm>) => void
  products: CostProduct[]
  values: [string, string][]
}) {
  return (
    <>
      <AdminField label="Product">
        <Select
          value={form.product}
          onChange={(e) => {
            onChange({ product: e.target.value })
          }}
        >
          <option value="">Choose…</option>
          {products
            .filter((p) => p.kind !== 'bundle' || p.id === form.product)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </Select>
      </AdminField>
      <AdminField label="Variant">
        <Select
          value={form.option}
          onChange={(e) => {
            onChange({ option: e.target.value })
          }}
        >
          <option value="">All variants</option>
          {values.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </Select>
      </AdminField>
      <AdminField label="Cost (₦)">
        <TextInput
          inputMode="decimal"
          value={form.amount}
          onChange={(e) => {
            onChange({ amount: e.target.value })
          }}
          className="sm:w-32"
        />
      </AdminField>
      <AdminField label="From">
        <TextInput
          type="date"
          value={form.from}
          onChange={(e) => {
            onChange({ from: e.target.value })
          }}
        />
      </AdminField>
      <label className="flex items-center gap-2 text-sm sm:pb-2">
        <input
          type="checkbox"
          className="accent-brand"
          checked={form.estimate}
          onChange={(e) => {
            onChange({ estimate: e.target.checked })
          }}
        />
        Estimate
      </label>
      <AdminField label="Note (optional)">
        <TextInput
          value={form.note}
          onChange={(e) => {
            onChange({ note: e.target.value })
          }}
        />
      </AdminField>
    </>
  )
}

function Costs() {
  const { hasPermission } = useAuth()
  const data = useAsync(async () => {
    const client = requireSupabase()
    const [products, options, costs] = await Promise.all([
      rowsOf<CostProduct>(
        client.from('products').select('id, name, unit_label, kind').order('sort_order'),
      ),
      rowsOf<{ code: string; label: string }>(
        client.from('product_option_values').select('code, label'),
      ),
      rowsOf<CostRow>(
        client.from('product_costs').select('*').order('effective_from', { ascending: false }),
      ),
    ])
    const values = [...new Map(options.map((o) => [o.code, o.label])).entries()]
    return { products, values, costs }
  }, [])
  const [form, setForm] = useState(emptyCost)
  const [editing, setEditing] = useState<{ row: CostRow; form: CostForm; reason: string } | null>(
    null,
  )
  const [editError, setEditError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  /** Checks the fields, then records a new cost or, given an id, edits that record. */
  async function send(f: CostForm, edit?: { p_id: string; p_reason: string | null }) {
    const kobo = parseNairaToKobo(f.amount)
    if (!f.product || kobo === null || !f.from) {
      throw new Error('Choose a product, enter the cost in naira and choose the date.')
    }
    await callRpc('admin_save_product_cost', {
      p_product_id: f.product,
      p_option_value: f.option,
      p_unit_cost_kobo: kobo,
      p_effective_from: f.from,
      p_is_estimate: f.estimate,
      p_note: f.note || null,
      ...edit,
    })
  }

  async function saveEdit() {
    if (!editing) return
    try {
      await send(editing.form, { p_id: editing.row.id, p_reason: editing.reason || null })
      setEditing(null)
      setMessage({ ok: true, text: 'Cost updated. Sales already recorded keep their cost.' })
      data.reload()
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not save')
    }
  }

  async function save() {
    try {
      await send(form)
      setMessage({ ok: true, text: 'Cost saved. New sales use it from that date.' })
      setForm((f) => ({ ...f, amount: '', note: '' }))
      data.reload()
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save' })
    }
  }

  async function backfill() {
    try {
      const n = await callRpc<number>('admin_backfill_sale_costs')
      setMessage({
        ok: true,
        text: `${String(n)} older sale lines now have estimated costs.`,
      })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not backfill' })
    }
  }

  if (data.status === 'loading') return <Spinner />
  if (data.status === 'error') return <Notice tone="error">{data.error}</Notice>
  const { products, values, costs } = data.data
  const name = (id: string) => products.find((p) => p.id === id)?.name ?? id
  const unit = (id: string) =>
    products.find((p) => p.id === id)?.unit_label === 'litre' ? 'per litre' : 'per unit'
  const label = (c: CostRow) =>
    `${name(c.product_id)}${c.option_value ? ` · ${values.find(([v]) => v === c.option_value)?.[1] ?? c.option_value}` : ''}`
  return (
    <>
      {message && (
        <div role={message.ok ? 'status' : 'alert'}>
          <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>
        </div>
      )}
      {hasPermission('product_costs.create') && (
        <AdminSection
          title="Record a cost"
          description="What one unit costs you (Kitchen Power per litre). Bundles are costed from their components, so cost the components. A bean type can have its own cost."
        >
          <form
            className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <CostFields
              form={form}
              onChange={(change) => {
                setForm((f) => ({ ...f, ...change }))
              }}
              products={products}
              values={values}
            />
            <Button type="submit" size="sm" className="self-start sm:self-auto">
              Save cost
            </Button>
          </form>
        </AdminSection>
      )}
      <AdminSection
        title="Costs on record"
        action={
          hasPermission('product_costs.backfill') && (
            <Button size="sm" variant="secondary" onClick={() => void backfill()}>
              Fill older sales with estimates
            </Button>
          )
        }
        description={`Each sale keeps the cost in force when it was made.${hasPermission('product_costs.backfill') ? ' Filling older sales uses the costs on their sale date and marks them as estimates; sales with no cost stay uncosted.' : ''}`}
      >
        <DataTable
          label="Product costs"
          rows={costs}
          rowKey={(c) => c.id}
          empty="No costs recorded yet."
          columns={[
            {
              header: 'Product',
              primary: true,
              cell: label,
            },
            {
              header: 'Cost',
              align: 'right',
              cell: (c) => `${formatNaira(c.unit_cost_kobo)} ${unit(c.product_id)}`,
            },
            { header: 'From', cell: (c) => c.effective_from },
            { header: 'Type', cell: (c) => (c.is_estimate ? 'Estimate' : 'Actual') },
            { header: 'Note', cell: (c) => c.note ?? '' },
            ...(hasPermission('product_costs.edit')
              ? [
                  {
                    header: '',
                    cell: (c: CostRow) => (
                      <button
                        type="button"
                        className="text-sm font-semibold underline"
                        onClick={() => {
                          setEditError(null)
                          setMessage(null)
                          setEditing({
                            row: c,
                            reason: '',
                            form: {
                              product: c.product_id,
                              option: c.option_value,
                              amount: String(c.unit_cost_kobo / 100),
                              from: c.effective_from,
                              estimate: c.is_estimate,
                              note: c.note ?? '',
                            },
                          })
                        }}
                      >
                        Edit
                        <span className="sr-only">
                          {' '}
                          {label(c)} from {c.effective_from}
                        </span>
                      </button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </AdminSection>
      <ConfirmDialog
        open={editing !== null}
        title={
          editing ? `Edit cost: ${label(editing.row)}, from ${editing.row.effective_from}` : ''
        }
        confirmLabel="Save changes"
        onCancel={() => {
          setEditing(null)
        }}
        onConfirm={saveEdit}
      >
        {editing && (
          <>
            <p>
              Sales already recorded keep the cost they were saved with. New sales use this cost
              from its date until a later cost takes over.
            </p>
            <CostFields
              form={editing.form}
              onChange={(change) => {
                setEditError(null)
                setEditing((e) => e && { ...e, form: { ...e.form, ...change } })
              }}
              products={products}
              values={values}
            />
            <AdminField label="Reason for the change (optional)">
              <TextInput
                value={editing.reason}
                onChange={(e) => {
                  const reason = e.target.value
                  setEditing((x) => x && { ...x, reason })
                }}
              />
            </AdminField>
          </>
        )}
        {editError && (
          <p role="alert" className="font-semibold text-brand-deep">
            {editError}
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}

interface Expense {
  id: string
  category_code: string
  description: string
  amount_kobo: number
  spent_on: string
  payment_method: string
  notes: string | null
  receipt_path: string | null
  archived_at: string | null
  archive_reason: string | null
}

const RECEIPT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const RECEIPT_MAX = 5 * 1024 * 1024
const emptyExpense = () => ({
  id: '',
  category_code: '',
  description: '',
  amount: '',
  spent_on: lagosToday(),
  payment_method: 'bank_transfer',
  notes: '',
  receipt_path: '',
})

function Expenses() {
  const { hasPermission } = useAuth()
  const canEdit = hasPermission('expenses.edit')
  const canArchive = hasPermission('expenses.archive')
  const canOpenReceipts = hasPermission('expenses.view_receipts')
  const [range, setRange] = useState(() => periodRange('month'))
  const [showArchived, setShowArchived] = useState(false)
  const data = useAsync(async () => {
    const client = requireSupabase()
    let q = client
      .from('expenses')
      .select('*')
      .gte('spent_on', range.from)
      .lte('spent_on', range.to)
      .order('spent_on', { ascending: false })
    if (!showArchived) q = q.is('archived_at', null)
    const [categories, expenses] = await Promise.all([
      rowsOf<{ code: string; name: string }>(
        client.from('expense_categories').select('code, name').order('sort_order'),
      ),
      rowsOf<Expense>(q),
    ])
    return { categories, expenses }
  }, [range.from, range.to, showArchived])
  const [form, setForm] = useState(emptyExpense)
  const [file, setFile] = useState<File | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [archiving, setArchiving] = useState<Expense | null>(null)
  const [archiveReason, setArchiveReason] = useState('')

  async function save() {
    const kobo = parseNairaToKobo(form.amount)
    if (!form.category_code || form.description.trim().length < 2 || kobo === null || kobo <= 0) {
      setMessage({
        ok: false,
        text: 'Choose a category, describe the expense and enter an amount.',
      })
      return
    }
    let receipt = form.receipt_path
    if (file) {
      if (!RECEIPT_TYPES.includes(file.type) || file.size > RECEIPT_MAX) {
        setMessage({ ok: false, text: 'Receipts must be a PDF, JPEG, PNG or WebP of up to 5 MB.' })
        return
      }
      receipt = `${crypto.randomUUID()}/${file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-120)}`
      const { error } = await requireSupabase()
        .storage.from('expense-receipts')
        .upload(receipt, file, { contentType: file.type })
      if (error) {
        setMessage({ ok: false, text: `The receipt could not be uploaded: ${error.message}` })
        return
      }
    }
    try {
      await callRpc('admin_save_expense', {
        p: {
          ...(form.id ? { id: form.id } : {}),
          category_code: form.category_code,
          description: form.description,
          amount_kobo: kobo,
          spent_on: form.spent_on,
          payment_method: form.payment_method,
          notes: form.notes,
          receipt_path: receipt,
        },
      })
      setMessage({ ok: true, text: form.id ? 'Expense updated.' : 'Expense recorded.' })
      setForm(emptyExpense())
      setFile(null)
      data.reload()
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save' })
    }
  }

  async function openReceipt(path: string) {
    const { data: signed, error } = await requireSupabase()
      .storage.from('expense-receipts')
      .createSignedUrl(path, 60)
    if (error) setMessage({ ok: false, text: error.message })
    else window.open(signed.signedUrl, '_blank', 'noopener')
  }

  async function archive() {
    if (!archiving) return
    try {
      await callRpc('admin_archive_expense', { p_id: archiving.id, p_reason: archiveReason })
      setArchiving(null)
      setMessage({ ok: true, text: 'Expense archived; it no longer counts in reports.' })
      data.reload()
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not archive' })
    }
  }

  if (data.status === 'loading') return <Spinner />
  if (data.status === 'error') return <Notice tone="error">{data.error}</Notice>
  const { categories, expenses } = data.data
  const category = (code: string) => categories.find((c) => c.code === code)?.name ?? code
  const set = (k: keyof ReturnType<typeof emptyExpense>, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
  }
  return (
    <>
      {message && (
        <div role={message.ok ? 'status' : 'alert'}>
          <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>
        </div>
      )}
      {(hasPermission('expenses.create') || form.id) && (
        <AdminSection
          title={form.id ? 'Edit expense' : 'Record an expense'}
          description="Packaging is an expense. Record delivery subsidies under Logistics and delivery. Paystack fees are added automatically: do not record them here."
        >
          <form
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <AdminField label="Category">
              <Select
                value={form.category_code}
                onChange={(e) => {
                  set('category_code', e.target.value)
                }}
              >
                <option value="">Choose…</option>
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </AdminField>
            <AdminField label="Description">
              <TextInput
                value={form.description}
                onChange={(e) => {
                  set('description', e.target.value)
                }}
              />
            </AdminField>
            <AdminField label="Amount (₦)">
              <TextInput
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => {
                  set('amount', e.target.value)
                }}
              />
            </AdminField>
            <AdminField label="Date">
              <TextInput
                type="date"
                value={form.spent_on}
                onChange={(e) => {
                  set('spent_on', e.target.value)
                }}
              />
            </AdminField>
            <AdminField label="Paid by">
              <Select
                value={form.payment_method}
                onChange={(e) => {
                  set('payment_method', e.target.value)
                }}
              >
                {Object.entries(PAYMENT_METHODS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </AdminField>
            <AdminField
              label={
                form.receipt_path
                  ? 'Replace receipt (optional)'
                  : 'Receipt (optional, PDF or image, up to 5 MB)'
              }
            >
              <input
                type="file"
                className="block w-full min-w-0 text-sm"
                accept={RECEIPT_TYPES.join(',')}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null)
                }}
              />
            </AdminField>
            <div className="sm:col-span-2 lg:col-span-3">
              <AdminField label="Notes (optional)">
                <TextArea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => {
                    set('notes', e.target.value)
                  }}
                />
              </AdminField>
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm">
                {form.id ? 'Save changes' : 'Record expense'}
              </Button>
              {form.id && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setForm(emptyExpense())
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </AdminSection>
      )}
      <AdminSection
        title="Expenses"
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              download(
                `expenses-${range.from}-to-${range.to}.csv`,
                toCsv([
                  [
                    'Date',
                    'Category',
                    'Description',
                    'Amount (NGN)',
                    'Paid by',
                    'Notes',
                    'Archived',
                    'Archive reason',
                  ],
                  ...expenses.map((x) => [
                    x.spent_on,
                    category(x.category_code),
                    x.description,
                    x.amount_kobo / 100,
                    PAYMENT_METHODS[x.payment_method] ?? x.payment_method,
                    x.notes,
                    x.archived_at ? 'yes' : 'no',
                    x.archive_reason,
                  ]),
                ]),
              )
            }}
          >
            Export CSV
          </Button>
        }
      >
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <AdminField label="From">
            <TextInput
              type="date"
              value={range.from}
              onChange={(e) => {
                setRange((r) => ({ ...r, from: e.target.value }))
              }}
            />
          </AdminField>
          <AdminField label="To">
            <TextInput
              type="date"
              value={range.to}
              onChange={(e) => {
                setRange((r) => ({ ...r, to: e.target.value }))
              }}
            />
          </AdminField>
          <label className="flex items-center gap-2 text-sm sm:pb-2">
            <input
              type="checkbox"
              className="accent-brand"
              checked={showArchived}
              onChange={(e) => {
                setShowArchived(e.target.checked)
              }}
            />
            Show archived
          </label>
        </div>
        <DataTable
          label="Expenses"
          rows={expenses}
          rowKey={(x) => x.id}
          empty="No expenses in these dates."
          columns={[
            {
              header: 'Expense',
              primary: true,
              cell: (x) => (
                <>
                  {x.description}
                  <span className="block text-xs text-ink-muted">
                    {x.spent_on} · {category(x.category_code)} ·{' '}
                    {PAYMENT_METHODS[x.payment_method] ?? x.payment_method}
                    {x.archived_at ? ` · archived: ${x.archive_reason ?? ''}` : ''}
                  </span>
                </>
              ),
            },
            { header: 'Amount', align: 'right', cell: (x) => formatNaira(x.amount_kobo) },
            {
              header: '',
              cell: (x) => (
                <span className="flex flex-wrap gap-3 text-sm font-semibold">
                  {canOpenReceipts && x.receipt_path && (
                    <button
                      type="button"
                      className="underline"
                      onClick={() => void openReceipt(x.receipt_path ?? '')}
                    >
                      Receipt
                    </button>
                  )}
                  {!x.archived_at && canEdit && (
                    <button
                      type="button"
                      className="underline"
                      onClick={() => {
                        setForm({
                          id: x.id,
                          category_code: x.category_code,
                          description: x.description,
                          amount: String(x.amount_kobo / 100),
                          spent_on: x.spent_on,
                          payment_method: x.payment_method,
                          notes: x.notes ?? '',
                          receipt_path: x.receipt_path ?? '',
                        })
                        window.scrollTo({ top: 0 })
                      }}
                    >
                      Edit
                    </button>
                  )}
                  {!x.archived_at && canArchive && (
                    <button
                      type="button"
                      className="text-brand-deep underline"
                      onClick={() => {
                        setArchiving(x)
                        setArchiveReason('')
                      }}
                    >
                      Archive
                    </button>
                  )}
                </span>
              ),
            },
          ]}
        />
      </AdminSection>
      <ConfirmDialog
        open={archiving !== null}
        title="Archive this expense?"
        confirmLabel="Archive"
        destructive
        onCancel={() => {
          setArchiving(null)
        }}
        onConfirm={() => void archive()}
      >
        <p>It stays on record but no longer counts in reports.</p>
        <AdminField label="Reason (required)">
          <TextInput
            value={archiveReason}
            onChange={(e) => {
              setArchiveReason(e.target.value)
            }}
          />
        </AdminField>
      </ConfirmDialog>
    </>
  )
}
