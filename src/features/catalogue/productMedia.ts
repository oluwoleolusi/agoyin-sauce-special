import { siteImages, siteVideos, type SiteImage, type SiteVideo } from '../../config/siteImages'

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

const sauceIngredients = { ingredientsImage: siteImages.ingredients }

export const productMedia: Partial<Record<string, ProductMedia>> = {
  'SAUCE-800G': {
    ...sauceIngredients,
    gallery: [siteImages.servingSquare],
    video: siteVideos.productDemo,
    videoText:
      'A food creator cooks and mashes her beans, warms this sauce in a pan with her choice of protein, and serves it over the beans. One minute, with captions.',
  },
  'SAUCE-LITRE': { ...sauceIngredients, gallery: [siteImages.cateringSquare] },
  'BNDL-SAUCE-3JAR': { ...sauceIngredients, gallery: [siteImages.servingSquare] },
  'BNDL-TASTE-OF-HOME': sauceIngredients,
  'BNDL-10-MINUTE': sauceIngredients,
  'BNDL-COMPLETE': sauceIngredients,
}
