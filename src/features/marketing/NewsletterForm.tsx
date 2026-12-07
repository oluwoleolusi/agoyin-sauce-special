import { useState } from 'react'
import { Link } from 'react-router'
import { useAsync } from '../../hooks/useAsync'
import { readJson, removeKey, writeJson } from '../../lib/storage'
import { callRpc, rowsOf, supabase } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import {
  NEWSLETTER_CONSENT_TEXT,
  NEWSLETTER_CONSENT_VERSION,
  NEWSLETTER_STORAGE_KEY,
} from './consent'

type Source = 'homepage' | 'footer'

/**
 * Email newsletter sign-up for visitors and signed-in customers, on dark or
 * red backgrounds. Signed-in customers see their real status; visitors see
 * "subscribed" once they have signed up in this browser (the server answers
 * the same for any address, so it never reveals who else is subscribed).
 */
export function NewsletterForm({ source, compact = false }: { source: Source; compact?: boolean }) {
  const auth = useAuth()
  const userId = auth.session?.user.id
  const accountEmail = auth.session?.user.email ?? null

  const accountStatus = useAsync(async () => {
    if (!supabase || !userId) return null
    const rows = await rowsOf<{ status: string }>(
      supabase
        .from('marketing_subscriptions')
        .select('status')
        .eq('customer_id', userId)
        .eq('channel', 'email'),
    )
    return rows[0]?.status ?? null
  }, [userId])

  const [guestEmail, setGuestEmail] = useState(
    () => readJson<{ email: string }>(NEWSLETTER_STORAGE_KEY)?.email ?? null,
  )
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const subscribedAs = accountEmail
    ? accountStatus.data === 'subscribed'
      ? accountEmail
      : null
    : guestEmail

  function submit(address: string) {
    setSending(true)
    setError(null)
    callRpc<string>('subscribe_marketing_email', {
      p_email: address,
      p_source: source,
      p_consent_version: NEWSLETTER_CONSENT_VERSION,
    })
      .then(() => {
        if (accountEmail) {
          accountStatus.reload()
        } else {
          writeJson(NEWSLETTER_STORAGE_KEY, { email: address.trim().toLowerCase() })
          setGuestEmail(address.trim().toLowerCase())
        }
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Could not subscribe. Please try again.')
      })
      .finally(() => {
        setSending(false)
      })
  }

  if (accountEmail && accountStatus.status === 'loading') return null

  if (subscribedAs) {
    return (
      <div role="status" className={compact ? 'text-sm text-cream/80' : 'text-cream'}>
        <p className={compact ? '' : 'text-lg font-semibold'}>
          You’re subscribed{compact ? '' : ' to news and offers'} as{' '}
          <strong className="break-all text-cream">{subscribedAs}</strong>.
        </p>
        <p className={compact ? 'mt-1' : 'mt-2 text-sm text-cream'}>
          {accountEmail ? (
            <Link to="/account" className="underline underline-offset-4">
              Manage your preference
            </Link>
          ) : (
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => {
                removeKey(NEWSLETTER_STORAGE_KEY)
                setGuestEmail(null)
              }}
            >
              Use a different email
            </button>
          )}
        </p>
      </div>
    )
  }

  const button =
    'shrink-0 rounded-full bg-cream px-5 font-bold text-ink transition-colors hover:bg-gold disabled:opacity-60'

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        submit(accountEmail ?? email)
      }}
    >
      {accountEmail ? (
        <button type="submit" disabled={sending} className={`${button} py-3`}>
          {sending ? 'Subscribing…' : `Subscribe as ${accountEmail}`}
        </button>
      ) : (
        <div className="flex flex-col gap-2 min-[420px]:flex-row">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Email address</span>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="Your email address"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
              }}
              className={`w-full rounded-full border-2 border-cream/30 bg-transparent px-5 text-cream placeholder:text-cream/60 focus:border-cream focus:ring-4 focus:ring-gold/40 focus:outline-none ${compact ? 'py-2.5 text-sm' : 'py-3.5'}`}
            />
          </label>
          <button
            type="submit"
            disabled={sending}
            className={`${button} ${compact ? 'py-2.5 text-sm' : 'py-3.5'}`}
          >
            {sending ? 'Subscribing…' : 'Subscribe'}
          </button>
        </div>
      )}
      <p className={compact ? 'text-xs text-cream/75' : 'text-sm text-cream'}>
        {NEWSLETTER_CONSENT_TEXT}{' '}
        <Link to="/privacy" className="underline underline-offset-4">
          Privacy Policy
        </Link>
      </p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-cream">
          {error}
        </p>
      )}
    </form>
  )
}
