import { Spark } from '../../components/Brand'
import { supabase } from '../../lib/supabase'
import { imageUrl } from './catalogue-api'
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

/**
 * Small photo beside an item in order summaries and order lists; nothing when
 * there is none. Takes a resolved URL or a product_images / order_items
 * image path (site-relative or in the product-images bucket).
 */
export function ItemThumb({ src }: { src: string | null | undefined }) {
  if (!src) return null
  return (
    <img
      src={imageUrl(supabase, src)}
      alt=""
      loading="lazy"
      decoding="async"
      className="size-14 shrink-0 rounded-xl bg-surface object-cover"
    />
  )
}
