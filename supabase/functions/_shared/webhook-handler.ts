import { json, type Rpc } from './http.ts'
import { verifyPaystackSignature, type PaystackClient } from './paystack.ts'

export interface WebhookDeps {
  rpc: Rpc
  paystack: PaystackClient
  secretKey: string
  log?: (message: string, detail?: Record<string, unknown>) => void
}

interface PaystackEvent {
  event?: unknown
  data?: { id?: unknown; reference?: unknown }
}

/**
 * Paystack webhook. Order of operations:
 * 1. Verify the HMAC signature on the raw body; reject anything unsigned.
 * 2. Record the event once (idempotency key = event + transaction id).
 * 3. For charge events, re-verify the transaction with the Paystack API and
 *    apply the verified result (never the webhook payload amounts).
 * 4. Mark processed. Failures return 500 so Paystack retries; an unprocessed
 *    event is reprocessed on retry, a processed one is acknowledged only.
 */
export async function handlePaystackWebhook(
  request: Request,
  deps: WebhookDeps,
): Promise<Response> {
  const log = deps.log ?? (() => undefined)
  if (request.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405)
  }
  if (!deps.secretKey) {
    log('webhook_misconfigured')
    return json({ error: 'not_configured' }, 500)
  }

  const rawBody = await request.text()
  const signatureOk = await verifyPaystackSignature(
    rawBody,
    request.headers.get('x-paystack-signature'),
    deps.secretKey,
  )
  if (!signatureOk) {
    log('webhook_invalid_signature')
    return json({ error: 'invalid_signature' }, 401)
  }

  let event: PaystackEvent
  try {
    event = JSON.parse(rawBody) as PaystackEvent
  } catch {
    return json({ error: 'invalid_json' }, 400)
  }
  const eventType = typeof event.event === 'string' ? event.event : ''
  const reference = typeof event.data?.reference === 'string' ? event.data.reference : null
  const eventId =
    typeof event.data?.id === 'string' || typeof event.data?.id === 'number'
      ? String(event.data.id)
      : reference
  if (!eventType || !eventId) {
    return json({ error: 'unrecognised_event' }, 400)
  }

  const key = `paystack:${eventType}:${eventId}`
  try {
    const status = await deps.rpc<string>('record_payment_event', {
      p_idempotency_key: key,
      p_event_type: eventType,
      p_reference: reference,
      p_signature_valid: true,
      p_payload: event,
    })
    if (status === 'duplicate') {
      return json({ received: true, duplicate: true })
    }

    let outcome = 'ignored_event'
    if (eventType.startsWith('charge.') && reference) {
      const tx = await deps.paystack.verify(reference)
      outcome = await deps.rpc<string>('apply_paystack_verification', {
        p_reference: tx.reference,
        p_status: tx.status,
        p_amount_kobo: tx.amount,
        p_currency: tx.currency,
        p_paid_at: tx.paid_at ?? null,
        p_channel: tx.channel ?? null,
        p_gateway_response: tx.gateway_response ?? null,
        p_transaction_id: String(tx.id),
      })
    }

    await deps.rpc('mark_payment_event_processed', { p_idempotency_key: key, p_outcome: outcome })
    log('webhook_processed', { key, outcome })
    return json({ received: true, outcome })
  } catch (error) {
    log('webhook_processing_failed', { key, error: String(error) })
    return json({ error: 'processing_failed' }, 500)
  }
}
