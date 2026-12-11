// @vitest-environment node
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  previewBundleComponents,
  previewCategories,
  previewImages,
  previewOptionValues,
  previewOptions,
  previewProducts,
} from '../../src/features/catalogue/preview-catalogue'
import {
  previewCampaignOffers,
  previewGiftComponents,
  previewGiftImages,
  previewGiftOptionValues,
  previewGiftOptions,
  previewGiftProducts,
} from '../../src/features/catalogue/preview-campaign'
import { createTestDb } from './helpers/db'

const fields = [
  'id',
  'sku',
  'slug',
  'name',
  'kind',
  'unit_price_kobo',
  'compare_at_price_kobo',
  'unit_label',
  'min_quantity',
  'quantity_step',
  'max_quantity',
  'is_active',
  'is_available',
  'track_inventory',
  'availability_model',
  'pod_allowed',
  'shipping_weight_grams',
  'short_description',
  'description',
  'ingredients',
  'preparation',
  'storage_info',
  'shelf_life',
  'production_lead_time_min_days',
  'production_lead_time_max_days',
  'bundle_contents_confirmed',
  'sort_order',
] as const

const byKey = <T>(rows: T[], key: (r: T) => string) =>
  [...rows].sort((a, b) => key(a).localeCompare(key(b)))

describe('preview catalogue', () => {
  it('matches the initial business data migration exactly', async () => {
    const db = await createTestDb()
    const { rows } = await db.query<Record<string, unknown>>(
      `select p.*, p.unit_price_kobo::int as unit_price_kobo,
              p.compare_at_price_kobo::int as compare_at_price_kobo, c.slug as category_slug
         from public.products p left join public.product_categories c on c.id = p.category_id
        where p.sku not like 'GIFT-%' -- Christmas gift sets: sold online only, while their offer runs
        order by p.sort_order`,
    )
    const pick = (r: object) =>
      Object.fromEntries(fields.map((f) => [f, (r as Record<string, unknown>)[f]]))
    const categorySlug = new Map(previewCategories.map((c) => [c.id, c.slug]))

    expect(previewProducts.map(pick)).toEqual(rows.map(pick))
    expect(previewProducts.map((p) => categorySlug.get(p.category_id ?? ''))).toEqual(
      rows.map((r) => r.category_slug),
    )

    const components = await db.query<{ b: string; c: string; q: number }>(
      `select bundle_product_id as b, component_product_id as c, quantity as q from public.bundle_components
        where bundle_product_id not in (select id from public.products where sku like 'GIFT-%')`,
    )
    const key = (r: { b: string; c: string }) => r.b + r.c
    expect(
      byKey(
        previewBundleComponents.map((r) => ({
          b: r.bundle_product_id,
          c: r.component_product_id,
          q: r.quantity,
        })),
        key,
      ),
    ).toEqual(byKey(components.rows, key))

    const images = await db.query<{ product_id: string; storage_path: string; alt_text: string }>(
      `select product_id, storage_path, alt_text from public.product_images
        where product_id not in (select id from public.products where sku like 'GIFT-%')`,
    )
    const imageKey = (r: { product_id: string }) => r.product_id
    expect(
      byKey(
        previewImages.map(({ product_id, storage_path, alt_text }) => ({
          product_id,
          storage_path,
          alt_text,
        })),
        imageKey,
      ),
    ).toEqual(byKey(images.rows, imageKey))

    const options = await db.query<{
      product_id: string
      code: string
      value: string
      label: string
    }>(
      `select o.product_id, o.code, v.code as value, v.label
         from public.product_options o join public.product_option_values v on v.option_id = o.id
        where v.is_active and o.product_id not in (select id from public.products where sku like 'GIFT-%')`,
    )
    const optionKey = (r: { product_id: string; value: string }) => r.product_id + r.value
    const previewOptionRows = previewOptionValues.map((v) => {
      const option = previewOptions.find((o) => o.id === v.option_id)
      return {
        product_id: option?.product_id ?? '',
        code: option?.code ?? '',
        value: v.code,
        label: v.label,
      }
    })
    expect(byKey(previewOptionRows, optionKey)).toEqual(byKey(options.rows, optionKey))
  })

  it('points every product image at a file shipped in public/', () => {
    for (const image of previewImages) {
      expect(existsSync(join(process.cwd(), 'public', image.storage_path))).toBe(true)
    }
    expect(existsSync(join(process.cwd(), 'public', 'brand', 'logo.png'))).toBe(true)
  })

  it('preview gift sets and offers match the Christmas migrations (by SKU)', async () => {
    const db = await createTestDb()
    await db.exec('update public.campaign_offers set is_active = true')
    const products = await db.query<Record<string, unknown>>(
      `select p.*, p.unit_price_kobo::int as unit_price_kobo,
              p.compare_at_price_kobo::int as compare_at_price_kobo
         from public.products p where p.sku like 'GIFT-%' order by p.sort_order`,
    )
    const pick = (r: object) =>
      Object.fromEntries(
        fields.filter((f) => f !== 'id').map((f) => [f, (r as Record<string, unknown>)[f]]),
      )
    expect(previewGiftProducts.map(pick)).toEqual(products.rows.map(pick))
    expect(previewGiftProducts.every((p) => p.category_id === null)).toBe(true)

    // Everything else is compared by SKU (the test database's ids are random).
    const skuOf = new Map(
      [...previewProducts, ...previewGiftProducts].map((p) => [p.id, p.sku] as const),
    )
    const sku = (id: string) => skuOf.get(id) ?? id
    const components = await db.query<{ gift: string; component: string; quantity: number }>(
      `select g.sku as gift, c.sku as component, bc.quantity
         from public.bundle_components bc
         join public.products g on g.id = bc.bundle_product_id
         join public.products c on c.id = bc.component_product_id
        where g.sku like 'GIFT-%' order by 1, 2`,
    )
    expect(
      previewGiftComponents(previewBundleComponents)
        .map((c) => ({
          gift: sku(c.bundle_product_id),
          component: sku(c.component_product_id),
          quantity: c.quantity,
        }))
        .sort((a, b) => (a.gift + a.component).localeCompare(b.gift + b.component)),
    ).toEqual(components.rows)

    const options = await db.query<{ gift: string; code: string; value: string; label: string }>(
      `select p.sku as gift, o.code, v.code as value, v.label
         from public.product_options o
         join public.products p on p.id = o.product_id
         join public.product_option_values v on v.option_id = o.id
        where p.sku like 'GIFT-%' and v.is_active order by 1, 3`,
    )
    expect(
      previewGiftOptionValues(previewOptionValues)
        .map((v) => {
          const o = previewGiftOptions.find((x) => x.id === v.option_id)
          return { gift: sku(o?.product_id ?? ''), code: o?.code, value: v.code, label: v.label }
        })
        .sort((a, b) => (a.gift + a.value).localeCompare(b.gift + b.value)),
    ).toEqual(options.rows)

    const images = await db.query<{ gift: string; path: string; alt: string }>(
      `select p.sku as gift, i.storage_path as path, i.alt_text as alt
         from public.product_images i join public.products p on p.id = i.product_id
        where p.sku like 'GIFT-%' order by 1`,
    )
    expect(
      previewGiftImages
        .map((i) => ({ gift: sku(i.product_id), path: i.storage_path, alt: i.alt_text }))
        .sort((a, b) => a.gift.localeCompare(b.gift)),
    ).toEqual(images.rows)
    for (const i of previewGiftImages) {
      expect(existsSync(join(process.cwd(), 'public', i.storage_path))).toBe(true)
    }

    const offers = await db.query<{
      sku: string
      type: string
      price: number
      s: string
      e: string
    }>(
      `select p.sku, o.offer_type as type, o.unit_price_kobo::int as price,
              o.starts_at::text as s, o.ends_at::text as e
         from public.campaign_offers o join public.products p on p.id = o.product_id order by 1`,
    )
    expect(
      previewCampaignOffers
        .map((o) => ({
          sku: sku(o.product_id),
          type: o.offer_type,
          price: o.unit_price_kobo,
          s: new Date(o.starts_at).getTime(),
          e: new Date(o.ends_at).getTime(),
        }))
        .sort((a, b) => a.sku.localeCompare(b.sku)),
    ).toEqual(
      offers.rows.map((r) => ({
        sku: r.sku,
        type: r.type,
        price: r.price,
        s: new Date(r.s).getTime(),
        e: new Date(r.e).getTime(),
      })),
    )
    expect(previewCampaignOffers.every((o) => o.exact_quantity === null)).toBe(true)
  })
})
