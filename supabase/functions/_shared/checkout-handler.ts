import { corsHeaders, json, type Rpc } from './http.ts'
import { PaystackError, type PaystackClient } from './paystack.ts'

export interface CheckoutDeps {
  rpc: Rpc
  paystack: PaystackClient | null // null when PAYSTACK_SECRET_KEY is not configured
  /** Resolves the signed-in user from the request JWT; null for guests. */
  getUserId: (request: Request) => Promise<string | null>
  appBaseUrl: string
  allowedOrigins: string[]
  randomId?: () => string
  log?: (message: string, detail?: Record<string, unknown>) => void
}

interface CreateOrderResult {
  ok: boolean
  duplicate?: boolean
  order_id?: string
  order_number?: string
  total_kobo?: number
  payment_method?: 'paystack' | 'pay_on_delivery'
  status?: string
  errors?: { code: string; message: string; field?: string; product_id?: string }[]
}

interface PaymentAttempt {
  ok: boolean
  code?: string
  amount_kobo?: number
  email?: string
  order_number?: string
  reference?: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY_BYTES = 32_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Checkout endpoint. Prices, totals, POD eligibility and attribution are all
 * decided by the database (create_order); this function only orchestrates
 * order creation and Paystack initialisation using server-side credentials.
 *
 * POST { action: "create", ...checkout payload }
 * POST { action: "retry_payment", order_number, token }
 */
export async function handleCheckout(request: Request, deps: CheckoutDeps): Promise<Response> {
  const cors = corsHeaders(request, deps.allowedOrigins)
  const log = deps.log ?? (() => undefined)
  const reply = (body: unknown, status = 200) => json(body, status, cors)

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors })
  }
  if (request.method !== 'POST') {
    return reply({ error: 'method_not_allowed' }, 405)
  }

  const raw = await request.text()
  if (raw.length > MAX_BODY_BYTES) {
    return reply({ error: 'payload_too_large' }, 413)
  }
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return reply({ error: 'invalid_json' }, 400)
  }
  if (!isRecord(body)) {
    return reply({ error: 'invalid_request' }, 400)
  }

  try {
    if (body.action === 'retry_payment') {
      return await retryPayment(body, deps, reply)
    }
    if (body.action !== 'create') {
      return reply({ error: 'unknown_action' }, 400)
    }

    const key = typeof body.idempotency_key === 'string' ? body.idempotency_key.toLowerCase() : ''
    if (!UUID.test(key)) {
      return reply({ error: 'invalid_request', message: 'Missing checkout key.' }, 400)
    }
    if (body.payment_method === 'paystack' && !deps.paystack) {
      return reply(
        { error: 'payments_unavailable', message: 'Online payment is not configured yet.' },
        503,
      )
    }

    // Only whitelisted fields are forwarded; anything else (e.g. prices) is dropped.
    const payload = {
      idempotency_key: key,
      items: body.items,
      contact: body.contact,
      delivery: body.delivery,
      payment_method: body.payment_method,
      visitor_id: body.visitor_id,
      referral_code: body.referral_code,
      // The database checks the signed-in account's business approval.
      pricing_context: body.pricing_context === 'wholesale' ? 'wholesale' : 'retail',
      ...(typeof body.quote_id === 'string' ? { quote_id: body.quote_id } : {}),
      marketing_opt_in: body.marketing_opt_in === true,
      // Links the browser's cart to the order (abandoned-cart reporting only).
      ...(typeof body.cart_id === 'string' ? { cart_id: body.cart_id } : {}),
      // Christmas gift sets: recipient and card details, validated by the database.
      ...(typeof body.gift === 'object' && body.gift !== null && !Array.isArray(body.gift)
        ? { gift: body.gift }
        : {}),
    }
    const userId = await deps.getUserId(request)
    const order = await deps.rpc<CreateOrderResult>('create_order', {
      p: payload,
      p_customer_id: userId,
    })
    if (!order.ok || !order.order_id || !order.order_number) {
      return reply({ error: 'validation_failed', errors: order.errors ?? [] }, 422)
    }

    const base = {
      order_number: order.order_number,
      token: key,
      payment_method: order.payment_method,
    }
    if (order.payment_method !== 'paystack') {
      return reply({ ...base, next: 'confirmation' })
    }
    return await startPayment(order.order_id, order.order_number, key, deps, reply, base)
  } catch (error) {
    log('checkout_failed', { error: String(error) })
    return reply({ error: 'server_error' }, 500)
  }
}

async function startPayment(
  orderId: string,
  orderNumber: string,
  token: string,
  deps: CheckoutDeps,
  reply: (body: unknown, status?: number) => Response,
  base: Record<string, unknown>,
): Promise<Response> {
  if (!deps.paystack) {
    return reply({ error: 'payments_unavailable' }, 503)
  }
  const suffix = (deps.randomId ?? (() => crypto.randomUUID()))().replace(/-/g, '').slice(0, 10)
  const reference = `${orderNumber}-${suffix}`
  const attempt = await deps.rpc<PaymentAttempt>('create_payment_attempt', {
    p_order_id: orderId,
    p_reference: reference,
  })
  if (!attempt.ok || !attempt.amount_kobo || !attempt.email) {
    // Already paid or no longer payable: send the customer to the confirmation page.
    if (attempt.code === 'order_not_payable') {
      return reply({ ...base, next: 'confirmation' })
    }
    return reply({ ...base, error: attempt.code ?? 'payment_unavailable' }, 409)
  }

  const callbackUrl =
    `${deps.appBaseUrl.replace(/\/$/, '')}/order/${encodeURIComponent(orderNumber)}` +
    `?token=${encodeURIComponent(token)}`
  try {
    const init = await deps.paystack.initialize({
      email: attempt.email,
      amountKobo: attempt.amount_kobo,
      reference,
      callbackUrl,
      metadata: { order_number: orderNumber },
    })
    await deps.rpc('set_payment_authorization', {
      p_reference: reference,
      p_authorization_url: init.authorizationUrl,
      p_access_code: init.accessCode,
    })
    return reply({ ...base, next: 'redirect', authorization_url: init.authorizationUrl, reference })
  } catch (error) {
    if (error instanceof PaystackError) {
      return reply({ ...base, error: 'payment_provider_error' }, 502)
    }
    throw error
  }
}

async function retryPayment(
  body: Record<string, unknown>,
  deps: CheckoutDeps,
  reply: (body: unknown, status?: number) => Response,
): Promise<Response> {
  const orderNumber = typeof body.order_number === 'string' ? body.order_number : ''
  const token = typeof body.token === 'string' ? body.token.toLowerCase() : ''
  if (!orderNumber || !UUID.test(token)) {
    return reply({ error: 'invalid_request' }, 400)
  }
  const orderId = await deps.rpc<string | null>('order_id_for_token', {
    p_order_number: orderNumber,
    p_token: token,
  })
  if (!orderId) {
    return reply({ error: 'not_found' }, 404)
  }
  return startPayment(orderId, orderNumber, token, deps, reply, {
    order_number: orderNumber,
    token,
    payment_method: 'paystack',
  })
}
