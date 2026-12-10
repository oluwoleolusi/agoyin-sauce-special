import { Link } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { useCart } from '../features/cart/cart-context'
import { lineIssueMessage, offerApplies, priceCart } from '../features/cart/pricing'
import { leadTimeLabel } from '../features/catalogue/format'
import { ProductImage } from '../features/catalogue/ProductImage'
import { QuantityStepper } from '../features/catalogue/QuantityStepper'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import { SiteImg } from '../components/SiteImg'
import { siteImages } from '../config/siteImages'
import { formatNaira } from '../lib/money'

export function CartPage() {
  const cart = useCart()
  const { status, catalogue, error } = useCatalogue()

  if (cart.lines.length === 0) {
    return (
      <>
        <PageHeader title="Your cart" tone="stone" size="sm" />
        <div className="container-page grid items-center gap-10 py-16 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <p className="text-title font-bold text-ink">
              Your cart is empty. <span className="accent text-brand">Let’s fix that.</span>
            </p>
            <p className="mt-4 text-lg text-ink-muted">
              Start with the 800g jar, or a bundle with beans and spicy oil.
            </p>
            <ButtonLink to="/shop" size="lg" className="mt-8">
              Start shopping
            </ButtonLink>
          </div>
          <SiteImg
            image={siteImages.servingSquare}
            sizes="(min-width: 640px) 40vw, 100vw"
            className="mx-auto aspect-square w-full max-w-sm rounded-full object-cover"
          />
        </div>
      </>
    )
  }

  if (status === 'loading')
    return (
      <div className="container-page min-h-[60svh]">
        <Spinner label="Loading your cart" />
      </div>
    )
  if (status === 'error') {
    return (
      <div className="container-page py-10">
        <Notice tone="error" title="We could not load prices">
          {error}
        </Notice>
      </div>
    )
  }

  const priced = priceCart(cart.lines, catalogue.products)

  return (
    <>
      <PageHeader title="Your cart" tone="stone" size="sm" />
      <div className="container-page grid gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
        <section aria-label="Cart items" className="space-y-4">
          {priced.unknownLineKeys.length > 0 && (
            <Notice tone="warning" title="Some items are no longer available">
              <button
                type="button"
                className="underline"
                onClick={() => {
                  priced.unknownLineKeys.forEach((key) => {
                    cart.remove(key)
                  })
                }}
              >
                Remove them from your cart
              </button>
            </Notice>
          )}
          <ul className="divide-y-2 divide-ink/10 border-y-2 border-ink">
            {priced.lines.map((line) => (
              <li key={line.key} className="flex gap-4 py-6 sm:gap-6">
                <Link
                  to={`/products/${line.product.slug}`}
                  className="size-24 shrink-0 overflow-hidden rounded-2xl bg-stone sm:size-32"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  <ProductImage product={line.product} />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/products/${line.product.slug}`}
                        className="text-lg leading-tight font-bold text-ink hover:text-brand-deep"
                      >
                        {line.product.name}
                      </Link>
                      {line.options.map((o) => (
                        <p key={o.code} className="text-sm font-semibold text-ink-soft">
                          {o.label}: {o.valueLabel}
                        </p>
                      ))}
                      <p className="text-sm text-ink-muted">
                        {formatNaira(line.unitPriceKobo)}
                        {line.product.unitLabel === 'litre' ? ' per litre' : ' each'}
                      </p>
                    </div>
                    <p className="text-lg font-extrabold text-ink tabular-nums">
                      {formatNaira(line.lineTotalKobo)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <QuantityStepper
                      compact
                      product={line.product}
                      value={line.quantity}
                      label={line.product.unitLabel === 'litre' ? 'Litres' : 'Quantity'}
                      onChange={(q) => {
                        cart.setQuantity(line.key, q)
                      }}
                    />
                    <button
                      type="button"
                      className="min-h-11 px-2 text-sm font-bold text-ink-muted underline underline-offset-4 hover:text-brand-deep"
                      onClick={() => {
                        cart.remove(line.key)
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  {line.issue && (
                    <p className="text-sm text-brand-deep">{lineIssueMessage(line)}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Button variant="ghost" size="sm" onClick={cart.clear}>
            Clear cart
          </Button>
        </section>

        <aside className="on-dark h-fit space-y-5 rounded-[2rem] bg-ink p-7 text-cream lg:sticky lg:top-28">
          <h2 className="text-title text-cream">Summary</h2>
          <dl className="space-y-3 border-t border-cream/15 pt-5 text-[0.95rem]">
            <div className="flex items-baseline justify-between">
              <dt>Products</dt>
              <dd className="text-xl font-extrabold text-cream tabular-nums">
                {formatNaira(priced.subtotalKobo)}
              </dd>
            </div>
            <div className="flex justify-between text-cream/75">
              <dt>Delivery</dt>
              <dd>
                {priced.lines.some((l) => offerApplies(l.product, l.quantity))
                  ? 'Free with your Christmas offer'
                  : 'Calculated at checkout'}
              </dd>
            </div>
          </dl>
          {priced.lines.some((l) => l.product.offer?.type === 'gift_set') && (
            <p className="text-sm font-semibold text-gold">
              Christmas Gift Sets are delivered within Lagos State only. You’ll add the recipient
              and card details at checkout.
            </p>
          )}
          {priced.production && (
            <p className="text-sm text-cream/80">{leadTimeLabel(priced.production)}</p>
          )}
          <p className="text-sm text-cream/75">
            Final prices are confirmed at checkout before you pay.
          </p>
          {priced.canCheckout ? (
            <ButtonLink to="/checkout" size="lg" className="w-full">
              Checkout
            </ButtonLink>
          ) : (
            <Button size="lg" className="w-full" disabled>
              Checkout
            </Button>
          )}
        </aside>
      </div>
    </>
  )
}
