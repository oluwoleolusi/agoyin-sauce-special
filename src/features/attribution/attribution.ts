import { readJson, removeKey, writeJson } from '../../lib/storage'

/**
 * Referral attribution (browser side).
 *
 * The server is authoritative: it records the first valid touch against an
 * anonymous visitor id (and the customer, when signed in) and decides
 * attribution when the order is created. The browser only keeps:
 *   - a random first-party visitor id, and
 *   - the referral code it was given, as a fallback for the checkout.
 * If storage is blocked or cleared (private browsing, cookie deletion) the
 * referral still applies for the current visit only. Attribution is not
 * tracked across devices unless the customer signs in.
 */
export const VISITOR_KEY = 'agoyin.visitor.v1'
export const REFERRAL_KEY = 'agoyin.referral.v1'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$/

let memoryVisitorId: string | null = null
let memoryReferral: StoredReferral | null = null

export interface StoredReferral {
  code: string
  capturedAt: string
  expiresAt: string
}

export function getVisitorId(): string {
  const stored = readJson<string>(VISITOR_KEY)
  if (stored && UUID.test(stored)) return stored
  memoryVisitorId ??= crypto.randomUUID()
  writeJson(VISITOR_KEY, memoryVisitorId)
  return memoryVisitorId
}

export function getStoredReferral(now = new Date()): StoredReferral | null {
  const referral = readJson<StoredReferral>(REFERRAL_KEY) ?? memoryReferral
  if (!referral || typeof referral.code !== 'string' || !CODE.test(referral.code)) return null
  if (new Date(referral.expiresAt).getTime() <= now.getTime()) {
    removeKey(REFERRAL_KEY)
    memoryReferral = null
    return null
  }
  return referral
}

export type CaptureRpc = (
  code: string,
  visitorId: string,
  landingPath: string,
) => Promise<{ status: string; expires_at?: string }>

export type CaptureOutcome = 'attributed' | 'kept_existing' | 'invalid' | 'ignored' | 'none'

/**
 * Captures ?ref=CODE from a landing URL. First touch wins: a stored, unexpired
 * referral is never replaced locally, and the server applies the same rule.
 */
export async function captureReferral(url: URL, rpc: CaptureRpc | null): Promise<CaptureOutcome> {
  const code = url.searchParams.get('ref')?.trim()
  if (!code) return 'none'
  if (!CODE.test(code) || !rpc) return 'invalid'

  const result = await rpc(code.toUpperCase(), getVisitorId(), url.pathname)
  if (result.status === 'attributed' && result.expires_at) {
    if (!getStoredReferral()) {
      const referral: StoredReferral = {
        code: code.toUpperCase(),
        capturedAt: new Date().toISOString(),
        expiresAt: result.expires_at,
      }
      memoryReferral = referral
      writeJson(REFERRAL_KEY, referral)
    }
    return 'attributed'
  }
  if (result.status === 'kept_existing') return 'kept_existing'
  if (result.status === 'ignored_self_referral') return 'ignored'
  return 'invalid'
}

/** Removes ?ref from the address bar so shared links don't carry it on. */
export function stripReferralParam(url: URL): string | null {
  if (!url.searchParams.has('ref')) return null
  url.searchParams.delete('ref')
  return `${url.pathname}${url.search}${url.hash}`
}

/** Fields sent with checkout. The server re-validates everything. */
export function checkoutAttribution(): { visitor_id: string; referral_code: string | null } {
  return { visitor_id: getVisitorId(), referral_code: getStoredReferral()?.code ?? null }
}

/** Clears in-memory fallbacks (used by tests; storage is cleared separately). */
export function resetAttributionMemory(): void {
  memoryVisitorId = null
  memoryReferral = null
}
