import type { Product } from './types'

/**
 * Product photo, or a neutral branded placeholder when no approved image has
 * been uploaded yet. The placeholder never depicts the product.
 */
export function ProductImage({
  product,
  className = '',
  eager = false,
  fit = 'cover',
}: {
  product: Product
  className?: string
  eager?: boolean
  /** 'contain' shows the whole photo (product page); 'cover' fills the frame. */
  fit?: 'cover' | 'contain'
}) {
  const image = product.images[0]
  if (image) {
    return (
      <img
        src={image.url}
        alt={image.alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className={`size-full ${fit === 'contain' ? 'object-contain' : 'object-cover'} ${className}`}
      />
    )
  }
  return (
    <div
      aria-hidden="true"
      className={`flex size-full flex-col justify-between bg-gradient-to-br from-cream via-stone to-sand p-5 ${className}`}
    >
      <span className="text-[0.65rem] font-semibold tracking-[0.2em] text-ink-muted uppercase">
        {product.category?.name ?? 'Agoyin Sauce Special'}
      </span>
      <span className="font-display text-2xl leading-tight font-semibold text-ink/80">
        {product.name}
      </span>
    </div>
  )
}
