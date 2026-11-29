// Resend email API client (owner-approved provider). Web-standard fetch only,
// so it runs in Supabase Edge Functions (Deno) and in Vitest (Node).
// The API key is a server-side secret (RESEND_API_KEY); it never reaches the browser.

const RESEND_API = 'https://api.resend.com/emails'

export interface EmailMessage {
  from: string
  to: string
  replyTo?: string | null
  subject: string
  html: string
  text: string
}

export type SendResult =
  { ok: true; id: string | null } | { ok: false; retryable: boolean; error: string }

export type SendEmail = (message: EmailMessage, idempotencyKey: string) => Promise<SendResult>

export function createResendSender(apiKey: string, fetchImpl: typeof fetch = fetch): SendEmail {
  return async (message, idempotencyKey) => {
    let response: Response
    try {
      response = await fetchImpl(RESEND_API, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          // Resend de-duplicates retries carrying the same key.
          'Idempotency-Key': idempotencyKey.slice(0, 256),
        },
        body: JSON.stringify({
          from: message.from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        }),
      })
    } catch (error) {
      return { ok: false, retryable: true, error: `network: ${String(error)}` }
    }
    const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string }
    if (response.ok) return { ok: true, id: body.id ?? null }
    // 409: a request with this idempotency key is in progress; 429/5xx: transient.
    const retryable = response.status === 409 || response.status === 429 || response.status >= 500
    return {
      ok: false,
      retryable,
      error: `resend ${String(response.status)}: ${body.message ?? 'error'}`,
    }
  }
}
