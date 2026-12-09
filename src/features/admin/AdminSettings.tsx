import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { StatusBadge } from '../../components/StatusBadge'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { AdminTitle, TextInput, Toggle } from './admin-ui'
import {
  SECTIONS,
  SETTING_DEFS,
  STATUS_LABELS,
  fromInput,
  toDisplay,
  toInput,
  type ApprovalStatus,
  type SettingDef,
} from './settings-config'

interface SettingRow {
  key: string
  value: unknown
  approval_status: ApprovalStatus
  updated_at: string
}

const statusTone = (s: ApprovalStatus) => (s === 'confirmed' ? 'success' : 'warning')

function SettingItem({
  def,
  row,
  onSaved,
}: {
  def: SettingDef
  row: SettingRow
  onSaved: () => void
}) {
  const [input, setInput] = useState(() => toInput(def.kind, row.value))
  const [pending, setPending] = useState<unknown>(undefined)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const fieldId = `setting-${def.key}`
  const helpId = `${fieldId}-help`
  const unchanged = input.trim() === toInput(def.kind, row.value)

  function save(value: unknown) {
    setPending(undefined)
    setSaving(true)
    setMessage(null)
    requireSupabase()
      .from('app_settings')
      .update({ value })
      .eq('key', row.key)
      .select('key')
      .then(({ data, error }) => {
        if (error) setMessage({ ok: false, text: error.message })
        else if (!data.length)
          setMessage({ ok: false, text: 'You do not have permission to change this setting.' })
        else {
          setMessage({ ok: true, text: 'Saved.' })
          onSaved()
        }
        setSaving(false)
      })
  }

  function submit() {
    const parsed = fromInput(def.kind, input)
    if (!parsed.ok) {
      setMessage({ ok: false, text: parsed.error })
      return
    }
    // Unconfirmed settings: say plainly that the change takes effect but the
    // rule stays unapproved.
    if (row.approval_status === 'confirmed') save(parsed.value)
    else setPending(parsed.value)
  }

  return (
    <div className="grid gap-3 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-8">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[0.95rem] font-semibold text-ink">
            {def.kind === 'locked' ? def.label : <label htmlFor={fieldId}>{def.label}</label>}
          </h3>
          <StatusBadge tone={statusTone(row.approval_status)}>
            {STATUS_LABELS[row.approval_status]}
          </StatusBadge>
        </div>
        <p id={helpId} className="mt-1 text-sm text-ink-muted">
          {def.help}
        </p>
        <p className="mt-2 text-sm">
          <span className="text-ink-muted">Current: </span>
          <strong className="text-ink">{toDisplay(def, row.value)}</strong>
          <span className="text-xs text-ink-muted">
            {' '}
            · updated {formatLagosDateTime(row.updated_at)}
          </span>
        </p>
      </div>
      <div className="min-w-0 md:pt-1">
        {def.kind === 'locked' ? (
          <p className="rounded-lg bg-stone/60 px-3 py-2 text-sm text-ink-soft">
            <strong className="text-ink">Not editable here.</strong> {def.lockedReason}
          </p>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <div className="flex items-center gap-2">
              {def.kind === 'naira' && (
                <span aria-hidden="true" className="font-bold text-ink">
                  ₦
                </span>
              )}
              <TextInput
                id={fieldId}
                aria-describedby={helpId}
                type={def.kind === 'email' ? 'email' : 'text'}
                inputMode={def.kind === 'email' ? 'email' : 'numeric'}
                value={input}
                placeholder={def.kind === 'naira' ? 'Not set' : undefined}
                onChange={(e) => {
                  setInput(e.target.value)
                  setMessage(null)
                }}
                className="max-w-[16rem]"
              />
              {(def.kind === 'days' || def.kind === 'minutes') && (
                <span className="text-sm text-ink-muted">{def.kind}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" disabled={saving || unchanged}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
              {!unchanged && (
                <button
                  type="button"
                  className="text-sm font-semibold underline underline-offset-4"
                  onClick={() => {
                    setInput(toInput(def.kind, row.value))
                    setMessage(null)
                  }}
                >
                  Undo
                </button>
              )}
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
        )}
      </div>
      <ConfirmDialog
        open={pending !== undefined}
        title={`Change “${def.label}”?`}
        confirmLabel="Save change"
        onCancel={() => {
          setPending(undefined)
        }}
        onConfirm={() => {
          save(pending)
        }}
      >
        <p>
          New value: <strong>{toDisplay(def, pending)}</strong>.
        </p>
        <p>
          This setting is <strong>{STATUS_LABELS[row.approval_status].toLowerCase()}</strong>. The
          new value is used by the system straight away, but the rule stays{' '}
          {STATUS_LABELS[row.approval_status].toLowerCase()} until the owner approves it.
        </p>
      </ConfirmDialog>
    </div>
  )
}

/**
 * Business settings in plain language. Values are checked again by the
 * database, which also refuses changes to rules awaiting an owner decision.
 */
interface EmailDelivery {
  paused: boolean
  since?: string
  reason?: string
  resumed_at?: string
  queued: number
}

/**
 * External email switch. Resuming skips everything still queued unless the
 * super admin explicitly chooses to send it.
 */
function EmailDeliveryPanel() {
  const status = useAsync(() => callRpc<EmailDelivery>('email_delivery_status'), [])
  const [confirming, setConfirming] = useState(false)
  const [reason, setReason] = useState('')
  const [sendBacklog, setSendBacklog] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const s = status.data
  async function apply() {
    if (!s) return
    if (reason.trim().length < 3) {
      setMessage({ ok: false, text: 'Add a short reason (at least 3 characters).' })
      return
    }
    try {
      if (s.paused) {
        const r = await callRpc<{ skipped: number }>('resume_email_delivery', {
          p_reason: reason.trim(),
          p_send_backlog: sendBacklog,
        })
        setMessage({
          ok: true,
          text: sendBacklog
            ? 'Email delivery resumed; queued emails will be sent.'
            : `Email delivery resumed. ${String(r.skipped)} queued emails were skipped, not sent.`,
        })
      } else {
        await callRpc('pause_email_delivery', { p_reason: reason.trim() })
        setMessage({ ok: true, text: 'Email delivery paused.' })
      }
      setConfirming(false)
      setReason('')
      status.reload()
    } catch (e: unknown) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Not changed.' })
    }
  }
  return (
    <section className="space-y-3 overflow-hidden rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:p-6">
      <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
        Email delivery
      </h2>
      {status.status === 'error' && <Notice tone="error">{status.error}</Notice>}
      {s && (
        <>
          <p className="text-sm">
            {s.paused ? (
              <>
                <strong className="text-brand-deep">Paused</strong>
                {s.since && ` since ${formatLagosDateTime(s.since)}`}
                {s.reason && ` · “${s.reason}”`}. No email is sent; {s.queued} waiting in the queue.
                In-app notifications and dashboards are unaffected.
              </>
            ) : (
              <>
                <strong>On</strong>: order and application emails are sent every minute.
              </>
            )}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setMessage(null)
              setSendBacklog(false)
              setConfirming(true)
            }}
          >
            {s.paused ? 'Resume email delivery' : 'Pause email delivery'}
          </Button>
        </>
      )}
      {message && <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>}
      <ConfirmDialog
        open={confirming}
        destructive={!s?.paused}
        title={s?.paused ? 'Resume email delivery?' : 'Pause email delivery?'}
        confirmLabel={s?.paused ? 'Resume' : 'Pause'}
        onCancel={() => {
          setConfirming(false)
        }}
        onConfirm={apply}
      >
        {s?.paused && (
          <>
            <p>
              By default the {s.queued} emails queued during the pause are skipped and stay on
              record; only new emails are sent.
            </p>
            <Toggle
              label={`Also send the ${String(s.queued)} queued emails`}
              checked={sendBacklog}
              onChange={setSendBacklog}
            />
          </>
        )}
        <label className="block">
          <span className="mb-1 block font-semibold text-ink">Reason (required)</span>
          <TextInput
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
            }}
          />
        </label>
      </ConfirmDialog>
    </section>
  )
}

export function AdminSettings() {
  const settings = useAsync(
    () =>
      rowsOf<SettingRow>(
        requireSupabase().from('app_settings').select('key, value, approval_status, updated_at'),
      ),
    [],
  )

  return (
    <div className="space-y-10">
      <AdminTitle description="Business rules used by the shop. Changes are recorded in the audit log.">
        Settings
      </AdminTitle>
      <div className="flex flex-wrap gap-3 text-sm text-ink-muted">
        <span>
          <StatusBadge tone="success">Confirmed</StatusBadge> approved by the owner
        </span>
        <span>
          <StatusBadge tone="warning">Proposed</StatusBadge> in use, awaiting approval
        </span>
        <span>
          <StatusBadge tone="warning">Pending owner approval</StatusBadge> not decided yet
        </span>
      </div>
      {settings.status === 'loading' && <Spinner label="Loading settings" />}
      {settings.status === 'error' && <Notice tone="error">{settings.error}</Notice>}
      {settings.data &&
        SECTIONS.map((section) => {
          const rows = SETTING_DEFS.filter((d) => d.section === section.id).flatMap((def) => {
            const row = settings.data.find((r) => r.key === def.key)
            return row ? [{ def, row }] : []
          })
          return (
            <section
              key={section.id}
              aria-labelledby={`sec-${section.id}`}
              className="overflow-hidden rounded-2xl bg-surface ring-1 ring-ink/10"
            >
              <div className="border-b border-l-4 border-ink/10 border-l-brand bg-stone/50 px-5 py-5 sm:px-6">
                <h2
                  id={`sec-${section.id}`}
                  className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl"
                >
                  {section.title}
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {section.intro}{' '}
                  {section.id === 'delivery' && (
                    <>
                      <Link
                        to="/admin/delivery"
                        className="font-semibold underline underline-offset-4"
                      >
                        Delivery & POD
                      </Link>{' '}
                      ·{' '}
                      <Link
                        to="/admin/pod-restrictions"
                        className="font-semibold underline underline-offset-4"
                      >
                        POD restrictions
                      </Link>
                    </>
                  )}
                </p>
              </div>
              <div className="divide-y divide-ink/10 px-5 sm:px-6">
                {rows.map(({ def, row }) => (
                  <SettingItem
                    key={`${def.key}:${row.updated_at}`}
                    def={def}
                    row={row}
                    onSaved={settings.reload}
                  />
                ))}
              </div>
            </section>
          )
        })}
      <EmailDeliveryPanel />
      {settings.data && (
        <section className="overflow-hidden rounded-2xl bg-surface ring-1 ring-ink/10">
          <div className="border-l-4 border-l-brand bg-stone/50 px-5 py-5 sm:px-6">
            <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Marketing
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              There are no marketing settings yet. Marketing emails are not being sent: sending
              needs owner approval and the launch email domain. Subscriber consent is managed in{' '}
              <Link to="/admin/subscribers" className="font-semibold underline underline-offset-4">
                Email subscribers
              </Link>
              .
            </p>
          </div>
        </section>
      )}
    </div>
  )
}
