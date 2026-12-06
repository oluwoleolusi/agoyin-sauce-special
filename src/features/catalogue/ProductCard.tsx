import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { buttonClasses } from '../../components/buttonClasses'
import { useCart } from '../cart/cart-context'
import { minimumLabel } from './format'
import { Price } from './Price'
import { ProductImage } from './ProductImage'
import type { Product } from './types'

export function ProductCard({
  product,
  tone = 'light',
}: {
  product: Product
  /** 'dark' when the card sits on a charcoal or cocoa ground. */
  tone?: 'light' | 'dark'
}) {
  const cart = useCart()
  const [added, setAdded] = useState(false)
  const minimum = minimumLabel(product)
  const needsChoice = product.options.some((o) => o.required)
  const quickAdd = product.isAvailable && product.unitLabel !== 'litre' && !needsChoice
  const chooseLabel = needsChoice
    ? `Choose ${product.options.find((o) => o.required)?.label.toLowerCase() ?? 'options'}`
    : 'Choose litres'
  const flag = !product.isAvailable
    ? 'Currently unavailable'
    : product.leadTime
      ? 'Made to order'
      : null
  const dark = tone === 'dark'

  useEffect(() => {
    if (!added) return
    const t = window.setTimeout(() => {
      setAdded(false)
    }, 2200)
    return () => {
      window.clearTimeout(t)
    }
  }, [added])

  return (
    <article className="group flex flex-col">
      <Link
        to={`/products/${product.slug}`}
        className="relative block aspect-[4/5] overflow-hidden rounded-[var(--radius-card)] bg-stone"
        tabIndex={-1}
        aria-hidden="true"
      >
        <ProductImage
          product={product}
          className="transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        />
        {flag && (
          <span
            className={`absolute top-3 left-3 rounded-full px-3 py-1 text-xs font-bold ${product.isAvailable ? 'bg-gold text-ink' : 'bg-ink text-cream'}`}
          >
            {flag}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col pt-4">
        {product.category && (
          <p className={`eyebrow text-[0.68rem] ${dark ? 'text-gold' : 'text-brand-deep'}`}>
            {product.category.name}
          </p>
        )}
        <h3
          className={`mt-1.5 text-lg leading-tight font-bold tracking-tight sm:text-xl ${dark ? 'text-cream' : ''}`}
        >
          <Link
            to={`/products/${product.slug}`}
            className={dark ? 'hover:text-gold' : 'hover:text-brand-deep'}
          >
            {product.name}
          </Link>
        </h3>
        {product.shortDescription && (
          <p
            className={`mt-2 line-clamp-2 text-sm leading-snug ${dark ? 'text-cream/75' : 'text-ink-muted'}`}
          >
            {product.shortDescription}
          </p>
        )}
        <div className={`mt-auto pt-4 ${dark ? '[&_*]:text-cream' : ''}`}>
          <Price product={product} />
          {minimum && <p className="text-xs text-ink-muted">{minimum}</p>}
        </div>
        <div className="mt-4">
          {quickAdd ? (
            <button
              type="button"
              onClick={() => {
                cart.add(product.id, product.minQuantity)
                setAdded(true)
              }}
              className={buttonClasses(added ? 'dark' : dark ? 'light' : 'primary', 'md', 'w-full')}
              aria-label={`Add ${product.name} to cart`}
            >
              {added ? 'Added ✓' : 'Add to cart'}
            </button>
          ) : (
            <Link
              to={`/products/${product.slug}`}
              className={buttonClasses(dark ? 'outline-light' : 'secondary', 'md', 'w-full')}
            >
              {product.isAvailable ? chooseLabel : 'View'}
            </Link>
          )}
          <span role="status" className="sr-only">
            {added ? `${product.name} added to your cart` : ''}
          </span>
        </div>
      </div>
    </article>
  )
}
