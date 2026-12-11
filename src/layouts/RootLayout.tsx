import { useEffect, useLayoutEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Spark } from '../components/Brand'
import { CHRISTMAS, campaignState } from '../features/campaign/christmas'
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

/**
 * Christmas 2026 announcement: a slow, looping marquee (text only, not a link);
 * disappears by itself when the offer ends. Reduced motion gets a still line.
 */
function CampaignStrip() {
  const state = campaignState()
  if (state === 'ended') return null
  const items = [
    state === 'live' ? 'Christmas offers are now on' : `Christmas offers ${CHRISTMAS.period}`,
    'Christmas gift sets',
    'Special Christmas bundle prices',
    'Free delivery on qualifying offers',
  ]
  // Each half of the track is wide enough for a 1920px screen; moving by half loops seamlessly.
  const run = [...items, ...items, ...items]
  return (
    <div className="overflow-hidden bg-brand py-2 text-xs font-bold tracking-[0.12em] text-cream uppercase sm:text-sm">
      <p className="sr-only">{items.join('. ')}.</p>
      <div
        aria-hidden="true"
        className="flex w-max animate-marquee hover:[animation-play-state:paused] motion-reduce:hidden"
      >
        {[0, 1].map((half) => (
          <span key={half} className="flex shrink-0">
            {run.map((t, i) => (
              <span key={i} className="flex items-center gap-4 pr-4 whitespace-nowrap">
                {t}
                <Spark className="size-2.5 text-gold" />
              </span>
            ))}
          </span>
        ))}
      </div>
      <p aria-hidden="true" className="hidden px-4 text-center motion-reduce:block">
        {items[0]} · free delivery on qualifying offers
      </p>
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

/**
 * Publishes the height above <main> (preview bar, campaign strip, header) as
 * --top-chrome, so a hero can fill exactly the rest of the first screen.
 */
function useTopChrome() {
  const main = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = main.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      document.documentElement.style.setProperty('--top-chrome', `${String(el.offsetTop)}px`)
    }
    // Any change above <main> (a bar wrapping, fonts loading, the window resizing) resizes the body.
    const observer = new ResizeObserver(update)
    observer.observe(document.body)
    return () => {
      observer.disconnect()
    }
  }, [])
  return main
}

export function RootLayout() {
  const main = useTopChrome()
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
      <main ref={main} id="main" className="flex flex-1 flex-col">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}
