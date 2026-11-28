import { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { Logo } from '../components/Logo'
import { useCart } from '../features/cart/cart-context'

const nav = [
  { to: '/', label: 'Home', end: true },
  { to: '/shop', label: 'Shop' },
  { to: '/about', label: 'About' },
  { to: '/wholesale', label: 'Wholesale' },
  { to: '/contact', label: 'Contact' },
]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-semibold transition-colors ${isActive ? 'text-brand-deep' : 'text-ink hover:text-brand-deep'}`

export function SiteHeader() {
  const { lines } = useCart()
  const location = useLocation()
  // The menu belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === location.pathname
  const count = lines.length

  return (
    <header className="sticky top-0 z-40 border-b border-stone bg-white/95 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-4 sm:h-20">
        <Link to="/" className="flex items-center" aria-label="Agoyin Sauce Special home">
          <Logo className="h-10 sm:h-12" />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <NavLink to="/account" className={(s) => `hidden px-2 sm:inline ${linkClass(s)}`}>
            Account
          </NavLink>
          <Link
            to="/cart"
            className="relative inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-brand"
          >
            Cart
            <span
              className="min-w-5 rounded-full bg-white px-1.5 text-center text-xs leading-5 font-bold text-ink"
              aria-label={`${String(count)} ${count === 1 ? 'product' : 'products'} in cart`}
            >
              {count}
            </span>
          </Link>
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-full hover:bg-stone md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => {
              setOpenOn(open ? null : location.pathname)
            }}
          >
            <span aria-hidden="true" className="text-xl leading-none">
              {open ? '×' : '☰'}
            </span>
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-stone bg-white md:hidden">
          <ul className="container-page flex flex-col py-2">
            {[...nav, { to: '/account', label: 'Account', end: false }].map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={(s) => `block py-3 ${linkClass(s)}`}
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  )
}
