import { readJson, writeJson } from '../../lib/storage'

/**
 * Consent-aware analytics foundation.
 *
 * No non-essential tracking is active. Future integrations (GA4, Meta Pixel)
 * register here with a consent category; they are loaded only after the
 * visitor opts in to that category, and events are dropped otherwise.
 * Strictly necessary storage (cart, checkout, referral attribution, sign-in)
 * does not depend on this consent; see docs/ARCHITECTURE.md.
 */
export type ConsentCategory = 'analytics' | 'marketing'

export interface ConsentDecision {
  analytics: boolean
  marketing: boolean
  policyVersion: string
  decidedAt: string
}

/** Bump when the privacy/cookie policy changes materially; re-asks visitors. */
export const CONSENT_POLICY_VERSION = 'unpublished-draft'
export const CONSENT_KEY = 'agoyin.consent.v1'

export type AnalyticsEvent =
  'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase'

export interface Integration {
  id: string
  category: ConsentCategory
  load: () => void
  track: (event: AnalyticsEvent, params: Record<string, unknown> & { event_id: string }) => void
}

const integrations: Integration[] = []
const loaded = new Set<string>()

export function registerIntegration(integration: Integration): void {
  if (!integrations.some((i) => i.id === integration.id)) integrations.push(integration)
  applyConsent(getConsent())
}

export function hasNonEssentialIntegrations(): boolean {
  return integrations.length > 0
}

export function getConsent(): ConsentDecision | null {
  const stored = readJson<ConsentDecision>(CONSENT_KEY)
  if (stored?.policyVersion !== CONSENT_POLICY_VERSION) return null
  return stored
}

export function saveConsent(choice: { analytics: boolean; marketing: boolean }): ConsentDecision {
  const decision: ConsentDecision = {
    ...choice,
    policyVersion: CONSENT_POLICY_VERSION,
    decidedAt: new Date().toISOString(),
  }
  writeJson(CONSENT_KEY, decision)
  applyConsent(decision)
  return decision
}

function applyConsent(decision: ConsentDecision | null): void {
  for (const integration of integrations) {
    if (decision?.[integration.category] && !loaded.has(integration.id)) {
      integration.load()
      loaded.add(integration.id)
    }
  }
}

/**
 * Sends an event to integrations the visitor has consented to. Each event gets
 * a unique id so browser and server events can be de-duplicated later.
 */
export function trackEvent(
  event: AnalyticsEvent,
  params: Record<string, unknown> = {},
): string | null {
  const decision = getConsent()
  const eventId = crypto.randomUUID()
  let sent = false
  for (const integration of integrations) {
    if (decision?.[integration.category] && loaded.has(integration.id)) {
      integration.track(event, { ...params, event_id: eventId })
      sent = true
    }
  }
  return sent ? eventId : null
}

/** Test helper. */
export function resetIntegrations(): void {
  integrations.length = 0
  loaded.clear()
}
