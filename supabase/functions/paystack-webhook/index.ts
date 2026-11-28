// Supabase Edge Function: Paystack webhook receiver.
// Deployed with JWT verification disabled (see supabase/config.jsonc); every
// request is authenticated by its Paystack HMAC signature instead.
import { createPaystackClient } from '../_shared/paystack.ts'
import { env, log, rpcWith, serviceClient } from '../_shared/supabase-deps.ts'
import { handlePaystackWebhook } from '../_shared/webhook-handler.ts'

declare const Deno: { serve(handler: (request: Request) => Response | Promise<Response>): void }

const client = serviceClient()
const secretKey = env('PAYSTACK_SECRET_KEY')

Deno.serve((request) =>
  handlePaystackWebhook(request, {
    rpc: rpcWith(client),
    paystack: createPaystackClient(secretKey),
    secretKey,
    log,
  }),
)
