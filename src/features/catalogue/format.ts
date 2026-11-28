import { formatNaira } from '../../lib/money'
import type { Product } from './types'

export function priceLabel(product: Product): string {
  const price = formatNaira(product.unitPriceKobo)
  return product.unitLabel === 'litre' ? `${price} per litre` : price
}

export function minimumLabel(product: Product): string | null {
  if (product.unitLabel === 'litre') return `Minimum ${String(product.minQuantity)} litres`
  return product.minQuantity > 1 ? `Minimum ${String(product.minQuantity)}` : null
}

export function leadTimeLabel(lead: { minDays: number; maxDays: number } | null): string | null {
  if (!lead) return null
  const range =
    lead.minDays === lead.maxDays
      ? String(lead.minDays)
      : `${String(lead.minDays)}–${String(lead.maxDays)}`
  return `Made to order: production takes ${range} working days after payment is confirmed. Delivery starts after production, and delivery time is additional.`
}

export function quantityLabel(product: { unitLabel: string }, quantity: number): string {
  if (product.unitLabel === 'litre')
    return `${String(quantity)} ${quantity === 1 ? 'litre' : 'litres'}`
  return `× ${String(quantity)}`
}
