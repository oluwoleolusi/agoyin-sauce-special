import { useEffect, useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { buttonClasses } from '../../components/buttonClasses'
import { formatLagosDateTime } from '../../lib/dates'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { Link, useSearchParams } from 'react-router'
import { AdminField, AdminTitle, DataTable, Select, TextInput } from './admin-ui'
import { STOCK_STATE_LABELS, loadStockStatus, needsRestock, type StockStatus } from './stock-status'

interface Shortfall {
  product_name: string
  location_name: string
  holds_unassigned: boolean
  quantity: number
  kind: 'order' | 'offline'
  id: string
  reference: string
  customer_name: string | null
  paid: boolean
  since: string
}

/** Orders and offline sales whose stock is not yet on the shelf, or that still need a place. */
function Shortages({ rows }: { rows: Shortfall[] }) {
  if (rows.length === 0) return null
  return (
    <section className="space-y-2">
      <h2 className="text-base font-bold text-ink">Waiting for stock or a place</h2>
      <p className="text-sm text-ink-muted">
        Orders still holding stock that is not on the shelf at their place, and Lagos orders that
        have no place chosen yet. Paid orders are listed first within each product. Nothing is
        cancelled automatically: restock, move stock, or choose the place on the order.
      </p>
      <DataTable
        label="Waiting for stock or a place"
        rows={[...rows].sort((a, b) => Number(b.paid) - Number(a.paid))}
        rowKey={(r) => r.id + r.product_name}
        columns={[
          {
            header: 'Order',
            primary: true,
            cell: (r) => (
              <>
                <Link
                  to={r.kind === 'order' ? `/admin/orders/${r.id}` : `/admin/offline-sales/${r.id}`}
                  className="font-semibold underline underline-offset-4"
                >
                  {r.reference}
                </Link>
                <span className="block text-xs font-normal text-ink-muted">
                  {r.kind === 'order' ? 'Online order' : 'Offline sale'} ·{' '}
                  {r.customer_name ?? 'no name'}
                </span>
              </>
            ),
          },
          { header: 'Product', cell: (r) => `${String(r.quantity)} × ${r.product_name}` },
          {
            header: 'Place',
            cell: (r) => (r.holds_unassigned ? 'Not chosen yet' : r.location_name),
          },
          { header: 'Payment', cell: (r) => (r.paid ? 'Paid' : 'Not paid') },
          { header: 'Since', cell: (r) => formatLagosDateTime(r.since) },
        ]}
      />
    </section>
  )
}

interface BundleAvailability {
  bundle_id: string
  bundle_name: string
  location_code: string
  sellable: number
  limited_by: string
}

/** Bundles hold no stock: what can be sold is calculated from their items. */
function BundleAvailabilityTable({ placeName }: { placeName: (code: string) => string }) {
  const rows = useAsync(async () => {
    return callRpc<BundleAvailability[] | null>('admin_bundle_availability').then((r) => r ?? [])
  }, [])
  if (rows.status === 'error') return <Notice tone="error">{rows.error}</Notice>
  if (!rows.data || rows.data.length === 0) return null
  return (
    <section className="space-y-2">
      <h2 className="text-base font-bold text-ink">Bundles</h2>
      <p className="text-sm text-ink-muted">
        Bundles have no stock of their own. This is how many can be sold from the stock of the
        products inside them.
      </p>
      <div className="overflow-x-auto rounded-xl border border-stone bg-white">
        <table className="w-full text-sm">
          <thead className="bg-cream text-left text-xs text-ink-muted uppercase">
            <tr>
              <th className="p-3">Bundle</th>
              <th className="p-3">Location</th>
              <th className="p-3 text-right">Can sell</th>
              <th className="p-3">Limited by</th>
            </tr>
          </thead>
          <tbody>
            {rows.data.map((r) => (
              <tr key={r.bundle_id + r.location_code} className="border-t border-stone">
                <td className="p-3">{r.bundle_name}</td>
                <td className="p-3">{placeName(r.location_code)}</td>
                <td className="p-3 text-right font-semibold">{r.sellable}</td>
                <td className="p-3 text-ink-muted">{r.limited_by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

const REASON_LABELS: Record<string, string> = {
  opening_balance: 'Opening stock count',
  restock: 'New stock received',
  correction: 'Count correction',
  damage: 'Damaged, expired or spoiled',
  manual_adjustment: 'Other adjustment',
  order_commit: 'Sent out with an order',
  order_cancel_return: 'Returned from a cancelled order',
  offline_sale: 'Offline sale',
  offline_sale_return: 'Returned or voided offline sale',
  transfer: 'Moved between places',
  location_correction: 'Order or sale place corrected',
}
const ADD_REASONS = ['restock', 'opening_balance', 'correction', 'manual_adjustment'] as const
const REMOVE_REASONS = ['damage', 'correction', 'manual_adjustment'] as const

interface Movement {
  id: number
  product_id: string
  location_id: string
  quantity_delta: number
  reason: string
  note: string | null
  created_at: string
}

/** Stock on hand per product and place, and the one way to change it: an adjustment. */
export function AdminInventory() {
  const data = useAsync(async () => {
    const c = requireSupabase()
    const [locations, movements, statuses, shortfalls] = await Promise.all([
      rowsOf<{ id: string; name: string; code: string; holds_unassigned: boolean }>(
        c.from('inventory_locations').select('id, name, code, holds_unassigned'),
      ),
      rowsOf<Movement>(
        c.from('inventory_movements').select('*').order('id', { ascending: false }).limit(15),
      ),
      loadStockStatus(),
      callRpc<Shortfall[] | null>('admin_stock_shortfalls').then((r) => r ?? []),
    ])
    // Every stock-tracked product is listed at every place, including places it
    // has never been stocked (zero, "Not stocked here"), so opening stock can be
    // recorded on a new shop.
    return { levels: statuses, locations, movements, statuses, shortfalls }
  }, [])
  const [thTarget, setThTarget] = useState('')
  const [thLow, setThLow] = useState('')
  const [thTo, setThTo] = useState('')
  const [thMessage, setThMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const statusOf = (productId: string, locationId: string) =>
    data.data?.statuses.find((s) => s.product_id === productId && s.location_id === locationId)

  async function saveThreshold(clear: boolean) {
    const [productId = '', locationId = ''] = thTarget.split('|')
    const whole = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN)
    const low = whole(thLow)
    const to = whole(thTo)
    if (!productId) {
      setThMessage({ ok: false, text: 'Choose the product and place.' })
      return
    }
    if (!clear && !(low >= 0 && to > low)) {
      setThMessage({
        ok: false,
        text: 'Enter whole numbers, with “restock up to” higher than “low at”.',
      })
      return
    }
    const { error } = await requireSupabase().rpc('admin_set_stock_threshold', {
      p_product_id: productId,
      p_location_id: locationId,
      p_low_stock_level: clear ? null : low,
      p_restock_to_level: clear ? null : to,
    })
    if (error) {
      setThMessage({ ok: false, text: `Not saved: ${error.message}` })
      return
    }
    setThMessage({ ok: true, text: clear ? 'Threshold removed.' : 'Threshold saved.' })
    data.reload()
  }
  const [target, setTarget] = useState('')
  // From a product page: ?product=<id>#adjust narrows the form to that product.
  const [params, setParams] = useSearchParams()
  const onlyProduct = params.get('product')
  const [direction, setDirection] = useState<'add' | 'remove'>('add')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState<string>('restock')
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const adjustChoices =
    data.data?.statuses.filter(
      (l) =>
        !(direction === 'add' && l.holds_unassigned) &&
        (!onlyProduct || l.product_id === onlyProduct),
    ) ?? []
  const onlyChoice = onlyProduct && adjustChoices.length === 1 ? adjustChoices[0] : undefined
  // A product with a single place is preselected; otherwise the place is chosen deliberately.
  const chosen = target || (onlyChoice ? `${onlyChoice.product_id}|${onlyChoice.location_id}` : '')
  // The form renders after data loads, so jump to it then (a plain #adjust link
  // from another page has nothing to scroll to on arrival).
  const loaded = data.status === 'ready'
  useEffect(() => {
    if (loaded && window.location.hash === '#adjust') {
      document.getElementById('adjust')?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [loaded])

  const place = (id: string) => data.data?.locations.find((l) => l.id === id)?.name ?? ''
  const level = data.data?.statuses.find((l) => `${l.product_id}|${l.location_id}` === chosen)
  const amount = /^\d+$/.test(qty.trim()) ? Number(qty.trim()) : NaN
  const delta = direction === 'add' ? amount : -amount
  const after = level ? level.on_hand + delta : NaN

  function check() {
    setMessage(null)
    if (!level) return 'Choose the product and where the stock is.'
    if (!(amount > 0)) return 'Enter how many, as a whole number above 0.'
    if (after < 0) return `You can’t remove more than the ${String(level.on_hand)} on hand.`
    if (direction === 'add' && level.holds_unassigned) {
      return 'Add new stock at the place it is kept (Lagos Mainland or Lagos Island).'
    }
    if (!reason) return 'Choose a reason for the change.'
    return null
  }

  async function record() {
    setConfirming(false)
    if (!level) return
    const { error } = await requireSupabase().rpc('admin_adjust_stock', {
      p_product_id: level.product_id,
      p_location_id: level.location_id,
      p_quantity_delta: delta,
      p_reason: reason,
      p_note: null,
    })
    if (error) {
      setMessage({ ok: false, text: `Stock was not changed: ${error.message}` })
      return
    }
    setMessage({
      ok: true,
      text: `Recorded. ${level.product_name} in ${place(level.location_id)}: ${String(level.on_hand)} → ${String(after)} on hand.`,
    })
    setQty('')
    data.reload()
  }

  // Move stock between places (e.g. allocate the old Lagos stock to Mainland or Island).
  const [mv, setMv] = useState({ product: '', from: '', to: '', qty: '' })
  const [mvConfirm, setMvConfirm] = useState(false)
  const [mvMessage, setMvMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const mvFrom = data.data?.statuses.find(
    (r) => r.product_id === mv.product && r.location_id === mv.from,
  )
  const mvQty = /^\d+$/.test(mv.qty.trim()) ? Number(mv.qty.trim()) : NaN
  const mvProducts = [
    ...new Map((data.data?.statuses ?? []).map((r) => [r.product_id, r.product_name])),
  ]
  function checkMove() {
    if (!mv.product || !mv.from || !mv.to) return 'Choose the product and both places.'
    if (mv.from === mv.to) return 'Choose two different places.'
    if (!(mvQty > 0)) return 'Enter how many, as a whole number above 0.'
    if (mvFrom && mvQty > mvFrom.on_hand) {
      return `${place(mv.from)} has only ${String(mvFrom.on_hand)} on hand.`
    }
    return null
  }
  async function move() {
    setMvConfirm(false)
    try {
      await callRpc('admin_transfer_stock', {
        p_product_id: mv.product,
        p_from_location_id: mv.from,
        p_to_location_id: mv.to,
        p_quantity: mvQty,
      })
      setMvMessage({
        ok: true,
        text: `Moved ${String(mvQty)} from ${place(mv.from)} to ${place(mv.to)}.`,
      })
      setMv({ ...mv, qty: '' })
      data.reload()
    } catch (e: unknown) {
      setMvMessage({
        ok: false,
        text: `Nothing was moved: ${e instanceof Error ? e.message : 'unknown error'}`,
      })
    }
  }
  const legacy = data.data?.statuses.filter((r) => r.holds_unassigned && r.on_hand > 0) ?? []

  function startAdjust(l: StockStatus) {
    setTarget(`${l.product_id}|${l.location_id}`)
    setMessage(null)
    document.getElementById('adjust')?.scrollIntoView({ behavior: 'smooth' })
    document.getElementById('adjust-qty')?.focus({ preventScroll: true })
  }

  return (
    <div className="space-y-8">
      <AdminTitle
        description="How much of each stock-tracked product you have, and where. Products procured to order (Beans) or made to order (Kitchen Power) hold no finished stock, so they are not listed; change a product’s supply type in Products."
        action={
          <a href="#adjust" className={buttonClasses('primary', 'md')}>
            Record stock adjustment
          </a>
        }
      >
        Inventory
      </AdminTitle>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-xl bg-surface p-3 ring-1 ring-ink/10">
          <dt className="font-bold text-ink">On hand</dt>
          <dd className="text-ink-soft">Physically in stock at that place.</dd>
        </div>
        <div className="rounded-xl bg-surface p-3 ring-1 ring-ink/10">
          <dt className="font-bold text-ink">Held for orders</dt>
          <dd className="text-ink-soft">
            Set aside for orders not yet sent out: waiting for online payment, or Pay on Delivery
            orders.
          </dd>
        </div>
        <div className="rounded-xl bg-surface p-3 ring-1 ring-ink/10">
          <dt className="font-bold text-ink">Available / short</dt>
          <dd className="text-ink-soft">
            On hand minus held. Below zero, more is owed to orders than is on the shelf: that number
            is the shortfall.
          </dd>
        </div>
      </dl>
      {legacy.length > 0 && (
        <Notice tone="warning" title="Lagos stock to allocate">
          {legacy.map((r) => `${String(r.on_hand)} × ${r.product_name}`).join(', ')}{' '}
          {legacy.length === 1 ? 'is' : 'are'} recorded as “Lagos (unassigned)”: counted before
          Lagos was split into Mainland and Island. Use “Move stock” below to put each item at the
          place it is actually kept. Nothing is moved automatically.
        </Notice>
      )}
      {data.data && <Shortages rows={data.data.shortfalls} />}
      {data.status === 'loading' && <Spinner label="Loading stock" />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data?.levels.length === 0 && (
        <EmptyState title="No product is set to “Stock tracked”">
          Products procured or made to order hold no stock. To count a product here, set its supply
          type to “Stock tracked” in Products.
        </EmptyState>
      )}
      {data.data && (
        <>
          {data.data.levels.length > 0 && (
            <DataTable
              label="Stock levels"
              rows={data.data.levels}
              rowKey={(l) => `${l.product_id}${l.location_id}`}
              columns={[
                {
                  header: 'Product',
                  primary: true,
                  cell: (l) => (
                    <>
                      {l.product_name}
                      <span className="block text-xs font-normal text-ink-muted">
                        {place(l.location_id)}
                      </span>
                    </>
                  ),
                },
                { header: 'On hand', align: 'right', cell: (l) => l.on_hand },
                { header: 'Held for orders', align: 'right', cell: (l) => l.reserved },
                {
                  header: 'Available',
                  align: 'right',
                  cell: (l) => {
                    const a = l.available
                    return (
                      <strong className={a > 0 ? 'text-ink' : 'text-brand-deep'}>
                        {a > 0 ? a : a === 0 ? '0 (sold out)' : `Short by ${String(-a)}`}
                      </strong>
                    )
                  },
                },
                {
                  header: 'Status',
                  cell: (l) => {
                    const s = l
                    return (
                      <>
                        <span className={needsRestock(s) ? 'font-semibold text-brand-deep' : ''}>
                          {STOCK_STATE_LABELS[s.stock_state]}
                        </span>
                        {s.holds_unassigned && (
                          <span className="block text-xs text-ink-muted">
                            Available is for all of Lagos
                          </span>
                        )}
                        {s.low_stock_level !== null && (
                          <span className="block text-xs text-ink-muted">
                            Low at {s.low_stock_level} · restock to {s.restock_to_level}
                            {s.recommended_restock
                              ? ` · order ${String(s.recommended_restock)}`
                              : ''}
                          </span>
                        )}
                      </>
                    )
                  },
                },
                {
                  header: 'Change',
                  align: 'right',
                  cell: (l) => (
                    <button
                      type="button"
                      className="text-sm font-semibold underline underline-offset-4"
                      onClick={() => {
                        startAdjust(l)
                      }}
                    >
                      Adjust
                      <span className="sr-only">
                        {' '}
                        {l.product_name} in {place(l.location_id)}
                      </span>
                    </button>
                  ),
                },
              ]}
            />
          )}

          <section
            id="adjust"
            aria-labelledby="adjust-title"
            className="scroll-mt-20 space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:p-6"
          >
            <div>
              <h2 id="adjust-title" className="text-lg font-bold text-ink">
                Record stock adjustment
              </h2>
              <p className="text-sm text-ink-muted">
                Use this when stock arrives, is counted, or is damaged. Online orders and offline
                sales adjust stock on their own. Every adjustment is kept; to fix a mistake, record
                another one.
              </p>
            </div>
            <form
              className="grid gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault()
                const problem = check()
                if (problem) setMessage({ ok: false, text: problem })
                else setConfirming(true)
              }}
            >
              <AdminField label="Product and place">
                <Select
                  value={chosen}
                  onChange={(e) => {
                    setTarget(e.target.value)
                    setMessage(null)
                  }}
                >
                  <option value="">Choose…</option>
                  {adjustChoices.map((l) => (
                    <option
                      key={`${l.product_id}${l.location_id}`}
                      value={`${l.product_id}|${l.location_id}`}
                    >
                      {l.product_name} — {l.location_name} ({l.on_hand} on hand)
                    </option>
                  ))}
                </Select>
                {onlyProduct && (
                  <button
                    type="button"
                    className="mt-1 text-xs font-semibold underline underline-offset-4"
                    onClick={() => {
                      setParams({}, { replace: true })
                      setTarget('')
                    }}
                  >
                    Show all products
                  </button>
                )}
              </AdminField>
              <fieldset>
                <legend className="mb-1 block text-xs font-semibold text-ink-muted uppercase">
                  What happened
                </legend>
                <div className="flex flex-wrap gap-4 pt-1.5 text-sm">
                  {(
                    [
                      ['add', 'Stock added'],
                      ['remove', 'Stock removed'],
                    ] as const
                  ).map(([d, label]) => (
                    <label key={d} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="direction"
                        className="size-4 accent-brand"
                        checked={direction === d}
                        onChange={() => {
                          setDirection(d)
                          setReason(d === 'add' ? 'restock' : 'damage')
                          setMessage(null)
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <AdminField label={direction === 'add' ? 'How many added' : 'How many removed'}>
                <TextInput
                  id="adjust-qty"
                  inputMode="numeric"
                  value={qty}
                  onChange={(e) => {
                    setQty(e.target.value)
                    setMessage(null)
                  }}
                  placeholder="e.g. 24"
                />
              </AdminField>
              <AdminField label="Reason">
                <Select
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value)
                  }}
                >
                  {(direction === 'add' ? ADD_REASONS : REMOVE_REASONS).map((r) => (
                    <option key={r} value={r}>
                      {REASON_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </AdminField>
              {level && amount > 0 && (
                <p className="text-sm sm:col-span-2">
                  On hand at {place(level.location_id)}: <strong>{level.on_hand}</strong> →{' '}
                  <strong className={after < 0 ? 'text-brand-deep' : 'text-ink'}>{after}</strong>
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <Button type="submit">Review adjustment</Button>
                {message && (
                  <span
                    role={message.ok ? 'status' : 'alert'}
                    className={`text-sm font-semibold ${message.ok ? 'text-success' : 'text-brand-deep'}`}
                  >
                    {message.text}
                  </span>
                )}
              </div>
            </form>
          </section>

          <section
            id="move"
            aria-labelledby="move-title"
            className="scroll-mt-20 space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:p-6"
          >
            <div>
              <h2 id="move-title" className="text-lg font-bold text-ink">
                Move stock
              </h2>
              <p className="text-sm text-ink-muted">
                Move stock from one place to another, for example the old “Lagos (unassigned)” stock
                to Lagos Mainland or Lagos Island. The total does not change. Both sides are kept in
                the history.
              </p>
            </div>
            <form
              className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_7rem]"
              onSubmit={(e) => {
                e.preventDefault()
                const problem = checkMove()
                setMvMessage(problem ? { ok: false, text: problem } : null)
                if (!problem) setMvConfirm(true)
              }}
            >
              <AdminField label="Product">
                <Select
                  value={mv.product}
                  onChange={(e) => {
                    setMv({ ...mv, product: e.target.value })
                    setMvMessage(null)
                  }}
                >
                  <option value="">Choose…</option>
                  {mvProducts.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </Select>
              </AdminField>
              <AdminField label="From">
                <Select
                  value={mv.from}
                  onChange={(e) => {
                    setMv({ ...mv, from: e.target.value })
                    setMvMessage(null)
                  }}
                >
                  <option value="">Choose…</option>
                  {data.data.statuses
                    .filter((r) => r.product_id === mv.product && r.on_hand > 0)
                    .map((r) => (
                      <option key={r.location_id} value={r.location_id}>
                        {r.location_name} ({r.on_hand} on hand)
                      </option>
                    ))}
                </Select>
              </AdminField>
              <AdminField label="To">
                <Select
                  value={mv.to}
                  onChange={(e) => {
                    setMv({ ...mv, to: e.target.value })
                    setMvMessage(null)
                  }}
                >
                  <option value="">Choose…</option>
                  {data.data.locations
                    .filter((l) => !l.holds_unassigned && l.id !== mv.from)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </Select>
              </AdminField>
              <AdminField label="How many">
                <TextInput
                  inputMode="numeric"
                  value={mv.qty}
                  onChange={(e) => {
                    setMv({ ...mv, qty: e.target.value })
                    setMvMessage(null)
                  }}
                />
              </AdminField>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
                <Button type="submit">Review move</Button>
                {mvMessage && (
                  <span
                    role={mvMessage.ok ? 'status' : 'alert'}
                    className={`text-sm font-semibold ${mvMessage.ok ? 'text-success' : 'text-brand-deep'}`}
                  >
                    {mvMessage.text}
                  </span>
                )}
              </div>
            </form>
          </section>

          <section
            id="thresholds"
            aria-labelledby="thresholds-title"
            className="scroll-mt-20 space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:p-6"
          >
            <div>
              <h2 id="thresholds-title" className="text-lg font-bold text-ink">
                Low-stock thresholds
              </h2>
              <p className="text-sm text-ink-muted">
                A product is low when its <em>available</em> stock (on hand minus held for orders)
                falls to the “low at” number. The suggested order brings it back up to “restock up
                to”. Set per place. Bundles and made-to-order products such as Kitchen Power have no
                stock threshold.
              </p>
            </div>
            <form
              className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_8rem_8rem]"
              onSubmit={(e) => {
                e.preventDefault()
                void saveThreshold(false)
              }}
            >
              <AdminField label="Product and place">
                <Select
                  value={thTarget}
                  onChange={(e) => {
                    const [p, l] = e.target.value.split('|')
                    const s = statusOf(p ?? '', l ?? '')
                    setThTarget(e.target.value)
                    setThLow(s?.low_stock_level?.toString() ?? '')
                    setThTo(s?.restock_to_level?.toString() ?? '')
                    setThMessage(null)
                  }}
                >
                  <option value="">Choose…</option>
                  {data.data.statuses
                    .filter((s) => !s.holds_unassigned)
                    .map((s) => (
                      <option
                        key={`${s.product_id}${s.location_id}`}
                        value={`${s.product_id}|${s.location_id}`}
                      >
                        {s.product_name} — {s.location_name}
                      </option>
                    ))}
                </Select>
              </AdminField>
              <AdminField label="Low at">
                <TextInput
                  inputMode="numeric"
                  value={thLow}
                  onChange={(e) => {
                    setThLow(e.target.value)
                    setThMessage(null)
                  }}
                />
              </AdminField>
              <AdminField label="Restock up to">
                <TextInput
                  inputMode="numeric"
                  value={thTo}
                  onChange={(e) => {
                    setThTo(e.target.value)
                    setThMessage(null)
                  }}
                />
              </AdminField>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
                <Button type="submit">Save threshold</Button>
                {statusOf(thTarget.split('|')[0] ?? '', thTarget.split('|')[1] ?? '')
                  ?.low_stock_level != null && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void saveThreshold(true)
                    }}
                  >
                    Remove threshold
                  </Button>
                )}
                {thMessage && (
                  <span
                    role={thMessage.ok ? 'status' : 'alert'}
                    className={`text-sm font-semibold ${thMessage.ok ? 'text-success' : 'text-brand-deep'}`}
                  >
                    {thMessage.text}
                  </span>
                )}
              </div>
            </form>
          </section>

          <BundleAvailabilityTable
            key={data.data.levels.map((l) => l.available).join()}
            placeName={(code) => data.data.locations.find((l) => l.code === code)?.name ?? code}
          />

          <section className="space-y-2">
            <h2 className="text-base font-bold text-ink">Recent stock changes</h2>
            <DataTable
              label="Recent stock changes"
              rows={data.data.movements}
              rowKey={(m) => m.id}
              empty="No stock changes yet."
              columns={[
                {
                  header: 'Product',
                  primary: true,
                  cell: (m) => (
                    <>
                      {data.data.statuses.find((l) => l.product_id === m.product_id)
                        ?.product_name ?? 'Product'}
                      <span className="block text-xs font-normal text-ink-muted">
                        {place(m.location_id)} · {formatLagosDateTime(m.created_at)}
                      </span>
                    </>
                  ),
                },
                {
                  header: 'Change',
                  align: 'right',
                  cell: (m) => (
                    <strong>
                      {m.quantity_delta > 0 ? `+${String(m.quantity_delta)}` : m.quantity_delta}
                    </strong>
                  ),
                },
                { header: 'Reason', cell: (m) => REASON_LABELS[m.reason] ?? m.reason },
                // Earlier adjustments carried a free-text note; they are kept and still shown.
                { header: 'Note', cell: (m) => m.note ?? '—' },
              ]}
            />
          </section>
        </>
      )}

      <ConfirmDialog
        open={confirming}
        title="Record this stock adjustment?"
        confirmLabel="Record adjustment"
        onCancel={() => {
          setConfirming(false)
        }}
        onConfirm={() => void record()}
      >
        {level && (
          <>
            <p>
              <strong>
                {direction === 'add' ? 'Add' : 'Remove'} {amount}
              </strong>{' '}
              {direction === 'add' ? 'to' : 'from'} {level.product_name} at{' '}
              {place(level.location_id)}.
            </p>
            <p>
              On hand: {level.on_hand} → <strong>{after}</strong>. Reason: {REASON_LABELS[reason]}.
            </p>
          </>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={mvConfirm}
        title="Move this stock?"
        confirmLabel="Move stock"
        onCancel={() => {
          setMvConfirm(false)
        }}
        onConfirm={() => void move()}
      >
        <p>
          Move <strong>{mvQty}</strong> × {mvProducts.find(([id]) => id === mv.product)?.[1]} from{' '}
          {place(mv.from)} to {place(mv.to)}.
        </p>
      </ConfirmDialog>
    </div>
  )
}
