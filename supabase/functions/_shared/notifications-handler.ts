// Sends queued transactional emails (notification_events) through Resend.
// Invoked on a schedule (see docs/OPERATIONS.md); protected by a shared
// secret header because it is deployed without Supabase JWT verification.
import { json, type Rpc } from './http.ts'
import {
  renderApplicationEmail,
  renderEmail,
  type EmailContext,
  type OrderDetails,
} from './email-templates.ts'
import type { SendEmail } from './resend.ts'

export interface NotificationEvent {
  id: number
  event_type: string
  category: 'transactional' | 'marketing'
  order_id: string | null
  recipient: string
  idempotency_key: string
  attempts: number
  /** What the email may show (application emails have no order). */
  payload?: Record<string, unknown> | null
}

export interface NotificationDeps {
  rpc: Rpc
  /** null when RESEND_API_KEY is not configured: nothing is claimed or sent. */
  sendEmail: SendEmail | null
  /** Sender identity, e.g. "Agoyin Sauce Special <orders@verified-domain>". Owner to supply. */
  from: string
  replyTo: string | null
  context: EmailContext
  cronSecret: string
  batchSize?: number
  log: (message: string, detail?: Record<string, unknown>) => void
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Strips email addresses and phone numbers from provider errors before they are logged or stored. */
export function redactError(message: string): string {
  return message
    .replace(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+/g, '[email]')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '[number]')
    .slice(0, 500)
}

export async function handleSendNotifications(
  request: Request,
  deps: NotificationDeps,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const provided = request.headers.get('x-cron-secret') ?? ''
  if (!deps.cronSecret || !timingSafeEqual(provided, deps.cronSecret)) {
    return json({ error: 'unauthorised' }, 401)
  }
  if (!deps.sendEmail || !deps.from) {
    // Events stay queued until the provider is configured.
    return json({ error: 'email_not_configured' }, 503)
  }

  const events = await deps.rpc<NotificationEvent[] | null>('claim_notification_batch', {
    p_limit: deps.batchSize ?? 20,
  })
  const counts = { claimed: events?.length ?? 0, sent: 0, skipped: 0, retry: 0, failed: 0 }

  for (const event of events ?? []) {
    const complete = (
      outcome: 'sent' | 'skipped' | 'retry' | 'failed',
      error?: string,
      id?: string | null,
    ) =>
      deps.rpc('complete_notification_event', {
        p_id: event.id,
        p_outcome: outcome,
        p_error: error ?? null,
        p_provider_message_id: id ?? null,
      })
    try {
      // Marketing email is not enabled: it needs separate approval and an
      // unsubscribe link in every message.
      if (event.category !== 'transactional') {
        await complete('skipped', 'marketing_email_not_enabled')
        counts.skipped += 1
        continue
      }
      const order = event.order_id
        ? await deps.rpc<OrderDetails | null>('order_details_for_notification', {
            p_order_id: event.order_id,
          })
        : null
      const email = event.order_id
        ? renderEmail(event.event_type, order, deps.context)
        : renderApplicationEmail(event.event_type, event.payload ?? null, deps.context)
      if (!email) {
        await complete('skipped', 'no_template')
        counts.skipped += 1
        continue
      }
      const result = await deps.sendEmail(
        { from: deps.from, to: event.recipient, replyTo: deps.replyTo, ...email },
        event.idempotency_key,
      )
      if (result.ok) {
        await complete('sent', undefined, result.id)
        counts.sent += 1
      } else {
        const error = redactError(result.error)
        await complete(result.retryable ? 'retry' : 'failed', error)
        counts[result.retryable ? 'retry' : 'failed'] += 1
        deps.log('email_send_failed', { event_id: event.id, event_type: event.event_type, error })
      }
    } catch (caught) {
      const error = redactError(String(caught))
      await complete('retry', error).catch(() => undefined)
      counts.retry += 1
      deps.log('email_event_error', { event_id: event.id, event_type: event.event_type, error })
    }
  }
  return json(counts)
}
