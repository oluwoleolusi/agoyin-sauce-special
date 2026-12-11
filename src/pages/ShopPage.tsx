import { useSearchParams } from 'react-router'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { ProductCard } from '../features/catalogue/ProductCard'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import type { Product } from '../features/catalogue/types'
import { offerLive } from '../features/cart/pricing'

const GIFT_SETS = 'gift-sets'

export function ShopPage() {
  const { status, catalogue, error, retry } = useCatalogue()
  const [params, setParams] = useSearchParams()
  const active = params.get('category')
  // Gift sets have no category: they are told apart by their offer, and are
  // listed only while it runs (outside it they cannot be bought).
  const isGift = (p: Product) => p.offer?.type === 'gift_set'
  const all = catalogue?.products ?? []
  // Gift sets lead the grid; everything else keeps the catalogue order.
  const listed = [...all.filter((p) => isGift(p) && offerLive(p)), ...all.filter((p) => !isGift(p))]
  const products = listed.filter((p) =>
    active === GIFT_SETS ? isGift(p) : !active || p.category?.slug === active,
  )
  const hasGifts = listed.some(isGift)

  const chip = (selected: boolean) =>
    `min-h-11 shrink-0 rounded-full px-5 text-[0.95rem] font-bold transition-colors ${
      selected ? 'bg-ink text-cream' : 'border-2 border-ink/15 text-ink hover:border-ink'
    }`

  return (
    <>
      <PageHeader
        title={
          <>
            All <span className="accent text-brand">products</span>
          </>
        }
        tone="stone"
        size="sm"
      >
        Prices are per item unless shown per litre. Delivery is calculated at checkout.
      </PageHeader>
      <div className="container-page pt-6 pb-16 sm:pt-8 sm:pb-20">
        {status === 'loading' && (
          <div className="min-h-[60svh]">
            <Spinner label="Loading products" />
          </div>
        )}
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
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div
                className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
                role="group"
                aria-label="Filter by category"
              >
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
                {hasGifts && (
                  <button
                    type="button"
                    className={chip(active === GIFT_SETS)}
                    aria-pressed={active === GIFT_SETS}
                    onClick={() => {
                      setParams({ category: GIFT_SETS })
                    }}
                  >
                    Gift Sets
                  </button>
                )}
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
              <p className="text-sm font-semibold text-ink-muted" aria-live="polite">
                {products.length} {products.length === 1 ? 'product' : 'products'}
              </p>
            </div>
            <h2 className="sr-only">Products</h2>
            <div className="mt-8 grid grid-cols-1 gap-x-4 gap-y-10 min-[360px]:grid-cols-2 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4">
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
