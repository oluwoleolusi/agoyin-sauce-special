import type {
  BundleComponentRow,
  CategoryRow,
  ProductImageRow,
  ProductOptionRow,
  ProductOptionValueRow,
  ProductRow,
} from './types'

/**
 * PREVIEW DATA ONLY — used when no Supabase project is configured so the
 * storefront can be reviewed locally. It mirrors the initial business data
 * migration (supabase/migrations/*_initial_business_data.sql); a test fails
 * if the two drift apart. In a connected environment the database is the only
 * source of products and prices, and checkout is disabled in preview mode.
 */
export const previewCategories: CategoryRow[] = [
  { id: 'preview-sauce', slug: 'sauce', name: 'Sauce', description: null, sort_order: 1 },
  { id: 'preview-bundles', slug: 'bundles', name: 'Bundles', description: null, sort_order: 2 },
  {
    id: 'preview-beans-and-oil',
    slug: 'beans-and-oil',
    name: 'Beans & Oil',
    description: null,
    sort_order: 3,
  },
]

const id = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`

export const PREVIEW_IDS = {
  sauce800g: id(1),
  sauceLitre: id(2),
  tasteOfHome: id(3),
  survivalBundle: id(4),
  completeBundle: id(5),
  threeJarBundle: id(6),
  beans: id(8),
  oil: id(9),
} as const

const SAUCE_INGREDIENTS = 'Chilli peppers, palm oil, onions, salt and seasoning.'
const SAUCE_STORAGE = 'Store in a cool place and refrigerate after opening.'

const base = {
  max_quantity: null,
  is_active: true,
  is_available: true,
  track_inventory: false,
  pod_allowed: true,
  compare_at_price_kobo: null,
  shipping_weight_grams: null,
  description: null,
  ingredients: null,
  preparation: null,
  storage_info: null,
  shelf_life: null,
  min_quantity: 1,
  quantity_step: 1,
  unit_label: 'item',
  production_lead_time_min_days: null,
  production_lead_time_max_days: null,
  bundle_contents_confirmed: false,
} satisfies Partial<ProductRow>

const bundle = {
  ...base,
  kind: 'bundle',
  category_id: 'preview-bundles',
  bundle_contents_confirmed: true,
} satisfies Partial<ProductRow>

export const previewProducts: ProductRow[] = [
  {
    ...base,
    id: PREVIEW_IDS.sauce800g,
    sku: 'SAUCE-800G',
    slug: 'ewa-agoyin-sauce-800g',
    name: 'Ewa Agoyin Sauce — 800g',
    category_id: 'preview-sauce',
    kind: 'standard',
    unit_price_kobo: 1253000,
    short_description:
      'Our signature Agoyin Sauce Special in an 800g jar, for beans, bread, yam, rice, plantain and more.',
    description:
      'Enjoy the rich taste of Ewa Agoyin with our signature Agoyin Sauce Special. It is the companion for beans, bread, yam, rice, plantain and more.\n\nNet weight: 800g. Serves approximately 20–25 standard portions, depending on appetite and portion size.',
    ingredients: SAUCE_INGREDIENTS,
    preparation:
      'Heat a pan and add palm oil or Spicy Ewa Agoyin Oil. Reduce the heat to low, add the sauce, stir and heat for about one minute.',
    shelf_life: '3 months',
    storage_info: SAUCE_STORAGE,
    track_inventory: true,
    shipping_weight_grams: 800,
    sort_order: 1,
  },
  {
    ...base,
    id: PREVIEW_IDS.sauceLitre,
    sku: 'SAUCE-LITRE',
    slug: 'kitchen-power-sauce-by-the-litre',
    name: 'Kitchen Power — Ewa Agoyin Sauce by the Litre',
    category_id: 'preview-sauce',
    kind: 'custom_litre',
    unit_price_kobo: 1565000,
    unit_label: 'litre',
    min_quantity: 4,
    production_lead_time_min_days: 3,
    production_lead_time_max_days: 5,
    // Made to order and online-payment only; about 1 kg per litre.
    pod_allowed: false,
    shipping_weight_grams: 1000,
    ingredients: SAUCE_INGREDIENTS,
    shelf_life: '3 months',
    storage_info: SAUCE_STORAGE,
    short_description:
      'Made-to-order Ewa Agoyin Sauce for food businesses, caterers and bulk buyers. From 4 litres, in whole litres.',
    description:
      'A made-to-order bulk service for food businesses that need consistent, ready-to-use Agoyin Sauce: food business owners, caterers and event planners, restaurants and bukas, food vendors and bulk resellers.\n\nOrder 4 litres or more, in whole litres. This sauce is made to order, not pre-stocked: production takes 3–5 working days after payment is confirmed, and delivery starts once production is complete. Delivery time and the delivery fee are separate.',
    sort_order: 2,
  },
  {
    ...bundle,
    id: PREVIEW_IDS.tasteOfHome,
    sku: 'BNDL-TASTE-OF-HOME',
    slug: 'taste-of-home-bundle',
    name: 'Taste of Home Bundle',
    unit_price_kobo: 2038000,
    short_description:
      'For nostalgia and comfort-food lovers: the Lagos Ewa Agoyin taste, anywhere.',
    sort_order: 10,
  },
  {
    ...bundle,
    id: PREVIEW_IDS.survivalBundle,
    sku: 'BNDL-10-MINUTE',
    slug: '10-minute-survival-bundle',
    name: '10-Minute Survival Bundle',
    unit_price_kobo: 2194000,
    short_description:
      'For busy professionals on the go: sauce and beans, with your choice of bean type.',
    sort_order: 11,
  },
  {
    ...bundle,
    id: PREVIEW_IDS.completeBundle,
    sku: 'BNDL-COMPLETE',
    slug: 'complete-ewa-agoyin-bundle',
    name: 'Complete Ewa Agoyin Bundle',
    unit_price_kobo: 2979000,
    short_description:
      'For stress-free family breakfasts: a complete Ewa Agoyin setup for home use.',
    sort_order: 12,
  },
  {
    ...bundle,
    id: PREVIEW_IDS.threeJarBundle,
    sku: 'BNDL-SAUCE-3JAR',
    slug: 'ewa-agoyin-sauce-3-jar-bundle',
    name: 'Ewa Agoyin Sauce Bundle (3 Jars)',
    unit_price_kobo: 3561800,
    compare_at_price_kobo: 3759000,
    short_description:
      'Three 800g jars for families, weekly meal planning and regular Ewa Agoyin lovers.',
    sort_order: 13,
  },
  {
    ...base,
    id: PREVIEW_IDS.beans,
    sku: 'BEANS-3KG',
    slug: 'clean-handpicked-beans-3kg',
    name: 'Beans (Clean & Handpicked) — 3kg',
    category_id: 'preview-beans-and-oil',
    kind: 'standard',
    unit_price_kobo: 941000,
    short_description:
      'Clean, handpicked beans in a 3kg pack, in your choice of bean type. Pairs with Ewa Agoyin Sauce and Spicy Ewa Agoyin Oil.',
    track_inventory: true,
    shipping_weight_grams: 3000,
    sort_order: 20,
  },
  {
    ...base,
    id: PREVIEW_IDS.oil,
    sku: 'OIL-1L',
    slug: 'spicy-ewa-agoyin-oil-1-litre',
    name: 'Spicy Ewa Agoyin Oil — 1 Litre',
    category_id: 'preview-beans-and-oil',
    kind: 'standard',
    unit_price_kobo: 785000,
    short_description:
      'The flavour base that gives Ewa Agoyin its signature deep, rich and spicy aroma.',
    track_inventory: true,
    shipping_weight_grams: 1000,
    sort_order: 21,
  },
]

export const previewBundleComponents: BundleComponentRow[] = (
  [
    [PREVIEW_IDS.tasteOfHome, PREVIEW_IDS.sauce800g, 1],
    [PREVIEW_IDS.tasteOfHome, PREVIEW_IDS.oil, 1],
    [PREVIEW_IDS.survivalBundle, PREVIEW_IDS.sauce800g, 1],
    [PREVIEW_IDS.survivalBundle, PREVIEW_IDS.beans, 1],
    [PREVIEW_IDS.completeBundle, PREVIEW_IDS.sauce800g, 1],
    [PREVIEW_IDS.completeBundle, PREVIEW_IDS.beans, 1],
    [PREVIEW_IDS.completeBundle, PREVIEW_IDS.oil, 1],
    [PREVIEW_IDS.threeJarBundle, PREVIEW_IDS.sauce800g, 3],
  ] as [string, string, number][]
).map(([bundleId, componentId, quantity]) => ({
  bundle_product_id: bundleId,
  component_product_id: componentId,
  quantity,
}))

export const previewOptions: ProductOptionRow[] = [
  PREVIEW_IDS.survivalBundle,
  PREVIEW_IDS.completeBundle,
  PREVIEW_IDS.beans,
].map((productId) => ({
  id: `preview-option-${productId}`,
  product_id: productId,
  code: 'bean_type',
  label: 'Bean type',
  is_required: true,
  sort_order: 0,
}))

export const previewOptionValues: ProductOptionValueRow[] = previewOptions.flatMap((o) => [
  {
    id: `${o.id}-oloyin`,
    option_id: o.id,
    code: 'oloyin',
    label: 'Oloyin (Honey) Beans',
    is_active: true,
    sort_order: 1,
  },
  {
    id: `${o.id}-drum`,
    option_id: o.id,
    code: 'drum',
    label: 'Drum Beans',
    is_active: true,
    sort_order: 2,
  },
])

export const previewImages: ProductImageRow[] = (
  [
    [
      PREVIEW_IDS.sauce800g,
      '/products/sauce-800g/sauce-800g.jpeg',
      'A hand holding a jar of Agoyin Sauce Special with a red lid',
    ],
    [
      PREVIEW_IDS.sauceLitre,
      '/products/kitchen-power/kitchen-power.jpeg',
      'A large tub of Agoyin sauce beside onions, ginger and dried chillies',
    ],
    [
      PREVIEW_IDS.tasteOfHome,
      '/products/taste-of-home/taste-of-home.png',
      'A jar of Agoyin Sauce Special next to a bottle of Agoyin oil',
    ],
    [
      PREVIEW_IDS.survivalBundle,
      '/products/survival-bundle/survival-bundle.png',
      'A jar of Agoyin Sauce Special next to a 3kg pack of beans',
    ],
    [
      PREVIEW_IDS.completeBundle,
      '/products/complete-ewa-agoyin/complete-ewa-agoyin.png',
      'A jar of Agoyin Sauce Special, a 3kg pack of beans and a bottle of Agoyin oil',
    ],
    [
      PREVIEW_IDS.threeJarBundle,
      '/products/sauce-3-jar-bundle/sauce-3-jar-bundle.jpeg',
      'Three stacked jars of Agoyin Sauce Special',
    ],
    [
      PREVIEW_IDS.beans,
      '/products/beans-3kg/beans-3kg.jpeg',
      'A 3kg pack of clean, handpicked beans on a kitchen counter',
    ],
    [
      PREVIEW_IDS.oil,
      '/products/spicy-oil-1l/spicy-oil-1l.jpeg',
      'A hand holding a 1-litre bottle of spicy Agoyin oil',
    ],
  ] as [string, string, string][]
).map(([productId, path, alt]) => ({
  product_id: productId,
  storage_path: path,
  alt_text: alt,
  sort_order: 0,
}))
