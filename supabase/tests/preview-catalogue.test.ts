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
      'select product_id, storage_path, alt_text from public.product_images',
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
})
