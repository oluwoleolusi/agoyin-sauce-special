import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { buttonClasses } from '../../components/buttonClasses'
import { useCart } from '../cart/cart-context'
import { minimumLabel } from './format'
import { Price } from './Price'
import { ProductImage } from './ProductImage'
import type { Product } from './types'

export function ProductCard({ product }: { product: Product }) {
  const cart = useCart()
  const [added, setAdded] = useState(false)
  const minimum = minimumLabel(product)
  // Gift sets have no category; label them so they read apart from bundles.
  const eyebrow = product.category?.name ?? (product.offer?.type === 'gift_set' ? 'Gift Set' : null)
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
        className="relative block aspect-[4/5] overflow-hidden rounded-[var(--radius-card)] bg-stone transition-transform active:scale-[0.985]"
        tabIndex={-1}
        aria-hidden="true"
      >
        <ProductImage
          product={product}
          className="transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        />
        {flag && (
          <span
            className={`absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] leading-4 font-semibold sm:top-2.5 sm:left-2.5 sm:text-[0.7rem] ${product.isAvailable ? 'bg-gold text-ink' : 'bg-cream/90 text-ink-soft'}`}
          >
            <span aria-hidden="true" className="size-1 rounded-full bg-current" />
            {flag}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col pt-4">
        {eyebrow && <p className="eyebrow text-[0.65rem] text-brand-deep">{eyebrow}</p>}
        <h3 className="mt-1 text-base leading-snug font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-lg">
          <Link to={`/products/${product.slug}`} className="hover:text-brand-deep">
            {product.name}
          </Link>
        </h3>
        {product.shortDescription && (
          <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-ink-muted">
            {product.shortDescription}
          </p>
        )}
        <div className="pt-3">
          <Price product={product} />
          {minimum && <p className="mt-1.5 text-xs text-ink-muted">{minimum}</p>}
        </div>
        <div className="mt-auto pt-4">
          {quickAdd ? (
            <button
              type="button"
              onClick={() => {
                cart.add(product.id, product.minQuantity)
                setAdded(true)
              }}
              className={buttonClasses(added ? 'dark' : 'primary', 'md', 'w-full px-3')}
              aria-label={`Add ${product.name} to cart`}
            >
              {added ? 'Added ✓' : 'Add to cart'}
            </button>
          ) : (
            <Link
              to={`/products/${product.slug}`}
              className={buttonClasses('secondary', 'md', 'w-full px-3')}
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
