import { useState } from 'react'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { normaliseNgPhone } from '../../lib/phone'
import { requireSupabase } from '../../lib/supabase'
import { AdminField, AdminTitle, TextInput } from './admin-ui'

interface Restriction {
  id: string
  phone_e164: string | null
  customer_id: string | null
  is_restricted: boolean
  updated_at: string
}
interface RestrictionEvent {
  id: number
  restriction_id: string
  previous_state: boolean | null
  new_state: boolean
  reason: string
  actor_id: string | null
  created_at: string
}

export function AdminPod() {
  const data = useAsync(async () => {
    const client = requireSupabase()
    const [restrictions, events] = await Promise.all([
      client.from('pod_restrictions').select('*').order('updated_at', { ascending: false }),
      client
        .from('pod_restriction_events')
        .select('*')
        .order('id', { ascending: false })
        .limit(200),
    ])
    if (restrictions.error) throw restrictions.error
    if (events.error) throw events.error
    return {
      restrictions: restrictions.data as Restriction[],
      events: events.data as RestrictionEvent[],
    }
  }, [])
  const [phone, setPhone] = useState('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirm, setConfirm] = useState<{ restricted: boolean; phone: string } | null>(null)

  function review(restricted: boolean, phoneValue = phone) {
    if (!normaliseNgPhone(phoneValue)) {
      setMessage({ ok: false, text: 'Enter a valid Nigerian phone number.' })
      return
    }
    if (reason.trim().length < 3) {
      setMessage({ ok: false, text: 'Add a short reason first.' })
      return
    }
    setConfirm({ restricted, phone: phoneValue })
  }

  async function apply(restricted: boolean, phoneValue = phone) {
    if (!normaliseNgPhone(phoneValue)) {
      setMessage({ ok: false, text: 'Enter a valid Nigerian phone number.' })
      return
    }
    const { error } = await requireSupabase().rpc('admin_set_pod_restriction', {
      p_phone: phoneValue,
      p_customer_id: null,
      p_restricted: restricted,
      p_reason: reason,
    })
    setMessage(
      error
        ? { ok: false, text: error.message }
        : {
            ok: true,
            text: restricted
              ? 'Restriction recorded for this phone number.'
              : 'Pay on Delivery reinstated for this phone number.',
          },
    )
    if (!error) {
      setReason('')
      data.reload()
    }
  }

  return (
    <div className="space-y-6">
      <AdminTitle description="Record customers who should not be offered Pay on Delivery, for example after refused deliveries. Restricted customers can always pay online.">
        Pay on Delivery restrictions
      </AdminTitle>
      <Notice tone="warning" title="Recorded, not yet enforced">
        Restrictions are kept with their history, but they do not block anyone until the owner
        decides how customers should be recognised (by account, or by account or phone). See
        Settings → Pay on Delivery restrictions.
      </Notice>
      <form
        aria-labelledby="pod-form-title"
        className="grid gap-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
        }}
      >
        <h2 id="pod-form-title" className="text-lg font-bold text-ink sm:col-span-2">
          Restrict or reinstate a customer
        </h2>
        <AdminField label="Phone number">
          <TextInput
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value)
            }}
            placeholder="0803 123 4567"
          />
        </AdminField>
        <AdminField label="Reason (required)">
          <TextInput
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
            }}
          />
        </AdminField>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button
            variant="danger"
            onClick={() => {
              review(true)
            }}
          >
            Restrict Pay on Delivery
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              review(false)
            }}
          >
            Reinstate Pay on Delivery
          </Button>
          {message && (
            <span
              className={
                message.ok
                  ? 'self-center text-sm text-success'
                  : 'self-center text-sm text-brand-deep'
              }
            >
              {message.text}
            </span>
          )}
        </div>
      </form>
      {data.status === 'loading' && <Spinner />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data && (
        <div
          className="overflow-x-auto rounded-xl bg-surface ring-1 ring-ink/10"
          tabIndex={0}
          role="region"
          aria-label="Recorded restrictions"
        >
          <table className="w-full text-sm">
            <thead className="bg-cream text-left text-xs text-ink-muted uppercase">
              <tr>
                <th className="p-3">Customer</th>
                <th className="p-3">Status</th>
                <th className="p-3">History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone">
              {data.data.restrictions.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="p-3">{r.phone_e164 ?? 'Signed-in customer account'}</td>
                  <td className="p-3 font-semibold">
                    {r.is_restricted ? 'Restricted' : 'Allowed'}
                  </td>
                  <td className="p-3">
                    <ul className="space-y-1 text-xs">
                      {data.data.events
                        .filter((e) => e.restriction_id === r.id)
                        .map((e) => (
                          <li key={e.id}>
                            {e.new_state ? 'Restricted' : 'Reinstated'} · {e.reason} ·{' '}
                            {formatLagosDateTime(e.created_at)}
                          </li>
                        ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.data.restrictions.length === 0 && (
            <p className="p-4 text-ink-muted">No restrictions recorded.</p>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.restricted ? 'Restrict Pay on Delivery?' : 'Reinstate Pay on Delivery?'}
        confirmLabel={confirm?.restricted ? 'Restrict' : 'Reinstate'}
        destructive={confirm?.restricted === true}
        onCancel={() => {
          setConfirm(null)
        }}
        onConfirm={() => {
          if (confirm) void apply(confirm.restricted, confirm.phone)
          setConfirm(null)
        }}
      >
        <p>
          Phone <strong>{confirm?.phone}</strong>. Reason: “{reason.trim()}”. The change is kept in
          this customer’s history.
        </p>
      </ConfirmDialog>
    </div>
  )
}
