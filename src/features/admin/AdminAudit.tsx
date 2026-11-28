import { useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { requireSupabase } from '../../lib/supabase'
import { AdminTitle, TextInput } from './admin-ui'

interface AuditRow {
  id: number
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  before_data: unknown
  after_data: unknown
  reason: string | null
  created_at: string
}

export function AdminAudit() {
  const log = useAsync(async () => {
    const { data, error } = await requireSupabase()
      .from('admin_audit_log')
      .select('*')
      .order('id', { ascending: false })
      .limit(200)
    if (error) throw error
    return data as AuditRow[]
  }, [])

  return (
    <div>
      <AdminTitle>Audit log</AdminTitle>
      {log.status === 'loading' && <Spinner />}
      {log.status === 'error' && <Notice tone="error">{log.error}</Notice>}
      {log.data && (
        <ul className="divide-y divide-stone rounded-xl border border-stone bg-white text-sm">
          {log.data.map((row) => (
            <li key={row.id} className="p-3">
              <details>
                <summary className="cursor-pointer">
                  <strong>{row.action}</strong> {row.entity_type}{' '}
                  {row.entity_id ? `· ${row.entity_id.slice(0, 8)}` : ''}
                  <span className="text-ink-muted">
                    {' '}
                    · {formatLagosDateTime(row.created_at)} ·{' '}
                    {row.actor_id ? `by ${row.actor_id.slice(0, 8)}` : 'system'}
                    {row.reason ? ` · ${row.reason}` : ''}
                  </span>
                </summary>
                <pre className="mt-2 overflow-x-auto rounded bg-cream p-2 text-xs">
                  {JSON.stringify({ before: row.before_data, after: row.after_data }, null, 2)}
                </pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface Setting {
  key: string
  value: unknown
  description: string
  approval_status: string
  updated_at: string
}

function SettingRow({ setting, onSaved }: { setting: Setting; onSaved: () => void }) {
  const [value, setValue] = useState(JSON.stringify(setting.value))
  const [message, setMessage] = useState<string | null>(null)

  async function save() {
    let parsed: unknown
    try {
      parsed = JSON.parse(value)
    } catch {
      setMessage('Value must be valid JSON, e.g. 30 or "first_touch".')
      return
    }
    const { error } = await requireSupabase()
      .from('app_settings')
      .update({ value: parsed })
      .eq('key', setting.key)
    setMessage(error ? error.message : 'Saved.')
    if (!error) onSaved()
  }

  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <code className="font-semibold">{setting.key}</code>
        <span
          className={`rounded px-2 py-0.5 text-xs ${setting.approval_status === 'confirmed' ? 'bg-green-50 text-success' : 'bg-amber-100 text-warning'}`}
        >
          {setting.approval_status.replaceAll('_', ' ')}
        </span>
      </div>
      <p className="text-sm text-ink-muted">{setting.description}</p>
      <div className="flex flex-wrap gap-2">
        <TextInput
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
          }}
          className="max-w-xs font-mono"
        />
        <Button size="sm" variant="secondary" onClick={() => void save()}>
          Save
        </Button>
        {message && <span className="self-center text-sm">{message}</span>}
      </div>
    </li>
  )
}

export function AdminSettings() {
  const settings = useAsync(async () => {
    const { data, error } = await requireSupabase().from('app_settings').select('*').order('key')
    if (error) throw error
    return data as Setting[]
  }, [])

  return (
    <div>
      <AdminTitle>Settings</AdminTitle>
      <Notice tone="warning">
        Settings marked proposed or pending need owner approval before production use.
      </Notice>
      {settings.status === 'loading' && <Spinner />}
      {settings.status === 'error' && <Notice tone="error">{settings.error}</Notice>}
      {settings.data && (
        <ul className="mt-4 divide-y divide-stone rounded-xl border border-stone bg-white">
          {settings.data.map((s) => (
            <SettingRow key={s.key} setting={s} onSaved={settings.reload} />
          ))}
        </ul>
      )}
    </div>
  )
}
