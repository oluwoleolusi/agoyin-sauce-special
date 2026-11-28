import { useSearchParams } from 'react-router'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { ProductCard } from '../features/catalogue/ProductCard'
import { useCatalogue } from '../features/catalogue/useCatalogue'

export function ShopPage() {
  const { status, catalogue, error, retry } = useCatalogue()
  const [params, setParams] = useSearchParams()
  const active = params.get('category')
  const products = catalogue?.products.filter((p) => !active || p.category?.slug === active) ?? []

  const chip = (selected: boolean) =>
    `rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
      selected ? 'bg-ink text-white' : 'border border-ink/15 bg-white text-ink hover:border-ink'
    }`

  return (
    <>
      <PageHeader eyebrow="Shop" title="All products">
        Prices are per item unless shown per litre. Delivery is calculated at checkout.
      </PageHeader>
      <div className="container-page py-10">
        {status === 'loading' && <Spinner label="Loading products" />}
        {status === 'error' && (
          <p className="text-sm text-brand-deep">
            {error}{' '}
            <button type="button" className="underline" onClick={retry}>
              Try again
            </button>
          </p>
        )}
        {status === 'ready' && (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
              <button
                type="button"
                className={chip(!active)}
                aria-pressed={!active}
                onClick={() => {
                  setParams({})
                }}
              >
                All
              </button>
              {catalogue.categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={chip(active === c.slug)}
                  aria-pressed={active === c.slug}
                  onClick={() => {
                    setParams({ category: c.slug })
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <h2 className="sr-only">Products</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
            {products.length === 0 && (
              <p className="mt-8 text-ink-muted">No products in this category yet.</p>
            )}
          </>
        )}
      </div>
    </>
  )
}
