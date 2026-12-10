import { useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { CHRISTMAS, campaignState } from '../features/campaign/christmas'
import { supabase } from '../lib/supabase'
import { ReferralCapture } from '../features/attribution/ReferralCapture'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'

function PreviewBanner() {
  if (supabase) return null
  return (
    <div className="bg-gold px-4 py-2 text-center text-xs font-semibold text-ink">
      Preview mode: the store backend is not connected. Prices shown are the initial catalogue;
      checkout is disabled.
    </div>
  )
}

/** Christmas 2026 campaign strip; disappears by itself when the offer ends. */
function CampaignStrip() {
  const state = campaignState()
  if (state === 'ended') return null
  return (
    <div className="bg-brand px-4 py-2 text-center text-sm font-semibold text-cream">
      {state === 'live' ? 'Christmas offers now on' : 'Christmas offers'}, {CHRISTMAS.period}:{' '}
      <Link to="/christmas-sale" className="underline">
        bundles with free delivery
      </Link>{' '}
      ·{' '}
      <Link to="/christmas-gifts" className="underline">
        gift sets for Lagos
      </Link>
    </div>
  )
}

export function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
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
      <CampaignStrip />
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
