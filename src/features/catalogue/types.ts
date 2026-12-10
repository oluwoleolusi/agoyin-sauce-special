export type ProductKind = 'standard' | 'bundle' | 'custom_litre'
export type UnitLabel = 'item' | 'litre'
/** How a product is supplied; null for bundles (they follow their components). */
export type AvailabilityModel = 'stock_tracked' | 'procure_to_order' | 'made_to_order'

/** Database row shapes (snake_case), as returned by Supabase. */
export interface ProductRow {
  id: string
  sku: string
  slug: string
  name: string
  category_id: string | null
  kind: ProductKind
  unit_price_kobo: number
  /** "Was" price shown crossed out; display only. */
  compare_at_price_kobo: number | null
  unit_label: UnitLabel
  min_quantity: number
  quantity_step: number
  max_quantity: number | null
  is_active: boolean
  is_available: boolean
  /** Always equals availability_model === 'stock_tracked' (kept in sync by the database). */
  track_inventory: boolean
  availability_model: AvailabilityModel | null
  pod_allowed: boolean
  /** Estimated shipping weight per unit (grams); null for bundles/unknown. */
  shipping_weight_grams: number | null
  short_description: string | null
  description: string | null
  ingredients: string | null
  preparation: string | null
  storage_info: string | null
  shelf_life: string | null
  production_lead_time_min_days: number | null
  production_lead_time_max_days: number | null
  bundle_contents_confirmed: boolean
  sort_order: number
}

export interface CategoryRow {
  id: string
  slug: string
  name: string
  description: string | null
  sort_order: number
}

export interface ProductImageRow {
  product_id: string
  storage_path: string
  alt_text: string
  sort_order: number
}

export interface BundleComponentRow {
  bundle_product_id: string
  component_product_id: string
  quantity: number
}

export interface ProductOptionRow {
  id: string
  product_id: string
  code: string
  label: string
  is_required: boolean
  sort_order: number
}

export interface ProductOptionValueRow {
  id: string
  option_id: string
  code: string
  label: string
  is_active: boolean
  sort_order: number
}

/** A campaign price (campaign_offers). The server decides whether it applies. */
export interface CampaignOfferRow {
  product_id: string
  offer_type: 'bundle' | 'gift_set'
  unit_price_kobo: number
  exact_quantity: number | null
  starts_at: string
  ends_at: string
  is_active: boolean
}

export interface ProductOffer {
  type: 'bundle' | 'gift_set'
  unitPriceKobo: number
  /** The offer price applies only at exactly this quantity (Kitchen Power: 4 litres). */
  exactQuantity: number | null
  startsAt: string
  endsAt: string
  isActive: boolean
}

export interface ProductImage {
  url: string
  alt: string
}

/** A choice the customer makes for a product, such as the bean type. */
export interface ProductOption {
  code: string
  label: string
  required: boolean
  values: { code: string; label: string }[]
}

export interface Product {
  id: string
  sku: string
  slug: string
  name: string
  category: Category | null
  kind: ProductKind
  unitPriceKobo: number
  /** Crossed-out comparison price (e.g. the items bought separately). */
  compareAtPriceKobo: number | null
  unitLabel: UnitLabel
  minQuantity: number
  quantityStep: number
  maxQuantity: number | null
  /** Purchasable now (admin availability flag and, if tracked, stock). */
  isAvailable: boolean
  shortDescription: string | null
  description: string | null
  ingredients: string | null
  preparation: string | null
  storageInfo: string | null
  shelfLife: string | null
  /** false = online payment only (e.g. made-to-order sauce). */
  podAllowed: boolean
  leadTime: { minDays: number; maxDays: number } | null
  /** Only populated once the owner has confirmed the bundle contents. */
  bundleContents: BundleItem[] | null
  /** Choices to make before adding to the cart (active values only). */
  options: ProductOption[]
  images: ProductImage[]
  sortOrder: number
  /** Campaign offer, live or not; gift sets are only sold while theirs is live. */
  offer?: ProductOffer | null
}

/** One item in a bundle, with the component's published product details. */
export interface BundleItem {
  name: string
  quantity: number
  ingredients: string | null
  shelfLife: string | null
  storageInfo: string | null
}

export interface Category {
  id: string
  slug: string
  name: string
  description: string | null
  sortOrder: number
}

export interface Catalogue {
  products: Product[]
  categories: Category[]
  /** 'preview' = bundled sample data because no backend is configured. */
  source: 'live' | 'preview'
}
