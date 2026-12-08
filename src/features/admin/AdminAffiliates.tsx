import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { StatusBadge, type BadgeTone } from '../../components/StatusBadge'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import { AdminField, AdminTitle, TextInput } from './admin-ui'
import { PLATFORMS } from '../affiliate/affiliate-platforms'

interface AffiliateRow {
  id: string
  email: string
  full_name: string | null
  phone_e164: string | null
  status: 'pending' | 'rejected' | 'active' | 'suspended' | 'terminated'
  current_level: number
  applied_at: string | null
  application_note: string | null
  requested_code: string | null
  primary_platform: string | null
  primary_platform_other: string | null
  primary_profile_url: string | null
  audience_size: number | null
  promotion_plan: string | null
  additional_channels: { platform: string; url: string | null; other: string | null }[]
  review_note: string | null
  approved_at: string | null
  created_at: string
  codes: string[]
  attributed_orders: number
  balances: Record<'pending' | 'locked' | 'available' | 'withdrawn' | 'reversed', number>
}

const statusTone: Record<AffiliateRow['status'], BadgeTone> = {
  pending: 'warning',
  active: 'success',
  suspended: 'warning',
  rejected: 'neutral',
  terminated: 'danger',
}

const VIEWS = {
  pending: { label: 'To review', match: (s: AffiliateRow['status']) => s === 'pending' },
  active: { label: 'Active', match: (s: AffiliateRow['status']) => s === 'active' },
  suspended: { label: 'Suspended', match: (s: AffiliateRow['status']) => s === 'suspended' },
  closed: {
    label: 'Rejected or ended',
    match: (s: AffiliateRow['status']) => s === 'rejected' || s === 'terminated',
  },
  all: { label: 'All', match: () => true },
} as const
type View = keyof typeof VIEWS

const statusLabel: Record<AffiliateRow['status'], string> = {
  pending: 'Pending review',
  rejected: 'Rejected',
  active: 'Active',
  suspended: 'Suspended',
  terminated: 'Terminated',
}

/**
 * Affiliate applications and accounts. Finance can view; only a super admin
 * can approve, reject or change status (enforced again by the database).
 */
export function AdminAffiliates() {
  const auth = useAuth()
  const canManage = auth.hasRole('super_admin')
  const list = useAsync(() => callRpc<AffiliateRow[]>('admin_list_affiliates'), [])
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [view, setView] = useState<View | null>(null)
  const pending = list.data?.filter((a) => a.status === 'pending').length ?? 0
  const current: View = view ?? (pending > 0 ? 'pending' : 'all')
  const shown = list.data?.filter((a) => VIEWS[current].match(a.status)) ?? []

  function run(action: Promise<unknown>, success: string) {
    action
      .then(() => {
        setMessage({ ok: true, text: success })
        list.reload()
      })
      .catch((e: unknown) => {
        setMessage({ ok: false, text: e instanceof Error ? e.message : 'Action failed' })
      })
  }

  return (
    <div className="space-y-6">
      <AdminTitle
        description={
          <>
            The people who promote the shop: review applications, issue referral codes and manage
            their status. Their earnings are on the{' '}
            <Link to="/admin/commissions" className="font-semibold underline underline-offset-4">
              Commissions
            </Link>{' '}
            page. Payouts are not open yet.
          </>
        }
      >
        Affiliates
      </AdminTitle>
      {message && (
        <div role={message.ok ? 'status' : 'alert'}>
          <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>
        </div>
      )}
      {list.status === 'loading' && <Spinner label="Loading affiliates" />}
      {list.status === 'error' && <Notice tone="error">{list.error}</Notice>}
      {list.data && (
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={current === v}
              onClick={() => {
                setView(v)
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                current === v ? 'bg-ink text-cream' : 'bg-surface text-ink ring-1 ring-ink/15'
              }`}
            >
              {VIEWS[v].label}{' '}
              <span className="opacity-70">
                {list.data.filter((a) => VIEWS[v].match(a.status)).length}
              </span>
            </button>
          ))}
        </div>
      )}
      {list.data && shown.length === 0 && (
        <EmptyState title={current === 'pending' ? 'No applications to review' : 'Nobody here'}>
          {current === 'pending'
            ? 'New applications from customers appear here.'
            : 'No affiliates have this status.'}
        </EmptyState>
      )}
      {shown.length > 0 && (
        <ul className="space-y-3">
          {shown.map((a) => (
            <AffiliateCard
              key={a.id}
              affiliate={a}
              canManage={canManage}
              onReview={(approve, code, reason) => {
                run(
                  callRpc('admin_review_affiliate', {
                    p_affiliate_id: a.id,
                    p_approve: approve,
                    p_code: code || null,
                    p_reason: reason || null,
                  }),
                  approve ? `Approved ${a.email}.` : `Rejected ${a.email}.`,
                )
              }}
              onLevel={(level, reason) => {
                run(
                  callRpc('admin_set_affiliate_level', {
                    p_affiliate_id: a.id,
                    p_level: level,
                    p_reason: reason,
                  }),
                  `${a.email} is now Level ${String(level)}.`,
                )
              }}
              onStatus={(status, reason) => {
                run(
                  callRpc('admin_set_affiliate_status', {
                    p_affiliate_id: a.id,
                    p_status: status,
                    p_reason: reason,
                  }),
                  `${a.email} is now ${statusLabel[status].toLowerCase()}.`,
                )
              }}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function AffiliateCard({
  affiliate: a,
  canManage,
  onReview,
  onStatus,
  onLevel,
}: {
  affiliate: AffiliateRow
  canManage: boolean
  onLevel: (level: number, reason: string) => void
  onReview: (approve: boolean, code: string, reason: string) => void
  onStatus: (status: AffiliateRow['status'], reason: string) => void
}) {
  const [code, setCode] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{
    title: string
    body: string
    label: string
    run: () => void
  } | null>(null)
  const needReason = (then: () => void) => {
    if (reason.trim().length < 3) {
      setError('Add a short reason first (at least 3 characters).')
      return
    }
    setError(null)
    then()
  }

  return (
    <li className="space-y-3 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p>
          <strong className="text-base">{a.full_name ?? a.email}</strong>{' '}
          {a.full_name && <span className="text-ink-muted">{a.email}</span>}
          {a.phone_e164 && <span className="text-ink-muted"> · {a.phone_e164}</span>}
        </p>
        <StatusBadge tone={statusTone[a.status]}>
          {statusLabel[a.status]}
          {a.status === 'active' && ` · Level ${String(a.current_level)}`}
        </StatusBadge>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-ink-soft sm:grid-cols-2">
        <div>
          <dt className="inline font-semibold">Applied: </dt>
          <dd className="inline">
            {a.applied_at ? formatLagosDateTime(a.applied_at) : 'Created by admin'}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">Referral code: </dt>
          <dd className="inline">
            {a.codes.length > 0
              ? a.codes.join(', ')
              : a.requested_code
                ? `requested ${a.requested_code}`
                : 'none'}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">Orders referred: </dt>
          <dd className="inline">{a.attributed_orders}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Commission earned: </dt>
          <dd className="inline">
            {formatNaira(a.balances.pending + a.balances.locked + a.balances.available)} (not yet
            paid out)
            {a.balances.withdrawn > 0 && ` · paid out ${formatNaira(a.balances.withdrawn)}`}
          </dd>
        </div>
        {a.review_note && (
          <div>
            <dt className="inline font-semibold">Review note: </dt>
            <dd className="inline">{a.review_note}</dd>
          </div>
        )}
      </dl>
      <ApplicationDetails a={a} />
      {a.status === 'active' && (
        <LevelPanel affiliate={a} canManage={canManage} onLevel={onLevel} />
      )}
      {canManage && ['pending', 'active', 'suspended'].includes(a.status) && (
        <div className="grid gap-3 border-t border-stone pt-3 sm:grid-cols-2">
          {a.status === 'pending' && (
            <AdminField label="Referral code (optional)">
              <TextInput
                value={code}
                placeholder={a.requested_code ?? 'Generate'}
                onChange={(e) => {
                  setCode(e.target.value)
                }}
              />
            </AdminField>
          )}
          <AdminField
            label={
              a.status === 'pending'
                ? 'Note (required to reject)'
                : 'Reason (required to change status)'
            }
          >
            <TextInput
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
              }}
            />
          </AdminField>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            {a.status === 'pending' && (
              <>
                <Button
                  size="sm"
                  onClick={() => {
                    onReview(true, code.trim(), reason.trim())
                  }}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    needReason(() => {
                      setConfirm({
                        title: `Reject ${a.full_name ?? a.email}?`,
                        body: 'They will not get a referral code. They can see your note.',
                        label: 'Reject application',
                        run: () => {
                          onReview(false, '', reason.trim())
                        },
                      })
                    })
                  }}
                >
                  Reject
                </Button>
              </>
            )}
            {a.status === 'active' && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  needReason(() => {
                    setConfirm({
                      title: `Suspend ${a.full_name ?? a.email}?`,
                      body: 'Their referral code stops earning commission until you reinstate them. Commission already earned is kept.',
                      label: 'Suspend',
                      run: () => {
                        onStatus('suspended', reason.trim())
                      },
                    })
                  })
                }}
              >
                Suspend
              </Button>
            )}
            {a.status === 'suspended' && (
              <Button
                size="sm"
                onClick={() => {
                  needReason(() => {
                    onStatus('active', reason.trim())
                  })
                }}
              >
                Reinstate
              </Button>
            )}
            {a.status !== 'pending' && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  needReason(() => {
                    setConfirm({
                      title: `End ${a.full_name ?? a.email}’s membership permanently?`,
                      body: 'This is final: they cannot be reinstated and their code stops earning. Their commission history is kept.',
                      label: 'End permanently',
                      run: () => {
                        onStatus('terminated', reason.trim())
                      },
                    })
                  })
                }}
              >
                End membership (final)
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="font-semibold text-brand-deep sm:col-span-2">
              {error}
            </p>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        confirmLabel={confirm?.label}
        // Only rejecting, suspending and ending use this dialog: never confirmed by Enter.
        destructive
        onCancel={() => {
          setConfirm(null)
        }}
        onConfirm={() => {
          confirm?.run()
          setConfirm(null)
        }}
      >
        <p>{confirm?.body}</p>
        <p>Reason: “{reason.trim()}”</p>
      </ConfirmDialog>
    </li>
  )
}

interface LevelProgress {
  qualifying_sales_kobo: number
  progression_enabled: boolean
  levels: { level: number; name: string; min_qualifying_sales_kobo: number }[]
  history: { from_level: number | null; to_level: number; reason: string; created_at: string }[]
}

/** Qualifying sales, level history and (super admin) a manual level change. */
function LevelPanel({
  affiliate: a,
  canManage,
  onLevel,
}: {
  affiliate: AffiliateRow
  canManage: boolean
  onLevel: (level: number, reason: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [level, setLevel] = useState(a.current_level)
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState(false)
  const p = useAsync(
    () =>
      open
        ? callRpc<LevelProgress>('admin_affiliate_level_progress', { p_affiliate_id: a.id })
        : Promise.resolve(null),
    [open, a.current_level],
  )
  return (
    <details
      className="rounded-lg bg-cream p-3"
      onToggle={(e) => {
        setOpen(e.currentTarget.open)
      }}
    >
      <summary className="cursor-pointer font-semibold text-ink">
        Level {a.current_level}: sales and history
      </summary>
      {p.data && (
        <div className="mt-3 space-y-3">
          <p>
            Qualifying sales: <strong>{formatNaira(p.data.qualifying_sales_kobo)}</strong> (
            {p.data.levels
              .map((l) => `${l.name} from ${formatNaira(l.min_qualifying_sales_kobo)}`)
              .join(', ')}
            ).{' '}
            {p.data.progression_enabled
              ? 'Affiliates move up automatically.'
              : 'Automatic level changes are off until the owner approves what counts as a qualifying sale.'}
          </p>
          <ul className="space-y-1 text-ink-soft">
            {p.data.history.map((h, i) => (
              <li key={i}>
                {formatLagosDateTime(h.created_at)}:{' '}
                {h.from_level === null ? 'Joined at' : `Level ${String(h.from_level)} →`} Level{' '}
                {h.to_level}. {h.reason}
              </li>
            ))}
          </ul>
          {canManage && (
            <div className="flex flex-wrap items-end gap-2">
              <AdminField label="New level">
                <select
                  className="rounded-lg border border-ink/20 bg-surface px-3 py-2"
                  value={level}
                  onChange={(e) => {
                    setLevel(Number(e.target.value))
                  }}
                >
                  {p.data.levels.map((l) => (
                    <option key={l.level} value={l.level}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </AdminField>
              <AdminField label="Reason">
                <TextInput
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value)
                  }}
                />
              </AdminField>
              <Button
                size="sm"
                variant="secondary"
                disabled={level === a.current_level || reason.trim().length < 3}
                onClick={() => {
                  setConfirming(true)
                }}
              >
                Change level
              </Button>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title={`Move ${a.full_name ?? a.email} to Level ${String(level)}?`}
        confirmLabel="Change level"
        onCancel={() => {
          setConfirming(false)
        }}
        onConfirm={() => {
          setConfirming(false)
          onLevel(level, reason.trim())
        }}
      >
        <p>Commission on new orders uses the new level. Orders already placed keep theirs.</p>
        <p>Reason: “{reason.trim()}”</p>
      </ConfirmDialog>
    </details>
  )
}

const platformLabel = (platform: string | null, other: string | null) =>
  platform === 'other'
    ? `Other: ${other ?? '(not described)'}`
    : (PLATFORMS.find((p) => p.value === platform)?.label ?? platform ?? '')

function ChannelLink({ url }: { url: string | null }) {
  if (!url) return null
  return (
    <>
      {' · '}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="font-semibold break-all underline underline-offset-4"
      >
        {url}
      </a>
    </>
  )
}

/** What the applicant told us (older applications have only a note). */
function ApplicationDetails({ a }: { a: AffiliateRow }) {
  if (!a.primary_platform && !a.application_note) return null
  return (
    <div className="space-y-1 rounded-lg bg-cream p-3">
      {a.primary_platform && (
        <dl className="space-y-1">
          <div>
            <dt className="inline font-semibold">Main platform: </dt>
            <dd className="inline">
              {platformLabel(a.primary_platform, a.primary_platform_other)}
              <ChannelLink url={a.primary_profile_url} />
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold">Audience: </dt>
            <dd className="inline">
              {a.audience_size === null ? 'not given' : a.audience_size.toLocaleString('en-NG')}
            </dd>
          </div>
          {a.additional_channels.length > 0 && (
            <div>
              <dt className="font-semibold">Other platforms:</dt>
              <dd>
                <ul className="list-disc pl-5">
                  {a.additional_channels.map((c, i) => (
                    <li key={i}>
                      {platformLabel(c.platform, c.other)}
                      <ChannelLink url={c.url} />
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
          {a.promotion_plan && (
            <div>
              <dt className="font-semibold">How they will promote us:</dt>
              <dd className="whitespace-pre-line">{a.promotion_plan}</dd>
            </div>
          )}
        </dl>
      )}
      {a.application_note && <p className="whitespace-pre-line">{a.application_note}</p>}
    </div>
  )
}
