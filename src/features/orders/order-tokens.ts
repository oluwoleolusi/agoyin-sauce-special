import { readJson, writeJson } from '../../lib/storage'

/**
 * Guest order access tokens, kept on this device so the confirmation page can
 * be reopened. The token only grants read access to that order's summary.
 */
const KEY = 'agoyin.orders.v1'
const MAX = 20

export function rememberOrderToken(orderNumber: string, token: string): void {
  const map = readJson<Record<string, string>>(KEY) ?? {}
  map[orderNumber] = token
  const entries = Object.entries(map).slice(-MAX)
  writeJson(KEY, Object.fromEntries(entries))
}

export function recallOrderToken(orderNumber: string): string | null {
  return readJson<Record<string, string>>(KEY)?.[orderNumber] ?? null
}
