import { imageSrcSet, imageUrl, type SiteImage } from '../config/siteImages'

/** A responsive storefront image. Lazy by default; `sizes` must match its container. */
export function SiteImg({
  image,
  sizes,
  className = '',
  eager = false,
}: {
  image: SiteImage
  sizes: string
  className?: string
  eager?: boolean
}) {
  return (
    <img
      src={imageUrl(image)}
      srcSet={imageSrcSet(image)}
      sizes={sizes}
      width={image.width}
      height={image.height}
      alt={image.alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={className}
    />
  )
}
