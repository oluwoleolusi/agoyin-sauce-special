import { describe, expect, it } from 'vitest'
import { emptyForm, publishChecklist, slugify, suggestSku, toProductRow } from './product-form'

const valid = () => ({
  ...emptyForm('standard'),
  name: 'Ewa Agoyin Sauce — 800g',
  price: '12,530',
  slug: 'ewa-agoyin-sauce-800g',
  sku: 'SAUCE-800G',
})

describe('product form', () => {
  it('starts new products hidden and not for sale', () => {
    const f = emptyForm('standard')
    expect([f.is_active, f.is_available]).toEqual([false, false])
    expect(emptyForm('standard').availability_model).toBe('stock_tracked')
    expect(emptyForm('custom_litre').availability_model).toBe('made_to_order')
  })

  it('converts naira to kobo and empty text to null', () => {
    const r = toProductRow({ ...valid(), weight_kg: '0.8', description: '  ' })
    expect(r.ok && r.row.unit_price_kobo).toBe(1_253_000)
    expect(r.ok && r.row.shipping_weight_grams).toBe(800)
    expect(r.ok && r.row.description).toBeNull()
    expect(r.ok && r.row.compare_at_price_kobo).toBeNull()
  })

  it('keeps litre products in litres and bundles without stock or weight', () => {
    const litre = toProductRow({ ...valid(), kind: 'custom_litre', min_quantity: '4' })
    expect(litre.ok && [litre.row.unit_label, litre.row.min_quantity]).toEqual(['litre', 4])
    const bundle = toProductRow({
      ...valid(),
      kind: 'bundle',
      availability_model: 'stock_tracked',
      weight_kg: '2',
    })
    expect(bundle.ok && [bundle.row.track_inventory, bundle.row.shipping_weight_grams]).toEqual([
      false,
      null,
    ])
  })

  it('keeps track_inventory in step with the availability model', () => {
    const beans = toProductRow({ ...valid(), availability_model: 'procure_to_order' })
    expect(beans.ok && [beans.row.availability_model, beans.row.track_inventory]).toEqual([
      'procure_to_order',
      false,
    ])
    const jar = toProductRow(valid())
    expect(jar.ok && jar.row.track_inventory).toBe(true)
  })

  it('explains invalid fields', () => {
    const r = toProductRow({
      ...valid(),
      name: ' ',
      price: 'abc',
      compare_at: '100',
      slug: 'Bad Slug',
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['name', 'price', 'slug'].sort())
    const c = toProductRow({ ...valid(), compare_at: '10,000' })
    expect(!c.ok && c.errors.compare_at).toMatch(/higher/)
  })

  it('suggests web addresses and codes from the name', () => {
    expect(slugify('Ewa Agoyin Sauce — 800g')).toBe('ewa-agoyin-sauce-800g')
    expect(slugify('Beans & Oil')).toBe('beans-and-oil')
    expect(suggestSku('Ewa Agoyin Sauce — 800g')).toBe('EWA-AGOYIN-SAUCE-800G')
  })

  it('lists what is missing before publishing', () => {
    const list = publishChecklist({ ...valid(), kind: 'bundle' }, { images: 0, components: 0 })
    expect(list.filter((i) => i.required && !i.done).map((i) => i.label)).toEqual([
      'At least one photo',
      'Short description',
      'Products in the bundle',
    ])
  })
})
