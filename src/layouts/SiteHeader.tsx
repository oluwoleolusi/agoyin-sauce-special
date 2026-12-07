import { useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { Wordmark } from '../components/Brand'
import { Logo } from '../components/Logo'
import { business, whatsappLink } from '../config/business'
import { useCart } from '../features/cart/cart-context'

const nav = [
  { to: '/shop', label: 'Shop', end: false },
  { to: '/about', label: 'Our story', end: false },
  { to: '/wholesale', label: 'Wholesale', end: false },
  { to: '/faq', label: 'FAQ', end: false },
  { to: '/contact', label: 'Contact', end: false },
]

const desktopLink = ({ isActive }: { isActive: boolean }) =>
  `relative py-2 text-[0.95rem] font-semibold transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:bg-brand after:transition-transform ${
    isActive
      ? 'text-ink after:scale-x-100'
      : 'text-ink-soft after:scale-x-0 hover:text-ink hover:after:scale-x-100'
  }`

export function CartIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </svg>
  )
}

export function SiteHeader() {
  const { lines } = useCart()
  const location = useLocation()
  // The menu belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === location.pathname
  const count = lines.length
  const toggleRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const whatsapp = whatsappLink('Hello Agoyin Sauce Special')

  const close = () => {
    setOpenOn(null)
    toggleRef.current?.focus()
  }

  // While the menu is open: no page scroll behind it, Escape closes it, and
  // focus starts on its first link. The panel starts at the header's bottom
  // edge (which moves with the preview banner above it).
  useLayoutEffect(() => {
    if (!open) return
    const panel = panelRef.current
    const header = panel?.closest('header')
    if (panel && header) panel.style.top = `${String(header.getBoundingClientRect().bottom)}px`
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.querySelector<HTMLElement>('a')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenOn(null)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-ink/10 bg-cream">
        <div className="container-page flex h-16 items-center justify-between gap-4 sm:h-20">
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2 min-[360px]:gap-2.5 sm:gap-3"
            aria-label="Agoyin Sauce Special home"
          >
            <Logo className="h-10 shrink-0 sm:h-12" />
            {/* The name beside the mark: the round logo alone is hard to read at
                header size. Two lines on narrow phones, one line from sm. */}
            <span aria-hidden="true">
              <Wordmark className="block max-w-[6.5rem] text-[0.8rem] leading-[1.05] text-ink min-[360px]:text-[0.95rem] sm:max-w-none sm:text-lg sm:leading-none sm:whitespace-nowrap lg:text-xl" />
            </span>
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
            {nav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={desktopLink}>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1 sm:gap-3">
            <NavLink to="/account" className={(s) => `hidden px-2 sm:inline ${desktopLink(s)}`}>
              Account
            </NavLink>
            <Link
              to="/cart"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-brand pr-2 pl-3.5 text-[0.95rem] font-semibold text-white transition-colors hover:bg-brand-deep"
            >
              <CartIcon />
              <span className="sr-only sm:not-sr-only">Cart</span>
              <span
                className="grid size-7 place-items-center rounded-full bg-cream text-xs font-extrabold text-ink"
                aria-label={`${String(count)} ${count === 1 ? 'product' : 'products'} in cart`}
              >
                {count}
              </span>
            </Link>
            <button
              ref={toggleRef}
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-full text-ink hover:bg-stone lg:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => {
                setOpenOn(open ? null : location.pathname)
              }}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="size-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h10" />}
              </svg>
            </button>
          </div>
        </div>

        {open && (
          <div
            id="mobile-nav"
            ref={panelRef}
            className="on-dark fixed inset-x-0 top-16 bottom-0 overflow-y-auto bg-ink text-cream lg:hidden"
          >
            <nav aria-label="Main" className="container-page flex min-h-full flex-col py-8">
              <ul className="space-y-1">
                {[
                  { to: '/', label: 'Home', end: true },
                  ...nav,
                  { to: '/account', label: 'Account', end: false },
                ].map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        `flex min-h-12 items-center gap-3 border-b border-cream/10 py-3 text-2xl font-medium tracking-[-0.01em] ${isActive ? 'text-gold' : 'text-cream hover:text-gold'}`
                      }
                    >
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
              <div className="mt-auto space-y-3 pt-10 text-cream/80">
                <p className="eyebrow text-gold">Talk to us</p>
                {whatsapp && (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-lg font-semibold text-cream underline-offset-4 hover:underline"
                  >
                    WhatsApp {business.supportPhone}
                  </a>
                )}
                {business.supportEmail && (
                  <a href={`mailto:${business.supportEmail}`} className="block break-all">
                    {business.supportEmail}
                  </a>
                )}
                <button
                  type="button"
                  onClick={close}
                  className="mt-4 text-sm font-semibold text-cream underline underline-offset-4"
                >
                  Close
                </button>
              </div>
            </nav>
          </div>
        )}
      </header>
    </>
  )
}
