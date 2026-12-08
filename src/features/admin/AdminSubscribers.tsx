import { useState } from 'react'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { AdminField, AdminTitle, Select, TextInput } from './admin-ui'

interface Subscription {
  id: string
  address: string
  status: 'subscribed' | 'unsubscribed'
  source: string
  customer_id: string | null
  consented_at: string | null
  unsubscribed_at: string | null
  consent_version: string | null
  created_at: string
}

interface SubscriptionEvent {
  id: number
  subscription_id: string
  action: string
  source: string
  consent_version: string | null
  detail: Record<string, unknown> | null
  created_at: string
}

const sourceLabel: Record<string, string> = {
  homepage: 'Homepage',
  footer: 'Footer',
  account: 'Account page',
  registration: 'Account registration',
  checkout: 'Checkout',
  unsubscribe_link: 'Unsubscribe link',
  admin: 'Admin',
}

/**
 * Email marketing subscribers and their consent history (super admin; RLS).
 * Admins can unsubscribe someone on request but cannot subscribe anyone.
 */
export function AdminSubscribers() {
  const data = useAsync(async () => {
    const client = requireSupabase()
    const [subscriptions, events] = await Promise.all([
      rowsOf<Subscription>(
        client
          .from('marketing_subscriptions')
          .select(
            'id, address, status, source, customer_id, consented_at, unsubscribed_at, consent_version, created_at',
          )
          .eq('channel', 'email')
          .order('created_at', { ascending: false })
          .limit(1000),
      ),
      rowsOf<SubscriptionEvent>(
        client
          .from('marketing_subscription_events')
          .select('id, subscription_id, action, source, consent_version, detail, created_at')
          .order('id', { ascending: true })
          .limit(5000),
      ),
    ])
    return { subscriptions, events }
  }, [])
  const [filter, setFilter] = useState<'all' | 'subscribed' | 'unsubscribed'>('subscribed')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [confirmFor, setConfirmFor] = useState<Subscription | null>(null)
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const all = data.data?.subscriptions ?? []
  const counts = {
    subscribed: all.filter((s) => s.status === 'subscribed').length,
    unsubscribed: all.filter((s) => s.status === 'unsubscribed').length,
  }
  const visible = all.filter(
    (s) =>
      (filter === 'all' || s.status === filter) && s.address.includes(search.trim().toLowerCase()),
  )

  return (
    <div className="space-y-6">
      <AdminTitle description="People who agreed to receive news and offers by email, with the record of when and how they agreed. No marketing email is sent yet; order emails never depend on these choices.">
        Email subscribers
      </AdminTitle>
      {message && (
        <div role={message.ok ? 'status' : 'alert'}>
          <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>
        </div>
      )}
      {data.status === 'loading' && <Spinner />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data && (
        <>
          <p className="text-sm text-ink-muted">
            <strong className="text-ink">{counts.subscribed}</strong> subscribed ·{' '}
            <strong className="text-ink">{counts.unsubscribed}</strong> unsubscribed
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <AdminField label="Show">
              <Select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value as typeof filter)
                }}
              >
                <option value="subscribed">Subscribed</option>
                <option value="unsubscribed">Unsubscribed</option>
                <option value="all">All</option>
              </Select>
            </AdminField>
            <AdminField label="Search email">
              <TextInput
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                }}
              />
            </AdminField>
          </div>
          {visible.length === 0 && <p className="text-ink-muted">No contacts match.</p>}
          <ul className="divide-y divide-ink/10 rounded-xl bg-surface text-sm ring-1 ring-ink/10">
            {visible.map((s) => (
              <li key={s.id} className="space-y-2 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold break-all">{s.address}</span>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-semibold ${s.status === 'subscribed' ? 'bg-green-50 text-success' : 'bg-cream text-ink-muted'}`}
                  >
                    {s.status === 'subscribed' ? 'Subscribed' : 'Unsubscribed'}
                  </span>
                </div>
                <p className="text-ink-muted">
                  {s.status === 'subscribed' && s.consented_at
                    ? `Since ${formatLagosDateTime(s.consented_at)}`
                    : s.unsubscribed_at
                      ? `Unsubscribed ${formatLagosDateTime(s.unsubscribed_at)}`
                      : ''}
                  {' · '}First source: {sourceLabel[s.source] ?? s.source}
                  {s.customer_id ? ' · Has an account' : ' · Guest'}
                </p>
                <button
                  type="button"
                  aria-expanded={open === s.id}
                  className="text-xs font-semibold underline"
                  onClick={() => {
                    setOpen(open === s.id ? null : s.id)
                    setReason('')
                  }}
                >
                  {open === s.id ? 'Hide consent history' : 'Consent history and actions'}
                </button>
                {open === s.id && (
                  <div className="space-y-3 rounded-lg bg-cream p-3">
                    <ol className="space-y-1 text-xs">
                      {data.data.events
                        .filter((e) => e.subscription_id === s.id)
                        .map((e) => (
                          <li key={e.id}>
                            {formatLagosDateTime(e.created_at)} ·{' '}
                            <strong>
                              {e.action === 'subscribed' ? 'Subscribed' : 'Unsubscribed'}
                            </strong>{' '}
                            via {sourceLabel[e.source] ?? e.source}
                            {e.consent_version && ` · consent wording ${e.consent_version}`}
                            {e.detail?.prechecked === true && ' · box was pre-ticked'}
                            {typeof e.detail?.reason === 'string' && ` · ${e.detail.reason}`}
                          </li>
                        ))}
                    </ol>
                    {s.status === 'subscribed' && (
                      <div className="flex flex-wrap items-end gap-2">
                        <AdminField label="Reason (required)">
                          <TextInput
                            value={reason}
                            onChange={(e) => {
                              setReason(e.target.value)
                            }}
                          />
                        </AdminField>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            if (reason.trim().length < 3) {
                              setMessage({ ok: false, text: 'Add a short reason first.' })
                              return
                            }
                            setConfirmFor(s)
                          }}
                        >
                          Unsubscribe
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <ConfirmDialog
        open={confirmFor !== null}
        title={`Unsubscribe ${confirmFor?.address ?? ''}?`}
        confirmLabel="Unsubscribe"
        destructive
        onCancel={() => {
          setConfirmFor(null)
        }}
        onConfirm={() => {
          const s = confirmFor
          setConfirmFor(null)
          if (!s) return
          callRpc('admin_unsubscribe_marketing', {
            p_subscription_id: s.id,
            p_reason: reason,
          })
            .then(() => {
              setMessage({ ok: true, text: `Unsubscribed ${s.address}.` })
              data.reload()
            })
            .catch((e: unknown) => {
              setMessage({
                ok: false,
                text: e instanceof Error ? e.message : 'Could not unsubscribe.',
              })
            })
        }}
      >
        <p>
          They will not receive marketing email. This is recorded in their consent history with your
          reason; only they can subscribe again.
        </p>
      </ConfirmDialog>
    </div>
  )
}
