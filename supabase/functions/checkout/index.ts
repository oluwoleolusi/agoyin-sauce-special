// Supabase Edge Function: checkout (order creation + Paystack initialisation).
// Business logic lives in ../_shared/checkout-handler.ts (unit tested).
import { handleCheckout } from '../_shared/checkout-handler.ts'
import { createPaystackClient } from '../_shared/paystack.ts'
import { env, log, rpcWith, serviceClient } from '../_shared/supabase-deps.ts'

declare const Deno: { serve(handler: (request: Request) => Response | Promise<Response>): void }

const client = serviceClient()
const secretKey = env('PAYSTACK_SECRET_KEY')
const appBaseUrl = env('APP_BASE_URL')
const allowedOrigins = (env('ALLOWED_ORIGINS') || appBaseUrl)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

Deno.serve((request) =>
  handleCheckout(request, {
    rpc: rpcWith(client),
    paystack: secretKey ? createPaystackClient(secretKey) : null,
    appBaseUrl,
    allowedOrigins,
    log,
    async getUserId(req) {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      if (!jwt) return null
      // The anon key is also a JWT but has no user; getUser() returns an error for it.
      const { data, error } = await client.auth.getUser(jwt)
      return error ? null : data.user.id
    },
  }),
)
