import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { StatusBadge, type BadgeTone } from '../../components/StatusBadge'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import { QuotedLines } from '../business/BusinessPage'
import { isExpired, quoteStatus, type QuoteRow } from '../business/quotes'
import { AdminField, AdminTitle, Select, TextArea, TextInput } from './admin-ui'

const TABS = [
  {
    id: 'applications',
    label: 'Applications',
    help: 'Review business applications and manage approved businesses.',
  },
  {
    id: 'quotes',
    label: 'Quotations',
    help: 'Price exceptional orders. Accepting a quotation does not create an order or take payment; the business orders it at the agreed prices.',
  },
  {
    id: 'pricing',
    label: 'Pricing',
    help: 'Minimum quantities and price tiers per product. Changes apply to new wholesale orders straight away and are recorded in the audit log.',
  },
] as const
type Tab = (typeof TABS)[number]['id']

type Flash = { ok: boolean; text: string } | null

function useRun(reload: () => void) {
  const [flash, setFlash] = useState<Flash>(null)
  const run = (p: Promise<unknown>, ok: string) => {
    p.then(() => {
      setFlash({ ok: true, text: ok })
      reload()
    }).catch((e: unknown) => {
      setFlash({ ok: false, text: e instanceof Error ? e.message : 'Action failed' })
    })
  }
  const view = flash && (
    <div role={flash.ok ? 'status' : 'alert'}>
      <Notice tone={flash.ok ? 'success' : 'error'}>{flash.text}</Notice>
    </div>
  )
  return { run, view }
}

/** Business accounts, quotations and wholesale pricing. */
export function AdminWholesale() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.some((t) => t.id === params.get('tab'))
    ? (params.get('tab') as Tab)
    : 'applications'
  return (
    <div className="space-y-6">
      <AdminTitle
        description={
          <>
            Approved businesses see wholesale prices and order through their account. Wholesale
            orders appear in <Link to="/admin/orders">Orders</Link> marked “Wholesale”. No VAT is
            added.
          </>
        }
      >
        Wholesale
      </AdminTitle>
      <div role="tablist" aria-label="Wholesale" className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setParams({ tab: t.id })
            }}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${
              tab === t.id ? 'bg-ink text-cream' : 'bg-surface text-ink ring-1 ring-ink/15'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink-muted">{TABS.find((t) => t.id === tab)?.help}</p>
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === 'applications' && <Applications />}
        {tab === 'quotes' && <Quotes />}
        {tab === 'pricing' && <Pricing />}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Applications and business accounts
// ---------------------------------------------------------------------------

interface AppRow {
  id: string
  email: string
  status: 'pending' | 'more_info_requested' | 'approved' | 'rejected'
  business_name: string
  applicant_name: string
  business_type: string
  contact_phone_e164: string
  state: string
  address: string | null
  registration_number: string | null
  supporting_evidence: string | null
  expected_volume: string | null
  note: string | null
  review_note: string | null
  reviewed_at: string | null
  created_at: string
  business_id: string | null
  business_status: 'active' | 'suspended' | null
}

const APP_VIEWS = {
  pending: { label: 'To review', match: (a: AppRow) => a.status === 'pending' },
  info: {
    label: 'Waiting for applicant',
    match: (a: AppRow) => a.status === 'more_info_requested',
  },
  approved: { label: 'Approved businesses', match: (a: AppRow) => a.status === 'approved' },
  rejected: { label: 'Rejected', match: (a: AppRow) => a.status === 'rejected' },
  all: { label: 'All', match: () => true },
} as const
type AppView = keyof typeof APP_VIEWS

function appBadge(a: AppRow): { label: string; tone: BadgeTone } {
  if (a.status === 'approved')
    return a.business_status === 'suspended'
      ? { label: 'Suspended', tone: 'warning' }
      : { label: 'Approved', tone: 'success' }
  return {
    pending: { label: 'To review', tone: 'warning' as BadgeTone },
    more_info_requested: { label: 'More information requested', tone: 'info' as BadgeTone },
    rejected: { label: 'Rejected', tone: 'neutral' as BadgeTone },
  }[a.status]
}

function Applications() {
  const auth = useAuth()
  const canDecide = auth.hasRole('super_admin')
  const list = useAsync(() => callRpc<AppRow[]>('admin_list_business_applications'), [])
  const { run, view } = useRun(list.reload)
  const [chosen, setChosen] = useState<AppView | null>(null)
  const pending = list.data?.filter(APP_VIEWS.pending.match).length ?? 0
  const current: AppView = chosen ?? (pending > 0 ? 'pending' : 'all')
  const shown = list.data?.filter(APP_VIEWS[current].match) ?? []

  return (
    <div className="space-y-4">
      {view}
      {list.status === 'loading' && <Spinner label="Loading applications" />}
      {list.status === 'error' && <Notice tone="error">{list.error}</Notice>}
      {list.data && (
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {(Object.keys(APP_VIEWS) as AppView[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={current === v}
              onClick={() => {
                setChosen(v)
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                current === v ? 'bg-ink text-cream' : 'bg-surface text-ink ring-1 ring-ink/15'
              }`}
            >
              {APP_VIEWS[v].label}{' '}
              <span className="opacity-70">{list.data.filter(APP_VIEWS[v].match).length}</span>
            </button>
          ))}
        </div>
      )}
      {list.data && shown.length === 0 && (
        <EmptyState title="Nothing here">No applications have this status.</EmptyState>
      )}
      <ul className="space-y-3">
        {shown.map((a) => (
          <ApplicationCard key={a.id} a={a} canDecide={canDecide} run={run} />
        ))}
      </ul>
    </div>
  )
}

function ApplicationCard({
  a,
  canDecide,
  run,
}: {
  a: AppRow
  canDecide: boolean
  run: (p: Promise<unknown>, ok: string) => void
}) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{
    title: string
    label: string
    body: string
    go: () => void
  } | null>(null)
  const badge = appBadge(a)
  const needReason = (then: () => void) => {
    if (reason.trim().length < 3) {
      setError('Write a reason or message first (at least 3 characters).')
      return
    }
    setError(null)
    then()
  }
  const review = (decision: 'approve' | 'reject' | 'more_info', ok: string) => {
    run(
      callRpc('admin_review_business_application', {
        p_application_id: a.id,
        p_decision: decision,
        p_reason: reason.trim() || null,
      }),
      ok,
    )
  }
  const setStatus = (status: 'active' | 'suspended') => {
    run(
      callRpc('admin_set_business_status', {
        p_business_id: a.business_id,
        p_status: status,
        p_reason: reason.trim(),
      }),
      status === 'active' ? `${a.business_name} reinstated.` : `${a.business_name} suspended.`,
    )
  }
  const details: [string, string | null][] = [
    ['Applicant', `${a.applicant_name} · ${a.email} · ${a.contact_phone_e164}`],
    ['Type', a.business_type],
    ['Location', [a.address, a.state].filter(Boolean).join(', ')],
    ['CAC number', a.registration_number ?? 'Not provided (optional)'],
    ['Evidence of trading', a.supporting_evidence],
    ['Expected quantities', a.expected_volume],
    ['Applied', formatLagosDateTime(a.created_at)],
    [
      'Last decision',
      a.review_note
        ? `${a.review_note}${a.reviewed_at ? ` (${formatLagosDateTime(a.reviewed_at)})` : ''}`
        : null,
    ],
  ]
  return (
    <li className="space-y-3 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="text-base">{a.business_name}</strong>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-ink-soft sm:grid-cols-2">
        {details
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="inline font-semibold">{k}: </dt>
              <dd className="inline">{v}</dd>
            </div>
          ))}
      </dl>
      {a.note && <p className="rounded-lg bg-cream p-3 whitespace-pre-line">{a.note}</p>}
      {canDecide && (a.status === 'pending' || a.status === 'approved') && (
        <div className="space-y-3 border-t border-stone pt-3">
          <AdminField
            label={
              a.status === 'pending'
                ? 'Reason or message (required to reject or ask for information; the applicant sees it)'
                : 'Reason (required to suspend or reinstate)'
            }
          >
            <TextInput
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
              }}
            />
          </AdminField>
          <div className="flex flex-wrap gap-2">
            {a.status === 'pending' && (
              <>
                <Button
                  size="sm"
                  onClick={() => {
                    setConfirm({
                      title: `Approve ${a.business_name}?`,
                      label: 'Approve',
                      body: 'They will see wholesale prices and can place wholesale orders straight away.',
                      go: () => {
                        review('approve', `${a.business_name} approved.`)
                      },
                    })
                  }}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    needReason(() => {
                      review('more_info', 'Asked the applicant for more information.')
                    })
                  }}
                >
                  Ask for more information
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    needReason(() => {
                      setConfirm({
                        title: `Reject ${a.business_name}?`,
                        label: 'Reject application',
                        body: 'They keep their customer account and may apply again. They see your reason.',
                        go: () => {
                          review('reject', `${a.business_name} rejected.`)
                        },
                      })
                    })
                  }}
                >
                  Reject
                </Button>
              </>
            )}
            {a.status === 'approved' && a.business_status === 'active' && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  needReason(() => {
                    setConfirm({
                      title: `Suspend ${a.business_name}?`,
                      label: 'Suspend',
                      body: 'Wholesale prices and ordering stop at once. Orders already placed are not affected.',
                      go: () => {
                        setStatus('suspended')
                      },
                    })
                  })
                }}
              >
                Suspend
              </Button>
            )}
            {a.status === 'approved' && a.business_status === 'suspended' && (
              <Button
                size="sm"
                onClick={() => {
                  needReason(() => {
                    setStatus('active')
                  })
                }}
              >
                Reinstate
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="font-semibold text-brand-deep">
              {error}
            </p>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        confirmLabel={confirm?.label}
        // Rejecting and suspending are never confirmed by Enter.
        destructive={['Reject application', 'Suspend'].includes(confirm?.label ?? '')}
        onCancel={() => {
          setConfirm(null)
        }}
        onConfirm={() => {
          confirm?.go()
          setConfirm(null)
        }}
      >
        <p>{confirm?.body}</p>
        {reason.trim() && <p>Reason: “{reason.trim()}”</p>}
      </ConfirmDialog>
    </li>
  )
}

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

type AdminQuote = QuoteRow & {
  business_profiles: { business_name: string } | null
  items: { product_id: string; name: string; quantity: number }[]
}
interface ProductChoice {
  id: string
  name: string
  unit_price_kobo: number
  product_options: {
    code: string
    label: string
    is_required: boolean
    product_option_values: { code: string; label: string; is_active: boolean }[]
  }[]
}
interface DraftLine {
  product_id: string
  quantity: string
  option: string
  price: string
}

function Quotes() {
  const auth = useAuth()
  const canPrice = auth.hasRole('super_admin')
  const data = useAsync(async () => {
    const c = requireSupabase()
    const [quotes, products, orders] = await Promise.all([
      rowsOf<AdminQuote>(
        c
          .from('business_quotes')
          .select('*, business_profiles(business_name)')
          .order('created_at', { ascending: false }),
      ),
      rowsOf<ProductChoice>(
        c
          .from('products')
          .select(
            'id, name, unit_price_kobo, product_options(code, label, is_required, product_option_values(code, label, is_active))',
          )
          .eq('is_active', true)
          .order('sort_order'),
      ),
      rowsOf<{ id: string; order_number: string; business_quote_id: string }>(
        c
          .from('orders')
          .select('id, order_number, business_quote_id')
          .not('business_quote_id', 'is', null),
      ),
    ])
    return { quotes, products, orders }
  }, [])
  const { run, view } = useRun(data.reload)
  const open = data.data?.quotes.filter((q) => q.status === 'requested') ?? []
  const rest = data.data?.quotes.filter((q) => q.status !== 'requested') ?? []

  return (
    <div className="space-y-4">
      {view}
      {data.status === 'loading' && <Spinner label="Loading quotations" />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data?.quotes.length === 0 && (
        <EmptyState title="No quotation requests">
          Approved businesses request them from their account.
        </EmptyState>
      )}
      {[...open, ...rest].map((q) => (
        <QuoteCard
          key={q.id}
          q={q}
          products={data.data?.products ?? []}
          order={data.data?.orders.find((o) => o.business_quote_id === q.id)}
          canPrice={canPrice}
          run={run}
        />
      ))}
    </div>
  )
}

function QuoteCard({
  q,
  products,
  order,
  canPrice,
  run,
}: {
  q: AdminQuote
  products: ProductChoice[]
  order?: { id: string; order_number: string }
  canPrice: boolean
  run: (p: Promise<unknown>, ok: string) => void
}) {
  const s = quoteStatus(q)
  const openForPrice = (q.status === 'requested' || q.status === 'quoted') && !isExpired(q)
  const [editing, setEditing] = useState(false)
  const [reason, setReason] = useState('')
  const [closing, setClosing] = useState(false)
  return (
    <section className="space-y-3 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">
          {q.quote_number} · {q.business_profiles?.business_name ?? 'Business'}
        </h2>
        <StatusBadge tone={s.tone}>
          {s.label.replace('your decision', 'waiting for the business')}
        </StatusBadge>
      </div>
      <p className="text-ink-muted">
        Requested {formatLagosDateTime(q.created_at)}
        {q.delivery_state && ` · deliver to ${q.delivery_state}`}
        {q.needed_by && ` · needed by ${q.needed_by}`}
      </p>
      <p className="rounded-lg bg-cream p-3 whitespace-pre-line">{q.request_note}</p>
      {q.items.length > 0 && (
        <p>Asked for: {q.items.map((i) => `${i.name} × ${String(i.quantity)}`).join(', ')}</p>
      )}
      {q.quoted_lines && (
        <div>
          <QuotedLines q={q} />
          <p className="mt-1 text-ink-muted">
            {q.response_note} · valid until {q.valid_until}
          </p>
        </div>
      )}
      {q.close_reason && <p>Closed: {q.close_reason}</p>}
      {order && (
        <p>
          Ordered as{' '}
          <Link
            to={`/admin/orders/${order.id}`}
            className="font-semibold underline underline-offset-4"
          >
            {order.order_number}
          </Link>
        </p>
      )}
      {openForPrice && canPrice && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => {
              setEditing(true)
            }}
          >
            {q.status === 'quoted' ? 'Revise quotation' : 'Prepare quotation'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setClosing(true)
            }}
          >
            Close without quoting
          </Button>
        </div>
      )}
      {editing && (
        <QuoteEditor
          q={q}
          products={products}
          onCancel={() => {
            setEditing(false)
          }}
          onSave={(lines, note, validUntil) => {
            run(
              callRpc('admin_answer_business_quote', {
                p_quote_id: q.id,
                p_lines: lines,
                p_note: note,
                p_valid_until: validUntil,
              }),
              `${q.quote_number} sent to the business.`,
            )
            setEditing(false)
          }}
        />
      )}
      <ConfirmDialog
        open={closing}
        title={`Close ${q.quote_number}?`}
        confirmLabel="Close quotation"
        destructive
        onCancel={() => {
          setClosing(false)
        }}
        onConfirm={() => {
          run(
            callRpc('admin_close_business_quote', { p_quote_id: q.id, p_reason: reason }),
            `${q.quote_number} closed.`,
          )
          setClosing(false)
        }}
      >
        <AdminField label="Reason (the business sees it)">
          <TextInput
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
            }}
          />
        </AdminField>
      </ConfirmDialog>
    </section>
  )
}

function QuoteEditor({
  q,
  products,
  onCancel,
  onSave,
}: {
  q: AdminQuote
  products: ProductChoice[]
  onCancel: () => void
  onSave: (lines: unknown[], note: string, validUntil: string) => void
}) {
  const start: DraftLine[] = q.quoted_lines
    ? q.quoted_lines.map((l) => ({
        product_id: l.product_id,
        quantity: String(l.quantity),
        option: Object.values(l.options)[0] ?? '',
        price: String(l.unit_price_kobo / 100),
      }))
    : q.items.map((i) => ({
        product_id: i.product_id,
        quantity: String(i.quantity),
        option: '',
        price: '',
      }))
  const [lines, setLines] = useState<DraftLine[]>(
    start.length ? start : [{ product_id: '', quantity: '', option: '', price: '' }],
  )
  const [note, setNote] = useState(q.response_note ?? '')
  const [validUntil, setValidUntil] = useState(q.valid_until ?? '')
  const [error, setError] = useState<string | null>(null)
  const update = (i: number, patch: Partial<DraftLine>) => {
    setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...patch } : l)))
  }
  const total = lines.reduce((sum, l) => {
    const p = parseNairaToKobo(l.price)
    const n = Number(l.quantity)
    return p !== null && Number.isInteger(n) ? sum + p * n : sum
  }, 0)

  function save() {
    const out = []
    for (const [i, l] of lines.entries()) {
      const product = products.find((p) => p.id === l.product_id)
      const opt = product?.product_options.find((o) => o.is_required)
      const price = parseNairaToKobo(l.price)
      const qty = Number(l.quantity)
      if (!product || !Number.isInteger(qty) || qty < 1 || price === null || price < 1) {
        setError(`Line ${String(i + 1)}: choose a product, a whole quantity and a price.`)
        return
      }
      if (opt && !l.option) {
        setError(`Line ${String(i + 1)}: choose the ${opt.label.toLowerCase()}.`)
        return
      }
      out.push({
        product_id: product.id,
        quantity: qty,
        unit_price_kobo: price,
        ...(opt ? { options: { [opt.code]: l.option } } : {}),
      })
    }
    if (note.trim().length < 3 || !validUntil) {
      setError('Add what the quotation includes and the date it is valid until.')
      return
    }
    setError(null)
    onSave(out, note.trim(), validUntil)
  }

  return (
    <form
      className="space-y-3 rounded-xl bg-cream p-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <p className="font-semibold">
        Price each line. These exact prices are kept for the order; delivery is added at checkout.
        Outside the Lagos delivery area, orders above 8 kg cannot be checked out online (they need a
        manual delivery quote), so a quotation for another state cannot yet be ordered online.
      </p>
      {lines.map((l, i) => {
        const product = products.find((p) => p.id === l.product_id)
        const opt = product?.product_options.find((o) => o.is_required)
        return (
          <div key={i} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <AdminField label={`Product ${String(i + 1)}`}>
              <Select
                value={l.product_id}
                onChange={(e) => {
                  update(i, { product_id: e.target.value, option: '' })
                }}
              >
                <option value="">Choose…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (retail {formatNaira(p.unit_price_kobo)})
                  </option>
                ))}
              </Select>
            </AdminField>
            <AdminField label={opt ? opt.label : 'Option'}>
              <Select
                disabled={!opt}
                value={l.option}
                onChange={(e) => {
                  update(i, { option: e.target.value })
                }}
              >
                <option value="">{opt ? 'Choose…' : 'None'}</option>
                {opt?.product_option_values
                  .filter((v) => v.is_active)
                  .map((v) => (
                    <option key={v.code} value={v.code}>
                      {v.label}
                    </option>
                  ))}
              </Select>
            </AdminField>
            <AdminField label="Quantity">
              <TextInput
                inputMode="numeric"
                value={l.quantity}
                onChange={(e) => {
                  update(i, { quantity: e.target.value })
                }}
              />
            </AdminField>
            <AdminField label="Price each (₦)">
              <TextInput
                inputMode="decimal"
                value={l.price}
                onChange={(e) => {
                  update(i, { price: e.target.value })
                }}
              />
            </AdminField>
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Remove line ${String(i + 1)}`}
              disabled={lines.length === 1}
              onClick={() => {
                setLines((ls) => ls.filter((_, n) => n !== i))
              }}
            >
              Remove
            </Button>
          </div>
        )
      })}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          setLines((ls) => [...ls, { product_id: '', quantity: '', option: '', price: '' }])
        }}
      >
        Add a line
      </Button>
      <p className="font-bold">Products total: {formatNaira(total)}</p>
      <AdminField label="What the quotation includes (the business sees this)">
        <TextArea
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
          }}
        />
      </AdminField>
      <AdminField label="Valid until">
        <TextInput
          type="date"
          value={validUntil}
          onChange={(e) => {
            setValidUntil(e.target.value)
          }}
        />
      </AdminField>
      {error && (
        <p role="alert" className="font-semibold text-brand-deep">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button size="sm" type="submit">
          Send quotation
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Pricing
// ---------------------------------------------------------------------------

interface CategoryRow {
  code: string
  name: string
  unit_singular: string
  unit_plural: string
  min_quantity: number
  is_enabled: boolean
  products: { name: string; unit_price_kobo: number } | null
  wholesale_tiers: {
    min_quantity: number
    max_quantity: number | null
    discount_kobo_per_unit: number
  }[]
}

function Pricing() {
  const auth = useAuth()
  const canEdit = auth.hasRole('super_admin')
  const data = useAsync(
    () =>
      rowsOf<CategoryRow>(
        requireSupabase()
          .from('wholesale_categories')
          .select(
            'code, name, unit_singular, unit_plural, min_quantity, is_enabled, products(name, unit_price_kobo), wholesale_tiers(min_quantity, max_quantity, discount_kobo_per_unit)',
          )
          .order('sort_order'),
      ),
    [],
  )
  const { run, view } = useRun(data.reload)
  return (
    <div className="space-y-4">
      {view}
      {data.status === 'loading' && <Spinner label="Loading pricing" />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data?.map((c) => (
        <CategoryEditor key={`${c.code}${JSON.stringify(c)}`} c={c} canEdit={canEdit} run={run} />
      ))}
    </div>
  )
}

interface TierDraft {
  min: string
  max: string
  discount: string
}

function CategoryEditor({
  c,
  canEdit,
  run,
}: {
  c: CategoryRow
  canEdit: boolean
  run: (p: Promise<unknown>, ok: string) => void
}) {
  const retail = c.products?.unit_price_kobo ?? 0
  const sorted = [...c.wholesale_tiers].sort((a, b) => a.min_quantity - b.min_quantity)
  const [min, setMin] = useState(String(c.min_quantity))
  const [enabled, setEnabled] = useState(c.is_enabled)
  const [tiers, setTiers] = useState<TierDraft[]>(
    sorted.map((t) => ({
      min: String(t.min_quantity),
      max: t.max_quantity === null ? '' : String(t.max_quantity),
      discount: String(t.discount_kobo_per_unit / 100),
    })),
  )
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<unknown[] | null>(null)
  const set = (i: number, patch: Partial<TierDraft>) => {
    setTiers((ts) => ts.map((t, n) => (n === i ? { ...t, ...patch } : t)))
  }

  function review() {
    const out = []
    for (const [i, t] of tiers.entries()) {
      const lo = Number(t.min)
      const hi = t.max.trim() === '' ? null : Number(t.max)
      const d = parseNairaToKobo(t.discount)
      if (!Number.isInteger(lo) || (hi !== null && !Number.isInteger(hi)) || d === null) {
        setError(`Tier ${String(i + 1)}: enter whole quantities and a discount in naira.`)
        return
      }
      out.push({ min_quantity: lo, max_quantity: hi, discount_kobo_per_unit: d })
    }
    if (!/^\d+$/.test(min) || reason.trim().length < 3) {
      setError('Enter the minimum as a whole number and a reason for the change.')
      return
    }
    setError(null)
    setConfirming(out)
  }

  return (
    <form
      className="space-y-3 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10"
      noValidate
      onSubmit={(e) => {
        // Enter in a field reviews the change; saving still needs the confirmation.
        e.preventDefault()
        if (canEdit) review()
      }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{c.products?.name ?? c.name}</h2>
        <StatusBadge tone={c.is_enabled ? 'success' : 'neutral'}>
          {c.is_enabled ? 'Sold wholesale' : 'Not sold wholesale'}
        </StatusBadge>
      </div>
      <p className="text-ink-muted">
        Retail price {formatNaira(retail)} per {c.unit_singular}. Wholesale minimum {c.min_quantity}{' '}
        {c.unit_plural}.
      </p>
      <table className="w-full max-w-2xl">
        <caption className="sr-only">Price tiers for {c.name}</caption>
        <thead>
          <tr className="text-left text-ink-muted">
            <th scope="col" className="py-1">
              From
            </th>
            <th scope="col" className="py-1">
              To (empty = no limit)
            </th>
            <th scope="col" className="py-1">
              Discount per {c.unit_singular} (₦)
            </th>
            <th scope="col" className="py-1 text-right">
              Business price
            </th>
          </tr>
        </thead>
        <tbody>
          {tiers.map((t, i) => {
            const d = parseNairaToKobo(t.discount)
            return (
              <tr key={i}>
                <td className="py-1 pr-2">
                  {canEdit ? (
                    <TextInput
                      aria-label={`Tier ${String(i + 1)} from`}
                      value={t.min}
                      onChange={(e) => {
                        set(i, { min: e.target.value })
                      }}
                    />
                  ) : (
                    t.min
                  )}
                </td>
                <td className="py-1 pr-2">
                  {canEdit ? (
                    <TextInput
                      aria-label={`Tier ${String(i + 1)} to`}
                      value={t.max}
                      onChange={(e) => {
                        set(i, { max: e.target.value })
                      }}
                    />
                  ) : (
                    t.max || 'no limit'
                  )}
                </td>
                <td className="py-1 pr-2">
                  {canEdit ? (
                    <TextInput
                      aria-label={`Tier ${String(i + 1)} discount`}
                      value={t.discount}
                      onChange={(e) => {
                        set(i, { discount: e.target.value })
                      }}
                    />
                  ) : (
                    formatNaira(d ?? 0)
                  )}
                </td>
                <td className="py-1 text-right tabular-nums">
                  {d === null ? '—' : formatNaira(retail - d)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {canEdit && (
        <div className="space-y-3 border-t border-stone pt-3">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setTiers((ts) => [...ts, { min: '', max: '', discount: '' }])
              }}
            >
              Add a tier
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={tiers.length <= 1}
              onClick={() => {
                setTiers((ts) => ts.slice(0, -1))
              }}
            >
              Remove the last tier
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <AdminField label={`Wholesale minimum (${c.unit_plural})`}>
              <TextInput
                inputMode="numeric"
                value={min}
                onChange={(e) => {
                  setMin(e.target.value)
                }}
              />
            </AdminField>
            <AdminField label="Sold wholesale">
              <Select
                value={enabled ? 'yes' : 'no'}
                onChange={(e) => {
                  setEnabled(e.target.value === 'yes')
                }}
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </AdminField>
            <AdminField label="Reason for the change">
              <TextInput
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                }}
              />
            </AdminField>
          </div>
          <Button size="sm" type="submit">
            Save pricing
          </Button>
          {error && (
            <p role="alert" className="font-semibold text-brand-deep">
              {error}
            </p>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirming !== null}
        title={`Change wholesale pricing for ${c.products?.name ?? c.name}?`}
        confirmLabel="Save pricing"
        onCancel={() => {
          setConfirming(null)
        }}
        onConfirm={() => {
          run(
            callRpc('admin_set_wholesale_category', {
              p_code: c.code,
              p_min_quantity: Number(min),
              p_enabled: enabled,
              p_tiers: confirming,
              p_reason: reason.trim(),
            }),
            'Wholesale pricing saved.',
          )
          setConfirming(null)
        }}
      >
        <p>
          New wholesale orders use these prices immediately. Orders already placed and agreed
          quotations keep theirs.
        </p>
        <p>Reason: “{reason.trim()}”</p>
      </ConfirmDialog>
    </form>
  )
}
