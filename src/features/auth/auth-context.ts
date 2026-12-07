import type { Session } from '@supabase/supabase-js'
import { createContext, use } from 'react'

export type StaffRole = 'super_admin' | 'catalogue_manager' | 'order_operator' | 'finance_operator'

export interface AuthContextValue {
  /** false when no Supabase project is configured */
  available: boolean
  loading: boolean
  session: Session | null
  /** Staff roles for UI decisions only; the database re-checks every action. */
  roles: StaffRole[]
  hasRole: (role: StaffRole) => boolean
  /** `signUpData` is stored as user metadata only when this creates a new account. */
  sendMagicLink: (
    email: string,
    redirectPath?: string,
    signUpData?: Record<string, unknown>,
  ) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = use(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
