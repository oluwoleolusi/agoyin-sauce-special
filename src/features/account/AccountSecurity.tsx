import { useEffect, useState } from 'react'
import { ButtonLink, Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { env } from '../../config/env'
import { emailVerified, useAuth, type OAuthProvider } from '../auth/auth-context'
import {
  AuthMessage,
  PASSWORD_MIN_LENGTH,
  friendlyAuthError,
  passwordProblem,
  clearAuthErrorFromUrl,
  readAuthErrorFromUrl,
} from '../auth/auth-errors'

const input =
  'w-full rounded-2xl border-2 border-ink/15 bg-cream px-4 py-3.5 text-base text-ink hover:border-ink/35 focus:border-ink focus:ring-4 focus:ring-gold/40 focus:outline-none'

const PROVIDER_NAMES: Record<OAuthProvider, string> = { google: 'Google' }

type Message = { ok: boolean; text: string } | null

function asMessage(caught: unknown): Message {
  return {
    ok: false,
    text: (caught instanceof AuthMessage ? caught : friendlyAuthError(caught)).message,
  }
}

/** New password + confirmation; used by the reset page and Sign-in methods. */
function PasswordForm({ submitLabel, onDone }: { submitLabel: string; onDone: () => void }) {
  const auth = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>(null)

  function submit(e: { preventDefault: () => void }) {
    e.preventDefault()
    if (busy) return
    const problem = passwordProblem(password, confirm)
    if (problem) {
      setMessage({ ok: false, text: problem })
      return
    }
    setBusy(true)
    setMessage(null)
    auth
      .updatePassword(password)
      .then(() => {
        setPassword('')
        setConfirm('')
        onDone()
      })
      .catch((caught: unknown) => {
        setMessage(asMessage(caught))
      })
      .finally(() => {
        setBusy(false)
      })
  }

  return (
    <form className="max-w-lg space-y-4" onSubmit={submit}>
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">New password</span>
        <input
          type="password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          autoComplete="new-password"
          value={password}
          disabled={busy}
          onChange={(e) => {
            setPassword(e.target.value)
          }}
          className={input}
        />
        <span className="mt-2 block text-sm text-ink-muted">
          At least {PASSWORD_MIN_LENGTH} characters.
        </span>
      </label>
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">Confirm new password</span>
        <input
          type="password"
          required
          autoComplete="new-password"
          value={confirm}
          disabled={busy}
          onChange={(e) => {
            setConfirm(e.target.value)
          }}
          className={input}
        />
      </label>
      <Button type="submit" disabled={busy} aria-busy={busy}>
        {busy ? 'Saving…' : submitLabel}
      </Button>
      {message && <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>}
    </form>
  )
}

/** /account/reset-password: the password-reset email signs the customer in here. */
export function AccountResetPassword() {
  const [saved, setSaved] = useState(false)
  return (
    <div className="max-w-lg">
      <h2 className="text-title font-bold text-ink">Choose a new password</h2>
      {saved ? (
        <div className="mt-5 space-y-4">
          <Notice tone="success">
            Your password has been changed. Next time, sign in with your email and this password.
          </Notice>
          <ButtonLink to="/account" variant="secondary">
            Go to your account
          </ButtonLink>
        </div>
      ) : (
        <>
          <p className="mt-2 mb-5 text-ink-muted">
            You opened the reset link, so you are signed in. Set the password you will use from now
            on.
          </p>
          <PasswordForm
            submitLabel="Save new password"
            onDone={() => {
              setSaved(true)
            }}
          />
        </>
      )}
    </div>
  )
}

/**
 * Account → Profile: verified-email status, password, and a linked Google
 * sign-in. Password changes and linking need a verified email, the proof that
 * this customer owns the account's address. Linking also needs Supabase's
 * "Allow manual linking"; while it is off, the button explains that politely.
 */
export function SignInMethods() {
  const auth = useAuth()
  const user = auth.session?.user
  const verified = emailVerified(auth.session)
  // Linking comes back here; a refused link (already used elsewhere) arrives in the address.
  const [message, setMessage] = useState<Message>(() => {
    const fromUrl = readAuthErrorFromUrl()
    return fromUrl ? { ok: false, text: fromUrl.message } : null
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  useEffect(clearAuthErrorFromUrl, [])
  if (!user) return null

  const linked = new Set((user.identities ?? []).map((i) => i.provider))
  const run = (label: string, action: () => Promise<void>, success?: string) => {
    if (busy) return
    setBusy(label)
    setMessage(null)
    action()
      .then(() => {
        if (success) setMessage({ ok: true, text: success })
      })
      .catch((caught: unknown) => {
        setMessage(asMessage(caught))
      })
      .finally(() => {
        setBusy(null)
      })
  }

  return (
    <section
      className="mt-12 max-w-lg border-t border-ink/10 pt-8"
      aria-labelledby="sign-in-methods"
    >
      <h2 id="sign-in-methods" className="text-xl font-bold text-ink">
        Sign-in methods
      </h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold text-ink">
            Email <span className="font-normal break-all text-ink-muted">{user.email}</span>
          </dt>
          <dd>
            {verified ? (
              <span className="rounded-full bg-success/10 px-2.5 py-1 font-semibold text-success">
                Verified
              </span>
            ) : (
              <span className="rounded-full bg-gold/20 px-2.5 py-1 font-semibold text-ink">
                Not verified yet
              </span>
            )}
          </dd>
        </div>
        {(['google'] as const)
          .filter((p) => linked.has(p) || env.authProviders.includes(p))
          .map((p) => (
            <div key={p} className="flex flex-wrap items-center justify-between gap-2">
              <dt className="font-semibold text-ink">{PROVIDER_NAMES[p]}</dt>
              <dd>
                {linked.has(p) ? (
                  <span className="rounded-full bg-success/10 px-2.5 py-1 font-semibold text-success">
                    Linked
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!verified || busy !== null}
                    onClick={() => {
                      run(p, () => auth.linkProvider(p))
                    }}
                  >
                    {busy === p ? 'Opening…' : `Link ${PROVIDER_NAMES[p]}`}
                  </Button>
                )}
              </dd>
            </div>
          ))}
      </dl>
      {!verified && user.email && (
        <Notice tone="warning">
          Please confirm your email address to change your password or link Google.{' '}
          <button
            type="button"
            className="font-semibold underline"
            disabled={busy !== null}
            onClick={() => {
              run(
                'resend',
                () => auth.resendVerification(user.email ?? '', '/account/profile'),
                'We have sent you a new confirmation link.',
              )
            }}
          >
            Send a new confirmation link
          </button>
        </Notice>
      )}
      {verified && (
        <div className="mt-6">
          {showPassword ? (
            <PasswordForm
              submitLabel="Save password"
              onDone={() => {
                setShowPassword(false)
                setMessage({ ok: true, text: 'Your password has been saved.' })
              }}
            />
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setShowPassword(true)
                setMessage(null)
              }}
            >
              Set or change password
            </Button>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            Signed in with an email link before? Set a password here to sign in with it next time.
          </p>
        </div>
      )}
      {message && (
        <div className="mt-4">
          <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>
        </div>
      )}
    </section>
  )
}
