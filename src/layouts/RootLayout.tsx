import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { supabase } from '../lib/supabase'
import { ReferralCapture } from '../features/attribution/ReferralCapture'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'

function PreviewBanner() {
  // Development only: production builds drop this banner entirely.
  if (supabase || !import.meta.env.DEV) return null
  return (
    <div className="bg-gold px-4 py-2 text-center text-xs font-semibold text-ink">
      Preview mode: the store backend is not connected. Prices shown are the initial catalogue;
      checkout is disabled.
    </div>
  )
}

export function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    // Instant: a new page should open at the top, not glide there.
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])
  return null
}

export function RootLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-ink px-5 py-3 font-semibold text-cream focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <PreviewBanner />
      <SiteHeader />
      <ScrollToTop />
      <ReferralCapture />
      <main id="main" className="flex flex-1 flex-col">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}
