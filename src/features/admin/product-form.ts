import { parseNairaToKobo } from '../../lib/money'
import type { AvailabilityModel, ProductKind, ProductRow } from '../catalogue/types'

/** Product fields as the editor holds them: text in, parsed on save. */
export interface ProductForm {
  name: string
  kind: ProductKind
  category_id: string
  short_description: string
  description: string
  ingredients: string
  preparation: string
  storage_info: string
  shelf_life: string
  price: string
  compare_at: string
  weight_kg: string
  min_quantity: string
  quantity_step: string
  lead_min: string
  lead_max: string
  is_active: boolean
  is_available: boolean
  availability_model: AvailabilityModel
  pod_allowed: boolean
  price_confirmed: boolean
  bundle_contents_confirmed: boolean
  sku: string
  slug: string
}

export interface AdminProductRow extends ProductRow {
  price_confirmed: boolean
  updated_at: string
}

export const AVAILABILITY_LABELS: Record<AvailabilityModel, { label: string; hint: string }> = {
  stock_tracked: {
    label: 'Stock tracked',
    hint: 'Finished stock is counted; it can only be ordered while stock is available.',
  },
  procure_to_order: {
    label: 'Procured to order',
    hint: 'Sourced after an order is placed (e.g. Beans): orderable with no stock balance.',
  },
  made_to_order: {
    label: 'Made to order',
    hint: 'Produced after an order is placed (e.g. Kitchen Power): no finished stock.',
  },
}

export const KIND_LABELS: Record<ProductKind, string> = {
  standard: 'Single product',
  custom_litre: 'Sold by the litre',
  bundle: 'Bundle of other products',
}

const text = (v: string | null) => v ?? ''
const koboText = (k: number | null) => (k === null ? '' : String(k / 100))

export function formFromRow(p: AdminProductRow): ProductForm {
  return {
    name: p.name,
    kind: p.kind,
    category_id: p.category_id ?? '',
    short_description: text(p.short_description),
    description: text(p.description),
    ingredients: text(p.ingredients),
    preparation: text(p.preparation),
    storage_info: text(p.storage_info),
    shelf_life: text(p.shelf_life),
    price: koboText(p.unit_price_kobo),
    compare_at: koboText(p.compare_at_price_kobo),
    weight_kg: p.shipping_weight_grams === null ? '' : String(p.shipping_weight_grams / 1000),
    min_quantity: String(p.min_quantity),
    quantity_step: String(p.quantity_step),
    lead_min:
      p.production_lead_time_min_days === null ? '' : String(p.production_lead_time_min_days),
    lead_max:
      p.production_lead_time_max_days === null ? '' : String(p.production_lead_time_max_days),
    is_active: p.is_active,
    is_available: p.is_available,
    availability_model:
      p.availability_model ?? (p.track_inventory ? 'stock_tracked' : 'made_to_order'),
    pod_allowed: p.pod_allowed,
    price_confirmed: p.price_confirmed,
    bundle_contents_confirmed: p.bundle_contents_confirmed,
    sku: p.sku,
    slug: p.slug,
  }
}

/**
 * A new product starts hidden and not for sale: it reaches customers only when
 * someone deliberately publishes it.
 */
export function emptyForm(kind: ProductKind): ProductForm {
  return {
    name: '',
    kind,
    category_id: '',
    short_description: '',
    description: '',
    ingredients: '',
    preparation: '',
    storage_info: '',
    shelf_life: '',
    price: '',
    compare_at: '',
    weight_kg: '',
    min_quantity: '1',
    quantity_step: '1',
    lead_min: '',
    lead_max: '',
    is_active: false,
    is_available: false,
    // Bundles ignore this: they follow their components.
    availability_model: kind === 'custom_litre' ? 'made_to_order' : 'stock_tracked',
    pod_allowed: true,
    price_confirmed: true,
    bundle_contents_confirmed: false,
    sku: '',
    slug: '',
  }
}

export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

export const suggestSku = (name: string) =>
  slugify(name).toUpperCase().slice(0, 40).replace(/-+$/g, '')

/** '' -> null; "2.5" -> 2500; invalid -> undefined. */
export function parseGrams(kg: string): number | null | undefined {
  const t = kg.trim()
  if (t === '') return null
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return undefined
  const grams = Math.round(Number(t) * 1000)
  return grams > 0 ? grams : undefined
}

const wholeNumber = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN)

export type FieldErrors = Partial<Record<keyof ProductForm, string>>

const CONTENT = [
  'short_description',
  'description',
  'ingredients',
  'preparation',
  'storage_info',
  'shelf_life',
] as const

/**
 * Checks the form and builds the database row. Empty optional text becomes
 * null, so nothing is shown on the storefront for it.
 */
export function toProductRow(
  f: ProductForm,
): { ok: true; row: Record<string, unknown> } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {}
  if (!f.name.trim()) errors.name = 'Enter the product name.'
  const kobo = parseNairaToKobo(f.price)
  if (kobo === null || kobo <= 0) errors.price = 'Enter the selling price in naira, e.g. 12,530.'
  let compare: number | null = null
  if (f.compare_at.trim()) {
    compare = parseNairaToKobo(f.compare_at)
    if (compare === null || (kobo !== null && compare <= kobo))
      errors.compare_at = 'Must be higher than the selling price, or leave it empty.'
  }
  const grams = f.kind === 'bundle' ? null : parseGrams(f.weight_kg)
  if (grams === undefined) errors.weight_kg = 'Enter the weight in kg, e.g. 0.8, or leave it empty.'
  const min = wholeNumber(f.min_quantity)
  const step = wholeNumber(f.quantity_step)
  if (!(min >= 1)) errors.min_quantity = 'Enter a whole number of at least 1.'
  if (!(step >= 1)) errors.quantity_step = 'Enter a whole number of at least 1.'
  let leadMin: number | null = null
  let leadMax: number | null = null
  if (f.lead_min.trim() || f.lead_max.trim()) {
    leadMin = wholeNumber(f.lead_min)
    leadMax = wholeNumber(f.lead_max)
    if (!(leadMin >= 0 && leadMax >= leadMin))
      errors.lead_max =
        'Enter both numbers of days, the second at least the first, or leave both empty.'
  }
  if (f.shelf_life.trim().length > 200) errors.shelf_life = 'Keep this under 200 characters.'
  const slug = f.slug.trim()
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    errors.slug = 'Use lowercase letters, numbers and single hyphens, e.g. ewa-agoyin-sauce.'
  const sku = f.sku.trim().toUpperCase()
  if (!/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(sku))
    errors.sku = 'Use 2–40 capital letters, numbers or hyphens, e.g. SAUCE-800G.'
  if (Object.keys(errors).length) return { ok: false, errors }

  const row: Record<string, unknown> = {
    name: f.name.trim(),
    kind: f.kind,
    category_id: f.category_id || null,
    unit_label: f.kind === 'custom_litre' ? 'litre' : 'item',
    unit_price_kobo: kobo,
    compare_at_price_kobo: compare,
    shipping_weight_grams: grams,
    min_quantity: min,
    quantity_step: step,
    production_lead_time_min_days: leadMin,
    production_lead_time_max_days: leadMax,
    is_active: f.is_active,
    is_available: f.is_available,
    availability_model: f.kind === 'bundle' ? null : f.availability_model,
    track_inventory: f.kind !== 'bundle' && f.availability_model === 'stock_tracked',
    pod_allowed: f.pod_allowed,
    price_confirmed: f.price_confirmed,
    bundle_contents_confirmed: f.kind === 'bundle' ? f.bundle_contents_confirmed : false,
    sku,
    slug,
  }
  for (const key of CONTENT) row[key] = f[key].trim() || null
  return { ok: true, row }
}

/** What must be in place before a product can be shown to customers. */
export function publishChecklist(
  f: ProductForm,
  counts: { images: number; components: number },
): { label: string; done: boolean; required: boolean }[] {
  return [
    { label: 'Name and selling price', done: !!f.name.trim() && !!f.price.trim(), required: true },
    { label: 'At least one photo', done: counts.images > 0, required: true },
    { label: 'Short description', done: !!f.short_description.trim(), required: true },
    ...(f.kind === 'bundle'
      ? [{ label: 'Products in the bundle', done: counts.components > 0, required: true }]
      : [
          {
            label: 'Shipping weight (used for delivery fees)',
            done: !!f.weight_kg.trim(),
            required: false,
          },
        ]),
  ]
}
