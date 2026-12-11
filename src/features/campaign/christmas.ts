import type { Product } from '../catalogue/types'
import { siteImages, type SiteImage } from '../../config/siteImages'

/**
 * Christmas 2026 campaign. Prices and dates here are for display; the server
 * (campaign_offers, migration 20261213200000) decides what is charged, and a
 * database test checks the two agree. Copy is from the owner's campaign
 * document "Agoyin Sauce Special Christmas Promotional Offers".
 */
export const CHRISTMAS = {
  startsAt: '2026-12-11T00:00:00+01:00',
  // Exclusive: the offer ends at midnight at the end of 19 December, Lagos time.
  endsAt: '2026-12-20T00:00:00+01:00',
  period: 'December 11–19, 2026',
} as const

/** Value comparisons, per the campaign document: one standard delivery per offer… */
export const STANDARD_DELIVERY_KOBO = 500_000
/** …plus gift packaging and preparation for gift sets. */
export const GIFT_PACKAGING_KOBO = 1_000_000

export type CampaignState = 'upcoming' | 'live' | 'ended'

export function campaignState(now: number = Date.now()): CampaignState {
  if (now < Date.parse(CHRISTMAS.startsAt)) return 'upcoming'
  return now < Date.parse(CHRISTMAS.endsAt) ? 'live' : 'ended'
}

export interface ChristmasOffer {
  sku: string
  type: 'bundle' | 'gift_set'
  /** Christmas price per item (for Kitchen Power: per litre), as the server charges. */
  priceKobo: number
  /** Kitchen Power: sold by the litre, from this minimum (the offer covers any larger quantity). */
  minLitres?: number
  title: string
  tagline: string
  contents: string[]
  body: string[]
  cta: string
  /** Gift sets: the campaign photograph shown on the card instead of the product image. */
  image?: SiteImage
}

const SAUCE = '800g Ready-to-Eat Agoyin Sauce'
const OIL = '1 Litre Agoyin Oil'
const BEANS = '3kg Clean-Picked Honey Beans'

export const CHRISTMAS_OFFERS: readonly ChristmasOffer[] = [
  {
    sku: 'BNDL-COMPLETE',
    type: 'bundle',
    priceKobo: 3_241_000,
    title: 'Complete Ewa Agoyin',
    tagline: 'The complete combination for your Christmas table!',
    contents: [SAUCE, OIL, BEANS],
    body: [
      'Everything you need to enjoy delicious Ewa Agoyin at home.',
      'Whether you’re hosting family, welcoming visitors or stocking up for the holidays, this is a fantastic choice.',
    ],
    cta: 'Get the Complete Bundle',
  },
  {
    sku: 'BNDL-TASTE-OF-HOME',
    type: 'bundle',
    priceKobo: 2_385_000,
    title: 'Taste of Home',
    tagline: 'For those who simply cannot do without authentic Agoyin!',
    contents: [SAUCE, OIL],
    body: ['Enjoy the familiar taste of Lagos Ewa Agoyin whenever the craving strikes.'],
    cta: 'Get Taste of Home',
  },
  {
    sku: 'BNDL-10-MINUTE',
    type: 'bundle',
    priceKobo: 2_541_000,
    title: '10-Minute Survival',
    tagline: 'For busy homes that still deserve delicious meals!',
    contents: [BEANS, SAUCE],
    body: [
      'Your beans and sauce essentials, brought together for convenient, satisfying meals without starting your sauce preparation from scratch.',
    ],
    cta: 'Get 10-Minute Survival',
  },
  {
    sku: 'BNDL-SAUCE-3JAR',
    type: 'bundle',
    priceKobo: 3_799_900,
    title: 'Three-Jar Ewa Agoyin Sauce Bundle',
    tagline: 'One jar is never enough!',
    contents: ['Three 800g jars of Ready-to-Eat Agoyin Sauce'],
    body: [
      'If you already know how quickly your family goes through Agoyin Sauce, this is your chance to stock up!',
      'More delicious meals, more convenience and enough to share.',
    ],
    cta: 'Get your three jars',
  },
  {
    sku: 'SAUCE-LITRE',
    type: 'bundle',
    priceKobo: 1_500_000,
    minLitres: 4,
    title: '4-Litre Kitchen Power',
    tagline: 'For big families, serious Agoyin lovers and anyone preparing for a crowd!',
    contents: ['4 Litres of Agoyin Sauce (minimum order)', 'Larger quantities available'],
    body: [
      'Hosting a family reunion? Feeding plenty of visitors? Or simply stocking up because you know how much you’ll need?',
      'This is the option for you.',
      'Christmas price: ₦15,000 per litre on every order of 4 litres or more, with free delivery.',
    ],
    cta: 'Get Kitchen Power',
  },
  {
    sku: 'GIFT-TASTE-OF-HOME',
    image: siteImages.giftTasteOfHome,
    type: 'gift_set',
    priceKobo: 3_185_000,
    title: 'Taste of Home Gift Set',
    tagline: 'For the person who loves good food and appreciates the taste of home.',
    contents: ['Ready-to-eat Agoyin Sauce (800g)', 'Agoyin Oil (1 litre)'],
    body: [
      'A delicious combination of our ready-to-eat Agoyin Sauce and Agoyin Oil.',
      'Perfect for someone who loves enjoying authentic Lagos Ewa Agoyin without having to start preparing everything from scratch.',
      'A little taste of home, beautifully packaged and delivered with love.',
    ],
    cta: 'Send this gift',
  },
  {
    sku: 'GIFT-10-MINUTE',
    image: siteImages.gift10Minute,
    type: 'gift_set',
    priceKobo: 3_341_000,
    title: '10-Minute Survival Gift Set',
    tagline: 'For the busy person who still deserves a delicious meal.',
    contents: ['Ready-to-eat Agoyin Sauce (800g)', '3kg of Clean-Picked Honey Beans'],
    body: [
      'Our ready-to-eat Agoyin Sauce paired with 3kg of Clean-Picked Honey Beans.',
      'It’s a thoughtful gift that makes preparing a satisfying meal easier, even on those days when there’s barely enough time to cook.',
      'Because good food should never have to wait for a special occasion.',
    ],
    cta: 'Send this gift',
  },
  {
    sku: 'GIFT-COMPLETE',
    image: siteImages.giftComplete,
    type: 'gift_set',
    priceKobo: 4_041_000,
    title: 'Complete Ewa Agoyin Gift Set',
    tagline: 'For someone who deserves the complete taste-of-home experience.',
    contents: [
      'Ready-to-eat Agoyin Sauce (800g)',
      'Agoyin Oil (1 litre)',
      '3kg of Clean-Picked Honey Beans',
    ],
    body: [
      'This is the full experience: our ready-to-eat Agoyin Sauce, Agoyin Oil and 3kg of Clean-Picked Honey Beans.',
      'Everything they need to enjoy a delicious pot of Ewa Agoyin at home.',
      'It’s a wonderful choice for parents, family members, special friends and anyone who appreciates authentic Lagos food.',
    ],
    cta: 'Send this gift',
  },
]

/** Price of the smallest offer: one item, or the minimum litres of Kitchen Power. */
export const offerPriceKobo = (offer: ChristmasOffer) => offer.priceKobo * (offer.minLitres ?? 1)

/** Kitchen Power Christmas total for a number of litres. */
export const kitchenPowerTotalKobo = (litres: number, perLitreKobo: number) => litres * perLitreKobo

/**
 * "Bundle value" from the CURRENT normal prices of the contents, plus one
 * standard delivery (and gift packaging for gift sets). A calculated comparison,
 * never a former price. null when a price cannot be verified from the catalogue.
 */
export function offerValueKobo(offer: ChristmasOffer, products: Product[]): number | null {
  const product = products.find((p) => p.sku === offer.sku)
  if (!product) return null
  let goods: number | null
  if (offer.minLitres) {
    goods = product.unitPriceKobo * offer.minLitres
  } else {
    const contents = product.bundleContents
    if (!contents?.length) return null
    goods = 0
    for (const item of contents) {
      const component = products.find((p) => p.name === item.name)
      if (!component) return null
      goods += component.unitPriceKobo * item.quantity
    }
  }
  return goods + STANDARD_DELIVERY_KOBO + (offer.type === 'gift_set' ? GIFT_PACKAGING_KOBO : 0)
}
