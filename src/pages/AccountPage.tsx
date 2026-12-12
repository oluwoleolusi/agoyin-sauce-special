import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { env } from '../config/env'
import { useAuth, type OAuthProvider } from '../features/auth/auth-context'
import {
  AuthMessage,
  PASSWORD_MIN_LENGTH,
  friendlyAuthError,
  passwordProblem,
  clearAuthErrorFromUrl,
  readAuthErrorFromUrl,
} from '../features/auth/auth-errors'
import {
  REGISTRATION_CONSENT_LABEL,
  REGISTRATION_CONSENT_VERSION,
  REGISTRATION_MARKETING_PRECHECKED,
} from '../features/marketing/consent'

type Mode = 'signin' | 'register' | 'forgot' | 'link'

const TITLES: Record<Mode, string> = {
  signin: 'Sign in',
  register: 'Create your account',
  forgot: 'Reset your password',
  link: 'Get a sign-in link',
}

const input =
  'w-full rounded-2xl border-2 border-ink/15 bg-cream px-4 py-3.5 text-base text-ink hover:border-ink/35 focus:border-ink focus:ring-4 focus:ring-gold/40 focus:outline-none disabled:opacity-60'

/**
 * Customer and staff sign-in: Google, or email with a password (plus a
 * sign-in link for anyone who prefers it, as before). Email accounts confirm
 * their address before their first sign-in (owner decision 2026-12-11).
 */
export function SignInForm({
  redirectPath,
  initialEmail = '',
  offerNewsletter = false,
  initialMode = 'signin',
}: {
  redirectPath: string
  initialEmail?: string
  /** Customer sign-up: show the news-and-offers box (applies to new accounts only). */
  offerNewsletter?: boolean
  initialMode?: Mode
}) {
  const auth = useAuth()
  const [mode, setMode] = useState<Mode>(initialMode)
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [newsletter, setNewsletter] = useState(REGISTRATION_MARKETING_PRECHECKED)
  const [busy, setBusy] = useState<string | null>(null)
  // An expired email link or a cancelled Google sign-in comes back in the address.
  const [error, setError] = useState<AuthMessage | null>(readAuthErrorFromUrl)
  const [done, setDone] = useState<ReactNode>(null)
  useEffect(clearAuthErrorFromUrl, [])

  // Without a backend (preview) the button shows so the design can be reviewed.
  const providers: OAuthProvider[] = auth.available ? env.authProviders : ['google']
  const trimmed = email.trim()
  const signUpData = offerNewsletter
    ? {
        marketing_opt_in: newsletter,
        marketing_consent_version: REGISTRATION_CONSENT_VERSION,
        marketing_prechecked: REGISTRATION_MARKETING_PRECHECKED,
      }
    : undefined

  const switchTo = (next: Mode) => {
    setMode(next)
    setError(null)
    setDone(null)
    setPassword('')
    setConfirm('')
  }

  async function run(label: string, action: () => Promise<void>) {
    if (busy) return
    setBusy(label)
    setError(null)
    setDone(null)
    try {
      await action()
    } catch (caught) {
      setError(caught instanceof AuthMessage ? caught : friendlyAuthError(caught))
    } finally {
      setBusy(null)
    }
  }

  const resend = () =>
    void run('resend', async () => {
      await auth.resendVerification(trimmed, redirectPath)
      setDone(`We have sent a new activation link to ${trimmed}.`)
    })

  function submit(e: { preventDefault: () => void }) {
    e.preventDefault()
    if (mode === 'register') {
      const problem = passwordProblem(password, confirm)
      if (problem) {
        setError(new AuthMessage(problem))
        return
      }
    }
    void run('submit', async () => {
      if (mode === 'signin') {
        await auth.signInWithPassword(trimmed, password)
      } else if (mode === 'register') {
        await auth.signUpWithPassword(trimmed, password, redirectPath, signUpData)
        setPassword('')
        setConfirm('')
        setDone(
          <>
            <strong>Check your inbox.</strong> We have emailed {trimmed} a link to activate your
            account; open it to finish. You can keep shopping meanwhile.
            <span className="mt-2 block">
              Already have an account with this email, for example from a sign-in link? Use{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  switchTo('forgot')
                }}
              >
                Forgot password?
              </button>{' '}
              to set a password.
            </span>
          </>,
        )
      } else if (mode === 'forgot') {
        await auth.sendPasswordReset(trimmed)
        setDone(
          `If ${trimmed} has an account, we have emailed it a link to choose a new password. The link expires in an hour.`,
        )
      } else {
        await auth.sendMagicLink(trimmed, redirectPath, signUpData)
        setDone('Check your email for a sign-in link.')
      }
    })
  }

  const passwordMode = mode === 'signin' || mode === 'register'
  const submitLabel = {
    signin: busy === 'submit' ? 'Signing in…' : 'Sign in',
    register: busy === 'submit' ? 'Creating your account…' : 'Create account',
    forgot: busy === 'submit' ? 'Sending…' : 'Email me a reset link',
    link: busy === 'submit' ? 'Sending…' : 'Email me a sign-in link',
  }[mode]

  return (
    <div className="w-full max-w-md rounded-[2rem] bg-surface p-6 ring-1 ring-ink/10 sm:p-8">
      {passwordMode && (
        <div
          className="mb-6 grid grid-cols-2 rounded-full bg-stone p-1"
          role="group"
          aria-label="Sign in or create an account"
        >
          {(['signin', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                switchTo(m)
              }}
              className={`min-h-11 rounded-full text-[0.95rem] font-bold transition-colors ${mode === m ? 'bg-ink text-cream' : 'text-ink-soft hover:text-ink'}`}
            >
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
      )}
      <h2 className="text-title font-bold text-ink">{TITLES[mode]}</h2>
      {mode === 'forgot' && (
        <p className="mt-2 text-ink-muted">
          Enter your email and we will send you a link to choose a new password. This also works if
          you have only ever signed in with an email link.
        </p>
      )}
      {mode === 'link' && (
        <p className="mt-2 text-ink-muted">We will email you a link that signs you in.</p>
      )}

      {passwordMode && providers.length > 0 && (
        <div className="mt-5 space-y-3">
          {providers.map((p) => (
            <ProviderButton
              key={p}
              provider={p}
              busy={busy === p}
              disabled={busy !== null}
              onClick={() => void run(p, () => auth.signInWithProvider(p, redirectPath))}
            />
          ))}
          <div className="flex items-center gap-3 pt-2 text-sm text-ink-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-ink/15" />
            Or continue with email
            <span className="h-px flex-1 bg-ink/15" />
          </div>
        </div>
      )}

      <form className="mt-5 space-y-5" onSubmit={submit} noValidate={false}>
        <label className="block">
          <span className="mb-2 block text-sm font-bold text-ink">Email</span>
          <input
            type="email"
            required
            autoComplete={mode === 'register' ? 'email' : 'username'}
            value={email}
            disabled={busy !== null}
            onChange={(e) => {
              setEmail(e.target.value)
            }}
            className={input}
          />
        </label>
        {passwordMode && (
          <div>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <label htmlFor="auth-password" className="text-sm font-bold text-ink">
                Password
              </label>
              {mode === 'signin' && (
                <button
                  type="button"
                  className="text-sm font-semibold text-brand-deep underline"
                  onClick={() => {
                    switchTo('forgot')
                  }}
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={mode === 'register' ? PASSWORD_MIN_LENGTH : undefined}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                aria-describedby={mode === 'register' ? 'auth-password-rule' : undefined}
                value={password}
                disabled={busy !== null}
                onChange={(e) => {
                  setPassword(e.target.value)
                }}
                className={`${input} pr-20`}
              />
              <button
                type="button"
                className="absolute inset-y-0 right-2 my-auto h-9 rounded-full px-3 text-sm font-semibold text-ink-soft hover:text-ink"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => {
                  setShowPassword((v) => !v)
                }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {mode === 'register' && (
              <p id="auth-password-rule" className="mt-2 text-sm text-ink-muted">
                At least {PASSWORD_MIN_LENGTH} characters. A short phrase is easy to remember.
              </p>
            )}
          </div>
        )}
        {mode === 'register' && (
          <label className="block">
            <span className="mb-2 block text-sm font-bold text-ink">Confirm password</span>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={confirm}
              disabled={busy !== null}
              onChange={(e) => {
                setConfirm(e.target.value)
              }}
              className={input}
            />
          </label>
        )}
        {offerNewsletter && (mode === 'register' || mode === 'link') && (
          <label className="flex items-start gap-3 text-sm text-ink-soft">
            <input
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-brand"
              checked={newsletter}
              onChange={(e) => {
                setNewsletter(e.target.checked)
              }}
            />
            <span>
              {REGISTRATION_CONSENT_LABEL}{' '}
              <span className="text-ink-muted">
                New accounts only; existing preferences are not changed.
              </span>
            </span>
          </label>
        )}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={busy !== null}
          aria-busy={busy === 'submit'}
        >
          {submitLabel}
        </Button>
        {error && (
          <Notice tone="error">
            {error.message}
            {error.code === 'email_not_confirmed' && trimmed && (
              <button
                type="button"
                className="mt-2 block font-semibold underline"
                onClick={resend}
                disabled={busy !== null}
              >
                Send a new activation link
              </button>
            )}
          </Notice>
        )}
        {done && (
          <Notice tone="success">
            {done}
            {mode === 'register' && (
              <button
                type="button"
                className="mt-2 block font-semibold underline"
                onClick={resend}
                disabled={busy !== null}
              >
                Did not arrive? Send it again
              </button>
            )}
          </Notice>
        )}
      </form>

      <p className="mt-6 border-t border-ink/10 pt-5 text-sm text-ink-muted">
        {passwordMode ? (
          <>
            Prefer not to use a password?{' '}
            <button
              type="button"
              className="font-semibold text-ink underline"
              onClick={() => {
                switchTo('link')
              }}
            >
              Email me a sign-in link
            </button>
          </>
        ) : (
          <button
            type="button"
            className="font-semibold text-ink underline"
            onClick={() => {
              switchTo('signin')
            }}
          >
            Back to sign in
          </button>
        )}
      </p>
    </div>
  )
}

function ProviderButton({
  provider,
  busy,
  disabled,
  onClick,
}: {
  provider: OAuthProvider
  busy: boolean
  disabled: boolean
  onClick: () => void
}) {
  const name = { google: 'Google' }[provider]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy}
      className={`flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-white px-5 text-[0.95rem] font-bold text-ink ring-2 ring-ink/15 transition-colors hover:ring-ink/40 disabled:opacity-60`}
    >
      <GoogleMark />
      {busy ? `Opening ${name}…` : `Continue with ${name}`}
    </button>
  )
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  )
}
