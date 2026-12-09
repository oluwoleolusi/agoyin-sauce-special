import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { errorMessage } from '../../lib/errors'
import { formatNaira, parseNairaToKobo } from '../../lib/money'
import { requireSupabase, rowsOf } from '../../lib/supabase'
import { imageUrl, PRODUCT_IMAGE_BUCKET } from '../catalogue/catalogue-api'
import type {
  AvailabilityModel,
  CategoryRow,
  ProductKind,
  ProductOptionRow,
  ProductOptionValueRow,
} from '../catalogue/types'
import { ProductStatus } from './AdminProducts'
import { Select, TextArea, TextInput, Toggle } from './admin-ui'
import {
  AVAILABILITY_LABELS,
  KIND_LABELS,
  emptyForm,
  formFromRow,
  publishChecklist,
  slugify,
  suggestSku,
  toProductRow,
  type AdminProductRow,
  type FieldErrors,
  type ProductForm,
} from './product-form'

interface ImageItem {
  key: string
  id?: string
  storage_path?: string
  file?: File
  preview?: string
  alt_text: string
}
interface ComponentItem {
  component_product_id: string
  quantity: string
}
interface ValueItem {
  id?: string
  label: string
  is_active: boolean
}
interface OptionItem {
  key: string
  id?: string
  label: string
  is_required: boolean
  values: ValueItem[]
}
interface Draft {
  form: ProductForm
  images: ImageItem[]
  components: ComponentItem[]
  options: OptionItem[]
}
interface Loaded {
  product: AdminProductRow | null
  draft: Draft
  categories: CategoryRow[]
  products: AdminProductRow[]
  stock: { location_name: string; on_hand: number; reserved: number }[]
}

const codeFrom = (label: string, taken: string[]) => {
  let base = slugify(label).replace(/-/g, '_').slice(0, 30) || 'option'
  if (!/^[a-z]/.test(base)) base = `o_${base}`
  let code = base
  for (let n = 2; taken.includes(code); n++) code = `${base}_${String(n)}`
  return code
}

/** Comparable snapshot of the draft, for "unsaved changes". */
const snapshot = (d: Draft) =>
  JSON.stringify({
    ...d,
    images: d.images.map((i) => [i.key, i.alt_text]),
  })

function useLoaded(id: string | undefined, kind: ProductKind) {
  return useAsync(async (): Promise<Loaded> => {
    const c = requireSupabase()
    const [categories, products] = await Promise.all([
      rowsOf<CategoryRow>(c.from('product_categories').select('*').order('sort_order')),
      rowsOf<AdminProductRow>(c.from('products').select('*').order('sort_order')),
    ])
    if (!id) {
      return {
        product: null,
        categories,
        products,
        stock: [],
        draft: { form: emptyForm(kind), images: [], components: [], options: [] },
      }
    }
    const product = products.find((p) => p.id === id)
    if (!product) throw new Error('This product does not exist. It may have been deleted.')
    const [images, components, options, levels] = await Promise.all([
      rowsOf<{ id: string; storage_path: string; alt_text: string }>(
        c
          .from('product_images')
          .select('id, storage_path, alt_text')
          .eq('product_id', id)
          .order('sort_order'),
      ),
      rowsOf<{ component_product_id: string; quantity: number }>(
        c
          .from('bundle_components')
          .select('component_product_id, quantity')
          .eq('bundle_product_id', id),
      ),
      rowsOf<ProductOptionRow & { product_option_values: ProductOptionValueRow[] }>(
        c
          .from('product_options')
          .select('*, product_option_values(*)')
          .eq('product_id', id)
          .order('sort_order'),
      ),
      rowsOf<{ location_name: string; on_hand: number; reserved: number }>(
        c.from('inventory_levels').select('*').eq('product_id', id),
      ),
    ])
    return {
      product,
      categories,
      products,
      stock: levels,
      draft: {
        form: formFromRow(product),
        images: images.map((i) => ({ key: i.id, ...i })),
        components: components.map((b) => ({ ...b, quantity: String(b.quantity) })),
        options: options.map((o) => ({
          key: o.id,
          id: o.id,
          label: o.label,
          is_required: o.is_required,
          values: [...o.product_option_values]
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((v) => ({ id: v.id, label: v.label, is_active: v.is_active })),
        })),
      },
    }
  }, [id, kind])
}

/** Route element: /admin/products/new and /admin/products/:productId. */
export function AdminProductEdit() {
  const { productId } = useParams()
  const isNew = productId === 'new'
  const [kind, setKind] = useState<ProductKind | null>(null)
  const loaded = useLoaded(isNew ? undefined : productId, kind ?? 'standard')

  if (isNew && !kind) return <ChooseKind onChoose={setKind} />
  if (loaded.status === 'loading') return <Spinner label="Loading product" />
  if (loaded.status === 'error')
    return (
      <div className="space-y-4">
        <BackLink />
        <Notice tone="error">{loaded.error}</Notice>
      </div>
    )
  return (
    <Editor
      // Fresh editor whenever the saved product differs (after a save or reload).
      key={`${loaded.data.product?.updated_at ?? 'new'}${snapshot(loaded.data.draft)}`}
      loaded={loaded.data}
      onReload={loaded.reload}
    />
  )
}

function BackLink() {
  return (
    <Link
      to="/admin/products"
      className="inline-flex items-center gap-1 text-sm font-semibold text-ink-muted hover:text-ink"
    >
      <span aria-hidden="true">←</span> Products
    </Link>
  )
}

/** First step of "Add product": the kind decides which sections apply. */
function ChooseKind({ onChoose }: { onChoose: (k: ProductKind) => void }) {
  const help: Record<ProductKind, string> = {
    standard: 'One item at a fixed price, such as a jar of sauce or a bag of beans.',
    custom_litre:
      'Priced per litre; the customer chooses how many litres. You can set a minimum order.',
    bundle:
      'A set of existing products sold together at one price. Stock comes from the products inside it.',
  }
  return (
    <div className="max-w-2xl space-y-5">
      <BackLink />
      <div>
        <h1 className="font-display text-2xl font-bold text-ink">Add product</h1>
        <p className="mt-1 text-sm text-ink-muted">
          What kind of product is it? This can’t be changed later, because orders and stock depend
          on it.
        </p>
      </div>
      <ul className="space-y-3">
        {(['standard', 'custom_litre', 'bundle'] as const).map((k) => (
          <li key={k}>
            <button
              type="button"
              onClick={() => {
                onChoose(k)
              }}
              className="w-full rounded-2xl bg-surface p-4 text-left ring-1 ring-ink/10 hover:ring-ink/40 focus-visible:ring-2 focus-visible:ring-ink"
            >
              <span className="block font-bold text-ink">{KIND_LABELS[k]}</span>
              <span className="block text-sm text-ink-muted">{help[k]}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Card({
  title,
  description,
  children,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:p-6">
      <div>
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: ReactNode
  error?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-semibold text-brand-deep">
          {error}
        </p>
      )}
    </div>
  )
}

const described = (id: string, error?: string, hint = false) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby':
    [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined,
})

function Editor({ loaded, onReload }: { loaded: Loaded; onReload: () => void }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { product } = loaded
  const isNew = !product
  const navState = location.state as { flash?: string; problem?: string } | null
  const [message, setMessage] = useState<string | null>(navState?.flash ?? null)
  const [draft, setDraft] = useState<Draft>(loaded.draft)
  const [saved, setSaved] = useState(() => snapshot(loaded.draft))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [problems, setProblems] = useState<string[]>(() =>
    navState?.problem ? [navState.problem] : [],
  )
  const [saving, setSaving] = useState(false)
  const [removedImages, setRemovedImages] = useState<ImageItem[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [autoCodes, setAutoCodes] = useState(isNew)
  const f = draft.form
  const dirty = snapshot(draft) !== saved
  const leaving = useRef(false)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
  )

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])

  const set = (patch: Partial<ProductForm>) => {
    setMessage(null)
    setDraft((d) => {
      const form = { ...d.form, ...patch }
      if (autoCodes && patch.name !== undefined) {
        form.slug = slugify(patch.name)
        form.sku = suggestSku(patch.name)
      }
      return { ...d, form }
    })
  }
  const setPart = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setMessage(null)
    setDraft((d) => ({ ...d, [key]: value }))
  }

  const checklist = publishChecklist(f, {
    images: draft.images.length,
    components: draft.components.length,
  })
  const missing = checklist.filter((c) => c.required && !c.done)
  const componentChoices = loaded.products.filter(
    (p) => p.kind !== 'bundle' && p.id !== product?.id,
  )

  function validate(): Record<string, unknown> | null {
    const result = toProductRow(f)
    const extra: string[] = []
    if (draft.images.some((i) => i.alt_text.trim().length < 3))
      extra.push('Describe every photo in a few words (for customers using screen readers).')
    if (draft.components.some((c) => !/^\d+$/.test(c.quantity) || Number(c.quantity) < 1))
      extra.push('Each product in the bundle needs a quantity of at least 1.')
    if (draft.options.some((o) => !o.label.trim() || o.values.some((v) => !v.label.trim())))
      extra.push('Give every customer choice and every value a name.')
    if (draft.options.some((o) => o.values.length === 0))
      extra.push('Each customer choice needs at least one value.')
    const wasVisible = product?.is_active ?? false
    if (f.is_active && !wasVisible && missing.length)
      extra.push(
        `Before showing it in the shop, add: ${missing.map((m) => m.label.toLowerCase()).join(', ')}.`,
      )
    setErrors(result.ok ? {} : result.errors)
    setProblems(extra)
    if (!result.ok || extra.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return null
    }
    return result.row
  }

  async function save() {
    const row = validate()
    if (!row) return
    setSaving(true)
    setMessage(null)
    const c = requireSupabase()
    let id = product?.id
    try {
      if (id) {
        const { error } = await c.from('products').update(row).eq('id', id)
        if (error) throw error
      } else {
        const sort = Math.max(0, ...loaded.products.map((p) => p.sort_order)) + 1
        const { data, error } = await c
          .from('products')
          .insert({ ...row, sort_order: sort })
          .select('id')
          .single<{ id: string }>()
        if (error) throw error
        id = data.id
      }
      const productId = id
      // Photos
      for (const img of removedImages) {
        if (!img.id) continue
        const { error } = await c.from('product_images').delete().eq('id', img.id)
        if (error) throw error
        if (img.storage_path && !img.storage_path.startsWith('/'))
          await c.storage.from(PRODUCT_IMAGE_BUCKET).remove([img.storage_path])
      }
      for (const [i, img] of draft.images.entries()) {
        if (img.id) {
          const { error } = await c
            .from('product_images')
            .update({ alt_text: img.alt_text.trim(), sort_order: i })
            .eq('id', img.id)
          if (error) throw error
        } else if (img.file) {
          const path = `${productId}/${crypto.randomUUID()}-${img.file.name.replace(/[^a-zA-Z0-9.]+/g, '-')}`
          const up = await c.storage
            .from(PRODUCT_IMAGE_BUCKET)
            .upload(path, img.file, { contentType: img.file.type })
          if (up.error) throw up.error
          const { error } = await c.from('product_images').insert({
            product_id: productId,
            storage_path: path,
            alt_text: img.alt_text.trim(),
            sort_order: i,
          })
          if (error) throw error
        }
      }
      // Bundle contents
      if (f.kind === 'bundle') {
        const keep = draft.components.map((b) => b.component_product_id)
        const gone = loaded.draft.components.filter((b) => !keep.includes(b.component_product_id))
        for (const b of gone) {
          const { error } = await c
            .from('bundle_components')
            .delete()
            .eq('bundle_product_id', productId)
            .eq('component_product_id', b.component_product_id)
          if (error) throw error
        }
        if (draft.components.length) {
          const { error } = await c.from('bundle_components').upsert(
            draft.components.map((b) => ({
              bundle_product_id: productId,
              component_product_id: b.component_product_id,
              quantity: Number(b.quantity),
            })),
          )
          if (error) throw error
        }
      }
      // Customer choices: existing ones are updated, never deleted (past orders keep a copy).
      const taken: string[] = []
      for (const [oi, o] of draft.options.entries()) {
        let optionId = o.id
        if (optionId) {
          const { error } = await c
            .from('product_options')
            .update({ label: o.label.trim(), is_required: o.is_required, sort_order: oi })
            .eq('id', optionId)
          if (error) throw error
        } else {
          const code = codeFrom(o.label, taken)
          taken.push(code)
          const { data, error } = await c
            .from('product_options')
            .insert({
              product_id: productId,
              code,
              label: o.label.trim(),
              is_required: o.is_required,
              sort_order: oi,
            })
            .select('id')
            .single<{ id: string }>()
          if (error) throw error
          optionId = data.id
        }
        const valueCodes: string[] = []
        for (const [vi, v] of o.values.entries()) {
          if (v.id) {
            const { error } = await c
              .from('product_option_values')
              .update({ label: v.label.trim(), is_active: v.is_active, sort_order: vi })
              .eq('id', v.id)
            if (error) throw error
          } else {
            const code = codeFrom(v.label, valueCodes)
            valueCodes.push(code)
            const { error } = await c.from('product_option_values').insert({
              option_id: optionId,
              code,
              label: v.label.trim(),
              is_active: v.is_active,
              sort_order: vi,
            })
            if (error) throw error
          }
        }
      }
      setSaved(snapshot(draft))
      setSaving(false)
      leaving.current = true
      if (isNew) {
        void navigate(`/admin/products/${productId}`, {
          replace: true,
          state: {
            flash: f.is_active
              ? 'Product created and shown in the shop.'
              : 'Product created. It is hidden from customers until you choose to show it.',
          },
        })
      } else {
        onReload()
        setMessage('Changes saved.')
        setRemovedImages([])
        void navigate('.', { replace: true, state: { flash: 'Changes saved.' } })
      }
    } catch (e) {
      setSaving(false)
      const text = errorMessage(e)
      const err: FieldErrors = {}
      if (text.includes('products_sku_key')) err.sku = 'Another product already uses this code.'
      if (text.includes('products_slug_key'))
        err.slug = 'Another product already uses this web address.'
      setErrors(err)
      setProblems([
        Object.keys(err).length
          ? 'Some details are already used by another product.'
          : `Not everything was saved: ${text}`,
      ])
      if (isNew && id) {
        // The product exists now: continue on its own page so a retry updates it.
        leaving.current = true
        void navigate(`/admin/products/${id}`, {
          replace: true,
          state: {
            problem: `The product was created, but not everything was saved: ${text}. Check the details and save again.`,
          },
        })
        return
      }
      if (id) onReload()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  async function deleteProduct() {
    setConfirmDelete(false)
    if (!product) return
    const c = requireSupabase()
    const { error } = await c.from('products').delete().eq('id', product.id)
    if (error) {
      setProblems([
        error.code === '23503'
          ? 'This product has orders, stock records, reviews or commission history, or is part of a bundle, so it can’t be deleted. Hide it from the shop instead; its history stays intact.'
          : `The product was not deleted: ${error.message}`,
      ])
      return
    }
    const files = loaded.draft.images
      .map((i) => i.storage_path)
      .filter((p): p is string => !!p && !p.startsWith('/'))
    if (files.length) await c.storage.from(PRODUCT_IMAGE_BUCKET).remove(files)
    leaving.current = true
    void navigate('/admin/products', { state: { flash: `“${product.name}” was deleted.` } })
  }

  const litre = f.kind === 'custom_litre'
  const totalAvailable = loaded.stock.reduce((n, s) => n + s.on_hand - s.reserved, 0)

  return (
    <div className="space-y-5 pb-24">
      <BackLink />
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
            {isNew ? 'New product' : 'Edit product'} · {KIND_LABELS[f.kind]}
          </p>
          <h1 className="font-display text-2xl font-bold break-words text-ink sm:text-[1.75rem]">
            {isNew ? f.name.trim() || 'Untitled product' : product.name}
          </h1>
        </div>
        {product && (
          <div className="flex items-center gap-3">
            <ProductStatus p={product} />
            {product.is_active && (
              <a
                href={`/products/${product.slug}`}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-semibold underline underline-offset-4"
              >
                View in shop<span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </div>
        )}
      </div>

      {message && (
        <Notice tone="success">
          <span role="status">{message}</span>
        </Notice>
      )}
      {(problems.length > 0 || Object.keys(errors).length > 0) && (
        <div role="alert">
          <Notice tone="error" title="Please check the following">
            <ul className="list-disc space-y-1 pl-5">
              {Object.values(errors).map((e) => (
                <li key={e}>{e}</li>
              ))}
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Notice>
        </div>
      )}

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
      >
        <div className="min-w-0 space-y-5">
          <Card title="Basic information" description="Fields marked * are required.">
            <Field id="p-name" label="Product name *" error={errors.name}>
              <TextInput
                {...described('p-name', errors.name)}
                value={f.name}
                maxLength={200}
                onChange={(e) => {
                  set({ name: e.target.value })
                }}
              />
            </Field>
            <Field
              id="p-short"
              label="Short description"
              hint="One or two sentences shown on product cards and at the top of the product page."
            >
              <TextArea
                {...described('p-short', undefined, true)}
                rows={2}
                value={f.short_description}
                onChange={(e) => {
                  set({ short_description: e.target.value })
                }}
              />
            </Field>
            <Field
              id="p-desc"
              label="Full description"
              hint="Shown on the product page. Leave empty to hide."
            >
              <TextArea
                {...described('p-desc', undefined, true)}
                rows={5}
                value={f.description}
                onChange={(e) => {
                  set({ description: e.target.value })
                }}
              />
            </Field>
          </Card>

          <ImagesCard
            images={draft.images}
            onChange={(images) => {
              setPart('images', images)
            }}
            onRemove={(img) => {
              if (img.id) setRemovedImages((r) => [...r, img])
              setPart(
                'images',
                draft.images.filter((i) => i.key !== img.key),
              )
            }}
          />

          <Card title="Pricing" description="Amounts in naira.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="p-price"
                label={litre ? 'Price per litre *' : 'Selling price *'}
                error={errors.price}
              >
                <NairaInput
                  {...described('p-price', errors.price)}
                  value={f.price}
                  onChange={(v) => {
                    set({ price: v })
                  }}
                />
              </Field>
              <Field
                id="p-compare"
                label="Comparison price (optional)"
                hint="Shown crossed out next to the price, e.g. the cost of a bundle’s items bought separately."
                error={errors.compare_at}
              >
                <NairaInput
                  {...described('p-compare', errors.compare_at, true)}
                  value={f.compare_at}
                  onChange={(v) => {
                    set({ compare_at: v })
                  }}
                />
              </Field>
            </div>
            {!isNew && product.unit_price_kobo !== parseNairaToKobo(f.price) && (
              <p className="text-sm text-warning">
                Price changes from {formatNaira(product.unit_price_kobo)} when you save. Orders
                already placed keep the price they were placed at.
              </p>
            )}
            <Toggle
              label="Price confirmed by the owner"
              checked={f.price_confirmed}
              onChange={(v) => {
                set({ price_confirmed: v })
              }}
            />
          </Card>

          <Card
            title="Product information"
            description="Shown on the product page. Publish only verified information; leave a field empty and it is not shown. Do not add allergen, nutrition or health claims that have not been checked."
          >
            <Field id="p-ingredients" label="Ingredients">
              <TextArea
                id="p-ingredients"
                value={f.ingredients}
                onChange={(e) => {
                  set({ ingredients: e.target.value })
                }}
              />
            </Field>
            <Field id="p-prep" label="How to use or prepare">
              <TextArea
                id="p-prep"
                value={f.preparation}
                onChange={(e) => {
                  set({ preparation: e.target.value })
                }}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="p-storage" label="Storage">
                <TextArea
                  id="p-storage"
                  rows={2}
                  value={f.storage_info}
                  onChange={(e) => {
                    set({ storage_info: e.target.value })
                  }}
                />
              </Field>
              <Field id="p-shelf" label="Shelf life" error={errors.shelf_life}>
                <TextInput
                  {...described('p-shelf', errors.shelf_life)}
                  value={f.shelf_life}
                  onChange={(e) => {
                    set({ shelf_life: e.target.value })
                  }}
                />
              </Field>
            </div>
          </Card>

          {f.kind === 'bundle' && (
            <BundleCard
              items={draft.components}
              choices={componentChoices}
              onChange={(components) => {
                setPart('components', components)
              }}
              confirmed={f.bundle_contents_confirmed}
              onConfirmed={(v) => {
                set({ bundle_contents_confirmed: v })
              }}
            />
          )}

          <OptionsCard
            options={draft.options}
            onChange={(options) => {
              setPart('options', options)
            }}
          />
        </div>

        <div className="min-w-0 space-y-5">
          <Card title="Visibility and sales">
            <div className="space-y-3">
              <ToggleRow
                label="Show in the shop"
                hint="Customers can find and view it."
                checked={f.is_active}
                onChange={(v) => {
                  set({ is_active: v })
                }}
              />
              <ToggleRow
                label="Available to buy"
                hint="Off: shown as unavailable and cannot be ordered."
                checked={f.is_available}
                onChange={(v) => {
                  set({ is_available: v })
                }}
              />
              <ToggleRow
                label="Pay on Delivery allowed"
                hint="Off: customers must pay online for orders containing it."
                checked={f.pod_allowed}
                onChange={(v) => {
                  set({ pod_allowed: v })
                }}
              />
            </div>
            {!(product?.is_active ?? false) && (
              <div className="rounded-xl bg-stone/60 p-3 text-sm">
                <p className="font-semibold text-ink">Before showing it in the shop</p>
                <ul className="mt-1.5 space-y-1">
                  {checklist.map((c) => (
                    <li key={c.label} className="flex gap-2">
                      <span
                        aria-hidden="true"
                        className={c.done ? 'text-success' : 'text-ink-muted'}
                      >
                        {c.done ? '✓' : '○'}
                      </span>
                      <span className={c.done ? 'text-ink' : 'text-ink-soft'}>
                        {c.label}
                        {!c.required && ' (recommended)'}
                        <span className="sr-only">{c.done ? ': done' : ': missing'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card title="Organisation">
            <Field id="p-cat" label="Category">
              <Select
                id="p-cat"
                value={f.category_id}
                onChange={(e) => {
                  set({ category_id: e.target.value })
                }}
              >
                <option value="">No category</option>
                {loaded.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </Card>

          <Card title={f.kind === 'bundle' ? 'Stock and delivery' : 'Stock, ordering and delivery'}>
            {f.kind === 'bundle' ? (
              <p className="text-sm text-ink-soft">
                A bundle has no stock or weight of its own: both come from the products inside it.
              </p>
            ) : (
              <>
                <Field
                  id="p-availability"
                  label="How it is supplied"
                  hint={AVAILABILITY_LABELS[f.availability_model].hint}
                >
                  <Select
                    id="p-availability"
                    value={f.availability_model}
                    onChange={(e) => {
                      set({ availability_model: e.target.value as AvailabilityModel })
                    }}
                  >
                    {(Object.keys(AVAILABILITY_LABELS) as AvailabilityModel[]).map((m) => (
                      <option key={m} value={m}>
                        {AVAILABILITY_LABELS[m].label}
                      </option>
                    ))}
                  </Select>
                </Field>
                {f.availability_model === 'stock_tracked' && !isNew && product.track_inventory && (
                  <p className="text-sm">
                    <strong>{totalAvailable}</strong> available to sell.{' '}
                    <Link
                      to={`/admin/inventory?product=${encodeURIComponent(product.id)}#adjust`}
                      className="font-semibold underline underline-offset-4"
                    >
                      Record stock
                    </Link>
                  </p>
                )}
                {f.availability_model === 'stock_tracked' &&
                  (isNew || !product.track_inventory) && (
                    <p className="text-sm text-warning">
                      After saving, add stock on the Inventory page; until then it can’t be ordered.
                    </p>
                  )}
                <Field
                  id="p-weight"
                  label={litre ? 'Shipping weight per litre (kg)' : 'Shipping weight (kg)'}
                  hint="Used to work out delivery fees. Example: 0.8"
                  error={errors.weight_kg}
                >
                  <TextInput
                    {...described('p-weight', errors.weight_kg, true)}
                    inputMode="decimal"
                    value={f.weight_kg}
                    onChange={(e) => {
                      set({ weight_kg: e.target.value })
                    }}
                  />
                </Field>
              </>
            )}
            {litre && (
              <div className="grid grid-cols-2 gap-3">
                <Field id="p-min" label="Minimum litres" error={errors.min_quantity}>
                  <TextInput
                    {...described('p-min', errors.min_quantity)}
                    inputMode="numeric"
                    value={f.min_quantity}
                    onChange={(e) => {
                      set({ min_quantity: e.target.value })
                    }}
                  />
                </Field>
                <Field id="p-step" label="Litres per step" error={errors.quantity_step}>
                  <TextInput
                    {...described('p-step', errors.quantity_step)}
                    inputMode="numeric"
                    value={f.quantity_step}
                    onChange={(e) => {
                      set({ quantity_step: e.target.value })
                    }}
                  />
                </Field>
              </div>
            )}
            <fieldset className="space-y-1">
              <legend className="text-sm font-semibold text-ink">Made to order (optional)</legend>
              <p id="p-lead-hint" className="text-xs text-ink-muted">
                Days needed to prepare it before delivery. Leave empty if it ships from stock.
              </p>
              <div className="flex items-center gap-2">
                <TextInput
                  aria-label="Fewest days"
                  aria-describedby="p-lead-hint"
                  inputMode="numeric"
                  value={f.lead_min}
                  onChange={(e) => {
                    set({ lead_min: e.target.value })
                  }}
                  className="w-20"
                />
                <span className="text-sm">to</span>
                <TextInput
                  aria-label="Most days"
                  aria-describedby="p-lead-hint"
                  inputMode="numeric"
                  value={f.lead_max}
                  onChange={(e) => {
                    set({ lead_max: e.target.value })
                  }}
                  className="w-20"
                />
                <span className="text-sm">days</span>
              </div>
              {errors.lead_max && (
                <p className="text-sm font-semibold text-brand-deep">{errors.lead_max}</p>
              )}
            </fieldset>
          </Card>

          <details
            className="rounded-2xl bg-surface p-5 ring-1 ring-ink/10"
            open={!!(errors.sku ?? errors.slug)}
          >
            <summary className="cursor-pointer text-sm font-bold text-ink">
              Advanced: product code and web address
            </summary>
            <div className="mt-4 space-y-4">
              {isNew && (
                <Toggle
                  label="Fill in from the product name"
                  checked={autoCodes}
                  onChange={setAutoCodes}
                />
              )}
              <Field
                id="p-sku"
                label="Product code (SKU)"
                error={errors.sku}
                hint="Used on orders and stock records."
              >
                <TextInput
                  {...described('p-sku', errors.sku, true)}
                  value={f.sku}
                  disabled={autoCodes}
                  onChange={(e) => {
                    set({ sku: e.target.value.toUpperCase() })
                  }}
                />
              </Field>
              <Field
                id="p-slug"
                label="Web address"
                error={errors.slug}
                hint={
                  <>
                    agoyinsaucespecial…/products/<strong>{f.slug || '…'}</strong>
                    {!isNew && ' Changing it breaks links already shared.'}
                  </>
                }
              >
                <TextInput
                  {...described('p-slug', errors.slug, true)}
                  value={f.slug}
                  disabled={autoCodes}
                  onChange={(e) => {
                    set({ slug: e.target.value })
                  }}
                />
              </Field>
            </div>
          </details>

          {!isNew && (
            <section className="space-y-2 rounded-2xl p-5 ring-1 ring-brand/30">
              <h2 className="text-sm font-bold text-brand-deep">Remove this product</h2>
              <p className="text-sm text-ink-soft">
                To stop selling it, switch off “Show in the shop” and save. Its orders and history
                are kept. Deleting is only possible for a product that has never been ordered or
                stocked.
              </p>
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(true)
                }}
                className="text-sm font-semibold text-brand-deep underline underline-offset-4"
              >
                Delete product
              </button>
            </section>
          )}
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-surface/95 backdrop-blur lg:left-64">
          <div className="mx-auto flex max-w-[90rem] flex-wrap items-center justify-end gap-3 px-4 py-3 sm:px-8">
            <p className="mr-auto text-sm text-ink-muted" aria-live="polite">
              {saving ? 'Saving…' : dirty ? 'Unsaved changes' : isNew ? '' : 'All changes saved'}
            </p>
            <Link
              to="/admin/products"
              className="text-sm font-semibold underline underline-offset-4"
            >
              {dirty ? 'Cancel' : 'Back to products'}
            </Link>
            <Button type="submit" disabled={saving || (!dirty && !isNew)}>
              {saving ? 'Saving…' : isNew ? 'Save product' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        confirmLabel="Leave and discard"
        destructive
        onCancel={() => {
          blocker.reset?.()
        }}
        onConfirm={() => {
          blocker.proceed?.()
        }}
      >
        <p>Your changes to this product have not been saved.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmDelete}
        title={`Delete “${product?.name ?? ''}”?`}
        confirmLabel="Delete permanently"
        destructive
        onCancel={() => {
          setConfirmDelete(false)
        }}
        onConfirm={() => void deleteProduct()}
      >
        <p>
          This removes the product, its photos and customer choices permanently. It can’t be undone.
        </p>
        <p>
          If it has ever been ordered or stocked, it will not be deleted; hide it from the shop
          instead.
        </p>
      </ConfirmDialog>
    </div>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-start gap-3">
      <input
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-brand"
        checked={checked}
        onChange={(e) => {
          onChange(e.target.checked)
        }}
      />
      <span>
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
    </label>
  )
}

function NairaInput({
  value,
  onChange,
  ...rest
}: {
  value: string
  onChange: (v: string) => void
  id: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden="true" className="font-bold text-ink">
        ₦
      </span>
      <TextInput
        {...rest}
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
        }}
      />
    </div>
  )
}

function ImagesCard({
  images,
  onChange,
  onRemove,
}: {
  images: ImageItem[]
  onChange: (images: ImageItem[]) => void
  onRemove: (img: ImageItem) => void
}) {
  const move = (i: number, by: number) => {
    const next = [...images]
    const [item] = next.splice(i, 1)
    if (item) next.splice(i + by, 0, item)
    onChange(next)
  }
  // shortcut: browser previews of new photos are not revoked; freed when the tab closes.
  return (
    <Card
      title="Photos"
      description="The first photo is the main one in the shop. JPG, PNG or WebP. Photos are uploaded when you save."
    >
      {images.length > 0 && (
        <ol className="grid gap-3 sm:grid-cols-2">
          {images.map((img, i) => (
            <li key={img.key} className="flex gap-3 rounded-xl bg-cream/70 p-3 ring-1 ring-ink/10">
              <img
                src={img.preview ?? imageUrl(requireSupabase(), img.storage_path ?? '')}
                alt=""
                className="size-20 shrink-0 rounded-lg bg-stone object-cover"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <label className="block text-xs font-semibold text-ink">
                  {i === 0 ? 'Main photo: description' : `Photo ${String(i + 1)}: description`}
                  <TextInput
                    className="mt-1"
                    value={img.alt_text}
                    placeholder="e.g. Jar of sauce on a wooden table"
                    onChange={(e) => {
                      onChange(
                        images.map((x) =>
                          x.key === img.key ? { ...x, alt_text: e.target.value } : x,
                        ),
                      )
                    }}
                  />
                </label>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
                  {i > 0 && (
                    <button
                      aria-label={`Move photo ${String(i + 1)} earlier`}
                      type="button"
                      className="underline"
                      onClick={() => {
                        move(i, -1)
                      }}
                    >
                      Move earlier
                    </button>
                  )}
                  {i < images.length - 1 && (
                    <button
                      aria-label={`Move photo ${String(i + 1)} later`}
                      type="button"
                      className="underline"
                      onClick={() => {
                        move(i, 1)
                      }}
                    >
                      Move later
                    </button>
                  )}
                  <button
                    aria-label={`Remove photo ${String(i + 1)}`}
                    type="button"
                    className="text-brand-deep underline"
                    onClick={() => {
                      onRemove(img)
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-semibold text-ink ring-1 ring-ink/25 focus-within:ring-2 focus-within:ring-ink hover:ring-ink/50">
        Add photos
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            onChange([
              ...images,
              ...files.map((file) => ({
                key: crypto.randomUUID(),
                file,
                preview: URL.createObjectURL(file),
                alt_text: '',
              })),
            ])
          }}
        />
      </label>
    </Card>
  )
}

function BundleCard({
  items,
  choices,
  onChange,
  confirmed,
  onConfirmed,
}: {
  items: ComponentItem[]
  choices: AdminProductRow[]
  onChange: (items: ComponentItem[]) => void
  confirmed: boolean
  onConfirmed: (v: boolean) => void
}) {
  const [pick, setPick] = useState('')
  const available = choices.filter((p) => !items.some((i) => i.component_product_id === p.id))
  return (
    <Card
      title="Products in this bundle"
      description="Customers get these products and quantities. The bundle can be sold only while every product in it is in stock."
    >
      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">No products added yet.</p>
      ) : (
        <ul className="divide-y divide-ink/10 rounded-xl ring-1 ring-ink/10">
          {items.map((it) => {
            const p = choices.find((c) => c.id === it.component_product_id)
            return (
              <li key={it.component_product_id} className="flex flex-wrap items-center gap-3 p-3">
                <span className="min-w-0 flex-1 text-sm font-semibold">
                  {p?.name ?? 'Unknown product'}
                </span>
                <label className="flex items-center gap-2 text-sm">
                  Quantity
                  <TextInput
                    inputMode="numeric"
                    value={it.quantity}
                    className="w-16"
                    onChange={(e) => {
                      onChange(
                        items.map((x) =>
                          x.component_product_id === it.component_product_id
                            ? { ...x, quantity: e.target.value }
                            : x,
                        ),
                      )
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="text-sm font-semibold text-brand-deep underline"
                  onClick={() => {
                    onChange(items.filter((x) => x !== it))
                  }}
                >
                  Remove<span className="sr-only">: {p?.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-semibold">
          Add a product
          <Select
            className="mt-1"
            value={pick}
            onChange={(e) => {
              setPick(e.target.value)
            }}
          >
            <option value="">Choose a product…</option>
            {available.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </label>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!pick}
          onClick={() => {
            onChange([...items, { component_product_id: pick, quantity: '1' }])
            setPick('')
          }}
        >
          Add to bundle
        </Button>
      </div>
      <Toggle
        label="Contents confirmed by the owner (shown to customers only when confirmed)"
        checked={confirmed}
        onChange={onConfirmed}
      />
    </Card>
  )
}

function OptionsCard({
  options,
  onChange,
}: {
  options: OptionItem[]
  onChange: (o: OptionItem[]) => void
}) {
  const update = (key: string, patch: Partial<OptionItem>) => {
    onChange(options.map((o) => (o.key === key ? { ...o, ...patch } : o)))
  }
  return (
    <Card
      title="Customer choices"
      description="Something the customer picks when ordering, such as bean type. Choices don’t change the price. Switch a value off to stop offering it; past orders keep what was chosen."
    >
      {options.map((o, oi) => (
        <fieldset key={o.key} className="space-y-3 rounded-xl p-4 ring-1 ring-ink/10">
          <legend className="sr-only">Choice {oi + 1}</legend>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1 text-sm font-semibold">
              Choice name
              <TextInput
                className="mt-1"
                value={o.label}
                placeholder="e.g. Bean type"
                onChange={(e) => {
                  update(o.key, { label: e.target.value })
                }}
              />
            </label>
            <Toggle
              label="Customer must choose"
              checked={o.is_required}
              onChange={(v) => {
                update(o.key, { is_required: v })
              }}
            />
            {!o.id && (
              <button
                type="button"
                className="text-sm font-semibold text-brand-deep underline"
                onClick={() => {
                  onChange(options.filter((x) => x.key !== o.key))
                }}
              >
                Remove choice
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {o.values.map((v, vi) => (
              <li key={v.id ?? `new-${String(vi)}`} className="flex flex-wrap items-center gap-3">
                <TextInput
                  aria-label={`Value ${String(vi + 1)} of ${o.label || 'this choice'}`}
                  value={v.label}
                  placeholder="e.g. Oloyin (honey beans)"
                  className="max-w-xs"
                  onChange={(e) => {
                    update(o.key, {
                      values: o.values.map((x, i) =>
                        i === vi ? { ...x, label: e.target.value } : x,
                      ),
                    })
                  }}
                />
                <Toggle
                  label="Offered"
                  checked={v.is_active}
                  onChange={(on) => {
                    update(o.key, {
                      values: o.values.map((x, i) => (i === vi ? { ...x, is_active: on } : x)),
                    })
                  }}
                />
                {!v.id && (
                  <button
                    type="button"
                    className="text-sm font-semibold text-brand-deep underline"
                    onClick={() => {
                      update(o.key, { values: o.values.filter((_, i) => i !== vi) })
                    }}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="text-sm font-semibold underline underline-offset-4"
            onClick={() => {
              update(o.key, { values: [...o.values, { label: '', is_active: true }] })
            }}
          >
            + Add a value
          </button>
        </fieldset>
      ))}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => {
          onChange([
            ...options,
            {
              key: crypto.randomUUID(),
              label: '',
              is_required: true,
              values: [{ label: '', is_active: true }],
            },
          ])
        }}
      >
        Add a customer choice
      </Button>
    </Card>
  )
}
