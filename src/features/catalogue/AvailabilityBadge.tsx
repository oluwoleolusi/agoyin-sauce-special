import type { Product } from './types'

const pill =
  'inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold'

export function AvailabilityBadge({ product }: { product: Product }) {
  if (!product.isAvailable) {
    return (
      <span className={`${pill} bg-sand text-ink`}>
        <span className="size-1.5 rounded-full bg-ink" /> Currently unavailable
      </span>
    )
  }
  if (product.leadTime) {
    return (
      <span className={`${pill} bg-gold text-ink`}>
        <span className="size-1.5 rounded-full bg-ink" /> Made to order
      </span>
    )
  }
  return (
    <span className={`${pill} bg-cream text-success ring-1 ring-success/30`}>
      <span className="size-1.5 rounded-full bg-success" /> Available
    </span>
  )
}
