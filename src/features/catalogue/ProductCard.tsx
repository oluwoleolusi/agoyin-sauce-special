import { Link } from 'react-router'
import { useCart } from '../cart/cart-context'
import { AvailabilityBadge } from './AvailabilityBadge'
import { minimumLabel, priceLabel } from './format'
import { ProductImage } from './ProductImage'
import type { Product } from './types'

export function ProductCard({ product }: { product: Product }) {
  const cart = useCart()
  const minimum = minimumLabel(product)
  const needsChoice = product.options.some((o) => o.required)
  const quickAdd = product.isAvailable && product.unitLabel !== 'litre' && !needsChoice
  const chooseLabel = needsChoice
    ? `Choose ${product.options.find((o) => o.required)?.label.toLowerCase() ?? 'options'}`
    : 'Choose litres'

  return (
    <article className="group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-stone bg-white transition-shadow hover:shadow-[0_18px_40px_-24px_rgb(0_0_0/0.4)]">
      <Link
        to={`/products/${product.slug}`}
        className="block aspect-[4/5] overflow-hidden bg-cream"
        tabIndex={-1}
        aria-hidden="true"
      >
        <ProductImage
          product={product}
          className="transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <AvailabilityBadge product={product} />
        <h3 className="text-lg leading-snug font-semibold">
          <Link to={`/products/${product.slug}`} className="hover:text-brand-deep">
            {product.name}
          </Link>
        </h3>
        {product.shortDescription && (
          <p className="text-sm text-ink-muted">{product.shortDescription}</p>
        )}
        <div className="mt-auto flex items-end justify-between gap-3 pt-2">
          <div>
            <p className="text-lg font-bold text-ink">{priceLabel(product)}</p>
            {minimum && <p className="text-xs text-ink-muted">{minimum}</p>}
          </div>
          {quickAdd ? (
            <button
              type="button"
              onClick={() => {
                cart.add(product.id, product.minQuantity)
              }}
              className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-brand"
              aria-label={`Add ${product.name} to cart`}
            >
              Add
            </button>
          ) : (
            <Link
              to={`/products/${product.slug}`}
              className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink hover:border-ink"
            >
              {product.isAvailable ? chooseLabel : 'View'}
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}
