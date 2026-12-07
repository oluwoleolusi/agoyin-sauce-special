import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc } from '../../lib/supabase'

type Bucket = 'pending' | 'locked' | 'available' | 'withdrawn' | 'reversed'
type Stage = 'awaiting_payment' | 'paid' | 'completed' | 'cancelled' | 'refunded'

interface DashboardData {
  status: string
  current_level: number
  codes: { code: string; is_active: boolean }[]
  visits: { recorded: number; new_referrals: number; first_recorded_at: string | null }
  orders: {
    order_number: string
    placed_at: string
    stage: Stage
    lines: {
      product: string
      units: number
      unit_label: string
      amount_kobo: number
      bucket: Bucket | null
    }[]
  }[]
  adjustments: { created_at: string; amount_kobo: number; note: string }[]
  balances: Record<Bucket, number>
  withdrawals_enabled: boolean
}

const BUCKETS: { key: Bucket; label: string; meaning: string }[] = [
  {
    key: 'pending',
    label: 'Pending',
    meaning:
      'The order is placed but payment is not confirmed yet (for Pay on Delivery: until the cash is collected).',
  },
  {
    key: 'locked',
    label: 'Locked',
    meaning: 'Payment is confirmed. It becomes available when the whole order is completed.',
  },
  {
    key: 'available',
    label: 'Available',
    meaning: 'The order is completed and paid. This is your earned balance.',
  },
  { key: 'withdrawn', label: 'Paid out', meaning: 'Sent to you.' },
  {
    key: 'reversed',
    label: 'Reversed',
    meaning: 'The order was cancelled or refunded, so this commission is not payable.',
  },
]

const STAGE_LABELS: Record<Stage, string> = {
  awaiting_payment: 'Awaiting payment',
  paid: 'Paid, in progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
}

const bucketLabel = (b: Bucket | null) => BUCKETS.find((x) => x.key === b)?.label ?? 'Not recorded'

/**
 * The affiliate's own programme data from my_affiliate_dashboard(): no
 * customer names, contacts or addresses ever reach this screen.
 */
export function AffiliateDashboard({ active }: { active: boolean }) {
  const dash = useAsync(() => callRpc<DashboardData | null>('my_affiliate_dashboard'), [])

  if (dash.status === 'loading') return <p className="text-sm text-ink-muted">Loading…</p>
  if (dash.status === 'error' || !dash.data) {
    return (
      <Notice tone="warning">
        Your referral figures are unavailable right now. Please try again later.
      </Notice>
    )
  }
  const d = dash.data
  const activeCodes = d.codes.filter((c) => c.is_active)

  return (
    <div className="space-y-6">
      {active && activeCodes.map((c) => <ReferralLink key={c.code} code={c.code} />)}

      <LevelProgress />

      <section className="space-y-3">
        <h2 className="text-title">Commission by status</h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {BUCKETS.filter((b) => b.key !== 'withdrawn').map((b) => (
            <div key={b.key} className="rounded-2xl bg-stone/60 p-4">
              <dt className="text-sm font-semibold text-ink">{b.label}</dt>
              <dd className="mt-1 font-display text-xl font-bold text-ink tabular-nums">
                {formatNaira(d.balances[b.key])}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-y border-ink/10 py-3">
          <p className="text-sm">
            <span className="font-semibold text-ink">Paid out to you: </span>
            <span className="font-bold text-ink tabular-nums">
              {formatNaira(d.balances.withdrawn)}
            </span>
          </p>
          <p className="text-sm text-ink-muted">
            {d.withdrawals_enabled
              ? 'Withdrawals are open.'
              : 'Payouts are not open yet. Available commission is earned but has not been paid; it stays in your balance until the payout terms are published.'}
          </p>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-title">Referral activity</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-stone/60 p-3">
            <dt className="text-sm font-semibold text-ink">Recorded visits</dt>
            <dd className="text-lg font-bold text-ink">{d.visits.recorded}</dd>
          </div>
          <div className="rounded-2xl bg-stone/60 p-3">
            <dt className="text-sm font-semibold text-ink">New visitors credited to you</dt>
            <dd className="text-lg font-bold text-ink">{d.visits.new_referrals}</dd>
          </div>
          <div className="rounded-2xl bg-stone/60 p-3">
            <dt className="text-sm font-semibold text-ink">Orders credited to you</dt>
            <dd className="text-lg font-bold text-ink">{d.orders.length}</dd>
          </div>
        </dl>
        <p className="text-xs text-ink-muted">
          A visit is recorded when someone opens your link and our site loads in their browser
          (repeat visits by the same person within an hour count once). Link previews, blocked
          scripts and visits before your link was approved are not counted, so this is a minimum,
          not an exact click count.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-title">Orders and commission</h2>
        {d.orders.length === 0 ? (
          <p className="text-sm text-ink-soft">No orders have been credited to your link yet.</p>
        ) : (
          <ul className="space-y-3">
            {d.orders.map((o) => (
              <li key={o.order_number} className="rounded-2xl bg-stone/60 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-bold text-ink">{o.order_number}</p>
                  <p className="text-sm text-ink-soft">
                    {formatLagosDateTime(o.placed_at)} · {STAGE_LABELS[o.stage]}
                  </p>
                </div>
                {o.lines.length === 0 ? (
                  <p className="mt-2 text-sm text-ink-soft">
                    No commission on this order (the products in it do not earn commission).
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-ink/10 text-sm">
                    {o.lines.map((l, i) => (
                      <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                        <span>
                          {l.product} × {l.units} {l.unit_label}
                        </span>
                        <span className="font-semibold text-ink">
                          {formatNaira(l.amount_kobo)} · {bucketLabel(l.bucket)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        {d.adjustments.length > 0 && (
          <div className="rounded-2xl bg-stone/60 p-4 text-sm">
            <p className="font-bold text-ink">Adjustments</p>
            <ul className="mt-1 space-y-1">
              {d.adjustments.map((a, i) => (
                <li key={i}>
                  {formatLagosDateTime(a.created_at)}: {formatNaira(a.amount_kobo)}. {a.note}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <details className="rounded-2xl bg-stone/60 p-4 text-sm">
        <summary className="cursor-pointer font-bold text-ink">What the statuses mean</summary>
        <dl className="mt-3 space-y-2">
          {BUCKETS.map((b) => (
            <div key={b.key}>
              <dt className="font-semibold text-ink">{b.label}</dt>
              <dd className="text-ink-soft">{b.meaning}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-ink-soft">
          Commission is calculated when the order is placed, from the rates then in force. See the{' '}
          <Link to="/affiliate-terms" className="underline underline-offset-4">
            affiliate programme terms (draft)
          </Link>
          .
        </p>
      </details>
    </div>
  )
}

interface Progress {
  current_level: number
  qualifying_sales_kobo: number
  progression_enabled: boolean
  levels: { level: number; name: string; min_qualifying_sales_kobo: number }[]
}

/** Level and qualifying sales from my_affiliate_level_progress(). */
function LevelProgress() {
  const p = useAsync(() => callRpc<Progress | null>('my_affiliate_level_progress'), [])
  if (!p.data) return null
  const d = p.data
  const next = d.levels.find((l) => l.level > d.current_level)
  return (
    <section className="space-y-2 rounded-2xl bg-stone/60 p-4">
      <h2 className="text-title">Your level</h2>
      <p className="text-sm text-ink">
        <strong>Level {d.current_level}</strong> · Qualifying sales{' '}
        <strong className="tabular-nums">{formatNaira(d.qualifying_sales_kobo)}</strong>
        {next && (
          <>
            {' '}
            of {formatNaira(next.min_qualifying_sales_kobo)} for {next.name}
          </>
        )}
      </p>
      {next && (
        <div
          role="progressbar"
          aria-label={`Progress to ${next.name}`}
          aria-valuemin={0}
          aria-valuemax={next.min_qualifying_sales_kobo}
          aria-valuenow={Math.min(d.qualifying_sales_kobo, next.min_qualifying_sales_kobo)}
          className="h-2 overflow-hidden rounded-full bg-ink/10"
        >
          <div
            className="h-full bg-brand"
            style={{
              width: `${String(Math.min(100, (100 * d.qualifying_sales_kobo) / next.min_qualifying_sales_kobo))}%`,
            }}
          />
        </div>
      )}
      <p className="text-xs text-ink-muted">
        Qualifying sales are the product totals (not delivery) of completed, paid orders credited to
        your link. Cancelled and refunded orders do not count.{' '}
        {d.progression_enabled
          ? 'You move up automatically when you reach the next threshold.'
          : 'Automatic level changes are not switched on yet; your level is reviewed by the team.'}
      </p>
    </section>
  )
}

function ReferralLink({ code }: { code: string }) {
  const link = `${window.location.origin}/?ref=${encodeURIComponent(code)}`
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-2 rounded-2xl bg-stone/60 p-4">
      <p className="text-sm">
        Code: <strong className="tracking-wide text-ink">{code}</strong>
      </p>
      <p className="font-mono text-sm break-all text-ink">{link}</p>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          void navigator.clipboard.writeText(link).then(() => {
            setCopied(true)
          })
        }}
      >
        {copied ? 'Copied' : 'Copy link'}
      </Button>
      <span role="status" className="sr-only">
        {copied ? 'Link copied' : ''}
      </span>
    </div>
  )
}
