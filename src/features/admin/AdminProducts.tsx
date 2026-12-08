import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { EmptyState } from '../../components/EmptyState'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { StatusBadge } from '../../components/StatusBadge'
import { buttonClasses } from '../../components/buttonClasses'
import { useAsync } from '../../hooks/useAsync'
import { formatNaira } from '../../lib/money'
import { requireSupabase, rowsOf } from '../../lib/supabase'
import { imageUrl } from '../catalogue/catalogue-api'
import type { CategoryRow, ProductImageRow } from '../catalogue/types'
import { AdminTitle, DataTable, TextInput } from './admin-ui'
import { KIND_LABELS, type AdminProductRow } from './product-form'

interface LevelRow {
  product_id: string
  on_hand: number
  reserved: number
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'visible', label: 'In the shop' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'unavailable', label: 'Not for sale' },
] as const
type Filter = (typeof FILTERS)[number]['id']

const matches = (p: AdminProductRow, f: Filter) =>
  f === 'all' ||
  (f === 'visible' && p.is_active) ||
  (f === 'hidden' && !p.is_active) ||
  (f === 'unavailable' && !p.is_available)

export function ProductStatus({ p }: { p: Pick<AdminProductRow, 'is_active' | 'is_available'> }) {
  if (!p.is_active) return <StatusBadge>Hidden</StatusBadge>
  if (!p.is_available) return <StatusBadge tone="warning">In shop, not for sale</StatusBadge>
  return <StatusBadge tone="success">In the shop</StatusBadge>
}

/** Product catalogue: find a product, open it, or add a new one. */
export function AdminProducts() {
  const location = useLocation()
  const flash = (location.state as { flash?: string } | null)?.flash
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const data = useAsync(async () => {
    const c = requireSupabase()
    const [products, images, categories, levels] = await Promise.all([
      rowsOf<AdminProductRow>(c.from('products').select('*').order('sort_order')),
      rowsOf<ProductImageRow>(
        c
          .from('product_images')
          .select('product_id, storage_path, alt_text, sort_order')
          .order('sort_order'),
      ),
      rowsOf<CategoryRow>(c.from('product_categories').select('*')),
      rowsOf<LevelRow>(c.from('inventory_levels').select('product_id, on_hand, reserved')),
    ])
    return { products, images, categories, levels }
  }, [])

  const add = (
    <Link to="/admin/products/new" className={buttonClasses('primary', 'md')}>
      Add product
    </Link>
  )

  const q = query.trim().toLowerCase()
  const rows =
    data.data?.products.filter(
      (p) => matches(p, filter) && (!q || `${p.name} ${p.sku}`.toLowerCase().includes(q)),
    ) ?? []

  function stock(p: AdminProductRow) {
    if (p.kind === 'bundle') return <span className="text-ink-muted">From its items</span>
    if (p.availability_model === 'procure_to_order')
      return <span className="text-ink-muted">Procured to order</span>
    if (!p.track_inventory) return <span className="text-ink-muted">Made to order</span>
    const own = data.data?.levels.filter((l) => l.product_id === p.id) ?? []
    const available = own.reduce((n, l) => n + l.on_hand - l.reserved, 0)
    return (
      <span className={available > 0 ? '' : 'font-semibold text-brand-deep'}>
        {available > 0 ? `${String(available)} available` : 'Out of stock'}
      </span>
    )
  }

  return (
    <div className="space-y-5">
      <AdminTitle
        description="Everything sold in the shop. Open a product to change its details, photos, price or availability."
        action={add}
      >
        Products
      </AdminTitle>
      {flash && <Notice tone="success">{flash}</Notice>}
      {data.status === 'loading' && <Spinner label="Loading products" />}
      {data.status === 'error' && <Notice tone="error">{data.error}</Notice>}
      {data.data &&
        (data.data.products.length === 0 ? (
          <EmptyState title="No products yet" action={add}>
            Add your first product. It stays hidden from customers until you choose to show it.
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
                {FILTERS.map((f) => {
                  const n = data.data.products.filter((p) => matches(p, f.id)).length
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={filter === f.id}
                      onClick={() => {
                        setFilter(f.id)
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                        filter === f.id
                          ? 'bg-ink text-cream'
                          : 'bg-surface text-ink ring-1 ring-ink/15'
                      }`}
                    >
                      {f.label} <span className="opacity-70">{n}</span>
                    </button>
                  )
                })}
              </div>
              <label className="ml-auto w-full sm:w-72">
                <span className="sr-only">Search products</span>
                <TextInput
                  type="search"
                  placeholder="Search by name or code"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                  }}
                />
              </label>
            </div>
            <DataTable
              label="Products"
              rows={rows}
              rowKey={(p) => p.id}
              empty="No products match. Try another filter or search."
              columns={[
                {
                  header: 'Product',
                  primary: true,
                  cell: (p) => {
                    const img = data.data.images.find((i) => i.product_id === p.id)
                    const cat = data.data.categories.find((c) => c.id === p.category_id)
                    return (
                      <Link
                        to={`/admin/products/${p.id}`}
                        className="flex items-center gap-3 font-semibold text-ink hover:underline"
                      >
                        {img ? (
                          <img
                            src={imageUrl(requireSupabase(), img.storage_path)}
                            alt=""
                            className="size-12 shrink-0 rounded-lg bg-stone object-cover"
                          />
                        ) : (
                          <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-stone text-[0.65rem] text-ink-muted">
                            No photo
                          </span>
                        )}
                        <span className="min-w-0">
                          {p.name}
                          <span className="block text-xs font-normal text-ink-muted">
                            {[cat?.name, p.kind === 'standard' ? null : KIND_LABELS[p.kind]]
                              .filter(Boolean)
                              .join(' · ') || 'No category'}
                          </span>
                        </span>
                      </Link>
                    )
                  },
                },
                { header: 'Status', cell: (p) => <ProductStatus p={p} /> },
                { header: 'Stock', cell: stock },
                {
                  header: 'Price',
                  align: 'right',
                  cell: (p) => (
                    <>
                      {formatNaira(p.unit_price_kobo)}
                      {p.unit_label === 'litre' ? ' per litre' : ''}
                    </>
                  ),
                },
              ]}
            />
          </>
        ))}
    </div>
  )
}
