import { readJson, writeJson } from '../../lib/storage'
import { lineKey, type CartLine, type LineOptions } from './pricing'

export const CART_STORAGE_KEY = 'agoyin.cart.v1'

export type CartAction =
  | { type: 'add'; productId: string; quantity: number; options?: LineOptions }
  | { type: 'set'; key: string; quantity: number }
  | { type: 'remove'; key: string }
  | { type: 'clear' }
  | { type: 'replace'; lines: CartLine[] }

const MAX_LINES = 50
const MAX_QUANTITY = 100_000
const CODE = /^[a-z][a-z0-9_]{0,39}$/

function sanitiseOptions(raw: unknown): LineOptions | null {
  if (raw === undefined) return {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const result: LineOptions = {}
  for (const [code, value] of Object.entries(raw)) {
    if (!CODE.test(code) || typeof value !== 'string' || !CODE.test(value)) return null
    result[code] = value
  }
  return result
}

function makeLine(productId: string, quantity: number, options: LineOptions): CartLine {
  return Object.keys(options).length > 0
    ? { productId, quantity, options }
    : { productId, quantity }
}

function sanitise(lines: unknown): CartLine[] {
  if (!Array.isArray(lines)) return []
  const seen = new Set<string>()
  const result: CartLine[] = []
  for (const raw of lines) {
    if (typeof raw !== 'object' || raw === null) continue
    const { productId, quantity, options: rawOptions } = raw as Record<string, unknown>
    if (typeof productId !== 'string') continue
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) continue
    const options = sanitiseOptions(rawOptions)
    if (!options) continue
    const line = makeLine(productId, Math.min(quantity, MAX_QUANTITY), options)
    const key = lineKey(line)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(line)
  }
  return result.slice(0, MAX_LINES)
}

export function cartReducer(state: CartLine[], action: CartAction): CartLine[] {
  switch (action.type) {
    case 'add': {
      if (!Number.isInteger(action.quantity) || action.quantity < 1) return state
      const options = sanitiseOptions(action.options)
      if (!options) return state
      const line = makeLine(action.productId, action.quantity, options)
      const key = lineKey(line)
      if (state.some((l) => lineKey(l) === key)) {
        return state.map((l) =>
          lineKey(l) === key
            ? { ...l, quantity: Math.min(l.quantity + action.quantity, MAX_QUANTITY) }
            : l,
        )
      }
      if (state.length >= MAX_LINES) return state
      return [...state, line]
    }
    case 'set':
      if (!Number.isInteger(action.quantity) || action.quantity < 1) return state
      return state.map((l) =>
        lineKey(l) === action.key ? { ...l, quantity: Math.min(action.quantity, MAX_QUANTITY) } : l,
      )
    case 'remove':
      return state.filter((l) => lineKey(l) !== action.key)
    case 'clear':
      return []
    case 'replace':
      return sanitise(action.lines)
  }
}

export function loadStoredCart(): CartLine[] {
  return sanitise(readJson<{ lines?: unknown }>(CART_STORAGE_KEY)?.lines)
}

export function storeCart(lines: CartLine[]): void {
  writeJson(CART_STORAGE_KEY, { lines, updatedAt: new Date().toISOString() })
}
