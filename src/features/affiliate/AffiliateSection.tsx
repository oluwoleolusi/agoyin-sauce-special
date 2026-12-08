import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/Button'
import { Notice } from '../../components/Notice'
import { useAsync } from '../../hooks/useAsync'
import { callRpc, rowsOf, supabase } from '../../lib/supabase'
import { AffiliateDashboard } from './AffiliateDashboard'
import { PLATFORMS, needsUrl } from './affiliate-platforms'

type AffiliateStatus = 'pending' | 'rejected' | 'active' | 'suspended' | 'terminated'

interface MyAffiliate {
  status: AffiliateStatus
  current_level: number
  requested_code: string | null
  review_note: string | null
  codes: string[]
}

const field =
  'w-full rounded-2xl border-2 border-ink/15 bg-surface px-4 py-3 text-base text-ink hover:border-ink/35 focus:border-ink focus:ring-4 focus:ring-gold/40 focus:outline-none'

/**
 * The signed-in customer's affiliate programme status: apply, wait for review,
 * or share their referral link. RLS returns only the caller's own rows; every
 * action is checked again by the database.
 */
export function AffiliateSection({ userId }: { userId: string }) {
  // Filter by owner explicitly: RLS also lets staff read other affiliates.
  const me = useAsync(async (): Promise<MyAffiliate | null> => {
    if (!supabase) return null
    const profiles = await rowsOf<Omit<MyAffiliate, 'codes'> & { id: string }>(
      supabase
        .from('affiliate_profiles')
        .select('id, status, current_level, requested_code, review_note')
        .eq('user_id', userId),
    )
    const profile = profiles[0]
    if (!profile) return null
    const codes = await rowsOf<{ code: string }>(
      supabase
        .from('referral_codes')
        .select('code')
        .eq('affiliate_id', profile.id)
        .eq('is_active', true)
        .order('created_at'),
    )
    return { ...profile, codes: codes.map((c) => c.code) }
  }, [userId])

  if (me.status !== 'ready') return null
  const affiliate = me.data

  return (
    <div className="space-y-6">
      {(!affiliate || affiliate.status === 'rejected') && (
        <>
          {affiliate?.status === 'rejected' && (
            <Notice tone="warning" title="Your last application was not approved">
              {affiliate.review_note}
            </Notice>
          )}
          <ApplyForm onApplied={me.reload} />
        </>
      )}
      {affiliate?.status === 'pending' && (
        <Notice title="Application received">
          We are reviewing your application. Your referral link appears here once it is approved.
        </Notice>
      )}
      {affiliate?.status === 'active' && (
        <>
          <p className="text-sm text-ink-soft">
            You are an approved affiliate (Level {affiliate.current_level}). Share your link: when
            someone orders through it, the order is credited to you.
          </p>
          <AffiliateDashboard active />
        </>
      )}
      {affiliate?.status === 'suspended' && (
        <Notice tone="warning" title="Your affiliate account is suspended">
          Your referral link is paused. Please contact us if you have questions.
        </Notice>
      )}
      {(affiliate?.status === 'suspended' || affiliate?.status === 'terminated') && (
        <AffiliateDashboard active={false} />
      )}
      {affiliate?.status === 'terminated' && (
        <Notice>Your affiliate account has been closed.</Notice>
      )}
    </div>
  )
}

interface Channel {
  platform: string
  url: string
  other: string
}

const emptyChannel = (): Channel => ({ platform: '', url: '', other: '' })

function ChannelFields({
  idPrefix,
  title,
  value,
  onChange,
  required,
}: {
  idPrefix: string
  title: string
  value: Channel
  onChange: (c: Channel) => void
  required: boolean
}) {
  const platform = PLATFORMS.find((p) => p.value === value.platform)
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">{title}</span>
        <select
          id={`${idPrefix}-platform`}
          value={value.platform}
          required={required}
          onChange={(e) => {
            onChange({ ...value, platform: e.target.value })
          }}
          className={field}
        >
          <option value="">Choose a platform</option>
          {PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {value.platform === 'other' && (
        <label className="block">
          <span className="mb-2 block text-sm font-bold text-ink">What is the channel?</span>
          <input
            value={value.other}
            maxLength={80}
            required
            onChange={(e) => {
              onChange({ ...value, other: e.target.value })
            }}
            className={field}
          />
        </label>
      )}
      {value.platform !== '' && (
        <label className="block">
          <span className="mb-2 block text-sm font-bold text-ink">
            {platform?.url ?? 'Link'}
            {needsUrl(value.platform) ? '' : ' (optional)'}
          </span>
          <input
            type="url"
            inputMode="url"
            placeholder="https://"
            value={value.url}
            maxLength={300}
            required={needsUrl(value.platform)}
            onChange={(e) => {
              onChange({ ...value, url: e.target.value })
            }}
            className={field}
          />
        </label>
      )}
    </div>
  )
}

function ApplyForm({ onApplied }: { onApplied: () => void }) {
  const [code, setCode] = useState('')
  const [primary, setPrimary] = useState<Channel>(emptyChannel)
  const [audience, setAudience] = useState('')
  const [plan, setPlan] = useState('')
  const [extra, setExtra] = useState<Channel[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (sending) return
        setSending(true)
        setError(null)
        const channel = (c: Channel) => ({
          platform: c.platform,
          url: c.url.trim() || null,
          other: c.other.trim() || null,
        })
        callRpc<string>('submit_affiliate_application', {
          p: {
            requested_code: code.trim() || null,
            primary_platform: primary.platform || null,
            primary_profile_url: primary.url.trim() || null,
            primary_platform_other: primary.other.trim() || null,
            audience_size: audience.replace(/[,\s]/g, '') || null,
            promotion_plan: plan.trim(),
            additional_channels: extra.filter((c) => c.platform).map(channel),
          },
        })
          .then(onApplied)
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : 'Could not send your application.')
          })
          .finally(() => {
            setSending(false)
          })
      }}
    >
      <p className="text-sm text-ink-soft">
        Recommend Agoyin Sauce Special and earn commission on orders made through your link. We
        review every application. Read the{' '}
        <Link to="/affiliate-terms" className="underline underline-offset-4">
          affiliate programme terms
        </Link>{' '}
        first: they are a draft, and some provisions are still being decided.
      </p>
      <ChannelFields
        idPrefix="aff-main"
        title="Where will you mainly promote us?"
        value={primary}
        onChange={setPrimary}
        required
      />
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">
          Followers, subscribers or contacts (optional)
        </span>
        <input
          inputMode="numeric"
          value={audience}
          maxLength={13}
          onChange={(e) => {
            setAudience(e.target.value)
          }}
          className={field}
          aria-describedby="aff-audience-hint"
        />
        <span id="aff-audience-hint" className="mt-1 block text-xs text-ink-muted">
          Roughly how many people you reach there. Example: 12000
        </span>
      </label>
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">How will you promote us?</span>
        <textarea
          value={plan}
          rows={3}
          minLength={10}
          maxLength={1000}
          required
          onChange={(e) => {
            setPlan(e.target.value)
          }}
          className={field}
          aria-describedby="aff-plan-hint"
        />
        <span id="aff-plan-hint" className="mt-1 block text-xs text-ink-muted">
          A sentence or two, for example: cooking videos with my link in the description.
        </span>
      </label>
      {extra.map((c, i) => (
        <div key={i} className="space-y-2 rounded-2xl border border-ink/10 p-4">
          <ChannelFields
            idPrefix={`aff-extra-${String(i)}`}
            title={`Other platform ${String(i + 1)}`}
            value={c}
            onChange={(next) => {
              setExtra(extra.map((x, j) => (j === i ? next : x)))
            }}
            required
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setExtra(extra.filter((_, j) => j !== i))
            }}
          >
            Remove this platform
          </Button>
        </div>
      ))}
      {extra.length < 5 && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setExtra([...extra, emptyChannel()])
          }}
        >
          Add another platform (optional)
        </Button>
      )}
      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink">
          Preferred referral code (optional)
        </span>
        <input
          value={code}
          maxLength={32}
          autoCapitalize="characters"
          onChange={(e) => {
            setCode(e.target.value)
          }}
          className={field}
          aria-describedby="affiliate-code-hint"
        />
        <span id="affiliate-code-hint" className="mt-1 block text-xs text-ink-muted">
          3 to 32 letters, numbers, hyphens or underscores. Leave blank and we will create one.
        </span>
      </label>
      <Button type="submit" variant="secondary" size="sm" disabled={sending}>
        {sending ? 'Sending…' : 'Apply to become an affiliate'}
      </Button>
      {error && <Notice tone="error">{error}</Notice>}
    </form>
  )
}
