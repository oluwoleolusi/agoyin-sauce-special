import { cleanup, render, screen } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthContext, type AuthContextValue, type StaffRole } from '../auth/auth-context'
import { CartProvider } from '../cart/CartProvider'
import { AccountLayout } from './AccountLayout'
import { AccountOverview } from './AccountPages'

afterEach(cleanup)

function renderSignedIn(roles: StaffRole[], session = true) {
  const auth: AuthContextValue = {
    available: true,
    loading: false,
    session: session ? ({ user: { id: 'u1', email: 'customer@example.com' } } as Session) : null,
    roles,
    hasRole: (role) => roles.includes('super_admin') || roles.includes(role),
    sendMagicLink: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
  }
  render(
    <AuthContext value={auth}>
      <CartProvider>
        <RouterProvider
          router={createMemoryRouter(
            [
              {
                path: '/account',
                element: <AccountLayout />,
                children: [{ index: true, element: <AccountOverview /> }],
              },
            ],
            { initialEntries: ['/account'] },
          )}
        />
      </CartProvider>
    </AuthContext>,
  )
}

describe('account layout', () => {
  it('never shows the admin entry point to a customer without a staff role', async () => {
    renderSignedIn([])
    expect(await screen.findByText('customer@example.com', { selector: 'strong' })).toBeDefined()
    expect(screen.queryByRole('link', { name: /admin/i })).toBeNull()
  })

  it('shows a discreet staff link only when the server reports a staff role', async () => {
    renderSignedIn(['order_operator'])
    expect(await screen.findByRole('link', { name: 'Staff admin' })).toHaveProperty(
      'pathname',
      '/admin',
    )
  })

  it('has account navigation and no storefront newsletter', async () => {
    renderSignedIn([])
    const nav = await screen.findByRole('navigation', { name: 'Account' })
    for (const label of [
      'Overview',
      'Orders',
      'Profile',
      'Addresses',
      'Email preferences',
      'Affiliate programme',
    ]) {
      expect(nav.textContent).toContain(label)
    }
    expect(screen.queryByText(/Get news and offers/)).toBeNull()
  })

  it('asks visitors to sign in, without account navigation', async () => {
    renderSignedIn([], false)
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeDefined()
    expect(screen.queryByRole('navigation', { name: 'Account' })).toBeNull()
  })
})
