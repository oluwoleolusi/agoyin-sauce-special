import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../features/auth/auth-context'
import {
  AuthMessage,
  clearAuthErrorFromUrl,
  friendlyAuthError,
  readAuthErrorFromUrl,
} from '../features/auth/auth-errors'
import { fakeAuth } from '../features/auth/fake-auth'
import { SignInForm } from './AccountPage'

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

function renderForm(auth: Partial<AuthContextValue> = {}) {
  const value = fakeAuth(auth)
  render(
    <AuthContext value={value}>
      <SignInForm redirectPath="/account" initialEmail="ada@example.test" offerNewsletter />
    </AuthContext>,
  )
  return value
}
const submit = () => {
  const form = screen.getByLabelText('Email').closest('form')
  if (!form) throw new Error('no form')
  fireEvent.submit(form)
}
const typePassword = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('sign-in form', () => {
  it('signs in with email and password, once, while the request runs', async () => {
    let finish: () => void = () => undefined
    const signInWithPassword = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    renderForm({ signInWithPassword })
    typePassword('Password', 'secret pass')
    submit()
    submit()
    expect(signInWithPassword).toHaveBeenCalledTimes(1)
    expect(signInWithPassword).toHaveBeenCalledWith('ada@example.test', 'secret pass')
    expect(screen.getByRole('button', { name: 'Signing in…' })).toHaveProperty('disabled', true)
    finish()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeDefined()
    })
  })

  it('offers a new activation link when the email is not confirmed yet', async () => {
    const resendVerification = vi.fn(() => Promise.resolve())
    renderForm({
      signInWithPassword: () => Promise.reject(friendlyAuthError({ code: 'email_not_confirmed' })),
      resendVerification,
    })
    typePassword('Password', 'secret pass')
    submit()
    fireEvent.click(await screen.findByRole('button', { name: 'Send a new activation link' }))
    await waitFor(() => {
      expect(resendVerification).toHaveBeenCalledWith('ada@example.test', '/account')
    })
    expect(await screen.findByText(/sent a new activation link/)).toBeDefined()
  })

  it('creates an account only with a matching password of 8+ characters', async () => {
    const signUpWithPassword = vi.fn(() => Promise.resolve())
    renderForm({ signUpWithPassword })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByText(/At least 8 characters/)).toBeDefined()
    typePassword('Password', 'short')
    typePassword('Confirm password', 'short')
    submit()
    expect(await screen.findByText('Use at least 8 characters for your password.')).toBeDefined()
    typePassword('Password', 'long enough')
    typePassword('Confirm password', 'long enougH')
    submit()
    expect(await screen.findByText('The two passwords do not match.')).toBeDefined()
    expect(signUpWithPassword).not.toHaveBeenCalled()
    typePassword('Confirm password', 'long enough')
    submit()
    expect(await screen.findByText(/Check your inbox/)).toBeDefined()
    expect(signUpWithPassword).toHaveBeenCalledWith(
      'ada@example.test',
      'long enough',
      '/account',
      expect.objectContaining({ marketing_opt_in: expect.any(Boolean) as unknown }),
    )
  })

  it('asks for a reset link and never says whether the email has an account', async () => {
    const sendPasswordReset = vi.fn(() => Promise.resolve())
    renderForm({ sendPasswordReset })
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    submit()
    expect(await screen.findByText(/If ada@example.test has an account/)).toBeDefined()
    expect(sendPasswordReset).toHaveBeenCalledWith('ada@example.test')
  })

  it('shows Google only once configured (and in preview for review); no Apple', async () => {
    const signInWithProvider = vi.fn(() => Promise.resolve())
    renderForm({ available: true })
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull()
    cleanup()
    renderForm({ available: false, signInWithProvider })
    expect(screen.queryByRole('button', { name: /Apple/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    await waitFor(() => {
      expect(signInWithProvider).toHaveBeenCalledWith('google', '/account')
    })
    expect(screen.getByText('Or continue with email')).toBeDefined()
  })

  it('explains an expired link or a cancelled sign-in from the address, then tidies it', () => {
    window.history.replaceState(
      null,
      '',
      '/account?claim=AGY-1#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid',
    )
    renderForm()
    expect(screen.getByText(/link has expired or was already used/)).toBeDefined()
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/account?claim=AGY-1',
    )
  })
})

describe('auth error wording', () => {
  it('never shows technical messages', () => {
    expect(friendlyAuthError({ message: 'Invalid login credentials' }).message).toMatch(
      /do not match/,
    )
    expect(friendlyAuthError({ code: 'identity_already_exists' }).message).toMatch(/already linked/)
    expect(friendlyAuthError({ message: 'Failed to fetch' }).code).toBe('network')
    const unknown = friendlyAuthError({ message: 'pq: relation auth.x does not exist' })
    expect(unknown).toBeInstanceOf(AuthMessage)
    expect(unknown.message).not.toMatch(/relation|pq/)
  })

  it('reads cancelled OAuth from the query string too, then tidies it', () => {
    window.history.replaceState(null, '', '/account?error=access_denied&error_description=x')
    expect(readAuthErrorFromUrl()?.code).toBe('access_denied')
    clearAuthErrorFromUrl()
    expect(window.location.search).toBe('')
    expect(readAuthErrorFromUrl()).toBeNull()
  })
})
