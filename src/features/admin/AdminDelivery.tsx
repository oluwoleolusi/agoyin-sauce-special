import { useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { requireSupabase } from '../../lib/supabase'
import { stateLabel } from '../checkout/nigerian-states'
import { AdminField, AdminTitle, Select, TextInput, Toggle } from './admin-ui'

type Method = 'doorstep' | 'waybill'

interface Zone {
  id: string
  code: string
  name: string
  description: string | null
  is_active: boolean
  pod_enabled: boolean
  requires_confirmation: boolean
  sort_order: number
}
interface Service {
  id: string
  zone_id: string
  method: Method
  is_enabled: boolean
  transit_min: number | null
  transit_max: number | null
  transit_unit: 'hours' | 'working_days' | null
  max_weight_grams: number | null
}
interface Band {
  id: string
  service_id: string
  max_weight_grams: number | null
  fee_kobo: number
  valid_from: string
  valid_to: string | null
}
interface Destination {
  state: string
  zone_id: string | null
  approx_road_distance_km: number | null
  classification_status: 'proposed' | 'approved'
  is_active: boolean
  /** null = use the category's Pay on Delivery setting. */
  pod_enabled: boolean | null
  notes: string | null
}
interface MethodOverride {
  id: string
  state: string
  area_key: string
  method: Method
  is_enabled: boolean
  notes: string | null
}
interface Area {
  id: string
  state: string
  area_label: string
  status: string
  zone_id: string | null
  pod_enabled: boolean | null
  fee_kobo_override: number | null
}

interface DeliveryData {
  zones: Zone[]
  services: Service[]
  bands: Band[]
  destinations: Destination[]
  overrides: MethodOverride[]
  areas: Area[]
}

const methodLabel: Record<Method, string> = {
  doorstep: 'Doorstep delivery',
  waybill: 'Waybill to the customer’s terminal',
}

const kg = (grams: number | null) =>
  grams === null ? '—' : `${String(Math.round(grams / 100) / 10)} kg`

/** "2.5" -> 2500 grams; '' -> null; invalid -> undefined. */
function parseKg(value: string): number | null | undefined {
  const trimmed = value.trim()
  if (trimmed === '') return null
  if (!/^\d+(\.\d{1,3})?$/.test(trimmed)) return undefined
  const grams = Math.round(Number(trimmed) * 1000)
  return grams > 0 ? grams : undefined
}

type Message = { ok: boolean; text: string } | null

function Feedback({ message }: { message: Message }) {
  if (!message) return null
  return (
    <p role="status" className={message.ok ? 'text-sm text-success' : 'text-sm text-brand-deep'}>
      {message.text}
    </p>
  )
}

function ServicePanel({
  service,
  bands,
  onChanged,
}: {
  service: Service
  bands: Band[]
  onChanged: () => void
}) {
  const current = bands
    .filter((b) => b.valid_to === null)
    .sort((a, b) => (a.max_weight_grams ?? Infinity) - (b.max_weight_grams ?? Infinity))
  const [transit, setTransit] = useState({
    min: service.transit_min === null ? '' : String(service.transit_min),
    max: service.transit_max === null ? '' : String(service.transit_max),
    unit: service.transit_unit ?? 'working_days',
  })
  const [maxWeight, setMaxWeight] = useState(
    service.max_weight_grams === null ? '' : String(service.max_weight_grams / 1000),
  )
  const [band, setBand] = useState({ upTo: '', fee: '', reason: '' })
  const [removeReason, setRemoveReason] = useState('')
  const [message, setMessage] = useState<Message>(null)

  async function update(patch: Partial<Service>) {
    const { error } = await requireSupabase()
      .from('delivery_services')
      .update(patch)
      .eq('id', service.id)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Saved.' })
    if (!error) onChanged()
  }

  async function saveBand() {
    const upTo = parseKg(band.upTo)
    const fee = parseNairaToKobo(band.fee)
    if (upTo === undefined) {
      setMessage({
        ok: false,
        text: 'Enter the band limit in kg, or leave it empty for “any weight above”.',
      })
      return
    }
    if (fee === null) {
      setMessage({ ok: false, text: 'Enter a fee in naira.' })
      return
    }
    const { error } = await requireSupabase().rpc('admin_set_rate_band', {
      p_service_id: service.id,
      p_max_weight_grams: upTo,
      p_fee_kobo: fee,
      p_reason: band.reason,
    })
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Band saved.' })
    if (!error) {
      setBand({ upTo: '', fee: '', reason: '' })
      onChanged()
    }
  }

  async function removeBand(id: string) {
    const { error } = await requireSupabase().rpc('admin_remove_rate_band', {
      p_band_id: id,
      p_reason: removeReason,
    })
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Band retired.' })
    if (!error) {
      setRemoveReason('')
      onChanged()
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-stone p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{methodLabel[service.method]}</h3>
        <Toggle
          label={service.is_enabled ? 'Offered to customers' : 'Not offered'}
          checked={service.is_enabled}
          onChange={(v) => void update({ is_enabled: v })}
        />
      </div>

      <table className="w-full text-left text-sm">
        <thead className="text-xs text-ink-muted uppercase">
          <tr>
            <th className="py-1 font-semibold">Estimated weight</th>
            <th className="py-1 font-semibold">Fee</th>
            <th className="py-1">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {current.length === 0 && (
            <tr>
              <td colSpan={3} className="py-2 text-ink-muted">
                No current fee: customers are asked to request a delivery quote.
              </td>
            </tr>
          )}
          {current.map((b, i) => (
            <tr key={b.id} className="border-t border-stone">
              <td className="py-1.5">
                {b.max_weight_grams === null
                  ? i === 0
                    ? 'Any weight'
                    : `Over ${kg(current[i - 1]?.max_weight_grams ?? null)}`
                  : i > 0 && current[i - 1]?.max_weight_grams
                    ? `Over ${kg(current[i - 1]?.max_weight_grams ?? null)}, up to ${kg(b.max_weight_grams)}`
                    : `Up to ${kg(b.max_weight_grams)}`}
              </td>
              <td className="py-1.5 font-semibold">{formatNaira(b.fee_kobo)}</td>
              <td className="py-1.5 text-right">
                <button
                  type="button"
                  className="text-xs font-semibold text-brand-deep underline"
                  onClick={() => void removeBand(b.id)}
                >
                  Retire
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {current.length > 0 && (
        <AdminField label="Reason for retiring a band">
          <TextInput
            value={removeReason}
            onChange={(e) => {
              setRemoveReason(e.target.value)
            }}
          />
        </AdminField>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <AdminField label="Band up to (kg; empty = any weight above)">
          <TextInput
            inputMode="decimal"
            value={band.upTo}
            onChange={(e) => {
              setBand({ ...band, upTo: e.target.value })
            }}
            className="w-28"
          />
        </AdminField>
        <AdminField label="Fee (₦)">
          <TextInput
            value={band.fee}
            onChange={(e) => {
              setBand({ ...band, fee: e.target.value })
            }}
            className="w-28"
          />
        </AdminField>
        <AdminField label="Reason / approval">
          <TextInput
            value={band.reason}
            onChange={(e) => {
              setBand({ ...band, reason: e.target.value })
            }}
          />
        </AdminField>
        <Button size="sm" onClick={() => void saveBand()}>
          Set band fee
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <AdminField label="Maximum weight priced online (kg; empty = none)">
          <TextInput
            inputMode="decimal"
            value={maxWeight}
            onChange={(e) => {
              setMaxWeight(e.target.value)
            }}
            className="w-28"
          />
        </AdminField>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const grams = parseKg(maxWeight)
            if (grams === undefined) {
              setMessage({ ok: false, text: 'Enter the maximum in kg, or leave it empty.' })
            } else {
              void update({ max_weight_grams: grams })
            }
          }}
        >
          Save maximum
        </Button>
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
            <Select
              value={transit.unit}
              aria-label="Unit"
              onChange={(e) => {
                setTransit({ ...transit, unit: e.target.value as 'hours' | 'working_days' })
              }}
              className="w-36"
            >
              <option value="hours">hours</option>
              <option value="working_days">working days</option>
            </Select>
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
      <Feedback message={message} />
      {bands.some((b) => b.valid_to !== null) && (
        <details className="text-xs text-ink-muted">
          <summary className="cursor-pointer">Fee history</summary>
          <ul className="mt-2 space-y-1">
            {bands.map((b) => (
              <li key={b.id}>
                {b.max_weight_grams === null ? 'Open band' : `Up to ${kg(b.max_weight_grams)}`}:{' '}
                {formatNaira(b.fee_kobo)} from {formatLagosDateTime(b.valid_from)}
                {b.valid_to ? ` to ${formatLagosDateTime(b.valid_to)}` : ' (current)'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function CategoryCard({
  zone,
  data,
  onChanged,
}: {
  zone: Zone
  data: DeliveryData
  onChanged: () => void
}) {
  const [message, setMessage] = useState<Message>(null)
  const states = data.destinations.filter((d) => d.zone_id === zone.id)

  async function update(patch: Partial<Zone>) {
    const { error } = await requireSupabase().from('delivery_zones').update(patch).eq('id', zone.id)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Saved.' })
    if (!error) onChanged()
  }

  return (
    <article className="space-y-4 rounded-xl border border-stone bg-white p-4">
      <div>
        <h2 className="text-lg font-semibold">{zone.name}</h2>
        <p className="text-xs text-ink-muted">
          {zone.code}
          {zone.requires_confirmation
            ? ' · customers told arrangements will be confirmed before dispatch'
            : ''}
        </p>
        {zone.description && <p className="mt-1 text-sm text-ink-muted">{zone.description}</p>}
        <p className="mt-1 text-sm">
          {states.length > 0 ? states.map((d) => stateLabel(d.state)).join(', ') : 'No states'}
        </p>
      </div>
      <div className="flex flex-wrap gap-5">
        <Toggle
          label="Category active"
          checked={zone.is_active}
          onChange={(v) => void update({ is_active: v })}
        />
        <Toggle
          label="Pay on Delivery enabled"
          checked={zone.pod_enabled}
          onChange={(v) => void update({ pod_enabled: v })}
        />
        <Toggle
          label="Tell customers we will confirm arrangements"
          checked={zone.requires_confirmation}
          onChange={(v) => void update({ requires_confirmation: v })}
        />
      </div>
      <Feedback message={message} />
      <div className="space-y-3">
        {data.services
          .filter((s) => s.zone_id === zone.id)
          .map((s) => (
            <ServicePanel
              key={s.id}
              service={s}
              bands={data.bands.filter((b) => b.service_id === s.id)}
              onChanged={onChanged}
            />
          ))}
      </div>
    </article>
  )
}

function DestinationsTable({ data, onChanged }: { data: DeliveryData; onChanged: () => void }) {
  const [message, setMessage] = useState<Message>(null)

  async function update(state: string, patch: Partial<Destination>) {
    const { error } = await requireSupabase()
      .from('delivery_destinations')
      .update(patch)
      .eq('state', state)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: `${state} saved.` })
    if (!error) onChanged()
  }

  const sorted = [...data.destinations].sort(
    (a, b) => (a.approx_road_distance_km ?? 0) - (b.approx_road_distance_km ?? 0),
  )
  return (
    <section className="space-y-3 rounded-xl border border-stone bg-white p-4">
      <h2 className="text-lg font-semibold">States and their pricing category</h2>
      <p className="text-sm text-ink-muted">
        Distances are approximate road distances from Lagos to each state capital, for reference
        only; the fee always comes from the category’s rate table. Pay on Delivery can be set per
        state without changing fees: Abuja (FCT) is priced as Standard distance, and its Pay on
        Delivery stays off until enough stock is held in Abuja.
      </p>
      <Feedback message={message} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="text-xs text-ink-muted uppercase">
            <tr>
              <th className="py-1 font-semibold">State</th>
              <th className="py-1 font-semibold">≈ km</th>
              <th className="py-1 font-semibold">Category</th>
              <th className="py-1 font-semibold">Classification</th>
              <th className="py-1 font-semibold">Pay on Delivery</th>
              <th className="py-1 font-semibold">Active</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((d) => (
              <tr key={d.state} className="border-t border-stone">
                <td className="py-1.5" title={d.notes ?? undefined}>
                  {stateLabel(d.state)}
                </td>
                <td className="py-1.5">{d.approx_road_distance_km ?? '—'}</td>
                <td className="py-1.5">
                  <Select
                    aria-label={`Category for ${d.state}`}
                    value={d.zone_id ?? ''}
                    onChange={(e) => void update(d.state, { zone_id: e.target.value || null })}
                  >
                    <option value="">Not priced online</option>
                    {data.zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className="py-1.5">
                  <Select
                    aria-label={`Classification for ${d.state}`}
                    value={d.classification_status}
                    onChange={(e) =>
                      void update(d.state, {
                        classification_status: e.target
                          .value as Destination['classification_status'],
                      })
                    }
                  >
                    <option value="proposed">Proposed</option>
                    <option value="approved">Approved</option>
                  </Select>
                </td>
                <td className="py-1.5">
                  <Select
                    aria-label={`Pay on Delivery for ${d.state}`}
                    value={d.pod_enabled === null ? 'inherit' : d.pod_enabled ? 'on' : 'off'}
                    onChange={(e) =>
                      void update(d.state, {
                        pod_enabled: e.target.value === 'inherit' ? null : e.target.value === 'on',
                      })
                    }
                  >
                    <option value="inherit">As category</option>
                    <option value="on">On</option>
                    <option value="off">Off</option>
                  </Select>
                </td>
                <td className="py-1.5">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    aria-label={`${d.state} active`}
                    checked={d.is_active}
                    onChange={(e) => void update(d.state, { is_active: e.target.checked })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function MethodOverrides({ data, onChanged }: { data: DeliveryData; onChanged: () => void }) {
  const [draft, setDraft] = useState({
    state: '',
    area: '',
    method: 'doorstep' as Method,
    enabled: true,
  })
  const [message, setMessage] = useState<Message>(null)
  const areaKey = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')

  async function add() {
    if (!draft.state) {
      setMessage({ ok: false, text: 'Choose a state.' })
      return
    }
    const { error } = await requireSupabase()
      .from('delivery_method_overrides')
      .upsert(
        {
          state: draft.state,
          area_key: areaKey(draft.area),
          method: draft.method,
          is_enabled: draft.enabled,
        },
        { onConflict: 'state,area_key,method' },
      )
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Saved.' })
    if (!error) onChanged()
  }

  async function remove(id: string) {
    const { error } = await requireSupabase()
      .from('delivery_method_overrides')
      .delete()
      .eq('id', id)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Removed.' })
    if (!error) onChanged()
  }

  return (
    <section className="space-y-3 rounded-xl border border-stone bg-white p-4 text-sm">
      <h2 className="text-lg font-semibold">Turn a method on or off for a state or area</h2>
      <p className="text-ink-muted">
        Overrides the category setting, e.g. enable interstate doorstep delivery in Abuja only once
        stock and local delivery are in place. The method still needs a fee in its category.
      </p>
      {data.overrides.length > 0 && (
        <ul className="space-y-1">
          {data.overrides.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3">
              <span>
                {stateLabel(o.state)}
                {o.area_key ? ` · ${o.area_key}` : ' · whole state'} · {methodLabel[o.method]} ·{' '}
                <strong>{o.is_enabled ? 'on' : 'off'}</strong>
              </span>
              <button
                type="button"
                className="text-xs font-semibold text-brand-deep underline"
                onClick={() => void remove(o.id)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <AdminField label="State">
          <Select
            value={draft.state}
            onChange={(e) => {
              setDraft({ ...draft, state: e.target.value })
            }}
          >
            <option value="">Choose</option>
            {data.destinations.map((d) => (
              <option key={d.state} value={d.state}>
                {stateLabel(d.state)}
              </option>
            ))}
          </Select>
        </AdminField>
        <AdminField label="Area (optional)">
          <TextInput
            value={draft.area}
            onChange={(e) => {
              setDraft({ ...draft, area: e.target.value })
            }}
          />
        </AdminField>
        <AdminField label="Method">
          <Select
            value={draft.method}
            onChange={(e) => {
              setDraft({ ...draft, method: e.target.value as Method })
            }}
          >
            <option value="doorstep">Doorstep</option>
            <option value="waybill">Waybill</option>
          </Select>
        </AdminField>
        <Toggle
          label="Enabled"
          checked={draft.enabled}
          onChange={(v) => {
            setDraft({ ...draft, enabled: v })
          }}
        />
        <Button size="sm" onClick={() => void add()}>
          Save override
        </Button>
      </div>
      <Feedback message={message} />
    </section>
  )
}

export function AdminDelivery() {
  const data = useAsync(async (): Promise<DeliveryData> => {
    const client = requireSupabase()
    const [zones, services, bands, destinations, overrides, areas] = await Promise.all([
      client.from('delivery_zones').select('*').order('sort_order'),
      client.from('delivery_services').select('*').order('sort_order'),
      client.from('delivery_rate_bands').select('*').order('valid_from', { ascending: false }),
      client.from('delivery_destinations').select('*').order('state'),
      client.from('delivery_method_overrides').select('*').order('state'),
      client.from('delivery_area_overrides').select('*').order('state'),
    ])
    for (const r of [zones, services, bands, destinations, overrides, areas])
      if (r.error) throw r.error
    return {
      zones: zones.data as Zone[],
      services: services.data as Service[],
      bands: bands.data as Band[],
      destinations: destinations.data as Destination[],
      overrides: overrides.data as MethodOverride[],
      areas: areas.data as Area[],
    }
  }, [])

  return (
    <div className="space-y-6">
      <AdminTitle>Delivery rates & Pay on Delivery</AdminTitle>
      <Notice>
        Checkout fees come only from these rate tables: each state belongs to a category, each
        category offers delivery methods, and each method has fees by estimated shipment weight. A
        destination without an enabled method and a current fee is quoted manually; interstate
        waybill fees are owner-approved up to 8 kg, and heavier orders are quoted manually
        (docs/DELIVERY_RATES.md). Abuja Pay on Delivery is switched per state in the states table:
        turn it on only when stock is held in Abuja. Abuja’s delivery methods are switched with a
        method override for the FCT.
      </Notice>
      {data.status === 'loading' && <Spinner />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data && (
        <>
          {data.data.zones.map((z) => (
            <CategoryCard key={z.id} zone={z} data={data.data} onChanged={data.reload} />
          ))}
          <DestinationsTable data={data.data} onChanged={data.reload} />
          <MethodOverrides data={data.data} onChanged={data.reload} />
          <section className="rounded-xl border border-stone bg-white p-4 text-sm">
            <h2 className="mb-2 text-lg font-semibold">Area exceptions</h2>
            <ul className="space-y-1">
              {data.data.areas.map((a) => (
                <li key={a.id}>
                  {a.area_label}, {a.state} · {a.status} · priced as{' '}
                  {data.data.zones.find((z) => z.id === a.zone_id)?.name ?? '—'} · POD{' '}
                  {a.pod_enabled === null ? 'inherits category' : a.pod_enabled ? 'on' : 'off'}
                  {a.fee_kobo_override !== null &&
                    ` · fixed fee ${formatNaira(a.fee_kobo_override)}`}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
