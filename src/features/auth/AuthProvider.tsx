import type { Session } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { callRpc, supabase } from '../../lib/supabase'
import { AuthContext, type AuthContextValue, type StaffRole } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [roles, setRoles] = useState<StaffRole[]>([])
  const [loading, setLoading] = useState(Boolean(supabase))

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const state = { active: true }
    const isActive = () => state.active

    const loadRoles = async (next: Session | null) => {
      if (!next) {
        setRoles([])
        return
      }
      // A staff invitation for this (confirmed) email becomes roles on sign-in. Harmless otherwise.
      await callRpc('accept_staff_invitations').catch(() => null)
      const data = await callRpc<unknown[] | null>('my_roles').catch(() => null)
      // PostgREST returns setof-scalar results as plain values; accept row objects too.
      const roles = (data ?? []).map((r) =>
        typeof r === 'object' && r !== null ? (Object.values(r)[0] as StaffRole) : (r as StaffRole),
      )
      if (isActive()) setRoles(roles)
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

  const value = useMemo<AuthContextValue>(
    () => ({
      available: Boolean(supabase),
      loading,
      session,
      roles,
      hasRole: (role) => roles.includes('super_admin') || roles.includes(role),
      async sendMagicLink(email, redirectPath = '/account', signUpData) {
        if (!supabase) throw new Error('Sign-in is not available yet.')
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: `${window.location.origin}${redirectPath}`,
            ...(signUpData ? { data: signUpData } : {}),
          },
        })
        if (error) throw new Error(error.message)
      },
      async signOut() {
        await supabase?.auth.signOut()
      },
    }),
    [loading, session, roles],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
