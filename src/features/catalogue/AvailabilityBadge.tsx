import type { Product } from './types'

export function AvailabilityBadge({ product }: { product: Product }) {
  if (!product.isAvailable) {
    return (
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-stone px-2.5 py-1 text-xs font-semibold text-ink-muted">
        <span className="size-1.5 rounded-full bg-ink-muted" /> Currently unavailable
      </span>
    )
  }
  if (product.leadTime) {
    return (
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand-deep">
        <span className="size-1.5 rounded-full bg-brand" /> Made to order
      </span>
    )
  }
  return (
    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-success">
      <span className="size-1.5 rounded-full bg-success" /> Available
    </span>
  )
}
