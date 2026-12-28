import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { Logo } from '../../components/Logo'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { SignInForm } from '../../pages/AccountPage'
import { useAuth } from '../auth/auth-context'
import { ADMIN_NAV, ROLE_LABELS, canOpen, sectionFor } from './admin-nav'

/** Shared frame for the shell's signed-out, loading and no-access states. */
function BareShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      <header className="flex items-center gap-3 border-b border-ink/10 bg-surface px-5 py-3">
        <Link to="/" className="flex items-center gap-3" aria-label="Agoyin Sauce Special store">
          <Logo className="h-9" />
          <span className="text-sm font-bold tracking-[0.14em] text-ink-muted uppercase">
            Admin
          </span>
        </Link>
      </header>
      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-5 py-12">
        {children}
      </main>
    </div>
  )
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const auth = useAuth()
  return (
    <nav aria-label="Admin sections" className="space-y-6">
      {ADMIN_NAV.map((group) => {
        const items = group.items.filter((i) => canOpen(i, auth))
        if (items.length === 0) return null
        return (
          <div key={group.label}>
            <p className="px-3 text-[0.7rem] font-bold tracking-[0.16em] text-cream/60 uppercase">
              {group.label}
            </p>
            <ul className="mt-2 space-y-0.5">
              {items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `flex items-center rounded-lg border-l-4 px-3 py-2 text-sm font-semibold transition-colors ${
                        isActive
                          ? 'border-brand bg-cream/10 text-cream'
                          : 'border-transparent text-cream/80 hover:bg-cream/5 hover:text-cream'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}

function SidebarBrand() {
  return (
    <Link to="/admin" className="flex items-center gap-3 px-3">
      <span aria-hidden="true">
        <Logo className="h-10" />
      </span>
      <span className="leading-tight">
        {/* Cream and gold on the dark sidebar: the red wordmark accent lacks contrast here. */}
        <span className="block font-display text-base font-bold tracking-[-0.03em] whitespace-nowrap text-cream">
          Agoyin <span className="accent font-normal tracking-normal">Sauce</span>{' '}
          <span className="text-gold">Special</span>
        </span>
        <span className="text-xs font-semibold tracking-[0.14em] text-cream/60 uppercase">
          Business admin
        </span>
      </span>
    </Link>
  )
}

function UserMenu({ compact = false }: { compact?: boolean }) {
  const auth = useAuth()
  const roles = auth.roles.map((r) => ROLE_LABELS[r]).join(', ')
  return (
    <div className={`flex items-center gap-3 ${compact ? 'flex-col items-start' : ''}`}>
      <p className="min-w-0 text-right text-sm leading-tight">
        <span className="block truncate font-semibold text-ink">{auth.session?.user.email}</span>
        <span className="text-xs text-ink-muted">{roles}</span>
      </p>
      <div className="flex gap-2">
        <Link
          to="/"
          className="rounded-lg px-3 py-1.5 text-sm font-semibold text-ink ring-1 ring-ink/15 hover:bg-stone"
        >
          View store
        </Link>
        <button
          type="button"
          onClick={() => void auth.signOut()}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold text-ink ring-1 ring-ink/15 hover:bg-stone"
        >
          Sign out
        </button>
      </div>
    </div>
  )
}

/**
 * The admin application: its own shell, separate from the storefront.
 * Hiding sections here is a convenience only: every admin query and action
 * is authorised again by RLS policies and database functions.
 */
export function AdminLayout() {
  const auth = useAuth()
  const location = useLocation()
  const [drawerOn, setDrawerOn] = useState<string | null>(null)
  const drawerOpen = drawerOn === location.pathname
  const toggleRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)
  const current = sectionFor(location.pathname)

  useEffect(() => {
    document.title = `${current.item?.label ?? 'Admin'} · Agoyin Sauce Special admin`
  }, [current.item?.label])

  // Role changes reach the screens on the next section opened, without signing out.
  const refreshAccess = useEffectEvent(() => {
    if (auth.session) void auth.refreshAccess()
  })
  useEffect(() => {
    refreshAccess()
  }, [location.pathname])

  useLayoutEffect(() => {
    if (!drawerOpen) return
    drawerRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOn(null)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [drawerOpen])

  if (!auth.available) {
    return (
      <BareShell>
        <Notice tone="warning" title="Admin is unavailable in preview mode">
          Connect a Supabase project to use the admin area.
        </Notice>
      </BareShell>
    )
  }
  if (auth.loading) {
    return (
      <BareShell>
        <Spinner label="Checking your access" />
      </BareShell>
    )
  }
  if (!auth.session) {
    return (
      <BareShell>
        <h1 className="mb-6 text-2xl font-bold text-ink">Staff sign in</h1>
        <SignInForm redirectPath="/admin" />
      </BareShell>
    )
  }
  if (auth.roles.length === 0) {
    return (
      <BareShell>
        <Notice tone="error" title="No admin access">
          This account does not have a staff role. If you need access, ask a super admin.
        </Notice>
        <p className="mt-6">
          <Link to="/account" className="font-semibold underline underline-offset-4">
            Go to your account
          </Link>
        </p>
      </BareShell>
    )
  }

  return (
    <div className="min-h-dvh bg-[#f4f1ec] lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-ink px-5 py-3 font-semibold text-cream focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden bg-ink lg:block">
        <div className="sticky top-0 flex h-dvh flex-col gap-8 overflow-y-auto px-3 py-6">
          <SidebarBrand />
          <NavList />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center gap-3 bg-ink px-4 py-2.5 text-cream lg:hidden">
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={drawerOpen}
            aria-controls="admin-drawer"
            onClick={() => {
              setDrawerOn(drawerOpen ? null : location.pathname)
            }}
            className="rounded-lg px-3 py-2 text-sm font-bold ring-1 ring-cream/30"
          >
            {drawerOpen ? 'Close' : 'Menu'}
          </button>
          <p className="min-w-0 truncate text-sm">
            <span className="text-cream/70">{current.group ?? 'Admin'} / </span>
            <span className="font-bold">{current.item?.label ?? 'Admin'}</span>
          </p>
          <Link to="/admin" className="ml-auto shrink-0" aria-label="Admin dashboard">
            <Logo className="h-8" />
          </Link>
        </header>
        {drawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-ink/50"
              onClick={() => {
                setDrawerOn(null)
              }}
            />
            <div
              id="admin-drawer"
              ref={drawerRef}
              className="absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col gap-6 overflow-y-auto bg-ink px-3 py-5"
            >
              <div className="flex items-center justify-between">
                <SidebarBrand />
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOn(null)
                    toggleRef.current?.focus()
                  }}
                  className="rounded-lg px-3 py-2 text-sm font-bold text-cream ring-1 ring-cream/30"
                >
                  Close
                </button>
              </div>
              <NavList
                onNavigate={() => {
                  setDrawerOn(null)
                }}
              />
              <div className="mt-auto rounded-xl bg-cream p-3">
                <UserMenu compact />
              </div>
            </div>
          </div>
        )}

        {/* Desktop utility bar */}
        <header className="hidden items-center justify-between gap-6 border-b border-ink/10 bg-surface px-8 py-3 lg:flex">
          <p className="text-sm">
            <span className="text-ink-muted">{current.group ?? 'Admin'} / </span>
            <span className="font-bold text-ink">{current.item?.label ?? 'Admin'}</span>
          </p>
          <UserMenu />
        </header>

        <main id="main" className="w-full max-w-[90rem] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
