import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Logo } from './Logo'
import { christmasLogoActive } from './logo-season'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('festive logo switch (Africa/Lagos)', () => {
  it('shows the Santa-hat logo up to the last moment of 10 January 2027, Lagos time', () => {
    expect(christmasLogoActive(Date.parse('2026-12-20T12:00:00+01:00'))).toBe(true)
    expect(christmasLogoActive(Date.parse('2027-01-10T23:59:59+01:00'))).toBe(true)
    // 23:30 UTC on 10 January is already 00:30 on 11 January in Lagos.
    expect(christmasLogoActive(Date.parse('2027-01-10T23:30:00Z'))).toBe(false)
    expect(christmasLogoActive(Date.parse('2027-01-11T00:00:00+01:00'))).toBe(false)
  })

  it('renders the original logo from 11 January 2027', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-24T10:00:00+01:00'))
    render(<Logo />)
    expect(screen.getByRole('img').getAttribute('src')).toBe('/brand/logo-christmas-120.webp')
    cleanup()
    vi.setSystemTime(new Date('2027-01-11T08:00:00+01:00'))
    render(<Logo />)
    expect(screen.getByRole('img').getAttribute('src')).toBe('/brand/logo-96.png')
  })
})
