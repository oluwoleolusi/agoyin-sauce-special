import { useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { buttonClasses } from '../../components/buttonClasses'
import { formatLagosDateTime } from '../../lib/dates'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { AdminField, AdminTitle, DataTable, Select, TextInput } from './admin-ui'
import { STOCK_STATE_LABELS, loadStockStatus, needsRestock } from './stock-status'

interface Level {
  product_id: string
  sku: string
  product_name: string
  location_id: string
  location_code: string
  on_hand: number
  reserved: number
}

interface BundleAvailability {
  bundle_id: string
  bundle_name: string
  location_code: string
  sellable: number
  limited_by: string
}

/** Bundles hold no stock: what can be sold is calculated from their items. */
function BundleAvailabilityTable() {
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
                <td className="p-3 capitalize">{r.location_code}</td>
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
    const [levels, locations, movements, statuses] = await Promise.all([
      rowsOf<Level>(c.from('inventory_levels').select('*').order('sku')),
      rowsOf<{ id: string; name: string }>(c.from('inventory_locations').select('id, name')),
      rowsOf<Movement>(
        c.from('inventory_movements').select('*').order('id', { ascending: false }).limit(15),
      ),
      loadStockStatus(),
    ])
    return { levels, locations, movements, statuses }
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
  const [direction, setDirection] = useState<'add' | 'remove'>('add')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState<string>('restock')
  const [note, setNote] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const place = (id: string) => data.data?.locations.find((l) => l.id === id)?.name ?? ''
  const level = data.data?.levels.find((l) => `${l.product_id}|${l.location_id}` === target)
  const amount = /^\d+$/.test(qty.trim()) ? Number(qty.trim()) : NaN
  const delta = direction === 'add' ? amount : -amount
  const after = level ? level.on_hand + delta : NaN

  function check() {
    setMessage(null)
    if (!level) return 'Choose the product and where the stock is.'
    if (!(amount > 0)) return 'Enter how many, as a whole number above 0.'
    if (after < 0) return `You can’t remove more than the ${String(level.on_hand)} on hand.`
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
      p_note: note.trim() || null,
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
    setNote('')
    data.reload()
  }

  function startAdjust(l: Level) {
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
          <dt className="font-bold text-ink">Available</dt>
          <dd className="text-ink-soft">On hand minus held: what customers can still buy.</dd>
        </div>
      </dl>
      {data.status === 'loading' && <Spinner label="Loading stock" />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data?.levels.length === 0 && (
        <EmptyState title="No products are tracking stock">
          Turn on “Track stock” on a product to count it here.
        </EmptyState>
      )}
      {data.data && data.data.levels.length > 0 && (
        <>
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
                  const a = l.on_hand - l.reserved
                  return (
                    <strong className={a > 0 ? 'text-ink' : 'text-brand-deep'}>
                      {a > 0 ? a : `${String(a)} (sold out)`}
                    </strong>
                  )
                },
              },
              {
                header: 'Status',
                cell: (l) => {
                  const s = statusOf(l.product_id, l.location_id)
                  if (!s) return '—'
                  return (
                    <>
                      <span className={needsRestock(s) ? 'font-semibold text-brand-deep' : ''}>
                        {STOCK_STATE_LABELS[s.stock_state]}
                      </span>
                      {s.low_stock_level !== null && (
                        <span className="block text-xs text-ink-muted">
                          Low at {s.low_stock_level} · restock to {s.restock_to_level}
                          {s.recommended_restock ? ` · order ${String(s.recommended_restock)}` : ''}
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
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value)
                    setMessage(null)
                  }}
                >
                  <option value="">Choose…</option>
                  {data.data.levels.map((l) => (
                    <option
                      key={`${l.product_id}${l.location_id}`}
                      value={`${l.product_id}|${l.location_id}`}
                    >
                      {l.product_name} — {place(l.location_id)} ({l.on_hand} on hand)
                    </option>
                  ))}
                </Select>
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
              <div className="sm:col-span-2">
                <AdminField label="Note (optional)">
                  <TextInput
                    value={note}
                    placeholder="e.g. Delivery from the kitchen, batch 12"
                    onChange={(e) => {
                      setNote(e.target.value)
                    }}
                  />
                </AdminField>
              </div>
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
                  {data.data.statuses.map((s) => (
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
            key={data.data.levels.map((l) => l.on_hand - l.reserved).join()}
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
                      {data.data.levels.find((l) => l.product_id === m.product_id)?.product_name ??
                        'Product'}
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
              {note.trim() && ` Note: “${note.trim()}”.`}
            </p>
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}
