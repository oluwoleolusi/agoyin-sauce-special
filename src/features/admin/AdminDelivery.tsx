import { useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { requireSupabase } from '../../lib/supabase'
import { AdminField, AdminTitle, TextInput, Toggle } from './admin-ui'

interface Zone {
  id: string
  code: string
  name: string
  description: string | null
  states: string[]
  is_active: boolean
  pod_enabled: boolean
  requires_confirmation: boolean
  delivery_method: 'doorstep' | 'waybill'
  transit_min: number | null
  transit_max: number | null
  transit_unit: 'hours' | 'working_days' | null
}
interface Rate {
  id: string
  zone_id: string
  fee_kobo: number
  valid_from: string
  valid_to: string | null
}
interface Area {
  id: string
  state: string
  area_label: string
  status: string
  zone_id: string | null
  pod_enabled: boolean | null
  requires_confirmation: boolean
}

function ZoneCard({
  zone,
  rates,
  onChanged,
}: {
  zone: Zone
  rates: Rate[]
  onChanged: () => void
}) {
  const current = rates.find((r) => r.valid_to === null)
  const [fee, setFee] = useState('')
  const [reason, setReason] = useState('')
  const [states, setStates] = useState(zone.states.join(', '))
  const [transit, setTransit] = useState({
    min: zone.transit_min === null ? '' : String(zone.transit_min),
    max: zone.transit_max === null ? '' : String(zone.transit_max),
    unit: zone.transit_unit ?? 'working_days',
  })
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function update(patch: Partial<Zone>) {
    const { error } = await requireSupabase().from('delivery_zones').update(patch).eq('id', zone.id)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Saved.' })
    if (!error) onChanged()
  }

  async function setRate() {
    const kobo = parseNairaToKobo(fee)
    if (kobo === null) {
      setMessage({ ok: false, text: 'Enter a fee in naira.' })
      return
    }
    const { error } = await requireSupabase().rpc('admin_set_delivery_rate', {
      p_zone_id: zone.id,
      p_fee_kobo: kobo,
      p_reason: reason,
    })
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Rate updated.' })
    if (!error) {
      setFee('')
      setReason('')
      onChanged()
    }
  }

  return (
    <article className="space-y-4 rounded-xl border border-stone bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{zone.name}</h2>
          <p className="text-xs text-ink-muted">
            {zone.code}
            {zone.requires_confirmation ? ' · awaiting operational confirmation' : ''}
          </p>
        </div>
        <p className="text-lg font-bold">{current ? formatNaira(current.fee_kobo) : 'No rate'}</p>
      </div>
      <div className="flex flex-wrap gap-5">
        <Toggle
          label="Zone active"
          checked={zone.is_active}
          onChange={(v) => void update({ is_active: v })}
        />
        <Toggle
          label="Pay on Delivery enabled"
          checked={zone.pod_enabled}
          onChange={(v) => void update({ pod_enabled: v })}
        />
        <Toggle
          label="Requires confirmation"
          checked={zone.requires_confirmation}
          onChange={(v) => void update({ requires_confirmation: v })}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <AdminField label="States covered (comma-separated)">
          <TextInput
            value={states}
            onChange={(e) => {
              setStates(e.target.value)
            }}
            className="min-w-64"
          />
        </AdminField>
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            void update({
              states: states
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        >
          Save states
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <AdminField label="Delivery method">
          <select
            className="rounded-lg border border-ink/15 bg-white px-3 py-2"
            value={zone.delivery_method}
            onChange={(e) =>
              void update({ delivery_method: e.target.value as Zone['delivery_method'] })
            }
          >
            <option value="doorstep">Doorstep delivery</option>
            <option value="waybill">Waybill to customer’s terminal</option>
          </select>
        </AdminField>
        <AdminField label="Typical delivery time (from – to)">
          <span className="flex gap-2">
            <TextInput
              inputMode="numeric"
              value={transit.min}
              onChange={(e) => {
                setTransit({ ...transit, min: e.target.value })
              }}
              className="w-16"
              aria-label="From"
            />
            <TextInput
              inputMode="numeric"
              value={transit.max}
              onChange={(e) => {
                setTransit({ ...transit, max: e.target.value })
              }}
              className="w-16"
              aria-label="To"
            />
            <select
              className="rounded-lg border border-ink/15 bg-white px-3 py-2"
              value={transit.unit}
              aria-label="Unit"
              onChange={(e) => {
                setTransit({ ...transit, unit: e.target.value as 'hours' | 'working_days' })
              }}
            >
              <option value="hours">hours</option>
              <option value="working_days">working days</option>
            </select>
          </span>
        </AdminField>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const min = Number.parseInt(transit.min, 10)
            const max = Number.parseInt(transit.max, 10)
            if (transit.min === '' && transit.max === '') {
              void update({ transit_min: null, transit_max: null, transit_unit: null })
            } else if (Number.isInteger(min) && Number.isInteger(max) && min >= 0 && max >= min) {
              void update({ transit_min: min, transit_max: max, transit_unit: transit.unit })
            } else {
              setMessage({ ok: false, text: 'Enter whole numbers, with “to” at least “from”.' })
            }
          }}
        >
          Save delivery time
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <AdminField label="New fee (₦)">
          <TextInput
            value={fee}
            onChange={(e) => {
              setFee(e.target.value)
            }}
            className="w-32"
          />
        </AdminField>
        <AdminField label="Reason">
          <TextInput
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
            }}
          />
        </AdminField>
        <Button size="sm" onClick={() => void setRate()}>
          Change rate
        </Button>
      </div>
      {message && (
        <p className={message.ok ? 'text-sm text-success' : 'text-sm text-brand-deep'}>
          {message.text}
        </p>
      )}
      {rates.length > 1 && (
        <details className="text-xs text-ink-muted">
          <summary className="cursor-pointer">Rate history</summary>
          <ul className="mt-2 space-y-1">
            {rates.map((r) => (
              <li key={r.id}>
                {formatNaira(r.fee_kobo)} from {formatLagosDateTime(r.valid_from)}
                {r.valid_to ? ` to ${formatLagosDateTime(r.valid_to)}` : ' (current)'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  )
}

export function AdminDelivery() {
  const data = useAsync(async () => {
    const client = requireSupabase()
    const [zones, rates, areas] = await Promise.all([
      client.from('delivery_zones').select('*').order('sort_order'),
      client.from('delivery_rates').select('*').order('valid_from', { ascending: false }),
      client.from('delivery_area_overrides').select('*').order('state'),
    ])
    for (const r of [zones, rates, areas]) if (r.error) throw r.error
    return { zones: zones.data as Zone[], rates: rates.data as Rate[], areas: areas.data as Area[] }
  }, [])

  return (
    <div className="space-y-6">
      <AdminTitle>Delivery zones & Pay on Delivery</AdminTitle>
      <Notice>
        Destinations are only orderable online when a zone or area override covers them. Use the
        Abuja zone’s “Pay on Delivery enabled” switch when stock is physically available in Abuja.
      </Notice>
      {data.status === 'loading' && <Spinner />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data && (
        <>
          {data.data.zones.map((z) => (
            <ZoneCard
              key={z.id}
              zone={z}
              rates={data.data.rates.filter((r) => r.zone_id === z.id)}
              onChanged={data.reload}
            />
          ))}
          <section className="rounded-xl border border-stone bg-white p-4 text-sm">
            <h2 className="mb-2 text-lg font-semibold">Area overrides</h2>
            <ul className="space-y-1">
              {data.data.areas.map((a) => (
                <li key={a.id}>
                  {a.area_label}, {a.state} · {a.status} · zone{' '}
                  {data.data.zones.find((z) => z.id === a.zone_id)?.name ?? '—'} · POD{' '}
                  {a.pod_enabled === null ? 'inherits zone' : a.pod_enabled ? 'on' : 'off'}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
