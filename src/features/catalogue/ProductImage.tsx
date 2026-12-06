import { Spark } from '../../components/Brand'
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
      className={`flex size-full flex-col justify-between bg-cocoa p-5 text-cream ${className}`}
    >
      <Spark className="size-5 text-gold" />
      <span className="text-2xl leading-tight font-bold">{product.name}</span>
    </div>
  )
}
