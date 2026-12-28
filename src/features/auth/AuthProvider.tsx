import type { Session } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { callRpc, supabase } from '../../lib/supabase'
import { AuthContext, type AuthContextValue, type Permission, type StaffRole } from './auth-context'
import { AuthMessage, friendlyAuthError } from './auth-errors'

function client() {
  if (!supabase) throw new AuthMessage('Sign-in is not available yet.')
  return supabase
}

/** An absolute URL on this site, for Supabase redirects. */
const here = (path: string) => `${window.location.origin}${path}`

interface Access {
  roles: StaffRole[]
  permissions: Permission[]
}
const NO_ACCESS: Access = { roles: [], permissions: [] }

async function fetchAccess(): Promise<Access> {
  const [roles, permissions] = await Promise.all([
    callRpc<unknown[] | null>('my_roles'),
    callRpc<unknown[] | null>('my_permissions'),
  ])
  // PostgREST returns setof-scalar results as plain values; accept row objects too.
  const values = <T,>(rows: unknown[] | null) =>
    (rows ?? []).map((r) => (typeof r === 'object' && r !== null ? Object.values(r)[0] : r) as T)
  return { roles: values<StaffRole>(roles), permissions: values<Permission>(permissions) }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [access, setAccess] = useState(NO_ACCESS)
  const [loading, setLoading] = useState(Boolean(supabase))

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const state = { active: true }
    const isActive = () => state.active

    const loadRoles = async (next: Session | null) => {
      if (!next) {
        setAccess(NO_ACCESS)
        return
      }
      // A staff invitation for this (confirmed) email becomes roles on sign-in. Harmless otherwise.
      await callRpc('accept_staff_invitations').catch(() => null)
      const access = await fetchAccess().catch(() => NO_ACCESS)
      if (isActive()) setAccess(access)
    }

    void client.auth.getSession().then(async ({ data }) => {
      if (!isActive()) return
      setSession(data.session)
      await loadRoles(data.session)
      if (isActive()) setLoading(false)
    })

    const { data: listener } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      void loadRoles(next)
    })
    return () => {
      state.active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const { roles, permissions } = access
  const value = useMemo<AuthContextValue>(
    () => ({
      available: Boolean(supabase),
      loading,
      session,
      roles,
      hasRole: (role) => roles.includes('super_admin') || roles.includes(role),
      hasPermission: (permission) =>
        roles.includes('super_admin') || permissions.includes(permission),
      async refreshAccess() {
        const next = await fetchAccess().catch(() => null)
        if (next) setAccess(next)
      },
      async sendMagicLink(email, redirectPath = '/account', signUpData) {
        const { error } = await client().auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: here(redirectPath),
            ...(signUpData ? { data: signUpData } : {}),
          },
        })
        if (error) throw friendlyAuthError(error)
      },
      async signInWithPassword(email, password) {
        const { error } = await client().auth.signInWithPassword({ email, password })
        if (error) throw friendlyAuthError(error)
      },
      async signUpWithPassword(email, password, redirectPath = '/account', signUpData) {
        const { error } = await client().auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: here(redirectPath),
            ...(signUpData ? { data: signUpData } : {}),
          },
        })
        if (error) throw friendlyAuthError(error)
      },
      async resendVerification(email, redirectPath = '/account') {
        const { error } = await client().auth.resend({
          type: 'signup',
          email,
          options: { emailRedirectTo: here(redirectPath) },
        })
        if (error) throw friendlyAuthError(error)
      },
      async sendPasswordReset(email) {
        const { error } = await client().auth.resetPasswordForEmail(email, {
          redirectTo: here('/account/reset-password'),
        })
        // Rate limits are worth saying; anything else stays silent so the reply
        // never reveals whether this email has an account.
        if (error && friendlyAuthError(error).code?.startsWith('over_')) {
          throw friendlyAuthError(error)
        }
      },
      async updatePassword(password) {
        const { error } = await client().auth.updateUser({ password })
        if (error) throw friendlyAuthError(error)
      },
      async signInWithProvider(provider, redirectPath = '/account') {
        const { error } = await client().auth.signInWithOAuth({
          provider,
          options: { redirectTo: here(redirectPath) },
        })
        if (error) throw friendlyAuthError(error)
      },
      async linkProvider(provider) {
        const c = client()
        const { data } = await c.auth.getUser()
        // A verified email proves who owns this account before another sign-in joins it.
        if (!data.user?.email_confirmed_at) {
          throw new AuthMessage(
            'Please confirm your email address before linking another sign-in method.',
          )
        }
        const { error } = await c.auth.linkIdentity({
          provider,
          options: { redirectTo: here('/account/profile') },
        })
        if (error) throw friendlyAuthError(error)
      },
      async signOut() {
        await supabase?.auth.signOut()
      },
    }),
    [loading, session, roles, permissions],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
