import { Link } from 'react-router'
import { ButtonLink } from '../components/Button'
import { Spinner } from '../components/Spinner'
import { ProductCard } from '../features/catalogue/ProductCard'
import { useCatalogue } from '../features/catalogue/useCatalogue'

const needs = [
  {
    title: 'Everyday home cooking',
    body: 'Our signature Ewa Agoyin sauce in the 800g jar, or made to order by the litre.',
    to: '/shop?category=sauce',
    cta: 'Shop sauce',
  },
  {
    title: 'Bundles & stock-up',
    body: 'Sauce, beans and spicy oil brought together so your kitchen is ready.',
    to: '/shop?category=bundles',
    cta: 'Shop bundles',
  },
  {
    title: 'Business & wholesale',
    body: 'Buying for a restaurant, store or event? Ask about wholesale supply.',
    to: '/wholesale',
    cta: 'Wholesale',
  },
]

export function HomePage() {
  const { status, catalogue, error, retry } = useCatalogue()
  const featured = catalogue?.products.slice(0, 6) ?? []
  const sauce = catalogue?.products.find((p) => p.sku === 'SAUCE-800G')

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-cream">
        <div className="container-page grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.15fr_1fr] lg:py-24">
          <div>
            <p className="text-xs font-semibold tracking-[0.22em] text-brand uppercase">
              Authentic African cuisine
            </p>
            <h1 className="mt-4 text-4xl leading-[1.05] font-semibold sm:text-6xl">
              The taste of Ewa Agoyin,{' '}
              <span className="text-brand italic">ready when you are.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-ink-muted">
              Bringing authentic African cuisine to your table, and helping preserve the foods and
              culinary traditions behind it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink to="/shop" size="lg">
                Shop now
              </ButtonLink>
              <ButtonLink
                to="/products/kitchen-power-sauce-by-the-litre"
                variant="secondary"
                size="lg"
              >
                Order sauce by the litre
              </ButtonLink>
            </div>
          </div>
          <div className="relative">
            <div className="aspect-[4/5] overflow-hidden rounded-[2rem] bg-brand p-8 text-white shadow-[0_30px_60px_-30px_rgb(179_38_30/0.7)] sm:p-10">
              <div className="flex h-full flex-col justify-between">
                <p className="text-xs font-semibold tracking-[0.22em] uppercase">
                  Agoyin Sauce Special
                </p>
                <div>
                  <p className="font-display text-5xl leading-none font-semibold sm:text-7xl">
                    Ewa
                  </p>
                  <p className="font-display text-5xl leading-none font-semibold italic sm:text-7xl">
                    Agoyin
                  </p>
                  <p className="mt-6 max-w-xs text-sm">
                    Made with chilli peppers, palm oil, onions, salt and seasoning.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Range */}
      <section className="container-page py-16 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-brand uppercase">
              Our range
            </p>
            <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">Shop the kitchen</h2>
          </div>
          <Link to="/shop" className="text-sm font-semibold text-ink underline underline-offset-4">
            View all products
          </Link>
        </div>
        <div className="mt-8">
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
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Shop by need */}
      <section className="bg-ink text-white">
        <div className="container-page py-16 sm:py-20">
          <h2 className="text-3xl font-semibold text-white sm:text-4xl">Shop by need</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {needs.map((need) => (
              <Link
                key={need.title}
                to={need.to}
                className="group flex flex-col rounded-[var(--radius-card)] border border-white/15 p-6 transition-colors hover:border-brand hover:bg-white/5"
              >
                <h3 className="text-xl font-semibold text-white">{need.title}</h3>
                <p className="mt-3 text-sm text-white/70">{need.body}</p>
                <span className="mt-6 text-sm font-semibold text-brand-tint group-hover:underline">
                  {need.cta} →
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Serving */}
      {sauce?.preparation && (
        <section className="container-page grid gap-10 py-16 sm:py-20 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-brand uppercase">
              How to serve
            </p>
            <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">Hot and ready in minutes</h2>
            <p className="mt-4 text-ink-muted">
              Warm the sauce gently and serve it with beans, the classic Ewa Agoyin way.
            </p>
          </div>
          <ol className="space-y-4">
            {[
              'Heat a pan and add palm oil or our Spicy Ewa Agoyin Oil.',
              'Reduce the heat to low and add the sauce.',
              'Stir and heat for about one minute, then serve.',
            ].map((step, i) => (
              <li key={step} className="flex gap-4 rounded-2xl bg-cream p-5">
                <span className="font-display text-2xl font-semibold text-brand">{i + 1}</span>
                <span className="pt-1 text-ink-soft">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Reassurance */}
      <section className="border-t border-stone bg-cream">
        <div className="container-page grid gap-8 py-14 sm:grid-cols-3">
          {[
            {
              title: 'Clear delivery fees',
              body: 'Your delivery fee is shown at checkout before you pay. Delivery is charged separately from products.',
            },
            {
              title: 'Secure payment',
              body: 'Pay online through Paystack, or pay on delivery in Lagos. No account needed.',
            },
            {
              title: 'Here to help',
              body: 'Questions about an order or a large quantity? Get in touch and we will help.',
            },
          ].map((item) => (
            <div key={item.title}>
              <h3 className="text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm text-ink-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
