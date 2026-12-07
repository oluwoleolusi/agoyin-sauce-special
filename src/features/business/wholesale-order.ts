import { readJson, removeKey, writeJson } from '../../lib/storage'
import type { CartLine } from '../cart/pricing'

/** The wholesale order being checked out, kept apart from the retail cart. */
export interface StoredWholesaleOrder {
  lines: CartLine[]
  /** Set when ordering an accepted quotation: the server uses its prices. */
  quoteId?: string
}

const KEY = 'agoyin.wholesale-order.v1'

export function saveWholesaleOrder(order: StoredWholesaleOrder): void {
  writeJson(KEY, order)
}

export function loadWholesaleOrder(): StoredWholesaleOrder {
  const stored = readJson<StoredWholesaleOrder>(KEY)
  const lines = Array.isArray(stored?.lines)
    ? stored.lines.filter(
        (l) => typeof l.productId === 'string' && Number.isInteger(l.quantity) && l.quantity > 0,
      )
    : []
  return { lines, quoteId: typeof stored?.quoteId === 'string' ? stored.quoteId : undefined }
}

export function clearWholesaleOrder(): void {
  removeKey(KEY)
}
