import { useState } from 'react'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { useAuth } from '../features/auth/auth-context'
import {
  REGISTRATION_CONSENT_LABEL,
  REGISTRATION_CONSENT_VERSION,
  REGISTRATION_MARKETING_PRECHECKED,
} from '../features/marketing/consent'

export function SignInForm({
  redirectPath,
  initialEmail = '',
  offerNewsletter = false,
}: {
  redirectPath: string
  initialEmail?: string
  /** Customer sign-up: show the news-and-offers box (applies to new accounts only). */
  offerNewsletter?: boolean
}) {
  const auth = useAuth()
  const [email, setEmail] = useState(initialEmail)
  const [newsletter, setNewsletter] = useState(REGISTRATION_MARKETING_PRECHECKED)
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      className="max-w-md space-y-5 rounded-[2rem] bg-surface p-6 ring-1 ring-ink/10 sm:p-8"
      onSubmit={(e) => {
        e.preventDefault()
        setState('sending')
        auth
          .sendMagicLink(
            email.trim(),
            redirectPath,
            offerNewsletter
              ? {
                  marketing_opt_in: newsletter,
                  marketing_consent_version: REGISTRATION_CONSENT_VERSION,
                  marketing_prechecked: REGISTRATION_MARKETING_PRECHECKED,
                }
              : undefined,
          )
          .then(() => {
            setState('sent')
          })
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : 'Could not send link')
            setState('error')
          })
      }}
    >
      <div>
        <p className="text-title font-bold text-ink">Sign in</p>
        <p className="mt-2 text-ink-muted">We’ll email you a link. No password needed.</p>
      </div>
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">Email</span>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
          }}
          className="w-full rounded-2xl border-2 border-ink/15 bg-cream px-4 py-3.5 text-base text-ink hover:border-ink/35 focus:border-ink focus:ring-4 focus:ring-gold/40 focus:outline-none"
        />
      </label>
      {offerNewsletter && (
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
      <Button type="submit" size="lg" className="w-full" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
      </Button>
      {state === 'sent' && <Notice tone="success">Check your email for a sign-in link.</Notice>}
      {state === 'error' && <Notice tone="error">{error}</Notice>}
    </form>
  )
}
