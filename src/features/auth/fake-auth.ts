import type { AuthContextValue } from './auth-context'

/** Tests only: a signed-out auth context whose methods resolve; override what a test needs. */
export function fakeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  const ok = () => Promise.resolve()
  return {
    available: true,
    loading: false,
    session: null,
    roles: [],
    hasRole: () => false,
    hasPermission: () => false,
    refreshAccess: ok,
    sendMagicLink: ok,
    signInWithPassword: ok,
    signUpWithPassword: ok,
    resendVerification: ok,
    sendPasswordReset: ok,
    updatePassword: ok,
    signInWithProvider: ok,
    linkProvider: ok,
    signOut: ok,
    ...overrides,
  }
}
