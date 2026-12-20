import { CHRISTMAS, CHRISTMAS_OFFERS } from '../campaign/christmas'
import { PREVIEW_IDS, previewOptions, previewProducts } from './preview-catalogue'
import type {
  BundleComponentRow,
  CampaignOfferRow,
  ProductImageRow,
  ProductOptionRow,
  ProductOptionValueRow,
  ProductRow,
} from './types'

/**
 * PREVIEW DATA ONLY — the Christmas 2026 campaign for local preview (no
 * Supabase project configured), so the gift-set cards and a cart holding them
 * can be reviewed with the normal dev server. Kept apart from
 * preview-catalogue.ts, which mirrors the initial business data exactly.
 *
 * Mirrors migrations 20261213200000_christmas_campaign.sql (gift sets copy
 * their base bundle's components and bean option; offer prices and dates) and
 * 20261213220000_gift_set_images.sql (photographs). Ids are the production
 * products' ids. Checkout stays disabled in preview mode, so nothing here is
 * ever charged; a test checks these rows against the migrations.
 */
const GIFTS = [
  {
    id: '8cb20eb9-b0da-4b73-b024-0d508f332383',
    sku: 'GIFT-TASTE-OF-HOME',
    base: PREVIEW_IDS.tasteOfHome,
    slug: 'taste-of-home-christmas-gift-set',
    name: 'Taste of Home Christmas Gift Set',
    sort_order: 30,
    short_description:
      'Agoyin Sauce and Agoyin Oil in a handwoven gift basket with a handwritten card.',
    image: '/images/christmas-gifts/gift-set-taste-of-home-800.webp',
  },
  {
    id: '808cb82f-19f2-4206-a662-b95261d1816e',
    sku: 'GIFT-10-MINUTE',
    base: PREVIEW_IDS.survivalBundle,
    slug: '10-minute-survival-christmas-gift-set',
    name: '10-Minute Survival Christmas Gift Set',
    sort_order: 31,
    short_description:
      'Agoyin Sauce and 3kg of clean-picked beans in a handwoven gift basket with a handwritten card.',
    image: '/images/christmas-gifts/gift-set-10-minute-survival-800.webp',
  },
  {
    id: '0c557025-c5df-43da-869b-4b2b12e4f82f',
    sku: 'GIFT-COMPLETE',
    base: PREVIEW_IDS.completeBundle,
    slug: 'complete-ewa-agoyin-christmas-gift-set',
    name: 'Complete Ewa Agoyin Christmas Gift Set',
    sort_order: 32,
    short_description:
      'Agoyin Sauce, Agoyin Oil and 3kg of clean-picked beans in a handwoven gift basket with a handwritten card.',
    image: '/images/christmas-gifts/gift-set-complete-ewa-agoyin-800.webp',
  },
] as const

const offerFor = (sku: string) => {
  const offer = CHRISTMAS_OFFERS.find((o) => o.sku === sku)
  if (!offer) throw new Error(`No Christmas offer for ${sku}`)
  return offer
}

export const previewGiftProducts: ProductRow[] = GIFTS.map((g) => {
  const bundle = previewProducts.find((p) => p.id === g.base)
  if (!bundle) throw new Error(`No preview bundle for ${g.sku}`)
  return {
    ...bundle,
    id: g.id,
    sku: g.sku,
    slug: g.slug,
    name: g.name,
    category_id: null,
    unit_price_kobo: offerFor(g.sku).priceKobo,
    compare_at_price_kobo: null,
    short_description: g.short_description,
    sort_order: g.sort_order,
  }
})

export function previewGiftComponents(components: BundleComponentRow[]): BundleComponentRow[] {
  return GIFTS.flatMap((g) =>
    components
      .filter((c) => c.bundle_product_id === g.base)
      .map((c) => ({ ...c, bundle_product_id: g.id })),
  )
}

export const previewGiftOptions: ProductOptionRow[] = GIFTS.flatMap((g) =>
  previewOptions
    .filter((o) => o.product_id === g.base)
    .map((o) => ({ ...o, id: `preview-option-${g.id}`, product_id: g.id })),
)

export function previewGiftOptionValues(values: ProductOptionValueRow[]): ProductOptionValueRow[] {
  return previewGiftOptions.flatMap((giftOption) => {
    const baseOptionId = `preview-option-${GIFTS.find((g) => g.id === giftOption.product_id)?.base ?? ''}`
    return values
      .filter((v) => v.option_id === baseOptionId)
      .map((v) => ({
        ...v,
        id: v.id.replace(baseOptionId, giftOption.id),
        option_id: giftOption.id,
      }))
  })
}

export const previewGiftImages: ProductImageRow[] = GIFTS.map((g) => {
  const image = offerFor(g.sku).image
  return {
    product_id: g.id,
    storage_path: g.image,
    alt_text: image?.alt ?? g.name,
    sort_order: 0,
  }
})

const productIdBySku = new Map(
  [...previewProducts, ...previewGiftProducts].map((p) => [p.sku, p.id]),
)

/** The campaign_offers rows: one per Christmas offer, at the campaign's dates. */
export const previewCampaignOffers: CampaignOfferRow[] = CHRISTMAS_OFFERS.map((o) => {
  const productId = productIdBySku.get(o.sku)
  if (!productId) throw new Error(`No preview product for ${o.sku}`)
  return {
    product_id: productId,
    offer_type: o.type,
    unit_price_kobo: o.priceKobo,
    exact_quantity: null,
    starts_at: CHRISTMAS.startsAt,
    ends_at: CHRISTMAS.endsAt,
    is_active: true,
  }
})
