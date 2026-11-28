import { useState } from 'react'
import { Button } from '../../components/Button'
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
        : { ok: true, text: restricted ? 'POD restricted.' : 'POD reinstated.' },
    )
    if (!error) {
      setReason('')
      data.reload()
    }
  }

  return (
    <div className="space-y-6">
      <AdminTitle>Pay on Delivery restrictions</AdminTitle>
      <Notice>
        Pay on Delivery is offered to every customer delivering to a POD-enabled zone, guest or
        signed in. Restrictions recorded here are kept with their history, but they only block POD
        once the owner chooses a matching policy (the “pod_restriction_matching” setting, currently
        “not_enforced”). Restricted customers can always pay online.
      </Notice>
      <form
        className="grid gap-4 rounded-xl border border-stone bg-white p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
        }}
      >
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
          <Button variant="danger" onClick={() => void apply(true)}>
            Restrict POD
          </Button>
          <Button variant="secondary" onClick={() => void apply(false)}>
            Reinstate POD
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
        <div className="overflow-x-auto rounded-xl border border-stone bg-white">
          <table className="w-full text-sm">
            <thead className="bg-cream text-left text-xs text-ink-muted uppercase">
              <tr>
                <th className="p-3">Subject</th>
                <th className="p-3">State</th>
                <th className="p-3">History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone">
              {data.data.restrictions.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="p-3">{r.phone_e164 ?? `Account ${r.customer_id ?? ''}`}</td>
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
    </div>
  )
}
