import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { callRpc, requireSupabase } from '../../lib/supabase'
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

interface Ask {
  title: string
  body: ReactNode
  confirmLabel: string
  /** Asks for a note; the database requires one for some changes. */
  note?: string
  run: (note: string) => Promise<void>
}
type AskFn = (ask: Ask) => void

/** One confirmation dialog for every change that takes effect for customers straight away. */
function useAsk(): [ReactNode, AskFn] {
  const [ask, setAsk] = useState<Ask | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const dialog = (
    <ConfirmDialog
      open={ask !== null}
      title={ask?.title ?? ''}
      confirmLabel={ask?.confirmLabel}
      destructive={['Stop using fee', 'Stop offering', 'Remove exception'].includes(
        ask?.confirmLabel ?? '',
      )}
      onCancel={() => {
        setAsk(null)
      }}
      onConfirm={() => {
        if (!ask) return
        if (ask.note && note.trim().length < 3) {
          setError('Please add a short note (at least 3 characters).')
          return
        }
        setAsk(null)
        void ask.run(note.trim())
      }}
    >
      {ask?.body}
      {ask?.note && (
        <label className="block">
          <span className="mb-1 block font-semibold text-ink">{ask.note}</span>
          <TextInput
            value={note}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setNote(e.target.value)
              setError(null)
            }}
          />
          {error && <span className="mt-1 block font-semibold text-brand-deep">{error}</span>}
        </label>
      )}
    </ConfirmDialog>
  )
  return [
    dialog,
    (a) => {
      setNote('')
      setError(null)
      setAsk(a)
    },
  ]
}

const onOff = (v: boolean) => (v ? 'on' : 'off')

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
  zone,
  bands,
  onChanged,
  ask,
}: {
  service: Service
  zone: Zone
  bands: Band[]
  onChanged: () => void
  ask: AskFn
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
  const [message, setMessage] = useState<Message>(null)

  async function update(patch: Partial<Service>) {
    const { error } = await requireSupabase()
      .from('delivery_services')
      .update(patch)
      .eq('id', service.id)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Saved.' })
    if (!error) onChanged()
  }

  function saveBand() {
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
    if (band.reason.trim().length < 3) {
      setMessage({ ok: false, text: 'Say who approved this fee, or why it changed.' })
      return
    }
    ask({
      title: 'Set this delivery fee?',
      confirmLabel: 'Set fee',
      body: (
        <p>
          {zone.name}, {methodLabel[service.method].toLowerCase()}:{' '}
          <strong>
            {formatNaira(fee)} for{' '}
            {upTo === null ? 'any weight above the other bands' : `up to ${kg(upTo)}`}
          </strong>
          . New checkouts use it straight away; it replaces any current fee for the same weight.
        </p>
      ),
      run: async () => {
        const { error } = await requireSupabase().rpc('admin_set_rate_band', {
          p_service_id: service.id,
          p_max_weight_grams: upTo,
          p_fee_kobo: fee,
          p_reason: band.reason,
        })
        setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Fee saved.' })
        if (!error) {
          setBand({ upTo: '', fee: '', reason: '' })
          onChanged()
        }
      },
    })
  }

  function removeBand(b: Band) {
    ask({
      title: 'Stop using this fee?',
      confirmLabel: 'Stop using fee',
      note: 'Reason (required)',
      body: (
        <p>
          {formatNaira(b.fee_kobo)} for{' '}
          {b.max_weight_grams === null ? 'the open weight band' : `up to ${kg(b.max_weight_grams)}`}{' '}
          on {zone.name}, {methodLabel[service.method].toLowerCase()}. Orders in this weight range
          will need a manual quote unless another fee covers them. The old fee stays in the history.
        </p>
      ),
      run: async (note) => {
        const { error } = await requireSupabase().rpc('admin_remove_rate_band', {
          p_band_id: b.id,
          p_reason: note,
        })
        setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Fee retired.' })
        if (!error) onChanged()
      },
    })
  }

  function toggleService(v: boolean) {
    ask({
      title: `${v ? 'Offer' : 'Stop offering'} ${methodLabel[service.method].toLowerCase()} in ${zone.name}?`,
      confirmLabel: v ? 'Offer it' : 'Stop offering',
      body: (
        <p>
          Applies to every state in this category at checkout straight away, unless a state or area
          exception says otherwise.
        </p>
      ),
      run: () => update({ is_enabled: v }),
    })
  }

  return (
    <div className="space-y-3 rounded-xl bg-cream/60 p-4 ring-1 ring-ink/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-ink">{methodLabel[service.method]}</h3>
        <Toggle
          label={service.is_enabled ? 'Offered to customers' : 'Not offered'}
          checked={service.is_enabled}
          onChange={toggleService}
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
                  onClick={() => {
                    removeBand(b)
                  }}
                >
                  Stop using<span className="sr-only"> this fee</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Add or change a fee</summary>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <AdminField label="For orders up to (kg; empty = any weight above)">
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
          <AdminField label="Approved by / reason">
            <TextInput
              value={band.reason}
              onChange={(e) => {
                setBand({ ...band, reason: e.target.value })
              }}
            />
          </AdminField>
          <Button size="sm" onClick={saveBand}>
            Review fee
          </Button>
        </div>
      </details>

      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Weight limit and delivery time</summary>
        <div className="mt-3 flex flex-wrap items-end gap-3">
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
      </details>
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
  ask,
}: {
  zone: Zone
  data: DeliveryData
  onChanged: () => void
  ask: AskFn
}) {
  const [message, setMessage] = useState<Message>(null)
  const states = data.destinations.filter((d) => d.zone_id === zone.id)

  async function update(patch: Partial<Zone>) {
    const { error } = await requireSupabase().from('delivery_zones').update(patch).eq('id', zone.id)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Saved.' })
    if (!error) onChanged()
  }
  const confirmToggle = (what: string, effect: string, patch: Partial<Zone>, on: boolean) => {
    ask({
      title: `Turn ${what} ${onOff(on)} for ${zone.name}?`,
      confirmLabel: `Turn ${onOff(on)}`,
      body: (
        <p>
          {effect} Affects {states.length} state{states.length === 1 ? '' : 's'} at checkout
          straight away, except where a state or area has its own setting.
        </p>
      ),
      run: () => update(patch),
    })
  }

  return (
    <article className="space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10">
      <div>
        <h2 className="text-lg font-bold text-ink">{zone.name}</h2>
        {zone.requires_confirmation && (
          <p className="text-xs text-ink-muted">
            Customers are told arrangements will be confirmed before dispatch.
          </p>
        )}
        {zone.description && <p className="mt-1 text-sm text-ink-muted">{zone.description}</p>}
        <p className="mt-1 text-sm">
          <span className="font-semibold">States: </span>
          {states.length > 0 ? states.map((d) => stateLabel(d.state)).join(', ') : 'none'}
        </p>
      </div>
      <div className="flex flex-wrap gap-5">
        <Toggle
          label="Delivery offered"
          checked={zone.is_active}
          onChange={(v) => {
            confirmToggle(
              'delivery',
              v
                ? 'Customers in these states can check out again.'
                : 'Customers in these states can no longer get an online delivery price.',
              { is_active: v },
              v,
            )
          }}
        />
        <Toggle
          label="Pay on Delivery allowed"
          checked={zone.pod_enabled}
          onChange={(v) => {
            confirmToggle(
              'Pay on Delivery',
              v
                ? 'Customers here may choose to pay on delivery.'
                : 'Customers here must pay online.',
              { pod_enabled: v },
              v,
            )
          }}
        />
        <Toggle
          label="Tell customers we will confirm arrangements"
          checked={zone.requires_confirmation}
          onChange={(v) => {
            confirmToggle(
              'the “we will confirm arrangements” notice',
              'Changes what customers are told at checkout.',
              { requires_confirmation: v },
              v,
            )
          }}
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
              zone={zone}
              ask={ask}
              bands={data.bands.filter((b) => b.service_id === s.id)}
              onChanged={onChanged}
            />
          ))}
      </div>
    </article>
  )
}

function DestinationsTable({
  data,
  onChanged,
  ask,
}: {
  data: DeliveryData
  onChanged: () => void
  ask: AskFn
}) {
  const [message, setMessage] = useState<Message>(null)

  function update(state: string, patch: Partial<Destination>, change: string) {
    ask({
      title: `Change ${stateLabel(state)}?`,
      confirmLabel: 'Save change',
      body: <p>{change} Checkout uses it straight away.</p>,
      run: async () => {
        const { error } = await requireSupabase()
          .from('delivery_destinations')
          .update(patch)
          .eq('state', state)
        setMessage(
          error
            ? { ok: false, text: error.message }
            : { ok: true, text: `${stateLabel(state)} saved.` },
        )
        if (!error) onChanged()
      },
    })
  }
  const zoneName = (id: string | null) =>
    data.zones.find((z) => z.id === id)?.name ?? 'Not priced online'

  const sorted = [...data.destinations].sort(
    (a, b) => (a.approx_road_distance_km ?? 0) - (b.approx_road_distance_km ?? 0),
  )
  return (
    <section className="space-y-3 rounded-2xl bg-surface p-5 ring-1 ring-ink/10">
      <p className="text-sm text-ink-muted">
        Each state uses the fees of its category. Pay on Delivery can be set per state without
        changing fees (Abuja stays off until stock is held there). Distances are approximate road
        distances from Lagos, for reference only.
      </p>
      <Feedback message={message} />
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="States">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="text-xs text-ink-muted uppercase">
            <tr>
              <th className="py-1 font-semibold">State</th>
              <th className="py-1 font-semibold">≈ km</th>
              <th className="py-1 font-semibold">Category</th>
              <th className="py-1 font-semibold">Category status</th>
              <th className="py-1 font-semibold">Pay on Delivery</th>
              <th className="py-1 font-semibold">Deliver here</th>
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
                    aria-label={`Category for ${stateLabel(d.state)}`}
                    value={d.zone_id ?? ''}
                    onChange={(e) => {
                      update(
                        d.state,
                        { zone_id: e.target.value || null },
                        `Price deliveries as “${zoneName(e.target.value || null)}” instead of “${zoneName(d.zone_id)}”.`,
                      )
                    }}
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
                    aria-label={`Category status for ${stateLabel(d.state)}`}
                    value={d.classification_status}
                    onChange={(e) => {
                      update(
                        d.state,
                        {
                          classification_status: e.target
                            .value as Destination['classification_status'],
                        },
                        `Mark the category choice as ${e.target.value === 'approved' ? 'approved by the owner' : 'proposed'}.`,
                      )
                    }}
                  >
                    <option value="proposed">Proposed</option>
                    <option value="approved">Approved</option>
                  </Select>
                </td>
                <td className="py-1.5">
                  <Select
                    aria-label={`Pay on Delivery for ${stateLabel(d.state)}`}
                    value={d.pod_enabled === null ? 'inherit' : d.pod_enabled ? 'on' : 'off'}
                    onChange={(e) => {
                      const v = e.target.value
                      update(
                        d.state,
                        { pod_enabled: v === 'inherit' ? null : v === 'on' },
                        v === 'inherit'
                          ? 'Pay on Delivery follows the category setting.'
                          : `Pay on Delivery is ${v} for this state, whatever the category says.`,
                      )
                    }}
                  >
                    <option value="inherit">Same as category</option>
                    <option value="on">On</option>
                    <option value="off">Off</option>
                  </Select>
                </td>
                <td className="py-1.5">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    aria-label={`Deliver to ${stateLabel(d.state)}`}
                    checked={d.is_active}
                    onChange={(e) => {
                      update(
                        d.state,
                        { is_active: e.target.checked },
                        e.target.checked
                          ? 'Customers in this state can get a delivery price again.'
                          : 'Customers in this state can no longer get an online delivery price.',
                      )
                    }}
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

function MethodOverrides({
  data,
  onChanged,
  ask,
}: {
  data: DeliveryData
  onChanged: () => void
  ask: AskFn
}) {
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

  function remove(o: MethodOverride) {
    ask({
      title: 'Remove this exception?',
      confirmLabel: 'Remove exception',
      body: (
        <p>
          {methodLabel[o.method]} in {stateLabel(o.state)}
          {o.area_key ? ` (${o.area_key.replaceAll('-', ' ')})` : ''} will follow the category
          setting again.
        </p>
      ),
      run: async () => {
        const { error } = await requireSupabase()
          .from('delivery_method_overrides')
          .delete()
          .eq('id', o.id)
        setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Removed.' })
        if (!error) onChanged()
      },
    })
  }

  return (
    <section className="space-y-3 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
      <h2 className="text-lg font-bold text-ink">
        Turn a delivery method on or off for one state or area
      </h2>
      <p className="text-ink-muted">
        Overrides the category, e.g. offer doorstep delivery in Abuja only once stock and local
        riders are in place. The method still needs a fee in its category.
      </p>
      {data.overrides.length > 0 && (
        <ul className="space-y-1">
          {data.overrides.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3">
              <span>
                {stateLabel(o.state)}
                {o.area_key ? ` · ${o.area_key.replaceAll('-', ' ')}` : ' · whole state'} ·{' '}
                {methodLabel[o.method]} ·{' '}
                <strong>{o.is_enabled ? 'offered' : 'not offered'}</strong>
              </span>
              <button
                type="button"
                className="text-xs font-semibold text-brand-deep underline"
                onClick={() => {
                  remove(o)
                }}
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
          label="Offered"
          checked={draft.enabled}
          onChange={(v) => {
            setDraft({ ...draft, enabled: v })
          }}
        />
        <Button size="sm" onClick={() => void add()}>
          Save exception
        </Button>
      </div>
      <Feedback message={message} />
    </section>
  )
}

export function AdminDelivery() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'check'
  const [dialog, ask] = useAsk()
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
      <AdminTitle description="Where you deliver, what it costs and where customers may pay on delivery. Changes apply to checkout straight away and are recorded in the audit log.">
        Delivery & Pay on Delivery
      </AdminTitle>
      <nav aria-label="Delivery sections" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => {
              setParams(t.id === 'check' ? {} : { tab: t.id })
            }}
            className={`rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap ${
              tab === t.id ? 'bg-ink text-cream' : 'bg-surface text-ink ring-1 ring-ink/15'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <p className="text-sm text-ink-muted">{TABS.find((t) => t.id === tab)?.help}</p>
      {data.status === 'loading' && <Spinner label="Loading delivery settings" />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data && tab === 'check' && <CheckDestination data={data.data} />}
      {data.data &&
        tab === 'fees' &&
        data.data.zones.map((z) => (
          <CategoryCard key={z.id} zone={z} data={data.data} onChanged={data.reload} ask={ask} />
        ))}
      {data.data && tab === 'states' && (
        <DestinationsTable data={data.data} onChanged={data.reload} ask={ask} />
      )}
      {data.data && tab === 'exceptions' && (
        <>
          <MethodOverrides data={data.data} onChanged={data.reload} ask={ask} />
          <section className="space-y-2 rounded-2xl bg-surface p-5 text-sm ring-1 ring-ink/10">
            <h2 className="text-lg font-bold text-ink">
              Towns priced differently from their state
            </h2>
            <p className="text-ink-muted">
              For example, a town near Lagos priced as Lagos. Changing these needs a developer for
              now.
            </p>
            {data.data.areas.length === 0 ? (
              <p className="text-ink-muted">None.</p>
            ) : (
              <ul className="space-y-1">
                {data.data.areas.map((a) => (
                  <li key={a.id}>
                    <strong>
                      {a.area_label}, {stateLabel(a.state)}
                    </strong>
                    : {AREA_STATUS[a.status] ?? a.status}
                    {a.zone_id &&
                      `, priced as ${data.data.zones.find((z) => z.id === a.zone_id)?.name ?? '—'}`}
                    {`, Pay on Delivery ${a.pod_enabled === null ? 'as its category' : a.pod_enabled ? 'allowed' : 'not allowed'}`}
                    {a.fee_kobo_override !== null &&
                      `, fixed fee ${formatNaira(a.fee_kobo_override)}`}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {dialog}
    </div>
  )
}

const TABS = [
  {
    id: 'check',
    label: 'Check a destination',
    help: 'See exactly what a customer is offered at checkout for a place and order weight.',
  },
  {
    id: 'fees',
    label: 'Fees by category',
    help: 'States are grouped into pricing categories. Each category offers delivery methods with fees by estimated order weight. Interstate waybill fees are owner-approved up to 8 kg; heavier orders are quoted by hand.',
  },
  {
    id: 'states',
    label: 'States',
    help: 'Which category prices each state, and Pay on Delivery per state.',
  },
  {
    id: 'exceptions',
    label: 'Exceptions',
    help: 'Rules for one state or town that differ from its category.',
  },
] as const

const AREA_STATUS: Record<string, string> = {
  serviceable: 'delivered',
  quote_required: 'quoted by hand',
  unavailable: 'not delivered',
}
const QUOTE_REASONS: Record<string, string> = {
  over_max_weight: 'too heavy to price online',
  no_rate: 'no fee set yet',
  weight_unknown: 'order weight unknown',
}

interface PreviewRow {
  method: Method
  status: 'serviceable' | 'quote_required'
  reason: string
  zone_name: string
  fee_kobo: number | null
  pod_enabled: boolean
  requires_confirmation: boolean
  transit_min: number | null
  transit_max: number | null
  transit_unit: 'hours' | 'working_days' | null
}

/** Asks the database what checkout would offer: no rules are re-implemented here. */
function CheckDestination({ data }: { data: DeliveryData }) {
  const [state, setState] = useState('Lagos')
  const [area, setArea] = useState('')
  const [weight, setWeight] = useState('1')
  const [asked, setAsked] = useState<{ state: string; area: string; grams: number | null }>({
    state: 'Lagos',
    area: '',
    grams: 1000,
  })
  const [error, setError] = useState<string | null>(null)
  const result = useAsync(
    () =>
      callRpc<PreviewRow[] | null>('admin_delivery_preview', {
        p_state: asked.state,
        p_area: asked.area,
        p_weight_grams: asked.grams,
      }).then((r) => r ?? []),
    [asked.state, asked.area, asked.grams],
  )
  const time = (r: PreviewRow) =>
    r.transit_min === null || r.transit_max === null
      ? null
      : `${String(r.transit_min)}–${String(r.transit_max)} ${r.transit_unit === 'hours' ? 'hours' : 'working days'}`

  return (
    <section className="space-y-5 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:p-6">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          const grams = parseKg(weight)
          if (grams === undefined) {
            setError('Enter the order weight in kg, e.g. 2.4, or leave it empty.')
            return
          }
          setError(null)
          setAsked({ state, area, grams })
        }}
      >
        <AdminField label="State">
          <Select
            value={state}
            onChange={(e) => {
              setState(e.target.value)
            }}
          >
            {[...data.destinations]
              .sort((a, b) => stateLabel(a.state).localeCompare(stateLabel(b.state)))
              .map((d) => (
                <option key={d.state} value={d.state}>
                  {stateLabel(d.state)}
                </option>
              ))}
          </Select>
        </AdminField>
        <AdminField label="Town or area (optional)">
          <TextInput
            value={area}
            placeholder="e.g. Mowe"
            onChange={(e) => {
              setArea(e.target.value)
            }}
          />
        </AdminField>
        <AdminField label="Order weight (kg)">
          <TextInput
            inputMode="decimal"
            value={weight}
            className="w-24"
            onChange={(e) => {
              setWeight(e.target.value)
            }}
          />
        </AdminField>
        <Button type="submit" size="sm">
          Check
        </Button>
        {error && <p className="w-full text-sm font-semibold text-brand-deep">{error}</p>}
      </form>

      <div aria-live="polite" className="space-y-3">
        {result.status === 'loading' && <Spinner label="Checking" />}
        {result.status === 'error' && <Notice tone="error">{result.error}</Notice>}
        {result.data && (
          <>
            <h2 className="text-base font-bold text-ink">
              {stateLabel(asked.state)}
              {asked.area ? `, ${asked.area}` : ''} ·{' '}
              {asked.grams === null ? 'weight unknown' : kg(asked.grams)}
            </h2>
            {result.data.length === 0 ? (
              <Notice tone="warning">
                No delivery is offered online here. Customers are asked to contact you for a quote.
              </Notice>
            ) : (
              <>
                <p className="text-sm text-ink-muted">
                  Priced as <strong className="text-ink">{result.data[0]?.zone_name}</strong>.
                </p>
                <ul className="grid gap-3 md:grid-cols-2">
                  {result.data.map((r) => (
                    <li
                      key={r.method}
                      className="space-y-1.5 rounded-xl bg-cream/60 p-4 text-sm ring-1 ring-ink/10"
                    >
                      <p className="font-bold text-ink">{methodLabel[r.method]}</p>
                      <p>
                        {r.status === 'serviceable' && r.fee_kobo !== null ? (
                          <>
                            Fee: <strong className="text-base">{formatNaira(r.fee_kobo)}</strong>
                          </>
                        ) : (
                          <span className="text-warning">
                            Quoted by hand: {QUOTE_REASONS[r.reason] ?? r.reason}
                          </span>
                        )}
                      </p>
                      {time(r) && <p>Usual delivery time: {time(r)}</p>}
                      <p>
                        Pay on Delivery:{' '}
                        <strong>{r.pod_enabled ? 'allowed' : 'not allowed'}</strong>
                      </p>
                      {r.requires_confirmation && (
                        <p className="text-ink-muted">
                          Customer told arrangements will be confirmed.
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-ink-muted">
                  Pay on Delivery also needs every product in the order to allow it (Kitchen Power
                  does not), and the order must pass the Pay on Delivery restriction checks.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}
