import { useState } from 'react'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { requireSupabase } from '../../lib/supabase'
import { imageUrl, PRODUCT_IMAGE_BUCKET } from '../catalogue/catalogue-api'
import type { ProductOptionRow, ProductOptionValueRow, ProductRow } from '../catalogue/types'
import { errorMessage } from '../../lib/errors'
import { AdminField, AdminTitle, TextArea, TextInput, Toggle } from './admin-ui'

interface AdminProductRow extends ProductRow {
  price_confirmed: boolean
}

interface ImageRow {
  id: string
  product_id: string
  storage_path: string
  alt_text: string
  sort_order: number
}

interface OptionWithValues extends ProductOptionRow {
  values: ProductOptionValueRow[]
}

/** Lets catalogue managers switch option values (e.g. a bean type) on or off. */
function OptionsEditor({
  options,
  onChanged,
}: {
  options: OptionWithValues[]
  onChanged: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  if (options.length === 0) return null

  async function setActive(value: ProductOptionValueRow, active: boolean) {
    const { error: e } = await requireSupabase()
      .from('product_option_values')
      .update({ is_active: active })
      .eq('id', value.id)
    setError(e ? e.message : null)
    if (!e) onChanged()
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-ink-muted uppercase">Customer choices</p>
      {options.map((option) => (
        <div key={option.id} className="space-y-1">
          <p className="text-sm font-semibold">
            {option.label} {option.is_required ? '(required)' : '(optional)'}
          </p>
          <div className="flex flex-wrap gap-5">
            {option.values.map((value) => (
              <Toggle
                key={value.id}
                label={value.label}
                checked={value.is_active}
                onChange={(v) => void setActive(value, v)}
              />
            ))}
          </div>
        </div>
      ))}
      <p className="text-xs text-ink-muted">
        Switching a choice off removes it from the shop and checkout straight away.
      </p>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}

const editable = [
  'name',
  'short_description',
  'description',
  'ingredients',
  'preparation',
  'storage_info',
  'shelf_life',
] as const

/** '' -> null; "2.5" -> 2500; invalid -> undefined. */
function parseGrams(kg: string): number | null | undefined {
  const t = kg.trim()
  if (t === '') return null
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return undefined
  const grams = Math.round(Number(t) * 1000)
  return grams > 0 ? grams : undefined
}

function ProductEditor({
  product,
  images,
  options,
  onSaved,
}: {
  product: AdminProductRow
  images: ImageRow[]
  options: OptionWithValues[]
  onSaved: () => void
}) {
  const [draft, setDraft] = useState(product)
  const [price, setPrice] = useState(String(product.unit_price_kobo / 100))
  const [compareAt, setCompareAt] = useState(
    product.compare_at_price_kobo === null ? '' : String(product.compare_at_price_kobo / 100),
  )
  const [weightKg, setWeightKg] = useState(
    product.shipping_weight_grams === null ? '' : String(product.shipping_weight_grams / 1000),
  )
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState('')

  async function save() {
    const kobo = parseNairaToKobo(price)
    if (!kobo || kobo <= 0) {
      setMessage({ tone: 'error', text: 'Enter a valid price in naira.' })
      return
    }
    const compareKobo = compareAt.trim() === '' ? null : parseNairaToKobo(compareAt)
    if (compareAt.trim() !== '' && (compareKobo === null || compareKobo <= kobo)) {
      setMessage({
        tone: 'error',
        text: 'The comparison price must be higher than the price, or empty.',
      })
      return
    }
    const grams = draft.kind === 'bundle' ? null : parseGrams(weightKg)
    if (grams === undefined) {
      setMessage({ tone: 'error', text: 'Enter the shipping weight in kg, or leave it empty.' })
      return
    }
    setSaving(true)
    setMessage(null)
    const client = requireSupabase()
    const update: Partial<AdminProductRow> = {
      unit_price_kobo: kobo,
      compare_at_price_kobo: compareKobo,
      shipping_weight_grams: grams,
      is_active: draft.is_active,
      is_available: draft.is_available,
      track_inventory: draft.track_inventory,
      pod_allowed: draft.pod_allowed,
      price_confirmed: draft.price_confirmed,
      bundle_contents_confirmed: draft.bundle_contents_confirmed,
    }
    for (const key of editable) {
      const value = draft[key]
      update[key] = (typeof value === 'string' && value.trim() === '' ? null : value) as never
    }
    const { error } = await client.from('products').update(update).eq('id', product.id)
    setSaving(false)
    if (error) {
      setMessage({ tone: 'error', text: error.message })
      return
    }
    setMessage({ tone: 'success', text: 'Saved.' })
    onSaved()
  }

  async function upload() {
    if (!file || alt.trim().length < 3) {
      setMessage({ tone: 'error', text: 'Choose an image and describe it (alt text).' })
      return
    }
    try {
      const client = requireSupabase()
      const path = `${product.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9.]+/g, '-')}`
      const up = await client.storage
        .from(PRODUCT_IMAGE_BUCKET)
        .upload(path, file, { contentType: file.type })
      if (up.error) throw up.error
      const ins = await client.from('product_images').insert({
        product_id: product.id,
        storage_path: path,
        alt_text: alt.trim(),
        sort_order: images.length,
      })
      if (ins.error) throw ins.error
      setFile(null)
      setAlt('')
      setMessage({ tone: 'success', text: 'Image added.' })
      onSaved()
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e) })
    }
  }

  async function removeImage(image: ImageRow) {
    const client = requireSupabase()
    const { error } = await client.from('product_images').delete().eq('id', image.id)
    if (!error && !image.storage_path.startsWith('/')) {
      await client.storage.from(PRODUCT_IMAGE_BUCKET).remove([image.storage_path])
    }
    if (error) setMessage({ tone: 'error', text: error.message })
    else onSaved()
  }

  return (
    <div className="space-y-4 border-t border-stone bg-cream/60 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Name">
          <TextInput
            value={draft.name}
            onChange={(e) => {
              setDraft({ ...draft, name: e.target.value })
            }}
          />
        </AdminField>
        <AdminField label={draft.unit_label === 'litre' ? 'Price per litre (₦)' : 'Price (₦)'}>
          <TextInput
            inputMode="decimal"
            value={price}
            onChange={(e) => {
              setPrice(e.target.value)
            }}
          />
        </AdminField>
        <AdminField label="Comparison price, shown crossed out (₦, optional)">
          <TextInput
            inputMode="decimal"
            value={compareAt}
            onChange={(e) => {
              setCompareAt(e.target.value)
            }}
          />
        </AdminField>
        {draft.kind === 'bundle' ? (
          <p className="self-end text-sm text-ink-muted">
            Shipping weight and stock come from the bundle’s items.
          </p>
        ) : (
          <AdminField
            label={
              draft.unit_label === 'litre'
                ? 'Estimated shipping weight per litre (kg)'
                : 'Estimated shipping weight (kg)'
            }
          >
            <TextInput
              inputMode="decimal"
              value={weightKg}
              onChange={(e) => {
                setWeightKg(e.target.value)
              }}
            />
          </AdminField>
        )}
      </div>
      <div className="flex flex-wrap gap-5">
        <Toggle
          label="Visible in shop"
          checked={draft.is_active}
          onChange={(v) => {
            setDraft({ ...draft, is_active: v })
          }}
        />
        <Toggle
          label="Available to buy"
          checked={draft.is_available}
          onChange={(v) => {
            setDraft({ ...draft, is_available: v })
          }}
        />
        {draft.kind !== 'bundle' && (
          <Toggle
            label="Track stock"
            checked={draft.track_inventory}
            onChange={(v) => {
              setDraft({ ...draft, track_inventory: v })
            }}
          />
        )}
        <Toggle
          label="Pay on Delivery allowed"
          checked={draft.pod_allowed}
          onChange={(v) => {
            setDraft({ ...draft, pod_allowed: v })
          }}
        />
        <Toggle
          label="Price confirmed by owner"
          checked={draft.price_confirmed}
          onChange={(v) => {
            setDraft({ ...draft, price_confirmed: v })
          }}
        />
        {draft.kind === 'bundle' && (
          <Toggle
            label="Bundle contents confirmed"
            checked={draft.bundle_contents_confirmed}
            onChange={(v) => {
              setDraft({ ...draft, bundle_contents_confirmed: v })
            }}
          />
        )}
      </div>
      {draft.track_inventory && !product.track_inventory && (
        <Notice tone="warning">
          Once stock tracking is on, the product cannot be ordered until stock is added on the
          Inventory page.
        </Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            'short_description',
            'description',
            'ingredients',
            'preparation',
            'storage_info',
            'shelf_life',
          ] as const
        ).map((key) => (
          <AdminField key={key} label={key.replace('_', ' ')}>
            <TextArea
              value={draft[key] ?? ''}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value })
              }}
            />
          </AdminField>
        ))}
      </div>
      <p className="text-xs text-ink-muted">
        Publish only verified copy. Leave a field empty to hide it. Do not add unverified allergen,
        nutrition, health or regulatory claims.
      </p>

      <OptionsEditor options={options} onChanged={onSaved} />

      <div className="space-y-2">
        <p className="text-xs font-semibold text-ink-muted uppercase">Images</p>
        <div className="flex flex-wrap gap-3">
          {images.map((img) => (
            <figure key={img.id} className="w-28 text-xs">
              <img
                src={imageUrl(requireSupabase(), img.storage_path)}
                alt={img.alt_text}
                className="aspect-square w-28 rounded-lg object-cover"
              />
              <button
                type="button"
                className="mt-1 text-brand-deep underline"
                onClick={() => void removeImage(img)}
              >
                Remove
              </button>
            </figure>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null)
            }}
            className="text-sm"
          />
          <TextInput
            placeholder="Describe the image (alt text)"
            value={alt}
            onChange={(e) => {
              setAlt(e.target.value)
            }}
            className="max-w-xs"
          />
          <Button size="sm" variant="secondary" onClick={() => void upload()} disabled={!file}>
            Upload image
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
        {message && (
          <span
            className={
              message.tone === 'error' ? 'text-sm text-brand-deep' : 'text-sm text-success'
            }
          >
            {message.text}
          </span>
        )}
      </div>
    </div>
  )
}

export function AdminProducts() {
  const [open, setOpen] = useState<string | null>(null)
  const data = useAsync(async () => {
    const client = requireSupabase()
    const [products, images, options, values] = await Promise.all([
      client.from('products').select('*').order('sort_order'),
      client.from('product_images').select('*').order('sort_order'),
      client.from('product_options').select('*').order('sort_order'),
      client.from('product_option_values').select('*').order('sort_order'),
    ])
    if (products.error) throw products.error
    if (images.error) throw images.error
    if (options.error) throw options.error
    if (values.error) throw values.error
    const valueRows = values.data as ProductOptionValueRow[]
    return {
      products: products.data as AdminProductRow[],
      images: images.data as ImageRow[],
      options: (options.data as ProductOptionRow[]).map((o): OptionWithValues => ({
        ...o,
        values: valueRows.filter((v) => v.option_id === o.id),
      })),
    }
  }, [])

  return (
    <div>
      <AdminTitle>Products</AdminTitle>
      {data.status === 'loading' && <Spinner />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data && (
        <ul className="divide-y divide-stone rounded-xl border border-stone bg-white">
          {data.data.products.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-cream"
                aria-expanded={open === p.id}
                onClick={() => {
                  setOpen(open === p.id ? null : p.id)
                }}
              >
                <span>
                  <span className="font-semibold text-ink">{p.name}</span>
                  <span className="block text-xs text-ink-muted">{p.sku}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2 text-xs">
                  {!p.is_active && <span className="rounded bg-stone px-2 py-0.5">Hidden</span>}
                  {!p.is_available && (
                    <span className="rounded bg-stone px-2 py-0.5">Unavailable</span>
                  )}
                  {!p.price_confirmed && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-warning">
                      Price unconfirmed
                    </span>
                  )}
                  {p.kind === 'bundle' && !p.bundle_contents_confirmed && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-warning">
                      Contents unconfirmed
                    </span>
                  )}
                  <span className="text-sm font-bold text-ink">
                    {formatNaira(p.unit_price_kobo)}
                    {p.unit_label === 'litre' ? '/L' : ''}
                  </span>
                </span>
              </button>
              {open === p.id && (
                <ProductEditor
                  product={p}
                  images={data.data.images.filter((i) => i.product_id === p.id)}
                  options={data.data.options.filter((o) => o.product_id === p.id)}
                  onSaved={data.reload}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
