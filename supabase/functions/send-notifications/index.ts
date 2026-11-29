// Supabase Edge Function: sends queued transactional emails through Resend.
// Deployed with JWT verification disabled (supabase/config.jsonc); callers must
// send the NOTIFICATIONS_CRON_SECRET in the x-cron-secret header.
// Secrets (set with `supabase secrets set`, never committed):
//   RESEND_API_KEY, EMAIL_FROM, EMAIL_REPLY_TO, NOTIFICATIONS_CRON_SECRET, APP_BASE_URL
import { handleSendNotifications } from '../_shared/notifications-handler.ts'
import { createResendSender } from '../_shared/resend.ts'
import { env, log, rpcWith, serviceClient } from '../_shared/supabase-deps.ts'

declare const Deno: { serve(handler: (request: Request) => Response | Promise<Response>): void }

const client = serviceClient()
const apiKey = env('RESEND_API_KEY')

Deno.serve((request) =>
  handleSendNotifications(request, {
    rpc: rpcWith(client),
    sendEmail: apiKey ? createResendSender(apiKey) : null,
    from: env('EMAIL_FROM'),
    replyTo: env('EMAIL_REPLY_TO') || null,
    cronSecret: env('NOTIFICATIONS_CRON_SECRET'),
    context: {
      businessName: 'Agoyin Sauce Special',
      siteUrl: env('APP_BASE_URL'),
      supportEmail: env('EMAIL_REPLY_TO') || null,
      supportPhone: env('SUPPORT_PHONE') || null,
    },
    log,
  }),
)
