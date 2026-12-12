// Customer-facing wording for Supabase Auth errors. Technical messages are
// never shown; unknown errors get a general sentence.

/** Thrown by the auth context: `message` is safe to show; `code` drives the UI. */
export class AuthMessage extends Error {
  readonly code: string | null
  constructor(message: string, code: string | null = null) {
    super(message)
    this.code = code
  }
}

const MESSAGES: Record<string, string> = {
  invalid_credentials:
    'That email and password do not match. Check them, or use “Forgot password?” to set a new one.',
  email_not_confirmed:
    'Please confirm your email address first: open the link we emailed you. You can send a new link below.',
  weak_password: 'Choose a longer password: at least 8 characters.',
  same_password: 'Choose a password that is different from your current one.',
  reauthentication_needed:
    'For your security, please sign out, sign in again and then change your password.',
  identity_already_exists:
    'That account is already linked to a different Agoyin Sauce Special account.',
  email_exists: 'That account uses an email address that already belongs to another account.',
  manual_linking_disabled:
    'Linking sign-in methods is not switched on yet. Please try again later.',
  provider_disabled: 'That sign-in option is not available yet. Please continue with email.',
  over_email_send_rate_limit:
    'We have just sent you an email. Please wait a minute before asking again.',
  over_request_rate_limit: 'Too many attempts. Please wait a minute and try again.',
  otp_expired: 'That link has expired or was already used. Please request a new one.',
  access_denied: 'Sign-in was cancelled or did not finish. Please try again.',
  session_not_found: 'Your session has expired. Please sign in again.',
}

const GENERAL = 'Something went wrong. Please try again in a moment.'

/** Turns a Supabase Auth error (or anything thrown) into an AuthMessage. */
export function friendlyAuthError(error: unknown): AuthMessage {
  const e = (error ?? {}) as { code?: unknown; message?: unknown; status?: unknown }
  const message = typeof e.message === 'string' ? e.message : ''
  let code = typeof e.code === 'string' ? e.code : null
  // Older error shapes carry only a message or a status.
  if (!code) {
    if (/invalid login credentials/i.test(message)) code = 'invalid_credentials'
    else if (/email not confirmed/i.test(message)) code = 'email_not_confirmed'
    else if (/provider is not enabled|unsupported provider/i.test(message))
      code = 'provider_disabled'
    else if (e.status === 429) code = 'over_request_rate_limit'
  }
  if (code && code in MESSAGES) return new AuthMessage(MESSAGES[code] ?? GENERAL, code)
  if (/fetch|network/i.test(message)) {
    return new AuthMessage(
      'We could not reach the server. Check your connection and try again.',
      'network',
    )
  }
  return new AuthMessage(GENERAL, code)
}

function urlParams() {
  const { hash, search } = window.location
  return {
    hash: new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash),
    query: new URLSearchParams(search),
  }
}

/**
 * Reads an error Supabase Auth put in the address after a redirect (an
 * expired email link, a cancelled Google sign-in). Pure: use it as
 * initial state, then clearAuthErrorFromUrl() in an effect.
 */
export function readAuthErrorFromUrl(): AuthMessage | null {
  const { hash, query } = urlParams()
  const get = (k: string) => hash.get(k) ?? query.get(k)
  const error = get('error')
  if (!error) return null
  const code = get('error_code') ?? error
  const known = MESSAGES[code] ? code : error === 'access_denied' ? 'access_denied' : null
  return new AuthMessage(known ? (MESSAGES[known] ?? GENERAL) : GENERAL, known ?? code)
}

/** Removes the error from the address bar, keeping other query parameters. */
export function clearAuthErrorFromUrl(): void {
  const { hash, query } = urlParams()
  if (!hash.get('error') && !query.get('error')) return
  for (const k of ['error', 'error_code', 'error_description']) query.delete(k)
  const rest = query.toString()
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${rest ? `?${rest}` : ''}`,
  )
}

/** One simple rule, explained in the form: at least 8 characters. */
export const PASSWORD_MIN_LENGTH = 8

export function passwordProblem(password: string, confirm?: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${String(PASSWORD_MIN_LENGTH)} characters for your password.`
  }
  if (confirm !== undefined && confirm !== password) return 'The two passwords do not match.'
  return null
}
