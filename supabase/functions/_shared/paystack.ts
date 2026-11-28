// Paystack helpers. Web-standard APIs only (fetch, crypto.subtle), so this
// module runs unchanged in Supabase Edge Functions (Deno) and in Vitest (Node).

const PAYSTACK_API = 'https://api.paystack.co'

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Constant-time comparison of two hex strings. */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Paystack signs webhook bodies with HMAC-SHA512 using the secret key and
 * sends the hex digest in the `x-paystack-signature` header.
 * The raw, unparsed request body must be used.
 */
export async function verifyPaystackSignature(
  rawBody: string,
  signature: string | null,
  secretKey: string,
): Promise<boolean> {
  if (!signature || !secretKey) return false
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretKey),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody))
  return timingSafeEqualHex(toHex(digest), signature.trim().toLowerCase())
}

export interface PaystackTransaction {
  id: number | string
  status: string // success | failed | abandoned | ongoing | pending | reversed ...
  reference: string
  amount: number // kobo
  currency: string
  paid_at?: string | null
  channel?: string | null
  gateway_response?: string | null
}

export interface InitializeParams {
  email: string
  amountKobo: number
  reference: string
  callbackUrl: string
  metadata?: Record<string, unknown>
}

export interface PaystackClient {
  initialize(params: InitializeParams): Promise<{ authorizationUrl: string; accessCode: string }>
  verify(reference: string): Promise<PaystackTransaction>
}

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'PaystackError'
  }
}

interface PaystackEnvelope<T> {
  status: boolean
  message: string
  data: T
}

export function createPaystackClient(
  secretKey: string,
  fetchImpl: typeof fetch = fetch,
): PaystackClient {
  async function call<T>(path: string, init: RequestInit): Promise<T> {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${secretKey}`)
    headers.set('Content-Type', 'application/json')
    const response = await fetchImpl(`${PAYSTACK_API}${path}`, { ...init, headers })
    const body = (await response.json().catch(() => null)) as PaystackEnvelope<T> | null
    if (!response.ok || !body?.status) {
      throw new PaystackError(body?.message ?? `Paystack request failed`, response.status)
    }
    return body.data
  }

  return {
    async initialize(params) {
      const data = await call<{ authorization_url: string; access_code: string }>(
        '/transaction/initialize',
        {
          method: 'POST',
          body: JSON.stringify({
            email: params.email,
            amount: params.amountKobo,
            currency: 'NGN',
            reference: params.reference,
            callback_url: params.callbackUrl,
            metadata: params.metadata,
          }),
        },
      )
      return { authorizationUrl: data.authorization_url, accessCode: data.access_code }
    },
    async verify(reference) {
      return call<PaystackTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`, {
        method: 'GET',
      })
    },
  }
}
