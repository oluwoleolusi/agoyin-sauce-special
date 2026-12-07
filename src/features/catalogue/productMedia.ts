import { siteVideos, type SiteImage, type SiteVideo } from '../../config/siteImages'

/**
 * Storefront media that goes with a product, by SKU, on top of its own
 * catalogue photos (product_images), which stay the primary image.
 */
export interface ProductMedia {
  /** Extra gallery images after the product's own photo (serving and use shots, never a substitute product photo). */
  gallery?: readonly SiteImage[]
  /** Shown in the "How to prepare" section. */
  video?: SiteVideo
  videoText?: string
  /** Shown in the "Ingredients" section: the sauce's ingredients. */
  ingredientsImage?: SiteImage
}

// The ingredients photograph shows ginger, which the published ingredient
// lists do not include. It stays off every product page until the owner
// confirms the ingredients (PHASE_1B_REDESIGN_PLAN.md, owner inputs).
export const productMedia: Partial<Record<string, ProductMedia>> = {
  'SAUCE-800G': {
    video: siteVideos.productDemo,
    videoText:
      'Grace mashes her beans, warms this sauce in a pan with her choice of protein, and serves it over the beans. One minute, with captions.',
  },
  // Kitchen Power: its own catalogue photo only, until the owner supplies product photographs.
}
