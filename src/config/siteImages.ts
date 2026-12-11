/**
 * Phase 1b storefront imagery and video. Files are generated into public/images
 * and public/videos by scripts/media/* from the Git-ignored image-masters/
 * folder; docs/IMAGE_ASSET_MANIFEST.md lists every file, crop and placement.
 * A test checks that every file named here exists.
 */
export interface SiteImage {
  /** File base in public/images; each served file is `${base}-${width}.webp`. */
  base: string
  widths: readonly number[]
  /** Intrinsic size of the largest variant, so the browser reserves space. */
  width: number
  height: number
  alt: string
}

export interface SiteVideo {
  src: string
  poster: string
  /** Used in the play button's accessible name. */
  title: string
  durationLabel: string
  /** Creator credit, as supplied by the owner (no profile link until one is verified). */
  credit: string
  width: number
  height: number
}

const plate =
  'Ewa Agoyin: soft mashed beans topped with dark agoyin pepper sauce, glossy with palm oil, beside fried plantain'

export const siteImages = {
  heroDesktop: {
    base: 'home-hero-ewa-agoyin-desktop',
    widths: [640, 960, 1280],
    width: 1280,
    height: 1024,
    alt: plate,
  },
  heroMobile: {
    base: 'home-hero-ewa-agoyin-mobile',
    widths: [800, 1200, 1536],
    width: 1536,
    height: 1024,
    alt: plate,
  },
  needEveryday: {
    base: 'need-everyday-cooking',
    widths: [480, 800],
    width: 800,
    height: 600,
    alt: 'Bowls of Ewa Agoyin shared around a family table',
  },
  needBundles: {
    base: 'ewa-agoyin-serving-topdown-card',
    widths: [480, 800],
    width: 800,
    height: 600,
    alt: 'A plate of Ewa Agoyin with fried plantain, seen from above',
  },
  servingSquare: {
    base: 'ewa-agoyin-serving-topdown',
    widths: [600, 1100],
    width: 1100,
    height: 1100,
    alt: 'A plate of Ewa Agoyin with fried plantain, seen from above',
  },
  needBusiness: {
    base: 'catering-bulk-service-card',
    widths: [480, 800],
    width: 800,
    height: 600,
    alt: 'Catering trays of mashed beans and agoyin sauce, with plates being served',
  },
  stepMash: {
    base: 'prepare-step-01-mash-beans',
    widths: [600, 1100],
    width: 1100,
    height: 825,
    alt: 'Cooked beans being mashed in a pot',
  },
  stepHeat: {
    base: 'prepare-step-02-heat-sauce',
    widths: [600, 1100],
    width: 1100,
    height: 825,
    alt: 'Agoyin sauce being stirred in a pan',
  },
  stepServe: {
    base: 'prepare-step-03-serve-ewa-agoyin',
    widths: [600, 1100],
    width: 1100,
    height: 825,
    alt: 'A plate of Ewa Agoyin served with fried plantain',
  },
  ingredients: {
    base: 'ingredients-flatlay',
    widths: [600, 1100],
    width: 1100,
    height: 733,
    alt: 'Ingredients laid out: red chilli peppers, red onions, fresh ginger, palm oil, salt and seasoning',
  },
  // Christmas gift collection (AI-generated presentation images approved by the business).
  giftsHeroDesktop: {
    base: 'christmas-gifts/christmas-gift-baskets-hero-desktop',
    widths: [800, 1200, 1672],
    width: 1672,
    height: 941,
    alt: 'Three Agoyin Sauce Special Christmas gift baskets with red and gold ribbons, filled with Agoyin Sauce, Agoyin Oil and bags of beans',
  },
  giftsHeroMobile: {
    base: 'christmas-gifts/christmas-gift-baskets-hero-mobile',
    widths: [600, 800, 1086],
    width: 1086,
    height: 1448,
    alt: 'Three Agoyin Sauce Special Christmas gift baskets with red and gold ribbons, filled with Agoyin Sauce, Agoyin Oil and bags of beans',
  },
  giftTasteOfHome: {
    base: 'christmas-gifts/gift-set-taste-of-home',
    widths: [480, 800, 1200],
    width: 1200,
    height: 1097,
    alt: 'Taste of Home gift basket: a jar of Agoyin Sauce and a bottle of Agoyin Oil with a red bow and a Merry Christmas card',
  },
  gift10Minute: {
    base: 'christmas-gifts/gift-set-10-minute-survival',
    widths: [480, 800, 1200],
    width: 1200,
    height: 1097,
    alt: '10-Minute Survival gift basket: a jar of Agoyin Sauce and a 3kg bag of clean-picked beans with a red bow and a Merry Christmas card',
  },
  giftComplete: {
    base: 'christmas-gifts/gift-set-complete-ewa-agoyin',
    widths: [480, 800, 1200],
    width: 1200,
    height: 1097,
    alt: 'Complete Ewa Agoyin gift basket: Agoyin Sauce, a 3kg bag of clean-picked beans and Agoyin Oil with a red bow and a Merry Christmas card',
  },
  cateringWide: {
    base: 'catering-bulk-service',
    widths: [600, 1100],
    width: 1100,
    height: 733,
    alt: 'A catering counter with trays of mashed beans and agoyin sauce, served plates and bread',
  },
  cateringSquare: {
    base: 'catering-bulk-service-square',
    widths: [600, 1024],
    width: 1024,
    height: 1024,
    alt: 'Agoyin sauce being served from a catering tray onto a plate of beans',
  },
  aboutLeadDesktop: {
    base: 'about-lead-heritage-desktop',
    widths: [1100, 1448],
    width: 1448,
    height: 724,
    alt: 'Two pots of agoyin pepper sauce cooking over an outdoor stove',
  },
  aboutLeadMobile: {
    base: 'about-lead-heritage-mobile',
    widths: [600, 900],
    width: 900,
    height: 675,
    alt: 'Two pots of agoyin pepper sauce cooking over an outdoor stove',
  },
  aboutCraft: {
    base: 'about-craft-slow-fry',
    widths: [600, 900],
    width: 900,
    height: 1125,
    alt: 'Pepper sauce being stirred with a wooden spoon in a cast-iron pot',
  },
  aboutCulture: {
    base: 'about-street-food-culture',
    widths: [600, 1100],
    width: 1100,
    height: 733,
    alt: 'A street-food stand serving agoyin sauce over beans, with bread and diners behind',
  },
} as const satisfies Record<string, SiteImage>

export const siteVideos = {
  preparationGuide: {
    src: '/videos/ewa-agoyin-preparation-guide.mp4',
    poster: '/images/ewa-agoyin-preparation-guide-poster.webp',
    title: 'making Ewa Agoyin at home with our sauce',
    durationLabel: '1 min',
    credit: 'Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies',
    width: 720,
    height: 1280,
  },
  productDemo: {
    src: '/videos/agoyin-sauce-special-product-demo.mp4',
    poster: '/images/agoyin-sauce-special-product-demo-poster.webp',
    title: 'Ewa Agoyin Sauce in use',
    durationLabel: '1 min',
    credit: 'Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies',
    width: 720,
    height: 1280,
  },
} as const satisfies Record<string, SiteVideo>

export function imageUrl(image: SiteImage, width: number = image.widths[0] ?? 0): string {
  return `/images/${image.base}-${String(width)}.webp`
}

export function imageSrcSet(image: SiteImage): string {
  return image.widths.map((w) => `${imageUrl(image, w)} ${String(w)}w`).join(', ')
}
