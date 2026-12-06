import { useSearchParams } from 'react-router'
import { Ticker } from '../components/Brand'
import { brandFacts } from '../config/brand'
import { PageHeader } from '../components/PageHeader'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { siteImages } from '../config/siteImages'
import { ProductCard } from '../features/catalogue/ProductCard'
import { useCatalogue } from '../features/catalogue/useCatalogue'

export function ShopPage() {
  const { status, catalogue, error, retry } = useCatalogue()
  const [params, setParams] = useSearchParams()
  const active = params.get('category')
  const products = catalogue?.products.filter((p) => !active || p.category?.slug === active) ?? []

  const chip = (selected: boolean) =>
    `min-h-11 shrink-0 rounded-full px-5 text-[0.95rem] font-bold transition-colors ${
      selected ? 'bg-ink text-cream' : 'border-2 border-ink/15 text-ink hover:border-ink'
    }`

  return (
    <>
      <PageHeader
        eyebrow="Shop"
        title={
          <>
            All <span className="accent text-brand">products</span>
          </>
        }
        tone="stone"
        aside={
          <SiteImg
            image={siteImages.needBundles}
            sizes="(min-width: 1024px) 560px, 1px"
            className="hidden aspect-[4/3] w-full rounded-tl-[7rem] rounded-tr-[1.5rem] rounded-br-[7rem] rounded-bl-[1.5rem] object-cover lg:block"
          />
        }
      >
        Prices are per item unless shown per litre. Delivery is calculated at checkout.
      </PageHeader>
      <Ticker items={brandFacts} className="bg-ink text-cream" />
      <div className="container-page py-12 sm:py-16">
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
            <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-ink pb-5">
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
            <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4">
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
