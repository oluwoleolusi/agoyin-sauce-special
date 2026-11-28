import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { supabase } from '../lib/supabase'
import { ReferralCapture } from '../features/attribution/ReferralCapture'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'

function PreviewBanner() {
  if (supabase) return null
  return (
    <div className="bg-ink-soft px-4 py-2 text-center text-xs font-medium text-white">
      Preview mode: the store backend is not connected. Prices shown are the initial catalogue;
      checkout is disabled.
    </div>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export function RootLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <a
        href="#main"
        className="sr-only z-50 rounded bg-white px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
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
