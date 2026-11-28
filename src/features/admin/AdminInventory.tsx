import { useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { requireSupabase } from '../../lib/supabase'
import { AdminField, AdminTitle, Select, TextInput } from './admin-ui'

interface Level {
  product_id: string
  sku: string
  product_name: string
  location_id: string
  location_code: string
  on_hand: number
  reserved: number
}

const reasons = ['opening_balance', 'restock', 'manual_adjustment', 'damage', 'correction'] as const

export function AdminInventory() {
  const levels = useAsync(async () => {
    const { data, error } = await requireSupabase()
      .from('inventory_levels')
      .select('*')
      .order('sku')
    if (error) throw error
    return data as Level[]
  }, [])
  const [target, setTarget] = useState('')
  const [delta, setDelta] = useState('')
  const [reason, setReason] = useState<(typeof reasons)[number]>('restock')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit() {
    const [productId, locationId] = target.split('|')
    const qty = Number(delta)
    if (!productId || !locationId || !Number.isInteger(qty) || qty === 0) {
      setMessage({ ok: false, text: 'Choose a product/location and a whole, non-zero quantity.' })
      return
    }
    const { error } = await requireSupabase().rpc('admin_adjust_stock', {
      p_product_id: productId,
      p_location_id: locationId,
      p_quantity_delta: qty,
      p_reason: reason,
      p_note: note,
    })
    if (error) {
      setMessage({ ok: false, text: error.message })
      return
    }
    setMessage({ ok: true, text: 'Stock updated.' })
    setDelta('')
    setNote('')
    levels.reload()
  }

  return (
    <div className="space-y-8">
      <AdminTitle>Inventory</AdminTitle>
      <p className="text-sm text-ink-muted">
        Only products with “Track stock” enabled appear here. Stock is an append-only ledger:
        corrections are made with a new adjustment, never by editing history.
      </p>
      {levels.status === 'loading' && <Spinner />}
      {levels.status === 'error' && <Notice tone="error">{levels.error}</Notice>}
      {levels.data?.length === 0 && <Notice>No products are tracking stock yet.</Notice>}
      {levels.data && levels.data.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-xl border border-stone bg-white">
            <table className="w-full text-sm">
              <thead className="bg-cream text-left text-xs text-ink-muted uppercase">
                <tr>
                  <th className="p-3">Product</th>
                  <th className="p-3">Location</th>
                  <th className="p-3 text-right">On hand</th>
                  <th className="p-3 text-right">Reserved</th>
                  <th className="p-3 text-right">Available</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone">
                {levels.data.map((l) => (
                  <tr key={`${l.product_id}${l.location_id}`}>
                    <td className="p-3">{l.product_name}</td>
                    <td className="p-3">{l.location_code}</td>
                    <td className="p-3 text-right">{l.on_hand}</td>
                    <td className="p-3 text-right">{l.reserved}</td>
                    <td className="p-3 text-right font-semibold">{l.on_hand - l.reserved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form
            className="grid gap-4 rounded-xl border border-stone bg-white p-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <AdminField label="Product and location">
              <Select
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value)
                }}
              >
                <option value="">Choose…</option>
                {levels.data.map((l) => (
                  <option
                    key={`${l.product_id}${l.location_id}`}
                    value={`${l.product_id}|${l.location_id}`}
                  >
                    {l.product_name} — {l.location_code}
                  </option>
                ))}
              </Select>
            </AdminField>
            <AdminField label="Change (+ add, − remove)">
              <TextInput
                inputMode="numeric"
                value={delta}
                onChange={(e) => {
                  setDelta(e.target.value)
                }}
                placeholder="e.g. 24 or -2"
              />
            </AdminField>
            <AdminField label="Reason">
              <Select
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value as (typeof reasons)[number])
                }}
              >
                {reasons.map((r) => (
                  <option key={r} value={r}>
                    {r.replace('_', ' ')}
                  </option>
                ))}
              </Select>
            </AdminField>
            <AdminField label="Note (required)">
              <TextInput
                value={note}
                onChange={(e) => {
                  setNote(e.target.value)
                }}
              />
            </AdminField>
            <div className="flex items-center gap-3 sm:col-span-2">
              <Button type="submit">Record adjustment</Button>
              {message && (
                <span className={message.ok ? 'text-sm text-success' : 'text-sm text-brand-deep'}>
                  {message.text}
                </span>
              )}
            </div>
          </form>
        </>
      )}
    </div>
  )
}
