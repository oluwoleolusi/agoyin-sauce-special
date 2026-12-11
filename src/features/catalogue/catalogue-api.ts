import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import {
  previewBundleComponents,
  previewCategories,
  previewImages,
  previewOptionValues,
  previewOptions,
  previewProducts,
} from './preview-catalogue'
import {
  previewCampaignOffers,
  previewGiftComponents,
  previewGiftImages,
  previewGiftOptionValues,
  previewGiftOptions,
  previewGiftProducts,
} from './preview-campaign'
import type {
  BundleComponentRow,
  CampaignOfferRow,
  Catalogue,
  Category,
  CategoryRow,
  Product,
  ProductImageRow,
  ProductOption,
  ProductOptionRow,
  ProductOptionValueRow,
  ProductRow,
} from './types'

export const PRODUCT_IMAGE_BUCKET = 'product-images'

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    sortOrder: row.sort_order,
  }
}

export function imageUrl(client: SupabaseClient | null, storagePath: string): string {
  if (storagePath.startsWith('/') || /^https?:\/\//.test(storagePath)) return storagePath
  if (!client) return storagePath
  return client.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(storagePath).data.publicUrl
}

export interface CatalogueRows {
  products: ProductRow[]
  categories: CategoryRow[]
  images: ProductImageRow[]
  bundleComponents: BundleComponentRow[]
  options: ProductOptionRow[]
  optionValues: ProductOptionValueRow[]
  /** product_id -> in_stock for stock-tracked products */
  stock: Map<string, boolean>
  offers?: CampaignOfferRow[]
}

function optionsFor(rows: CatalogueRows, productId: string): ProductOption[] {
  return rows.options
    .filter((o) => o.product_id === productId)
    .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))
    .map((o) => ({
      code: o.code,
      label: o.label,
      required: o.is_required,
      values: rows.optionValues
        .filter((v) => v.option_id === o.id && v.is_active)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((v) => ({ code: v.code, label: v.label })),
    }))
}

/** Pure mapping from database rows to storefront products. */
export function buildCatalogue(
  rows: CatalogueRows,
  source: Catalogue['source'],
  resolveImage: (path: string) => string = (p) => p,
): Catalogue {
  const categories = rows.categories.map(toCategory).sort((a, b) => a.sortOrder - b.sortOrder)
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const productById = new Map(rows.products.map((p) => [p.id, p]))

  const products = rows.products
    .filter((p) => p.is_active)
    .map((row): Product => {
      // Stock-tracked products and bundles of them are listed by
      // public_stock_status; anything unlisted is not stock-limited. Preview
      // mode has no stock data, so everything shows as available there.
      const inStock = rows.stock.get(row.id) ?? (source === 'preview' || !row.track_inventory)
      const components = rows.bundleComponents.filter((c) => c.bundle_product_id === row.id)
      const offer = rows.offers?.find((o) => o.product_id === row.id)
      return {
        id: row.id,
        sku: row.sku,
        slug: row.slug,
        name: row.name,
        category: row.category_id ? (categoryById.get(row.category_id) ?? null) : null,
        kind: row.kind,
        unitPriceKobo: row.unit_price_kobo,
        compareAtPriceKobo:
          row.compare_at_price_kobo !== null && row.compare_at_price_kobo > row.unit_price_kobo
            ? row.compare_at_price_kobo
            : null,
        unitLabel: row.unit_label,
        minQuantity: row.min_quantity,
        quantityStep: row.quantity_step,
        maxQuantity: row.max_quantity,
        isAvailable: row.is_available && inStock,
        shortDescription: row.short_description,
        description: row.description,
        ingredients: row.ingredients,
        preparation: row.preparation,
        storageInfo: row.storage_info,
        shelfLife: row.shelf_life,
        podAllowed: row.pod_allowed,
        leadTime:
          row.production_lead_time_min_days !== null && row.production_lead_time_max_days !== null
            ? {
                minDays: row.production_lead_time_min_days,
                maxDays: row.production_lead_time_max_days,
              }
            : null,
        bundleContents:
          row.kind === 'bundle' && row.bundle_contents_confirmed && components.length > 0
            ? components.map((c) => {
                const component = productById.get(c.component_product_id)
                return {
                  name: component?.name ?? 'Item',
                  quantity: c.quantity,
                  ingredients: component?.ingredients ?? null,
                  shelfLife: component?.shelf_life ?? null,
                  storageInfo: component?.storage_info ?? null,
                }
              })
            : null,
        options: optionsFor(rows, row.id),
        images: rows.images
          .filter((i) => i.product_id === row.id)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((i) => ({ url: resolveImage(i.storage_path), alt: i.alt_text })),
        sortOrder: row.sort_order,
        offer: offer
          ? {
              type: offer.offer_type,
              unitPriceKobo: offer.unit_price_kobo,
              exactQuantity: offer.exact_quantity,
              startsAt: offer.starts_at,
              endsAt: offer.ends_at,
              isActive: offer.is_active,
            }
          : null,
      }
    })
    .sort((a, b) => a.sortOrder - b.sortOrder)

  return { products, categories, source }
}

async function fetchLiveCatalogue(client: SupabaseClient): Promise<Catalogue> {
  const [products, categories, images, bundles, options, optionValues, stock, offers] =
    await Promise.all([
      client.from('products').select('*').eq('is_active', true),
      client.from('product_categories').select('*').eq('is_active', true),
      client.from('product_images').select('product_id, storage_path, alt_text, sort_order'),
      client.from('bundle_components').select('bundle_product_id, component_product_id, quantity'),
      client.from('product_options').select('id, product_id, code, label, is_required, sort_order'),
      client
        .from('product_option_values')
        .select('id, option_id, code, label, is_active, sort_order')
        .eq('is_active', true),
      client.rpc('public_stock_status'),
      client
        .from('campaign_offers')
        .select(
          'product_id, offer_type, unit_price_kobo, exact_quantity, starts_at, ends_at, is_active',
        ),
    ])
  const failed = [products, categories, images, bundles, options, optionValues, stock, offers].find(
    (r) => r.error,
  )
  if (failed?.error) throw new Error(failed.error.message)

  const stockRows = (stock.data ?? []) as { product_id: string; in_stock: boolean }[]
  return buildCatalogue(
    {
      products: (products.data ?? []) as ProductRow[],
      categories: (categories.data ?? []) as CategoryRow[],
      images: images.data ?? [],
      bundleComponents: bundles.data ?? [],
      options: options.data ?? [],
      optionValues: optionValues.data ?? [],
      stock: new Map(stockRows.map((s) => [s.product_id, s.in_stock])),
      offers: offers.data ?? [],
    },
    'live',
    (path) => imageUrl(client, path),
  )
}

/**
 * The preview catalogue (no Supabase project configured). `campaign` adds the
 * Christmas campaign (gift sets and offers, preview-campaign.ts) for the local
 * dev server; tests use the plain catalogue so their prices do not depend on
 * today's date.
 */
export function previewCatalogue(options: { campaign?: boolean } = {}): Catalogue {
  const c = options.campaign
  return buildCatalogue(
    {
      products: c ? [...previewProducts, ...previewGiftProducts] : previewProducts,
      categories: previewCategories,
      images: c ? [...previewImages, ...previewGiftImages] : previewImages,
      bundleComponents: c
        ? [...previewBundleComponents, ...previewGiftComponents(previewBundleComponents)]
        : previewBundleComponents,
      options: c ? [...previewOptions, ...previewGiftOptions] : previewOptions,
      optionValues: c
        ? [...previewOptionValues, ...previewGiftOptionValues(previewOptionValues)]
        : previewOptionValues,
      stock: new Map(),
      offers: c ? previewCampaignOffers : [],
    },
    'preview',
  )
}

let cache: Promise<Catalogue> | null = null

export function loadCatalogue(options: { refresh?: boolean } = {}): Promise<Catalogue> {
  if (!cache || options.refresh) {
    cache = supabase
      ? fetchLiveCatalogue(supabase)
      : Promise.resolve(previewCatalogue({ campaign: true }))
    cache.catch(() => {
      cache = null
    })
  }
  return cache
}
