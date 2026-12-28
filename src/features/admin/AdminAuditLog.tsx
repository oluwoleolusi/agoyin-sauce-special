import { useEffect, useState } from 'react'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc } from '../../lib/supabase'
import { AdminField, AdminTitle, Select, TextInput } from './admin-ui'
import {
  AUDIT_CATEGORIES,
  changedFields,
  describeEvent,
  formatAuditValue,
  humanise,
  type AuditEvent,
} from './audit-format'

const PAGE = 50

interface Filters {
  category: string
  actor: string
  from: string
  to: string
  search: string
}

const EMPTY: Filters = { category: '', actor: '', from: '', to: '', search: '' }

function Detail({ event }: { event: AuditEvent }) {
  const changes = changedFields(event)
  return (
    <div className="space-y-3 pt-3 text-sm">
      {event.reason && (
        <p>
          <span className="font-semibold text-ink">Reason: </span>
          {event.reason}
        </p>
      )}
      {changes.length > 0 ? (
        <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          {changes.map((c) => (
            <div key={c.field} className="contents">
              <dt className="font-semibold text-ink capitalize">{humanise(c.field)}</dt>
              <dd className="min-w-0 break-words text-ink-soft">
                {(event.action === 'update' || event.action.endsWith('_updated')) &&
                event.before ? (
                  <>
                    <span className="line-through decoration-ink/40">
                      {formatAuditValue(c.field, c.before, formatNaira)}
                    </span>{' '}
                    → <strong>{formatAuditValue(c.field, c.after, formatNaira)}</strong>
                  </>
                ) : (
                  formatAuditValue(c.field, c.after ?? c.before, formatNaira)
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-ink-muted">No field changes were recorded for this event.</p>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer font-semibold text-ink-muted">Technical details</summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-stone/50 p-3 break-all whitespace-pre-wrap">
          {JSON.stringify(
            {
              record: `${event.entity_type} ${event.entity_id ?? ''}`,
              before: event.before,
              after: event.after,
            },
            null,
            2,
          )}
        </pre>
      </details>
    </div>
  )
}

/**
 * The audit log: immutable history, readable. Filtering and paging happen in
 * admin_audit_feed() (finance and super admins only).
 */
export function AdminAuditLog() {
  const [draft, setDraft] = useState<Filters>(EMPTY)
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'more' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const actors = useAsync(() => callRpc<{ id: string; email: string }[]>('admin_audit_actors'), [])

  // State changes before a request happen in the event handlers; the
  // effect only fetches.
  function load(f: Filters, before: number | null) {
    callRpc<AuditEvent[]>('admin_audit_feed', {
      p_entity_types: AUDIT_CATEGORIES.find((c) => c.value === f.category)?.types ?? null,
      p_actor: f.actor || null,
      p_from: f.from || null,
      p_to: f.to || null,
      p_search: f.search.trim() || null,
      p_before_id: before,
      p_limit: PAGE,
    })
      .then((rows) => {
        setEvents((prev) => (before ? [...prev, ...rows] : rows))
        setHasMore(rows.length === PAGE)
        setState('ready')
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Could not load the audit log.')
        setState('error')
      })
  }

  useEffect(() => {
    load(filters, null)
  }, [filters])

  const set = (k: keyof Filters) => (e: { target: { value: string } }) => {
    setDraft((d) => ({ ...d, [k]: e.target.value }))
  }
  const active = JSON.stringify(filters) !== JSON.stringify(EMPTY)

  return (
    <div className="space-y-6">
      <AdminTitle description="Every change made by staff or the system. Entries cannot be edited or deleted.">
        Audit log
      </AdminTitle>

      <form
        className="grid gap-3 rounded-2xl bg-surface p-4 ring-1 ring-ink/10 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.4fr)_auto] lg:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          setState('loading')
          setFilters({ ...draft })
        }}
      >
        <AdminField label="Category">
          <Select value={draft.category} onChange={set('category')}>
            <option value="">All categories</option>
            {AUDIT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </AdminField>
        <AdminField label="By">
          <Select value={draft.actor} onChange={set('actor')}>
            <option value="">Anyone</option>
            {actors.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.email}
              </option>
            ))}
          </Select>
        </AdminField>
        <AdminField label="From">
          <TextInput type="date" value={draft.from} onChange={set('from')} />
        </AdminField>
        <AdminField label="To">
          <TextInput type="date" value={draft.to} onChange={set('to')} />
        </AdminField>
        <AdminField label="Search">
          <TextInput
            type="search"
            placeholder="Order number, reason, email…"
            value={draft.search}
            onChange={set('search')}
          />
        </AdminField>
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            Apply
          </Button>
          {active && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setDraft(EMPTY)
                setState('loading')
                setFilters({ ...EMPTY })
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </form>

      {state === 'loading' && <Spinner label="Loading the audit log" />}
      {state === 'error' && <Notice tone="error">{error}</Notice>}
      {state !== 'loading' && state !== 'error' && events.length === 0 && (
        <EmptyState title="No entries match">
          {active
            ? 'Try a wider date range or clear the filters.'
            : 'Nothing has been recorded yet.'}
        </EmptyState>
      )}
      {events.length > 0 && state !== 'loading' && (
        <>
          <p className="text-sm text-ink-muted" role="status">
            Showing {events.length} {events.length === 1 ? 'entry' : 'entries'}
            {hasMore ? ' (newest first; load more below)' : ''}.
          </p>
          <ol className="divide-y divide-ink/10 rounded-2xl bg-surface ring-1 ring-ink/10">
            {events.map((e) => (
              <li key={e.id}>
                <details className="group px-4 py-3">
                  <summary className="grid cursor-pointer list-none gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <span className="min-w-0 font-semibold break-words text-ink">
                      <span
                        aria-hidden="true"
                        className="mr-1.5 inline-block text-ink-muted transition-transform group-open:rotate-90"
                      >
                        ›
                      </span>
                      {describeEvent(e)}
                      <span className="ml-2 inline-block rounded-full bg-stone px-2 py-0.5 align-middle text-[0.7rem] font-semibold text-ink-soft">
                        {AUDIT_CATEGORIES.find((c) => c.types.includes(e.entity_type))?.label ??
                          'Other'}
                      </span>
                    </span>
                    <span className="text-sm text-ink-muted sm:text-right">
                      {e.actor_email ?? 'System'} · {formatLagosDateTime(e.created_at)}
                    </span>
                    {e.reason && (
                      <span className="truncate text-sm text-ink-muted sm:col-span-2">
                        {e.reason}
                      </span>
                    )}
                  </summary>
                  <Detail event={e} />
                </details>
              </li>
            ))}
          </ol>
          {hasMore && (
            <Button
              variant="secondary"
              size="sm"
              disabled={state === 'more'}
              onClick={() => {
                setState('more')
                load(filters, events[events.length - 1]?.id ?? null)
              }}
            >
              {state === 'more' ? 'Loading…' : `Load ${String(PAGE)} older entries`}
            </Button>
          )}
        </>
      )}
    </div>
  )
}
