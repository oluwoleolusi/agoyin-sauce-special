import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { env } from '../../config/env'
import { AuthContext } from '../auth/auth-context'
import { friendlyAuthError } from '../auth/auth-errors'
import { fakeAuth } from '../auth/fake-auth'
import { SignInMethods } from './AccountSecurity'

afterEach(cleanup)

const session = (confirmed: boolean, providers: string[] = ['email']) =>
  ({
    user: {
      id: 'u1',
      email: 'ada@example.test',
      email_confirmed_at: confirmed ? '2026-12-01T00:00:00Z' : undefined,
      identities: providers.map((provider) => ({ provider })),
    },
  }) as unknown as Session

describe('sign-in methods', () => {
  it('needs a verified email before the password can change', async () => {
    const resendVerification = vi.fn(() => Promise.resolve())
    render(
      <AuthContext value={fakeAuth({ session: session(false), resendVerification })}>
        <SignInMethods />
      </AuthContext>,
    )
    expect(screen.getByText('Not verified yet')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Set or change password' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Send a new confirmation link' }))
    await waitFor(() => {
      expect(resendVerification).toHaveBeenCalledWith('ada@example.test', '/account/profile')
    })
  })

  it('lets a verified customer (e.g. a former sign-in-link user) set a password', async () => {
    const updatePassword = vi.fn(() => Promise.resolve())
    render(
      <AuthContext
        value={fakeAuth({ session: session(true, ['email', 'google']), updatePassword })}
      >
        <SignInMethods />
      </AuthContext>,
    )
    expect(screen.getByText('Verified')).toBeDefined()
    expect(screen.getByText('Linked')).toBeDefined() // Google already joined to this account
    fireEvent.click(screen.getByRole('button', { name: 'Set or change password' }))
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: 'jollof rice 2' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'jollof rice 2' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }))
    expect(await screen.findByText('Your password has been saved.')).toBeDefined()
    expect(updatePassword).toHaveBeenCalledWith('jollof rice 2')
  })

  it('links Google to a verified account, and explains when Supabase manual linking is off', async () => {
    env.authProviders = ['google']
    const linkProvider = vi.fn(() =>
      Promise.reject(friendlyAuthError({ code: 'manual_linking_disabled' })),
    )
    try {
      render(
        <AuthContext value={fakeAuth({ session: session(true), linkProvider })}>
          <SignInMethods />
        </AuthContext>,
      )
      expect(screen.queryByText(/Apple/)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Link Google' }))
      expect(
        await screen.findByText(/Linking sign-in methods is not switched on yet/),
      ).toBeDefined()
      expect(linkProvider).toHaveBeenCalledWith('google')
    } finally {
      env.authProviders = []
    }
  })
})
