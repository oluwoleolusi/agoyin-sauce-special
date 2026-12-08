import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, ButtonLink } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { StatusBadge } from '../../components/StatusBadge'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { AccountOrders } from '../account/AccountPages'
import { lineKey, type CartLine } from '../cart/pricing'
import { useCatalogue } from '../catalogue/useCatalogue'
import type { Product } from '../catalogue/types'
import type { Quote } from '../checkout/checkout-api'
import { NIGERIAN_STATES, stateLabel } from '../checkout/nigerian-states'
import { isExpired, quoteStatus, type QuoteRow } from './quotes'
import { saveWholesaleOrder } from './wholesale-order'

const field =
  'w-full rounded-2xl border-2 border-ink/15 bg-surface px-4 py-3 text-base text-ink hover:border-ink/35 focus:border-ink focus:ring-4 focus:ring-gold/40 focus:outline-none'

interface Application {
  id: string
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
  created_at: string
}

interface MyBusiness {
  email: string | null
  business: { id: string; business_name: string; status: 'active' | 'suspended' } | null
  application: Application | null
}

const BUSINESS_TYPES = [
  'Restaurant',
  'Retailer or shop',
  'Food vendor',
  'Caterer',
  'Distributor',
  'Other',
]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-ink/10 pt-6">
      <h2 className="text-title">{title}</h2>
      {children}
    </section>
  )
}

/** /account/business: apply, then (once approved) order at wholesale prices. */
export function AccountBusiness() {
  const me = useAsync(() => callRpc<MyBusiness>('my_business'), [])
  return (
    <div className="space-y-6">
      <div className="mb-6 border-b-2 border-ink pb-4">
        <h1 className="text-headline">Business account</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Wholesale prices for restaurants, shops, vendors and other businesses buying larger
          quantities. Your ordinary customer account stays as it is.
        </p>
      </div>
      {me.status === 'loading' && <Spinner label="Loading" />}
      {me.status === 'error' && <Notice tone="error">{me.error}</Notice>}
      {me.data && <BusinessState me={me.data} reload={me.reload} />}
    </div>
  )
}

function BusinessState({ me, reload }: { me: MyBusiness; reload: () => void }) {
  const app = me.application
  if (me.business?.status === 'active') return <BusinessHome name={me.business.business_name} />
  if (me.business?.status === 'suspended') {
    return (
      <>
        <Notice tone="warning">
          Your business account is suspended, so wholesale prices and ordering are paused. Please
          contact us. You can still shop at retail prices.
        </Notice>
        <AccountOrders wholesaleOnly />
      </>
    )
  }
  if (app?.status === 'pending') {
    return (
      <Notice tone="info">
        We received your application for <strong>{app.business_name}</strong> on{' '}
        {formatLagosDateTime(app.created_at)}. Our team reviews every application and will contact
        you. Until it is approved you can shop at retail prices.
      </Notice>
    )
  }
  return (
    <>
      {app?.status === 'more_info_requested' && (
        <Notice tone="warning">
          We need a little more information: “{app.review_note}”. Update your application below and
          send it again.
        </Notice>
      )}
      {app?.status === 'rejected' && (
        <Notice tone="warning">
          Your previous application was not approved: “{app.review_note}”. You may apply again.
        </Notice>
      )}
      <ApplicationForm
        email={me.email}
        previous={app?.status === 'more_info_requested' ? app : null}
        onDone={reload}
      />
    </>
  )
}

function ApplicationForm({
  email,
  previous,
  onDone,
}: {
  email: string | null
  previous: Application | null
  onDone: () => void
}) {
  const [f, setF] = useState({
    business_name: previous?.business_name ?? '',
    applicant_name: previous?.applicant_name ?? '',
    business_type: previous?.business_type ?? '',
    phone: previous?.contact_phone_e164 ?? '',
    state: previous?.state ?? '',
    address: previous?.address ?? '',
    registration_number: previous?.registration_number ?? '',
    supporting_evidence: previous?.supporting_evidence ?? '',
    expected_volume: previous?.expected_volume ?? '',
    note: previous?.note ?? '',
  })
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }))
  }
  const label = (text: string, hint?: string) => (
    <span className="mb-1.5 block font-semibold text-ink">
      {text}
      {hint && <span className="font-normal text-ink-muted"> {hint}</span>}
    </span>
  )

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault()
        setSending(true)
        setError(null)
        callRpc('apply_for_business', { p: f })
          .then(onDone)
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : 'Could not send the application')
          })
          .finally(() => {
            setSending(false)
          })
      }}
    >
      <p className="text-ink-soft sm:col-span-2">
        Tell us about your business. Every application is reviewed by our team before wholesale
        prices are available. A CAC registration number helps but is not required.
      </p>
      <label>
        {label('Business or trading name')}
        <input required className={field} value={f.business_name} onChange={set('business_name')} />
      </label>
      <label>
        {label('Your full name')}
        <input
          required
          className={field}
          autoComplete="name"
          value={f.applicant_name}
          onChange={set('applicant_name')}
        />
      </label>
      <div>
        {label('Email')}
        <p className="py-3 text-ink">{email ?? 'Your account email'}</p>
      </div>
      <label>
        {label('Phone number')}
        <input
          required
          type="tel"
          autoComplete="tel"
          className={field}
          value={f.phone}
          onChange={set('phone')}
        />
      </label>
      <label>
        {label('Type of business')}
        <select required className={field} value={f.business_type} onChange={set('business_type')}>
          <option value="">Choose…</option>
          {BUSINESS_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        {label('State')}
        <select required className={field} value={f.state} onChange={set('state')}>
          <option value="">Choose…</option>
          {NIGERIAN_STATES.map((s) => (
            <option key={s} value={s}>
              {stateLabel(s)}
            </option>
          ))}
        </select>
      </label>
      <label className="sm:col-span-2">
        {label('Business address or location', '(optional)')}
        <input className={field} value={f.address} onChange={set('address')} />
      </label>
      <label>
        {label('CAC registration number', '(if you have one)')}
        <input
          className={field}
          value={f.registration_number}
          onChange={set('registration_number')}
        />
      </label>
      <label>
        {label('Expected quantities', '(optional)')}
        <input
          className={field}
          placeholder="e.g. 50 jars a month"
          value={f.expected_volume}
          onChange={set('expected_volume')}
        />
      </label>
      <label className="sm:col-span-2">
        {label('Evidence of trading', '(optional: website, social media page, shop address)')}
        <input
          className={field}
          value={f.supporting_evidence}
          onChange={set('supporting_evidence')}
        />
      </label>
      <label className="sm:col-span-2">
        {label('Anything else', '(optional)')}
        <textarea rows={3} className={field} value={f.note} onChange={set('note')} />
      </label>
      {error && (
        <p role="alert" className="font-semibold text-brand-deep sm:col-span-2">
          {error}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={sending}>
          {previous ? 'Send updated application' : 'Apply for a business account'}
        </Button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Approved business
// ---------------------------------------------------------------------------

interface Category {
  code: string
  name: string
  product_id: string
  unit_singular: string
  unit_plural: string
  min_quantity: number
}
interface Tier {
  category_code: string
  min_quantity: number
  max_quantity: number | null
  discount_kobo_per_unit: number
}
type WholesaleQuote = Quote & {
  wholesale:
    | {
        category: string
        quantity: number
        minimum: number
        discount_kobo_per_unit: number
        next_tier: { min_quantity: number; discount_kobo_per_unit: number } | null
      }[]
    | null
}

function BusinessHome({ name }: { name: string }) {
  return (
    <>
      <Notice tone="success">
        <strong>{name}</strong> is an approved business account. Wholesale prices below apply only
        when you order through this page.
      </Notice>
      <nav aria-label="Business account" className="flex flex-wrap gap-2 text-sm">
        <a href="#order" className="font-semibold underline underline-offset-4">
          Wholesale order
        </a>
        <a href="#quotes" className="font-semibold underline underline-offset-4">
          Quotations
        </a>
        <a href="#orders" className="font-semibold underline underline-offset-4">
          Wholesale orders
        </a>
      </nav>
      <div id="order">
        <BulkOrder />
      </div>
      <div id="quotes">
        <Quotations />
      </div>
      <div id="orders" className="border-t border-ink/10 pt-6">
        <AccountOrders wholesaleOnly />
      </div>
    </>
  )
}

const tierRange = (t: Tier, unit: string) =>
  t.max_quantity === null
    ? `${t.min_quantity.toLocaleString()}+ ${unit}`
    : `${t.min_quantity.toLocaleString()}–${t.max_quantity.toLocaleString()} ${unit}`

/** One input per product, or per variety (the two bean types share a tier). */
function variantsOf(p: Product): { key: string; label: string; line: CartLine }[] {
  const opt = p.options.find((o) => o.required)
  if (!opt) return [{ key: p.id, label: p.name, line: { productId: p.id, quantity: 0 } }]
  return opt.values.map((v) => {
    const line = { productId: p.id, quantity: 0, options: { [opt.code]: v.code } }
    return { key: lineKey(line), label: v.label, line }
  })
}

function BulkOrder() {
  const navigate = useNavigate()
  const { catalogue } = useCatalogue()
  const data = useAsync(async () => {
    const c = requireSupabase()
    const [categories, tiers] = await Promise.all([
      rowsOf<Category>(
        c
          .from('wholesale_categories')
          .select('code, name, product_id, unit_singular, unit_plural, min_quantity')
          .eq('is_enabled', true)
          .order('sort_order'),
      ),
      rowsOf<Tier>(
        c
          .from('wholesale_tiers')
          .select('category_code, min_quantity, max_quantity, discount_kobo_per_unit')
          .order('min_quantity'),
      ),
    ])
    return { categories, tiers }
  }, [])
  const [qty, setQty] = useState<Record<string, string>>({})
  const [quote, setQuote] = useState<WholesaleQuote | null>(null)
  const [quoteError, setQuoteError] = useState<string | null>(null)

  const products = catalogue?.products ?? []
  const rows =
    data.data?.categories.flatMap((c) => {
      const p = products.find((x) => x.id === c.product_id)
      return p ? [{ c, p, variants: variantsOf(p) }] : []
    }) ?? []
  const lines: CartLine[] = rows.flatMap((r) =>
    r.variants.flatMap((v) => {
      const n = Number(qty[v.key] ?? '')
      return Number.isInteger(n) && n > 0 ? [{ ...v.line, quantity: n }] : []
    }),
  )
  const linesKey = JSON.stringify(lines)

  useEffect(() => {
    if (lines.length === 0) return
    let active = true
    const t = window.setTimeout(() => {
      callRpc<WholesaleQuote>('quote_order', {
        p: {
          pricing_context: 'wholesale',
          items: lines.map((l) => ({
            product_id: l.productId,
            quantity: l.quantity,
            ...(l.options ? { options: l.options } : {}),
          })),
        },
      })
        .then((q) => {
          if (active) {
            setQuote(q)
            setQuoteError(null)
          }
        })
        .catch((e: unknown) => {
          if (active) setQuoteError(e instanceof Error ? e.message : 'Could not price the order')
        })
    }, 350)
    return () => {
      active = false
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- linesKey captures the lines
  }, [linesKey])

  const current = lines.length > 0 ? quote : null
  const problems = (current?.errors ?? []).filter((e) => e.code !== 'delivery_required')
  const canContinue = current !== null && lines.length > 0 && problems.length === 0

  return (
    <Section title="Wholesale order">
      <p className="text-ink-soft">
        Each product has its own minimum and its own price tiers; quantities of different products
        are never added together. Delivery is calculated at checkout. Buying less than a minimum?
        Order it at retail prices in the <Link to="/shop">shop</Link>.
      </p>
      <Notice tone="info">
        Delivery is priced online only in the Lagos delivery area (Lagos, Mowe and Redemption Camp).
        Elsewhere, orders above 8 kg, which includes every wholesale minimum, need a delivery quote,
        so please contact us before ordering.
      </Notice>
      {data.status === 'loading' && <Spinner label="Loading wholesale prices" />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      <div className="space-y-4">
        {rows.map(({ c, p, variants }) => {
          const tiers = data.data?.tiers.filter((t) => t.category_code === c.code) ?? []
          const summary = current?.wholesale?.find((w) => w.category === c.code)
          return (
            <div key={c.code} className="rounded-2xl bg-stone/60 p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold text-ink">{p.name}</h3>
                <p className="text-sm text-ink-soft">
                  Retail {formatNaira(p.unitPriceKobo)} per {c.unit_singular} · wholesale minimum{' '}
                  <strong>
                    {c.min_quantity} {c.unit_plural}
                  </strong>
                </p>
              </div>
              <table className="mt-3 w-full text-sm">
                <caption className="sr-only">Wholesale prices for {p.name}</caption>
                <thead>
                  <tr className="text-left text-ink-muted">
                    <th scope="col" className="py-1 font-semibold">
                      Quantity
                    </th>
                    <th scope="col" className="py-1 text-right font-semibold">
                      Discount per {c.unit_singular}
                    </th>
                    <th scope="col" className="py-1 text-right font-semibold">
                      Business price per {c.unit_singular}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tiers.map((t) => {
                    const on =
                      summary !== undefined &&
                      summary.quantity >= t.min_quantity &&
                      (t.max_quantity === null || summary.quantity <= t.max_quantity)
                    return (
                      <tr
                        key={t.min_quantity}
                        className={on ? 'bg-gold/30 font-semibold text-ink' : ''}
                      >
                        <td className="py-1">
                          {tierRange(t, c.unit_plural)}
                          {on && <span className="sr-only"> (your quantity)</span>}
                        </td>
                        <td className="py-1 text-right tabular-nums">
                          {formatNaira(t.discount_kobo_per_unit)}
                        </td>
                        <td className="py-1 text-right tabular-nums">
                          {formatNaira(p.unitPriceKobo - t.discount_kobo_per_unit)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <div className="mt-3 flex flex-wrap gap-4">
                {variants.map((v) => (
                  <label key={v.key} className="w-40">
                    <span className="mb-1 block text-sm font-semibold text-ink">
                      {variants.length > 1 ? v.label : `Quantity (${c.unit_plural})`}
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      className={field}
                      value={qty[v.key] ?? ''}
                      onChange={(e) => {
                        setQty((q) => ({ ...q, [v.key]: e.target.value }))
                      }}
                    />
                  </label>
                ))}
              </div>
              {summary && (
                <p className="mt-2 text-sm" role="status">
                  {summary.quantity < summary.minimum
                    ? `${String(summary.quantity)} ${c.unit_plural}: add ${String(summary.minimum - summary.quantity)} more to reach the wholesale minimum.`
                    : `${String(summary.quantity)} ${c.unit_plural} at ${formatNaira(p.unitPriceKobo - summary.discount_kobo_per_unit)} each.`}
                  {summary.quantity >= summary.minimum &&
                    summary.next_tier &&
                    ` Order ${String(summary.next_tier.min_quantity - summary.quantity)} more for ${formatNaira(p.unitPriceKobo - summary.next_tier.discount_kobo_per_unit)} each.`}
                </p>
              )}
            </div>
          )
        })}
      </div>

      {quoteError && <Notice tone="error">{quoteError}</Notice>}
      {problems.length > 0 && (
        <Notice tone="warning">
          <ul className="list-disc pl-5">
            {problems.map((e, i) => (
              <li key={i}>{e.message}</li>
            ))}
          </ul>
        </Notice>
      )}
      {current && current.lines.length > 0 && (
        <div className="max-w-md space-y-1.5 rounded-2xl bg-surface p-4 ring-1 ring-ink/10">
          <dl className="space-y-1.5">
            <div className="flex justify-between">
              <dt>At retail prices</dt>
              <dd className="tabular-nums">{formatNaira(current.subtotal_kobo)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Wholesale saving</dt>
              <dd className="tabular-nums">−{formatNaira(current.discount_kobo)}</dd>
            </div>
            <div className="flex justify-between border-t border-ink/15 pt-2 font-bold text-ink">
              <dt>Products total</dt>
              <dd className="tabular-nums">
                {formatNaira(current.subtotal_kobo - current.discount_kobo)}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-ink-muted">Delivery is added at checkout. No VAT is added.</p>
        </div>
      )}
      <Button
        disabled={!canContinue}
        onClick={() => {
          saveWholesaleOrder({ lines })
          void navigate('/business/checkout')
        }}
      >
        Continue to checkout
      </Button>
    </Section>
  )
}

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

export function QuotedLines({ q }: { q: QuoteRow }) {
  if (!q.quoted_lines) return null
  return (
    <ul className="divide-y divide-ink/10 text-sm">
      {q.quoted_lines.map((l, i) => (
        <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
          <span>
            {l.name}
            {Object.values(l.options).length > 0 &&
              ` (${Object.values(l.options).join(', ')})`} × {l.quantity} at{' '}
            {formatNaira(l.unit_price_kobo)}
          </span>
          <span className="font-semibold tabular-nums">{formatNaira(l.line_total_kobo)}</span>
        </li>
      ))}
      <li className="flex justify-between py-1.5 font-bold text-ink">
        <span>Products total (delivery added at checkout)</span>
        <span className="tabular-nums">{formatNaira(q.quoted_total_kobo ?? 0)}</span>
      </li>
    </ul>
  )
}

function Quotations() {
  const navigate = useNavigate()
  const list = useAsync(
    () =>
      rowsOf<QuoteRow>(
        requireSupabase()
          .from('business_quotes')
          .select('*')
          .order('created_at', { ascending: false }),
      ),
    [],
  )
  const [note, setNote] = useState('')
  const [state, setState] = useState('')
  const [neededBy, setNeededBy] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [deciding, setDeciding] = useState<{ q: QuoteRow; accept: boolean } | null>(null)

  const act = (p: Promise<unknown>, ok: string) => {
    p.then(() => {
      setMessage({ ok: true, text: ok })
      list.reload()
    }).catch((e: unknown) => {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Something went wrong' })
    })
  }

  return (
    <Section title="Quotations">
      <p className="text-ink-soft">
        For very large or unusual orders (for example above 1,000 jars, or events), ask us for a
        quotation. Requesting or accepting a quotation does not place an order or take payment.
        Quotations cover products only; delivery follows the note above.
      </p>
      {message && (
        <div role={message.ok ? 'status' : 'alert'}>
          <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>
        </div>
      )}
      <form
        className="grid gap-3 rounded-2xl bg-stone/60 p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          act(
            callRpc('request_business_quote', {
              p_note: note,
              p_items: [],
              p_delivery_state: state || null,
              p_needed_by: neededBy || null,
            }).then(() => {
              setNote('')
            }),
            'Quotation request sent. We will reply here.',
          )
        }}
      >
        <label className="sm:col-span-2">
          <span className="mb-1.5 block font-semibold text-ink">What do you need?</span>
          <textarea
            required
            minLength={10}
            rows={3}
            className={field}
            placeholder="Products, quantities, how often, and anything special"
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
            }}
          />
        </label>
        <label>
          <span className="mb-1.5 block font-semibold text-ink">Delivery state (optional)</span>
          <select
            className={field}
            value={state}
            onChange={(e) => {
              setState(e.target.value)
            }}
          >
            <option value="">Choose…</option>
            {NIGERIAN_STATES.map((s) => (
              <option key={s} value={s}>
                {stateLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block font-semibold text-ink">Needed by (optional)</span>
          <input
            type="date"
            className={field}
            value={neededBy}
            onChange={(e) => {
              setNeededBy(e.target.value)
            }}
          />
        </label>
        <div className="sm:col-span-2">
          <Button type="submit" variant="secondary">
            Request a quotation
          </Button>
        </div>
      </form>

      {list.data?.length === 0 && <p className="text-sm text-ink-soft">No quotations yet.</p>}
      <ul className="space-y-3">
        {list.data?.map((q) => {
          const s = quoteStatus(q)
          return (
            <li key={q.id} className="space-y-2 rounded-2xl bg-surface p-4 ring-1 ring-ink/10">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-bold text-ink">
                  {q.quote_number}{' '}
                  <span className="text-sm font-normal text-ink-muted">
                    requested {formatLagosDateTime(q.created_at)}
                  </span>
                </p>
                <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
              </div>
              <p className="text-sm whitespace-pre-line text-ink-soft">{q.request_note}</p>
              {q.quoted_lines && (
                <div className="rounded-lg bg-cream p-3">
                  <QuotedLines q={q} />
                  {q.response_note && <p className="mt-2 text-sm">{q.response_note}</p>}
                  <p className="mt-1 text-xs text-ink-muted">Valid until {q.valid_until}</p>
                </div>
              )}
              {q.status === 'closed' && q.close_reason && (
                <p className="text-sm">Closed: {q.close_reason}</p>
              )}
              {!isExpired(q) && q.status === 'quoted' && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      setDeciding({ q, accept: true })
                    }}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setDeciding({ q, accept: false })
                    }}
                  >
                    Decline
                  </Button>
                </div>
              )}
              {!isExpired(q) && q.status === 'accepted' && q.quoted_lines && (
                <Button
                  size="sm"
                  onClick={() => {
                    saveWholesaleOrder({
                      quoteId: q.id,
                      lines: (q.quoted_lines ?? []).map((l) => ({
                        productId: l.product_id,
                        quantity: l.quantity,
                        ...(Object.keys(l.options).length > 0 ? { options: l.options } : {}),
                      })),
                    })
                    void navigate('/business/checkout')
                  }}
                >
                  Order this quotation
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <ConfirmDialog
        open={deciding !== null}
        title={
          deciding?.accept
            ? `Accept quotation ${deciding.q.quote_number}?`
            : `Decline quotation ${deciding?.q.quote_number ?? ''}?`
        }
        confirmLabel={deciding?.accept ? 'Accept' : 'Decline'}
        destructive={deciding?.accept === false}
        onCancel={() => {
          setDeciding(null)
        }}
        onConfirm={() => {
          if (!deciding) return
          act(
            callRpc('decide_business_quote', {
              p_quote_id: deciding.q.id,
              p_accept: deciding.accept,
            }),
            deciding.accept
              ? 'Accepted. You can now order it at the quoted prices.'
              : 'Quotation declined.',
          )
          setDeciding(null)
        }}
      >
        <p>
          {deciding?.accept
            ? 'Accepting does not place an order or take payment. You then order it at exactly these prices, before it expires.'
            : 'The quotation will be closed. You can request a new one at any time.'}
        </p>
      </ConfirmDialog>
      <p className="text-sm text-ink-muted">
        Questions?{' '}
        <ButtonLink to="/contact" variant="secondary" size="sm">
          Contact us
        </ButtonLink>
      </p>
    </Section>
  )
}
