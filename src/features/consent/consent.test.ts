import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getConsent,
  hasNonEssentialIntegrations,
  registerIntegration,
  resetIntegrations,
  saveConsent,
  trackEvent,
  type Integration,
} from './consent'

function fakeIntegration(category: Integration['category']) {
  return { id: `fake-${category}`, category, load: vi.fn(), track: vi.fn() }
}

beforeEach(() => {
  window.localStorage.clear()
  resetIntegrations()
})

describe('consent', () => {
  it('has no non-essential integrations active in Phase 1', () => {
    expect(hasNonEssentialIntegrations()).toBe(false)
    expect(trackEvent('PageView')).toBeNull()
  })

  it('does not load or send to an integration before consent', () => {
    const analytics = fakeIntegration('analytics')
    registerIntegration(analytics)
    expect(trackEvent('AddToCart', { value: 1 })).toBeNull()
    expect(analytics.load).not.toHaveBeenCalled()
    expect(analytics.track).not.toHaveBeenCalled()
  })

  it('loads and tracks only consented categories, with a unique event id', () => {
    const analytics = fakeIntegration('analytics')
    const marketing = fakeIntegration('marketing')
    registerIntegration(analytics)
    registerIntegration(marketing)
    saveConsent({ analytics: true, marketing: false })
    expect(analytics.load).toHaveBeenCalledOnce()
    expect(marketing.load).not.toHaveBeenCalled()
    const id = trackEvent('ViewContent')
    expect(analytics.track).toHaveBeenCalledWith('ViewContent', { event_id: id })
    expect(marketing.track).not.toHaveBeenCalled()
  })

  it('remembers the decision for the current policy version', () => {
    saveConsent({ analytics: false, marketing: true })
    expect(getConsent()).toMatchObject({ analytics: false, marketing: true })
  })
})
