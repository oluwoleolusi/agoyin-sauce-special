import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthContext, type AuthContextValue } from '../auth/auth-context'
import { CartProvider } from '../cart/CartProvider'
import { rememberOrderToken } from '../orders/order-tokens'

const callRpc = vi.fn()
vi.mock('../../lib/supabase', () => ({
  supabase: null,
  callRpc: (...args: unknown[]) => callRpc(...args) as unknown,
  rowsOf: () => Promise.resolve([]),
  requireSupabase: () => {
    throw new Error('not connected')
  },
}))

const { AccountLayout } = await import('./AccountLayout')

const sendMagicLink = vi.fn(() => Promise.resolve())

function renderAccount(url: string, signedIn: boolean) {
  const auth: AuthContextValue = {
    available: true,
    loading: false,
    session: signedIn ? ({ user: { id: 'u1', email: 'ada@example.test' } } as Session) : null,
    roles: [],
    hasRole: () => false,
    sendMagicLink,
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
                children: [{ index: true, element: <p>Orders list</p> }],
              },
            ],
            { initialEntries: [url] },
          )}
        />
      </CartProvider>
    </AuthContext>,
  )
}

beforeEach(() => {
  localStorage.clear()
  callRpc.mockReset()
  sendMagicLink.mockClear()
})
afterEach(cleanup)

describe('adding a guest order to an account', () => {
  it('a new or existing customer signing in keeps the order to claim in the sign-in link', () => {
    renderAccount('/account?email=ada%40example.test&claim=AGY-100001', false)
    const form = screen.getByRole('button', { name: /sign-in link|email me/i }).closest('form')
    if (!form) throw new Error('no sign-in form')
    fireEvent.submit(form)
    expect(sendMagicLink).toHaveBeenCalledWith(
      'ada@example.test',
      '/account?claim=AGY-100001',
      expect.anything(),
    )
    expect(callRpc).not.toHaveBeenCalled()
  })

  it('once signed in, sends the order token kept on this device to the server claim', async () => {
    rememberOrderToken('AGY-100001', 'secret-token')
    callRpc.mockResolvedValue('linked')
    renderAccount('/account?claim=AGY-100001', true)
    expect(await screen.findByText('Order AGY-100001 is now in your account.')).toBeDefined()
    expect(callRpc).toHaveBeenCalledWith('claim_guest_order', {
      p_order_number: 'AGY-100001',
      p_token: 'secret-token',
    })
    expect(screen.getByText('Orders list')).toBeDefined()
  })

  it('shows a refusal when the server rejects the claim', async () => {
    rememberOrderToken('AGY-100001', 'wrong-or-expired')
    callRpc.mockRejectedValue(new Error('This order could not be added to your account'))
    renderAccount('/account?claim=AGY-100001', true)
    expect(await screen.findByText(/could not be added to this account/)).toBeDefined()
  })

  it('does not call the server without the order token on this device', async () => {
    renderAccount('/account?claim=AGY-100001', true)
    expect(await screen.findByText(/open this page on the device/)).toBeDefined()
    expect(callRpc).not.toHaveBeenCalled()
  })

  it('does nothing without a claim', () => {
    renderAccount('/account', true)
    expect(screen.getByText('Orders list')).toBeDefined()
    expect(callRpc).not.toHaveBeenCalled()
  })
})
