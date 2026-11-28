import { Link } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { useCart } from '../features/cart/cart-context'
import { lineIssueMessage, priceCart } from '../features/cart/pricing'
import { leadTimeLabel } from '../features/catalogue/format'
import { ProductImage } from '../features/catalogue/ProductImage'
import { QuantityStepper } from '../features/catalogue/QuantityStepper'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import { formatNaira } from '../lib/money'

export function CartPage() {
  const cart = useCart()
  const { status, catalogue, error } = useCatalogue()

  if (cart.lines.length === 0) {
    return (
      <>
        <PageHeader title="Your cart" />
        <div className="container-page py-14">
          <p className="text-ink-muted">Your cart is empty.</p>
          <ButtonLink to="/shop" className="mt-6">
            Start shopping
          </ButtonLink>
        </div>
      </>
    )
  }

  if (status === 'loading') return <Spinner label="Loading your cart" />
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
      <PageHeader title="Your cart" />
      <div className="container-page grid gap-10 py-10 lg:grid-cols-[1fr_22rem]">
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
          <ul className="divide-y divide-stone rounded-[var(--radius-card)] border border-stone">
            {priced.lines.map((line) => (
              <li key={line.key} className="flex gap-4 p-4 sm:p-5">
                <Link
                  to={`/products/${line.product.slug}`}
                  className="size-20 shrink-0 overflow-hidden rounded-xl sm:size-24"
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
                        className="font-semibold text-ink hover:text-brand-deep"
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
                    <p className="font-bold text-ink">{formatNaira(line.lineTotalKobo)}</p>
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
                      className="text-sm font-semibold text-ink-muted underline hover:text-brand-deep"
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

        <aside className="h-fit space-y-4 rounded-[var(--radius-card)] bg-cream p-6">
          <h2 className="text-xl font-semibold">Summary</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt>Products</dt>
              <dd className="font-semibold text-ink">{formatNaira(priced.subtotalKobo)}</dd>
            </div>
            <div className="flex justify-between text-ink-muted">
              <dt>Delivery</dt>
              <dd>Calculated at checkout</dd>
            </div>
          </dl>
          {priced.production && (
            <p className="text-sm text-ink-muted">{leadTimeLabel(priced.production)}</p>
          )}
          <p className="text-xs text-ink-muted">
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
