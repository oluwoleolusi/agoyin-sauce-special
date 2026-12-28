import type { Session } from '@supabase/supabase-js'
import { createContext, use } from 'react'

export type StaffRole = 'super_admin' | 'catalogue_manager' | 'order_operator' | 'finance_operator'
/** Actions checked by has_permission() in the database (role_permissions table). */
export type Permission =
  | 'finance_reports.view'
  | 'product_costs.view'
  | 'product_costs.create'
  | 'product_costs.edit'
  | 'product_costs.backfill'
  | 'expenses.view'
  | 'expenses.view_receipts'
  | 'expenses.create'
  | 'expenses.edit'
  | 'expenses.archive'
  | 'team.view'
export type OAuthProvider = 'google'

/**
 * Customer and staff sign-in. Every method throws an AuthMessage (auth-errors.ts)
 * whose message is safe to show. Paths are within this site (e.g. '/account').
 */
export interface AuthContextValue {
  /** false when no Supabase project is configured */
  available: boolean
  loading: boolean
  session: Session | null
  /** Staff roles for UI decisions only; the database re-checks every action. */
  roles: StaffRole[]
  hasRole: (role: StaffRole) => boolean
  hasPermission: (permission: Permission) => boolean
  /** Picks up role changes made while signed in; keeps the current access if the check fails. */
  refreshAccess: () => Promise<void>
  /** `signUpData` is stored as user metadata only when this creates a new account. */
  sendMagicLink: (
    email: string,
    redirectPath?: string,
    signUpData?: Record<string, unknown>,
  ) => Promise<void>
  signInWithPassword: (email: string, password: string) => Promise<void>
  /**
   * Creates an email/password account and Supabase emails the verification
   * link; the account can sign in once it is confirmed. For an address that
   * already has an account Supabase sends nothing and reports no difference,
   * so this never reveals whether an email is registered.
   */
  signUpWithPassword: (
    email: string,
    password: string,
    redirectPath?: string,
    signUpData?: Record<string, unknown>,
  ) => Promise<void>
  resendVerification: (email: string, redirectPath?: string) => Promise<void>
  /** Emails a reset link to /account/reset-password (also lets magic-link customers set a first password). */
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  /** Leaves the site for Google, then returns to `redirectPath`. */
  signInWithProvider: (provider: OAuthProvider, redirectPath?: string) => Promise<void>
  /** Signed in and verified only: adds Google to this same account (needs Supabase manual linking on). */
  linkProvider: (provider: OAuthProvider) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = use(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

/** Supabase's own verified-email state (never a separate flag). */
export function emailVerified(session: Session | null): boolean {
  return Boolean(session?.user.email_confirmed_at)
}
