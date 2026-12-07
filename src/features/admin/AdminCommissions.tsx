import { useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { callRpc, rowsOf, supabase } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import { AdminField, AdminTitle, DataTable, Select, TextArea, TextInput } from './admin-ui'

type Bucket = 'pending' | 'locked' | 'available' | 'withdrawn' | 'reversed'
const BUCKETS: Bucket[] = ['pending', 'locked', 'available', 'withdrawn', 'reversed']
const BUCKET_LABELS: Record<Bucket, string> = {
  pending: 'Pending',
  locked: 'Locked',
  available: 'Cleared',
  withdrawn: 'Paid out',
  reversed: 'Reversed',
}

interface LedgerRow {
  id: number
  created_at: string
  affiliate_id: string
  affiliate_email: string
  order_number: string | null
  product: string | null
  units: number | null
  bucket: Bucket
  amount_kobo: number
  kind: string
  note: string | null
  actor_email: string | null
}

interface AffiliateOption {
  id: string
  email: string
  codes: string[]
  balances: Record<Bucket, number>
}

interface OrderDetail {
  order_number: string
  placed_at: string
  status: string
  payment_method: string
  payment_status: string
  pod_collection_status: string | null
  attribution: {
    affiliate_email: string
    referral_code: string
    outcome: string
    eligible: boolean
    level: number | null
  } | null
  lines: {
    product: string
    units: number
    snapshot: { estimated_commission_kobo?: number; is_enabled?: boolean } | null
    bucket: Bucket | null
  }[]
  ledger: {
    id: number
    created_at: string
    bucket: Bucket
    amount_kobo: number
    note: string | null
  }[]
}

const kindLabel = (k: string) =>
  ({ commission: 'Lifecycle', adjustment: 'Adjustment', withdrawal: 'Payout' })[k] ?? k

/**
 * Commission ledger review for finance and super admins. The ledger is
 * append-only: corrections are new adjustment entries (super admin, with a
 * reason, audited). Withdrawals stay closed until the payout policy is set.
 */
export function AdminCommissions() {
  const auth = useAuth()
  const canAdjust = auth.hasRole('super_admin')
  const [search, setSearch] = useState('')
  const [bucket, setBucket] = useState<Bucket | ''>('')
  const [affiliateId, setAffiliateId] = useState('')
  const [query, setQuery] = useState({ search: '', bucket: '', affiliateId: '' })

  const affiliates = useAsync(() => callRpc<AffiliateOption[]>('admin_list_affiliates'), [])
  const ledger = useAsync(
    () =>
      callRpc<LedgerRow[]>('admin_commission_ledger', {
        p_search: query.search || null,
        p_bucket: query.bucket || null,
        p_affiliate_id: query.affiliateId || null,
        p_limit: 200,
      }),
    [query],
  )

  return (
    <div className="space-y-8">
      <AdminTitle description="Commission earned by affiliates, in naira. Amounts are stored to the kobo and never edited.">
        Commissions
      </AdminTitle>
      <Notice tone="warning" title="Payouts are not open">
        No commission can be withdrawn or paid out until the owner approves the payout policy. Every
        movement below is a permanent record; mistakes are corrected with an adjustment, never by
        editing.
      </Notice>
      <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Pending', 'Order placed, not paid yet.'],
          ['Locked', 'Order paid; waiting for it to be completed.'],
          ['Cleared', 'Order completed and paid. Earned, but not payable until payouts open.'],
          ['Reversed', 'Order cancelled or refunded; no commission.'],
        ].map(([t, d]) => (
          <div key={t} className="rounded-xl bg-surface p-3 ring-1 ring-ink/10">
            <dt className="font-bold text-ink">{t}</dt>
            <dd className="text-ink-soft">{d}</dd>
          </div>
        ))}
      </dl>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-ink">Balances by affiliate</h2>
        {affiliates.status === 'loading' && <Spinner />}
        {affiliates.status === 'error' && <Notice tone="error">{affiliates.error}</Notice>}
        {affiliates.data && (
          <DataTable
            label="Balances by affiliate"
            rows={affiliates.data}
            rowKey={(a) => a.id}
            empty="No affiliates yet."
            columns={[
              {
                header: 'Affiliate',
                primary: true,
                cell: (a) => (
                  <>
                    {a.email}
                    <span className="block text-xs font-normal text-ink-muted">
                      {a.codes.join(', ')}
                    </span>
                  </>
                ),
              },
              ...BUCKETS.map((b) => ({
                header: BUCKET_LABELS[b],
                align: 'right' as const,
                cell: (a: AffiliateOption) => formatNaira(a.balances[b]),
              })),
            ]}
          />
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-ink">Ledger</h2>
        <form
          className="grid gap-3 sm:grid-cols-[1fr_10rem_14rem_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            setQuery({ search: search.trim(), bucket, affiliateId })
          }}
        >
          <AdminField label="Search (order, email, code, note)">
            <TextInput
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
              }}
            />
          </AdminField>
          <AdminField label="Bucket">
            <Select
              value={bucket}
              onChange={(e) => {
                setBucket(e.target.value as Bucket | '')
              }}
            >
              <option value="">All</option>
              {BUCKETS.map((b) => (
                <option key={b} value={b}>
                  {BUCKET_LABELS[b]}
                </option>
              ))}
            </Select>
          </AdminField>
          <AdminField label="Affiliate">
            <Select
              value={affiliateId}
              onChange={(e) => {
                setAffiliateId(e.target.value)
              }}
            >
              <option value="">All</option>
              {affiliates.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.email}
                </option>
              ))}
            </Select>
          </AdminField>
          <Button type="submit" size="sm">
            Filter
          </Button>
        </form>
        {ledger.status === 'loading' && <Spinner />}
        {ledger.status === 'error' && <Notice tone="error">{ledger.error}</Notice>}
        {ledger.data && (
          <DataTable
            label="Ledger entries"
            rows={ledger.data}
            rowKey={(r) => r.id}
            empty="No ledger entries match."
            columns={[
              {
                header: 'Entry',
                primary: true,
                cell: (r) => (
                  <>
                    #{r.id} · {kindLabel(r.kind)}
                    <span className="block text-xs font-normal text-ink-muted">
                      {formatLagosDateTime(r.created_at)}
                    </span>
                  </>
                ),
              },
              { header: 'Affiliate', cell: (r) => r.affiliate_email },
              {
                header: 'Order / line',
                cell: (r) => (
                  <>
                    {r.order_number ?? '—'}
                    {r.product && (
                      <span className="block text-xs text-ink-muted">
                        {r.product} × {r.units}
                      </span>
                    )}
                  </>
                ),
              },
              { header: 'Bucket', cell: (r) => BUCKET_LABELS[r.bucket] },
              {
                header: 'Amount',
                align: 'right',
                cell: (r) => (
                  <span className={r.amount_kobo < 0 ? 'text-brand-deep' : ''}>
                    {formatNaira(r.amount_kobo)}
                  </span>
                ),
              },
              {
                header: 'Note',
                cell: (r) => (
                  <span className="text-xs">
                    {r.note ?? '—'}
                    {r.actor_email && (
                      <span className="block text-ink-muted">by {r.actor_email}</span>
                    )}
                  </span>
                ),
              },
            ]}
          />
        )}
        <p className="text-xs text-ink-muted">
          A lifecycle move appears as two entries: minus from the old bucket, plus to the new one.
          Showing the latest 200 matching entries.
        </p>
      </section>

      <OrderLookup />

      {canAdjust && affiliates.data && (
        <AdjustmentForm
          affiliates={affiliates.data}
          onDone={() => {
            ledger.reload()
            affiliates.reload()
          }}
        />
      )}

      <AuditHistory />
    </div>
  )
}

function OrderLookup() {
  const [number, setNumber] = useState('')
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'done'; data: OrderDetail | null }
    | { status: 'error'; error: string }
  >({ status: 'idle' })

  return (
    <section className="space-y-3">
      <h2 className="text-base font-bold text-ink">Order commission detail</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          setState({ status: 'loading' })
          callRpc<OrderDetail | null>('admin_commission_order', { p_order_number: number })
            .then((data) => {
              setState({ status: 'done', data })
            })
            .catch((err: unknown) => {
              setState({ status: 'error', error: err instanceof Error ? err.message : 'Failed' })
            })
        }}
      >
        <AdminField label="Order number">
          <TextInput
            value={number}
            required
            placeholder="AGY-100001"
            onChange={(e) => {
              setNumber(e.target.value)
            }}
          />
        </AdminField>
        <Button type="submit" size="sm" variant="secondary">
          Look up
        </Button>
      </form>
      {state.status === 'loading' && <Spinner />}
      {state.status === 'error' && <Notice tone="error">{state.error}</Notice>}
      {state.status === 'done' && !state.data && <p className="text-ink-muted">No such order.</p>}
      {state.status === 'done' && state.data && (
        <div className="space-y-3 rounded-xl bg-white p-4 text-sm ring-1 ring-ink/10">
          <p>
            <strong>{state.data.order_number}</strong> · placed{' '}
            {formatLagosDateTime(state.data.placed_at)} · {state.data.status} ·{' '}
            {state.data.payment_method} {state.data.payment_status}
            {state.data.pod_collection_status &&
              ` · collection ${state.data.pod_collection_status}`}
          </p>
          {state.data.attribution ? (
            <p>
              Referred by {state.data.attribution.affiliate_email} (
              {state.data.attribution.referral_code}, level {state.data.attribution.level ?? '—'}):{' '}
              {state.data.attribution.outcome.replaceAll('_', ' ')}
              {state.data.attribution.eligible ? '' : ' (no commission)'}
            </p>
          ) : (
            <p>No affiliate referral on this order.</p>
          )}
          <ul className="space-y-1">
            {state.data.lines.map((l, i) => (
              <li key={i}>
                {l.product} × {l.units}:{' '}
                {l.snapshot?.is_enabled && (l.snapshot.estimated_commission_kobo ?? 0) > 0
                  ? `${formatNaira(l.snapshot.estimated_commission_kobo ?? 0)} (${l.bucket ?? 'no ledger entry'})`
                  : 'no commission'}
              </li>
            ))}
          </ul>
          {state.data.ledger.length > 0 && (
            <ol className="list-decimal pl-5 text-xs text-ink-soft">
              {state.data.ledger.map((e) => (
                <li key={e.id}>
                  {formatLagosDateTime(e.created_at)} · {e.bucket} {formatNaira(e.amount_kobo)}
                  {e.note && ` · ${e.note}`}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}

function AdjustmentForm({
  affiliates,
  onDone,
}: {
  affiliates: AffiliateOption[]
  onDone: () => void
}) {
  const [affiliateId, setAffiliateId] = useState('')
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit')
  const [amount, setAmount] = useState('')
  const [order, setOrder] = useState('')
  const [reason, setReason] = useState('')
  // One key per form fill, so a double submit records the adjustment once.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  return (
    <section className="space-y-3">
      <h2 className="text-base font-bold text-ink">Record an adjustment</h2>
      <p className="text-sm text-ink-soft">
        For corrections only. The entry is added to the affiliate’s available balance (a debit
        reduces it), shows your reason to the affiliate, and is recorded in the audit log. It cannot
        be edited afterwards; record another adjustment to correct it.
      </p>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          const kobo = parseNairaToKobo(amount)
          if (kobo === null || kobo <= 0) {
            setMessage({ ok: false, text: 'Enter an amount in naira, for example 1500.' })
            return
          }
          setSending(true)
          setMessage(null)
          callRpc<number>('admin_adjust_commission', {
            p_affiliate_id: affiliateId,
            p_amount_kobo: direction === 'credit' ? kobo : -kobo,
            p_reason: reason,
            p_request_key: requestKey,
            p_order_number: order.trim() || null,
          })
            .then((id) => {
              setMessage({ ok: true, text: `Adjustment #${String(id)} recorded.` })
              setRequestKey(crypto.randomUUID())
              setAmount('')
              setReason('')
              setOrder('')
              onDone()
            })
            .catch((err: unknown) => {
              setMessage({ ok: false, text: err instanceof Error ? err.message : 'Failed' })
            })
            .finally(() => {
              setSending(false)
            })
        }}
      >
        <AdminField label="Affiliate">
          <Select
            required
            value={affiliateId}
            onChange={(e) => {
              setAffiliateId(e.target.value)
            }}
          >
            <option value="">Choose…</option>
            {affiliates.map((a) => (
              <option key={a.id} value={a.id}>
                {a.email}
              </option>
            ))}
          </Select>
        </AdminField>
        <div className="grid grid-cols-2 gap-3">
          <AdminField label="Type">
            <Select
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value as 'credit' | 'debit')
              }}
            >
              <option value="credit">Credit (+)</option>
              <option value="debit">Debit (−)</option>
            </Select>
          </AdminField>
          <AdminField label="Amount (₦)">
            <TextInput
              required
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
              }}
            />
          </AdminField>
        </div>
        <AdminField label="Related order (optional)">
          <TextInput
            value={order}
            onChange={(e) => {
              setOrder(e.target.value)
            }}
          />
        </AdminField>
        <AdminField label="Reason (shown to the affiliate, min. 10 characters)">
          <TextArea
            required
            minLength={10}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
            }}
          />
        </AdminField>
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={sending}>
            {sending ? 'Recording…' : 'Record adjustment'}
          </Button>
        </div>
      </form>
      {message && <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>}
    </section>
  )
}

interface AuditRow {
  id: number
  created_at: string
  action: string
  entity_id: string | null
  reason: string | null
}

/** Recent affiliate and commission actions from the audit log. */
function AuditHistory() {
  const audit = useAsync(async () => {
    if (!supabase) return []
    return rowsOf<AuditRow>(
      supabase
        .from('admin_audit_log')
        .select('id, created_at, action, entity_id, reason')
        .or('action.like.affiliate_%,action.like.commission_%,action.like.withdrawal_%')
        .order('id', { ascending: false })
        .limit(30),
    )
  }, [])
  return (
    <section className="space-y-3">
      <h2 className="text-base font-bold text-ink">Recent affiliate and commission actions</h2>
      {audit.status === 'loading' && <Spinner />}
      {audit.status === 'error' && <Notice tone="error">{audit.error}</Notice>}
      {audit.data?.length === 0 && <p className="text-ink-muted">None yet.</p>}
      {audit.data && audit.data.length > 0 && (
        <ul className="space-y-1 text-sm">
          {audit.data.map((r) => (
            <li key={r.id}>
              {formatLagosDateTime(r.created_at)} · {r.action.replaceAll('_', ' ')}
              {r.reason && ` · ${r.reason}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
