import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { StockStatus } from './stock-status'

// A brand-new shop: two stock-tracked products, never stocked anywhere (no
// movements, no thresholds), exactly what production looks like before opening stock.
const ABUJA = { id: 'abj', name: 'Abuja', code: 'abuja', holds_unassigned: false }
const UNASSIGNED = { id: 'lag', name: 'Lagos (unassigned)', code: 'lagos', holds_unassigned: true }
const ISLAND = { id: 'isl', name: 'Lagos Island', code: 'lagos_island', holds_unassigned: false }
const MAINLAND = {
  id: 'mld',
  name: 'Lagos Mainland',
  code: 'lagos_mainland',
  holds_unassigned: false,
}
const LOCATIONS = [ABUJA, UNASSIGNED, ISLAND, MAINLAND]
const row = (product: [string, string], location: typeof ABUJA): StockStatus => ({
  product_id: product[0],
  sku: product[0],
  product_name: product[1],
  location_id: location.id,
  location_name: location.name,
  on_hand: 0,
  reserved: 0,
  available: 0,
  low_stock_level: null,
  restock_to_level: null,
  stock_state: 'not_stocked',
  recommended_restock: null,
  region: location.code === 'abuja' ? 'abuja' : 'lagos',
  holds_unassigned: false,
  shortfall: 0,
})
const OIL: [string, string] = ['oil', 'Spicy Oil 1L']
const SAUCE: [string, string] = ['sauce', 'Sauce 800g']
// admin_stock_status leaves out the unassigned Lagos holder while it holds nothing.
const places = LOCATIONS.filter((l) => !l.holds_unassigned)
let STATUSES: StockStatus[] = []

vi.mock('../../lib/supabase', () => {
  const query = (table: string) => {
    const q = { table, select: () => q, order: () => q, limit: () => q }
    return q
  }
  return {
    supabase: {},
    requireSupabase: () => ({ from: query, rpc: () => Promise.resolve({ error: null }) }),
    rowsOf: (q: { table: string }) =>
      Promise.resolve(q.table === 'inventory_locations' ? LOCATIONS : []),
    callRpc: (fn: string) =>
      Promise.resolve(fn === 'admin_stock_status' ? STATUSES : fn.startsWith('admin_') ? [] : null),
  }
})

const { AdminInventory } = await import('./AdminInventory')

afterEach(cleanup)

function renderAt(url: string) {
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: '/admin/inventory', element: <AdminInventory /> }], {
        initialEntries: [url],
      })}
    />,
  )
}

function adjustSelect() {
  const form = document.getElementById('adjust')
  if (!form) throw new Error('The stock adjustment form is not on the page')
  return within(form).getByLabelText('Product and place')
}
const optionTexts = (el: HTMLElement) =>
  [...el.querySelectorAll('option')].map((o) => o.textContent)

describe('inventory with zero stock and no stock history', () => {
  it('lists every stock-tracked product at every place, at zero', async () => {
    STATUSES = [...places.map((l) => row(OIL, l)), ...places.map((l) => row(SAUCE, l))]
    renderAt('/admin/inventory')
    const table = await screen.findByRole('region', { name: 'Stock levels' })
    expect(within(table).getAllByText('Spicy Oil 1L')).toHaveLength(3)
    expect(within(table).getAllByText('Sauce 800g')).toHaveLength(3)
    expect(within(table).getAllByText('Not stocked here')).toHaveLength(6)
    expect(screen.queryByText(/No product is set to/)).toBeNull()
  })

  it('shows the stock, move and threshold forms', async () => {
    STATUSES = places.map((l) => row(OIL, l))
    renderAt('/admin/inventory')
    expect(
      await screen.findByRole('heading', { name: 'Record stock adjustment', level: 2 }),
    ).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Move stock' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Low-stock thresholds' })).toBeDefined()
    expect(optionTexts(adjustSelect())).toEqual([
      'Choose…',
      'Spicy Oil 1L — Abuja (0 on hand)',
      'Spicy Oil 1L — Lagos Island (0 on hand)',
      'Spicy Oil 1L — Lagos Mainland (0 on hand)',
    ])
  })

  it('says no product is stock-tracked only when that is true, and keeps the forms', async () => {
    STATUSES = []
    renderAt('/admin/inventory')
    expect(await screen.findByText('No product is set to “Stock tracked”')).toBeDefined()
    expect(screen.queryByText(/No products are tracking stock/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Record stock adjustment', level: 2 })).toBeDefined()
  })

  it('from a product page, narrows the form to that product', async () => {
    STATUSES = [...places.map((l) => row(OIL, l)), ...places.map((l) => row(SAUCE, l))]
    renderAt('/admin/inventory?product=sauce#adjust')
    await screen.findByRole('region', { name: 'Stock levels' })
    expect(optionTexts(adjustSelect())).toEqual([
      'Choose…',
      'Sauce 800g — Abuja (0 on hand)',
      'Sauce 800g — Lagos Island (0 on hand)',
      'Sauce 800g — Lagos Mainland (0 on hand)',
    ])
    expect(screen.getByRole('button', { name: 'Show all products' })).toBeDefined()
  })

  it('preselects the product when it has a single place', async () => {
    STATUSES = [row(OIL, MAINLAND), row(SAUCE, ABUJA)]
    renderAt('/admin/inventory?product=oil#adjust')
    await screen.findByRole('region', { name: 'Stock levels' })
    const select = adjustSelect() as HTMLSelectElement
    await vi.waitFor(() => {
      expect(select.value).toBe('oil|mld')
    })
  })
})
