import { createContext, use } from 'react'
import type { CartLine, LineOptions } from './pricing'

export interface CartContextValue {
  lines: CartLine[]
  add: (productId: string, quantity: number, options?: LineOptions) => void
  /** `key` is the line key from `lineKey()` / `PricedLine.key`. */
  setQuantity: (key: string, quantity: number) => void
  remove: (key: string) => void
  clear: () => void
}

export const CartContext = createContext<CartContextValue | null>(null)

export function useCart(): CartContextValue {
  const value = use(CartContext)
  if (!value) throw new Error('useCart must be used inside <CartProvider>')
  return value
}
