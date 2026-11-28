import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  REFERRAL_KEY,
  VISITOR_KEY,
  captureReferral,
  checkoutAttribution,
  getStoredReferral,
  getVisitorId,
  resetAttributionMemory,
  stripReferralParam,
} from './attribution'

const future = () => new Date(Date.now() + 30 * 86400_000).toISOString()

beforeEach(() => {
  window.localStorage.clear()
  resetAttributionMemory()
})

describe('visitor id', () => {
  it('is a stable random UUID', () => {
    const id = getVisitorId()
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(getVisitorId()).toBe(id)
    expect(JSON.parse(window.localStorage.getItem(VISITOR_KEY) ?? '""')).toBe(id)
  })
})

describe('referral capture', () => {
  it('ignores URLs without ?ref', async () => {
    const rpc = vi.fn()
    expect(await captureReferral(new URL('https://shop.test/shop'), rpc)).toBe('none')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('rejects malformed codes without calling the server', async () => {
    const rpc = vi.fn()
    expect(await captureReferral(new URL('https://shop.test/?ref=%3Cscript%3E'), rpc)).toBe(
      'invalid',
    )
    expect(rpc).not.toHaveBeenCalled()
  })

  it('stores a server-accepted referral for direct returns', async () => {
    const rpc = vi.fn(() => Promise.resolve({ status: 'attributed', expires_at: future() }))
    expect(await captureReferral(new URL('https://shop.test/products/x?ref=tasty'), rpc)).toBe(
      'attributed',
    )
    expect(rpc).toHaveBeenCalledWith('TASTY', getVisitorId(), '/products/x')
    expect(checkoutAttribution()).toEqual({ visitor_id: getVisitorId(), referral_code: 'TASTY' })
  })

  it('keeps the first referral when a second link is clicked', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ status: 'attributed', expires_at: future() })
      .mockResolvedValueOnce({ status: 'attributed', expires_at: future() })
    await captureReferral(new URL('https://shop.test/?ref=FIRST'), rpc)
    await captureReferral(new URL('https://shop.test/?ref=SECOND'), rpc)
    expect(getStoredReferral()?.code).toBe('FIRST')
  })

  it('does not store codes the server rejects', async () => {
    const rpc = vi.fn(() => Promise.resolve({ status: 'invalid' }))
    expect(await captureReferral(new URL('https://shop.test/?ref=NOPE'), rpc)).toBe('invalid')
    expect(getStoredReferral()).toBeNull()
  })

  it('reports invalid when no backend is configured', async () => {
    expect(await captureReferral(new URL('https://shop.test/?ref=TASTY'), null)).toBe('invalid')
  })

  it('drops expired stored referrals', () => {
    window.localStorage.setItem(
      REFERRAL_KEY,
      JSON.stringify({ code: 'OLD', capturedAt: '2026-01-01', expiresAt: '2026-01-31T00:00:00Z' }),
    )
    expect(getStoredReferral()).toBeNull()
    expect(window.localStorage.getItem(REFERRAL_KEY)).toBeNull()
  })

  it('still works for the current visit when storage is blocked', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const rpc = vi.fn(() => Promise.resolve({ status: 'attributed', expires_at: future() }))
    await captureReferral(new URL('https://shop.test/?ref=PRIVATE'), rpc)
    expect(checkoutAttribution().referral_code).toBe('PRIVATE')
    setItem.mockRestore()
  })
})

describe('stripReferralParam', () => {
  it('removes only the ref parameter', () => {
    expect(stripReferralParam(new URL('https://shop.test/shop?ref=X&category=sauce#top'))).toBe(
      '/shop?category=sauce#top',
    )
    expect(stripReferralParam(new URL('https://shop.test/shop'))).toBeNull()
  })
})
