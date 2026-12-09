// Transactional email content. Pure functions (no Deno/Node APIs) so they are
// unit-tested in Vitest and run unchanged in the Edge Function.
// Wording follows the owner-approved policies; it makes no product claims.

export interface OrderDetails {
  order_number: string
  status: string
  payment_method: 'paystack' | 'pay_on_delivery'
  payment_status: string
  contact_name: string
  /** Customer contact; used only in the business notification. */
  email?: string
  phone_e164?: string
  delivery_notes?: string | null
  address_line1: string
  address_line2: string | null
  area: string
  state: string
  waybill_terminal: string | null
  delivery: {
    method?: 'doorstep' | 'waybill' | null
    transit_min?: number | null
    transit_max?: number | null
    transit_unit?: 'hours' | 'working_days' | null
    production?: { min_working_days: number; max_working_days: number } | null
  } | null
  subtotal_kobo: number
  discount_kobo: number
  delivery_fee_kobo: number
  total_kobo: number
  items: {
    name: string
    unit_label: string
    quantity: number
    line_total_kobo: number
    options: { label: string; value_label: string }[]
  }[]
}

export interface EmailContext {
  businessName: string
  siteUrl: string
  supportEmail: string | null
  supportPhone: string | null
}

export interface RenderedEmail {
  subject: string
  html: string
  text: string
}

export const TRANSACTIONAL_EVENTS = [
  'order_placed',
  'payment_confirmed',
  'order_dispatched',
  'order_delivered',
  'order_cancelled',
  'order_refunded',
  'business_new_order', // to the business inbox, not the customer
] as const

export function formatNaira(kobo: number): string {
  return `₦${(kobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function quantityText(item: OrderDetails['items'][number]): string {
  return item.unit_label === 'litre'
    ? `${String(item.quantity)} ${item.quantity === 1 ? 'litre' : 'litres'}`
    : `× ${String(item.quantity)}`
}

function deliveryText(order: OrderDetails): string {
  const d = order.delivery
  const range =
    d?.transit_min != null && d.transit_max != null
      ? ` usually within ${String(d.transit_min)}–${String(d.transit_max)} ${d.transit_unit === 'hours' ? 'hours' : 'working days'}`
      : ''
  if (d?.method === 'waybill') {
    return `Sent by waybill for you to collect at ${order.waybill_terminal ?? 'your chosen terminal'},${range}.`
  }
  return `Doorstep delivery to ${[order.address_line1, order.address_line2, order.area, order.state]
    .filter(Boolean)
    .join(', ')},${range}.`
}

function productionText(order: OrderDetails): string | null {
  const p = order.delivery?.production
  if (!p) return null
  return `Kitchen Power sauce is made to order: production takes ${String(p.min_working_days)}–${String(p.max_working_days)} working days after payment is confirmed, and delivery starts once production is complete.`
}

interface Block {
  paragraphs: string[]
  showOrder: boolean
  /** Sent to the business itself: no customer-facing contact footer. */
  internal?: boolean
}

function body(
  event: string,
  order: OrderDetails,
  ctx: EmailContext,
): { subject: string; block: Block } | null {
  const n = order.order_number
  const total = formatNaira(order.total_kobo)
  const pod = order.payment_method === 'pay_on_delivery'
  const production = productionText(order)
  switch (event) {
    case 'order_placed':
      return {
        subject: `We have received your order ${n}`,
        block: {
          showOrder: true,
          paragraphs: pod
            ? [
                `Thank you, ${order.contact_name}. Your order ${n} has been placed with Pay on Delivery.`,
                `Please have the full amount of ${total} ready when it arrives. Once an order is dispatched, quantities cannot be reduced or exchanged at the door.`,
                deliveryText(order),
              ]
            : [
                `Thank you, ${order.contact_name}. We have received your order ${n}.`,
                order.payment_status === 'paid'
                  ? 'Your payment has been received.'
                  : `Your order is confirmed once your online payment of ${total} is complete. If you have already paid, you will receive a payment confirmation shortly.`,
                ...(production ? [production] : []),
                deliveryText(order),
              ],
        },
      }
    case 'payment_confirmed':
      return {
        subject: `Payment received for order ${n}`,
        block: {
          showOrder: true,
          paragraphs: [
            `Thank you, ${order.contact_name}. We have received your payment of ${total} for order ${n}.`,
            ...(production ? [production] : []),
            'We will let you know when your order is dispatched.',
          ],
        },
      }
    case 'order_dispatched':
      return {
        subject: `Your order ${n} is on its way`,
        block: {
          showOrder: false,
          paragraphs: [
            `Good news, ${order.contact_name}: your order ${n} has been dispatched.`,
            deliveryText(order),
            ...(pod && order.payment_status !== 'paid'
              ? [
                  `Please have ${total} ready to pay on delivery. Quantities cannot be reduced or exchanged at the door.`,
                ]
              : []),
          ],
        },
      }
    case 'order_delivered':
      return {
        subject: `Your order ${n} has been delivered`,
        block: {
          showOrder: false,
          paragraphs: [
            `Your order ${n} has been delivered. Thank you for choosing us, ${order.contact_name}.`,
            'If anything arrived damaged, please contact us with a photo or video of the damage and your order number, and we will replace it. If we sent the wrong item, we will collect it and send the correct one at no cost to you.',
          ],
        },
      }
    case 'order_cancelled':
      return {
        subject: `Your order ${n} has been cancelled`,
        block: {
          showOrder: false,
          paragraphs: [
            `Your order ${n} has been cancelled.`,
            order.payment_status === 'paid'
              ? 'We will refund your payment and confirm when it has been sent.'
              : 'No payment was taken for this order, so nothing further is due.',
            'If you did not expect this, please contact us.',
          ],
        },
      }
    case 'order_refunded':
      return {
        subject: `Refund for order ${n}`,
        block: {
          showOrder: false,
          paragraphs: [
            `We have processed a refund for your order ${n}.`,
            order.payment_method === 'paystack'
              ? 'Online payments are refunded to the original payment method where possible.'
              : 'We will confirm with you how the refund has been sent.',
            'If you have any questions, please contact us with your order number.',
          ],
        },
      }
    case 'business_new_order': {
      const d = order.delivery
      const where =
        d?.method === 'waybill'
          ? `Waybill to terminal: ${order.waybill_terminal ?? '(not given)'} (${order.area}, ${order.state})`
          : `Doorstep: ${[order.address_line1, order.address_line2, order.area, order.state].filter(Boolean).join(', ')}`
      return {
        subject: `New order ${n}: ${total} (${pod ? 'Pay on Delivery' : 'paid online'})`,
        block: {
          showOrder: true,
          internal: true,
          paragraphs: [
            pod
              ? `New Pay on Delivery order ${n}. Collect ${total} on delivery.`
              : `New order ${n}. Online payment of ${total} has been verified.`,
            `Customer: ${order.contact_name} · ${order.phone_e164 ?? 'no phone'} · ${order.email ?? 'no email'}`,
            where,
            ...(order.delivery_notes ? [`Delivery notes: ${order.delivery_notes}`] : []),
            ...(production
              ? [
                  'Contains made-to-order Kitchen Power sauce: production is needed before dispatch.',
                ]
              : []),
            `Process it in Admin → Orders: ${ctx.siteUrl.replace(/\/$/, '')}/admin/orders`,
          ],
        },
      }
    }
    default:
      return null
  }
}

function orderSummaryText(order: OrderDetails): string[] {
  const lines = order.items.map((i) => {
    const options = i.options.map((o) => ` (${o.label}: ${o.value_label})`).join('')
    return `- ${i.name}${options} ${quantityText(i)}: ${formatNaira(i.line_total_kobo)}`
  })
  return [
    ...lines,
    `Products: ${formatNaira(order.subtotal_kobo)}`,
    ...(order.discount_kobo > 0 ? [`Discounts: −${formatNaira(order.discount_kobo)}`] : []),
    `Delivery: ${formatNaira(order.delivery_fee_kobo)}`,
    `Total: ${formatNaira(order.total_kobo)}`,
  ]
}

function contactLines(ctx: EmailContext): string[] {
  return [
    ctx.supportPhone ? `Phone / WhatsApp: ${ctx.supportPhone}` : null,
    ctx.supportEmail ? `Email: ${ctx.supportEmail}` : null,
  ].filter((l): l is string => l !== null)
}

/** Renders a transactional email, or null when the event has no template. */
export function renderEmail(
  event: string,
  order: OrderDetails | null,
  ctx: EmailContext,
): RenderedEmail | null {
  if (!order) return null
  const content = body(event, order, ctx)
  if (!content) return null
  const { subject, block } = content
  const summary = block.showOrder ? orderSummaryText(order) : []
  const contact = block.internal ? [] : contactLines(ctx)

  const text = [
    ...block.paragraphs,
    ...(summary.length ? ['', `Order ${order.order_number}`, ...summary] : []),
    ...(block.internal ? [] : ['', 'Questions? Reply to this email or contact us:', ...contact]),
    '',
    ctx.businessName,
    ctx.siteUrl,
  ].join('\n')

  const p = (s: string) => `<p style="margin:0 0 14px">${escapeHtml(s)}</p>`
  const rows = block.showOrder
    ? order.items
        .map((i) => {
          const options = i.options
            .map(
              (o) =>
                `<br><span style="color:#6b6157;font-size:13px">${escapeHtml(`${o.label}: ${o.value_label}`)}</span>`,
            )
            .join('')
          return `<tr><td style="padding:6px 0">${escapeHtml(i.name)} ${escapeHtml(quantityText(i))}${options}</td><td style="padding:6px 0;text-align:right">${escapeHtml(formatNaira(i.line_total_kobo))}</td></tr>`
        })
        .join('')
    : ''
  const totals = block.showOrder
    ? [
        ['Products', formatNaira(order.subtotal_kobo)],
        ...(order.discount_kobo > 0 ? [['Discounts', `−${formatNaira(order.discount_kobo)}`]] : []),
        ['Delivery', formatNaira(order.delivery_fee_kobo)],
        ['Total', formatNaira(order.total_kobo)],
      ]
        .map(
          ([label, value], i, all) =>
            `<tr><td style="padding:4px 0${i === all.length - 1 ? ';font-weight:700' : ''}">${escapeHtml(label ?? '')}</td><td style="padding:4px 0;text-align:right${i === all.length - 1 ? ';font-weight:700' : ''}">${escapeHtml(value ?? '')}</td></tr>`,
        )
        .join('')
    : ''

  const html = `<!doctype html><html><body style="margin:0;background:#faf6f0;font-family:Arial,Helvetica,sans-serif;color:#221d18">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font-size:20px;font-weight:700;margin:0 0 20px">${escapeHtml(ctx.businessName)}</p>
${block.paragraphs.map(p).join('\n')}
${
  block.showOrder
    ? `<p style="margin:20px 0 6px;font-weight:700">Order ${escapeHtml(order.order_number)}</p>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;border-top:1px solid #e4dccf;margin-top:8px">${totals}</table>`
    : ''
}
${
  block.internal
    ? ''
    : `<p style="margin:24px 0 6px">Questions? Reply to this email or contact us:</p>
${contact.map((c) => `<p style="margin:0 0 4px">${escapeHtml(c)}</p>`).join('')}`
}
<p style="margin:24px 0 0;font-size:13px;color:#6b6157"><a href="${escapeHtml(ctx.siteUrl)}" style="color:#6b6157">${escapeHtml(ctx.siteUrl)}</a></p>
</div></body></html>`

  return { subject, html, text }
}

// ---------------------------------------------------------------------------
// Affiliate and wholesale application emails. They carry no order: content
// comes from the event payload, which the database fills with only what each
// recipient may see (applicants get their name, business name and the
// reason or message an admin wrote for them, nothing internal).
// ---------------------------------------------------------------------------
export const APPLICATION_EVENTS = [
  'affiliate_application_received', // business inbox
  'affiliate_application_approved',
  'affiliate_application_rejected',
  'business_application_received', // business inbox
  'business_application_approved',
  'business_application_rejected',
  'business_application_more_info_requested',
  'staff_invitation',
] as const

const ROLE_NAMES: Record<string, string> = {
  super_admin: 'Super admin',
  order_operator: 'Order operator',
  catalogue_manager: 'Catalogue manager',
  finance_operator: 'Finance',
}

const PLATFORM_LABELS: Record<string, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  website: 'Website or blog',
  whatsapp: 'WhatsApp',
  email_list: 'Email list',
  other: 'Other',
}

type Payload = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

function channelText(platform: unknown, url: unknown, other: unknown): string {
  const p = str(platform) ?? ''
  const label =
    p === 'other' ? `Other: ${str(other) ?? '(not described)'}` : (PLATFORM_LABELS[p] ?? p)
  return str(url) ? `${label} (${String(url)})` : label
}

function applicationBody(
  event: string,
  d: Payload,
  site: string,
): { subject: string; paragraphs: string[]; internal: boolean } | null {
  const hello = str(d.name) ? `Hello ${String(d.name)},` : 'Hello,'
  const message = str(d.message)
  const business = str(d.business_name) ?? 'your business'
  switch (event) {
    case 'affiliate_application_received': {
      const extras = Array.isArray(d.additional_channels)
        ? (d.additional_channels as Payload[]).map((c) => channelText(c.platform, c.url, c.other))
        : []
      return {
        subject: `New affiliate application: ${str(d.name) ?? str(d.email) ?? 'applicant'}`,
        internal: true,
        paragraphs: [
          `New affiliate application from ${str(d.name) ?? '(no name on account)'} · ${str(d.email) ?? 'no email'}.`,
          `Main channel: ${channelText(d.primary_platform, d.primary_profile_url, d.primary_platform_other)}`,
          `Audience: ${typeof d.audience_size === 'number' ? d.audience_size.toLocaleString('en-NG') : 'not given'}`,
          `How they will promote: ${str(d.promotion_plan) ?? '(not given)'}`,
          ...(extras.length ? [`Other channels: ${extras.join('; ')}`] : []),
          ...(str(d.requested_code) ? [`Requested code: ${String(d.requested_code)}`] : []),
          `Review it in Admin → Affiliates: ${site}/admin/affiliates`,
        ],
      }
    }
    case 'affiliate_application_approved':
      return {
        subject: 'Your affiliate application has been approved',
        internal: false,
        paragraphs: [
          hello,
          'Your application to join the Agoyin Sauce Special affiliate programme has been approved.',
          `Your referral link is in your account: ${site}/account/affiliate`,
        ],
      }
    case 'affiliate_application_rejected':
      return {
        subject: 'About your affiliate application',
        internal: false,
        paragraphs: [
          hello,
          'Thank you for applying to the affiliate programme. We could not approve your application this time.',
          ...(message ? [`Reason: ${message}`] : []),
          `You can update your details and apply again from your account: ${site}/account/affiliate`,
        ],
      }
    case 'business_application_received':
      return {
        subject: `${d.resubmitted === true ? 'Updated' : 'New'} wholesale application: ${business}`,
        internal: true,
        paragraphs: [
          `${d.resubmitted === true ? 'An updated' : 'A new'} wholesale business application is waiting for review.`,
          `Business: ${business} (${str(d.business_type) ?? 'type not given'}, ${str(d.state) ?? 'state not given'})`,
          `Applicant: ${str(d.name) ?? '(no name)'} · ${str(d.phone) ?? 'no phone'} · ${str(d.email) ?? 'no email'}`,
          ...(str(d.expected_volume) ? [`Expected volume: ${String(d.expected_volume)}`] : []),
          `Review it in Admin → Wholesale: ${site}/admin/wholesale`,
        ],
      }
    case 'business_application_approved':
      return {
        subject: 'Your business account is approved',
        internal: false,
        paragraphs: [
          hello,
          `Your wholesale application for ${business} has been approved. You can now see wholesale prices and order from your business account.`,
          `Your business account: ${site}/account/business`,
        ],
      }
    case 'business_application_rejected':
      return {
        subject: 'About your wholesale application',
        internal: false,
        paragraphs: [
          hello,
          `Thank you for applying for a wholesale account for ${business}. We could not approve it this time.`,
          ...(message ? [`Reason: ${message}`] : []),
          `Your business account page: ${site}/account/business`,
        ],
      }
    case 'business_application_more_info_requested':
      return {
        subject: 'We need a little more information for your wholesale application',
        internal: false,
        paragraphs: [
          hello,
          `Thank you for applying for a wholesale account for ${business}. Before we can decide, we need a little more information.`,
          ...(message ? [`Our message: ${message}`] : []),
          `Please update your application here: ${site}/account/business`,
        ],
      }
    case 'staff_invitation': {
      const roles = Array.isArray(d.roles)
        ? d.roles.map((r) => ROLE_NAMES[String(r)] ?? String(r))
        : []
      const expires = str(d.expires_at)
      return {
        subject: 'You have been invited to the Agoyin Sauce Special admin team',
        internal: false,
        paragraphs: [
          'Hello,',
          `${str(d.invited_by) ?? 'A super admin'} has invited you to help run the Agoyin Sauce Special shop${roles.length ? ` as: ${roles.join(', ')}` : ''}.`,
          `To accept, sign in at ${site}/account with this email address. We will email you a sign-in link; there is no password to set.`,
          ...(expires
            ? [
                `The invitation expires on ${new Date(expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' })}.`,
              ]
            : []),
          'If you were not expecting this, you can ignore this email.',
        ],
      }
    }
    default:
      return null
  }
}

/** Renders an application email from its payload, or null for other events. */
export function renderApplicationEmail(
  event: string,
  payload: Payload | null,
  ctx: EmailContext,
): RenderedEmail | null {
  const content = applicationBody(event, payload ?? {}, ctx.siteUrl.replace(/\/$/, ''))
  if (!content) return null
  const contact = content.internal ? [] : contactLines(ctx)
  const text = [
    ...content.paragraphs,
    ...(content.internal ? [] : ['', 'Questions? Reply to this email or contact us:', ...contact]),
    '',
    ctx.businessName,
    ctx.siteUrl,
  ].join('\n')
  const p = (s: string) => `<p style="margin:0 0 14px">${escapeHtml(s)}</p>`
  const html = `<!doctype html><html><body style="margin:0;background:#faf6f0;font-family:Arial,Helvetica,sans-serif;color:#221d18">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font-size:20px;font-weight:700;margin:0 0 20px">${escapeHtml(ctx.businessName)}</p>
${content.paragraphs.map(p).join('\n')}
${
  content.internal
    ? ''
    : `<p style="margin:24px 0 6px">Questions? Reply to this email or contact us:</p>
${contact.map((c) => `<p style="margin:0 0 4px">${escapeHtml(c)}</p>`).join('')}`
}
<p style="margin:24px 0 0;font-size:13px;color:#6b6157"><a href="${escapeHtml(ctx.siteUrl)}" style="color:#6b6157">${escapeHtml(ctx.siteUrl)}</a></p>
</div></body></html>`
  return { subject: content.subject, html, text }
}
