// Transactional email content. Pure functions (no Deno/Node APIs) so they are
// unit-tested in Vitest and run unchanged in the Edge Function.
// Wording follows the owner-approved policies; it makes no product claims.

/** Gift Service details (order_gift_details); null for ordinary orders. */
export interface GiftDetails {
  deliver_to: 'recipient' | 'sender'
  recipient_name: string
  recipient_phone_e164: string | null
  sender_name: string
  message: string | null
  message_help: boolean
  help_relationship: string | null
  help_message: string | null
  help_occasion: string | null
}

export interface OrderDetails {
  order_number: string
  /** ISO timestamp; older callers may omit it. */
  created_at?: string
  status: string
  /** Staff flags such as payment_amount_mismatch; business emails only. */
  needs_attention?: string | null
  gift?: GiftDetails | null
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
  /** Gift Service charge; 0 or absent for ordinary orders. */
  gift_fee_kobo?: number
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
  'order_processing',
  'order_dispatched',
  'order_delivered',
  'order_cancelled',
  'order_refunded',
  'business_new_order', // to the business inbox, not the customer
  'business_order_attention', // business inbox: an order needs manual attention
  'business_abandoned_cart', // business inbox: a shopper with contact details left a cart
  'offline_order_preparing', // offline orders with a customer email (no order row)
  'offline_order_dispatched',
  'offline_order_delivered',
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

function dateText(iso: string | undefined): string | null {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  })
}

function paymentText(order: OrderDetails): string {
  if (order.payment_status === 'paid') return 'Paid'
  if (order.payment_status === 'refunded') return 'Refunded'
  return order.payment_method === 'pay_on_delivery' ? 'Pay on delivery' : 'Awaiting payment'
}

/** What the customer chose for their gift (no recipient phone: they typed it). */
function giftCustomerLines(gift: GiftDetails): string[] {
  return [
    gift.deliver_to === 'recipient'
      ? `Gift for ${gift.recipient_name}: we will deliver it to them, from ${gift.sender_name}.`
      : `Gift for ${gift.recipient_name}: delivered to you to present personally.`,
    gift.message
      ? `Card message: “${gift.message}”`
      : gift.message_help
        ? 'We will help write your card message and contact you if we need anything.'
        : 'No card message: the card will carry your name only.',
  ]
}

/** Everything the business needs to prepare and deliver a gift. */
function giftBusinessLines(gift: GiftDetails): string[] {
  return [
    `GIFT ORDER. Deliver to: ${gift.deliver_to === 'recipient' ? 'the recipient' : 'the sender (customer)'}`,
    `Recipient: ${gift.recipient_name}${gift.recipient_phone_e164 ? ` · ${gift.recipient_phone_e164}` : ''}`,
    `Sender (name on the card): ${gift.sender_name}`,
    gift.message
      ? `Card message (write exactly): “${gift.message}”`
      : gift.message_help
        ? 'Card message: the customer asked for help writing it.'
        : 'Card message: none (sender name only).',
    ...(gift.message_help
      ? [
          `Help requested. Relationship: ${gift.help_relationship ?? '-'}; what to say: ${gift.help_message ?? '-'}${gift.help_occasion ? `; occasion: ${gift.help_occasion}` : ''}`,
        ]
      : []),
  ]
}

const ATTENTION_LABELS: Record<string, string> = {
  payment_amount_mismatch: 'Payment amount does not match the order total',
  stock_shortfall: 'Not enough stock to fulfil the order',
  location_needed: 'Stock location needs choosing for some items',
}

function attentionText(flag: string): string {
  if (flag.startsWith('duplicate_payment:')) return `Duplicate payment (${flag.slice(18)})`
  if (flag.startsWith('paid_while_'))
    return `Paid while the order was ${flag.slice(11).replace(/_/g, ' ')}`
  return ATTENTION_LABELS[flag] ?? flag
}

interface Block {
  paragraphs: string[]
  showOrder: boolean
  /** Sent to the business itself: no customer-facing contact footer. */
  internal?: boolean
  button?: { label: string; url: string }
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
                ...(order.gift ? giftCustomerLines(order.gift) : []),
                `Please have the full amount of ${total} ready when it arrives. Once an order is dispatched, quantities cannot be reduced or exchanged at the door.`,
                deliveryText(order),
              ]
            : [
                `Thank you, ${order.contact_name}. We have received your order ${n}.`,
                ...(order.gift ? giftCustomerLines(order.gift) : []),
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
            ...(order.gift ? giftCustomerLines(order.gift) : []),
            ...(production ? [production] : []),
            'We will let you know when your order is dispatched.',
          ],
        },
      }
    case 'order_processing':
      return {
        subject: `We are preparing your order ${n}`,
        block: {
          showOrder: false,
          paragraphs: [
            `Hello ${order.contact_name}, we have started preparing your order ${n}.`,
            ...(production ? [production] : []),
            'We will let you know as soon as it is dispatched.',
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
        subject: `${order.gift ? 'New gift order' : 'New order'} ${n}: ${total} (${pod ? 'Pay on Delivery' : 'paid online'})`,
        block: {
          showOrder: true,
          internal: true,
          paragraphs: [
            pod
              ? `New Pay on Delivery order ${n}. Collect ${total} on delivery.`
              : `New order ${n}. Online payment of ${total} has been verified.`,
            `Customer: ${order.contact_name} · ${order.phone_e164 ?? 'no phone'} · ${order.email ?? 'no email'}`,
            ...(order.gift ? giftBusinessLines(order.gift) : []),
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
    case 'business_order_attention': {
      const flags = (order.needs_attention ?? '').split('; ').filter(Boolean)
      if (!flags.length) return null
      return {
        subject: `Order ${n} needs attention`,
        block: {
          showOrder: true,
          internal: true,
          paragraphs: [
            `Order ${n} (${total}, ${paymentText(order).toLowerCase()}) needs manual attention:`,
            ...flags.map((f) => `• ${attentionText(f)}`),
            `Customer: ${order.contact_name} · ${order.phone_e164 ?? 'no phone'} · ${order.email ?? 'no email'}`,
            ...(order.gift ? ['This is a Christmas gift order.'] : []),
          ],
          button: {
            label: 'Open Admin → Orders',
            url: `${ctx.siteUrl.replace(/\/$/, '')}/admin/orders`,
          },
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
  const date = dateText(order.created_at)
  return [
    ...(date ? [`Order date: ${date}`] : []),
    `Payment: ${paymentText(order)}`,
    ...lines,
    `Products: ${formatNaira(order.subtotal_kobo)}`,
    ...(order.discount_kobo > 0 ? [`Discounts: −${formatNaira(order.discount_kobo)}`] : []),
    `Delivery: ${formatNaira(order.delivery_fee_kobo)}`,
    ...(order.gift_fee_kobo ? [`Gift Service: ${formatNaira(order.gift_fee_kobo)}`] : []),
    `Total: ${formatNaira(order.total_kobo)}`,
  ]
}

function contactLines(ctx: EmailContext): string[] {
  return [
    ctx.supportPhone ? `Phone / WhatsApp: ${ctx.supportPhone}` : null,
    ctx.supportEmail ? `Email: ${ctx.supportEmail}` : null,
  ].filter((l): l is string => l !== null)
}

// Brand colours (match the site): cocoa header, cream page, red buttons.
const C = {
  cocoa: '#3d1b0b',
  cream: '#faf6f0',
  ink: '#221d18',
  muted: '#6b6157',
  line: '#e4dccf',
  brand: '#c8262c',
  gold: '#e9b22a',
}

/**
 * The shared email frame: logo and name on a cocoa band, white card, optional
 * button, contact footer. Table layout and inline styles for email clients;
 * every fact is text, so nothing is lost when images are blocked.
 */
function layout(
  ctx: EmailContext,
  opts: {
    title: string
    content: string
    button?: { label: string; url: string }
    internal?: boolean
  },
): string {
  const site = ctx.siteUrl.replace(/\/$/, '')
  const contact = opts.internal ? [] : contactLines(ctx)
  const button = opts.button
    ? `<p style="margin:24px 0 8px"><a href="${escapeHtml(opts.button.url)}" style="display:inline-block;background:${C.brand};color:#ffffff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:999px">${escapeHtml(opts.button.label)}</a></p>`
    : ''
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;background:${C.cream};font-family:Arial,Helvetica,sans-serif;color:${C.ink};font-size:15px;line-height:1.55">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream}"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${C.cocoa};border-radius:18px 18px 0 0;padding:18px 24px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:12px"><img src="${escapeHtml(site)}/brand/logo-96.png" width="48" height="48" alt="" style="display:block;border-radius:50%"></td>
<td style="color:${C.cream};font-size:19px;font-weight:700">${escapeHtml(ctx.businessName)}</td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 18px 18px;padding:28px 24px">
${opts.content}
${button}
${
  opts.internal
    ? ''
    : `<p style="margin:26px 0 6px;padding-top:18px;border-top:1px solid ${C.line};font-weight:700">Questions? Reply to this email or contact us:</p>
${contact.map((c) => `<p style="margin:0 0 4px">${escapeHtml(c)}</p>`).join('')}`
}
</td></tr>
<tr><td align="center" style="padding:16px 8px;font-size:13px;color:${C.muted}"><a href="${escapeHtml(site)}" style="color:${C.muted}">${escapeHtml(site.replace(/^https?:\/\//, ''))}</a></td></tr>
</table></td></tr></table></body></html>`
}

function textEmail(
  ctx: EmailContext,
  paragraphs: string[],
  internal: boolean,
  extra: string[] = [],
): string {
  return [
    ...paragraphs,
    ...extra,
    ...(internal
      ? []
      : ['', 'Questions? Reply to this email or contact us:', ...contactLines(ctx)]),
    '',
    ctx.businessName,
    ctx.siteUrl,
  ].join('\n')
}

const para = (s: string) => `<p style="margin:0 0 14px">${escapeHtml(s)}</p>`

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

  const text = textEmail(ctx, block.paragraphs, Boolean(block.internal), [
    ...(block.button ? ['', `${block.button.label}: ${block.button.url}`] : []),
    ...(summary.length ? ['', `Order ${order.order_number}`, ...summary] : []),
  ])

  const cell = 'padding:7px 0;vertical-align:top'
  const rows = order.items
    .map((i) => {
      const options = i.options
        .map(
          (o) =>
            `<br><span style="color:${C.muted};font-size:13px">${escapeHtml(`${o.label}: ${o.value_label}`)}</span>`,
        )
        .join('')
      return `<tr><td style="${cell}">${escapeHtml(i.name)} <span style="color:${C.muted}">${escapeHtml(quantityText(i))}</span>${options}</td><td style="${cell};text-align:right;white-space:nowrap">${escapeHtml(formatNaira(i.line_total_kobo))}</td></tr>`
    })
    .join('')
  const totals = [
    ['Products', formatNaira(order.subtotal_kobo)],
    ...(order.discount_kobo > 0 ? [['Discounts', `−${formatNaira(order.discount_kobo)}`]] : []),
    ['Delivery', formatNaira(order.delivery_fee_kobo)],
    ...(order.gift_fee_kobo ? [['Gift Service', formatNaira(order.gift_fee_kobo)]] : []),
    ['Total', formatNaira(order.total_kobo)],
  ]
    .map(([label, value], i, all) => {
      const bold = i === all.length - 1 ? ';font-weight:700;font-size:16px' : ''
      return `<tr><td style="padding:4px 0${bold}">${escapeHtml(label ?? '')}</td><td style="padding:4px 0;text-align:right${bold}">${escapeHtml(value ?? '')}</td></tr>`
    })
    .join('')
  const date = dateText(order.created_at)
  const orderHtml = block.showOrder
    ? `<div style="margin:22px 0 0;padding:18px;background:${C.cream};border-radius:14px">
<p style="margin:0 0 4px;font-weight:700;font-size:16px">Order ${escapeHtml(order.order_number)}</p>
<p style="margin:0 0 10px;color:${C.muted};font-size:13px">${date ? `${escapeHtml(date)} · ` : ''}Payment: ${escapeHtml(paymentText(order))}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid ${C.line};margin-top:8px">${totals}</table>
</div>`
    : ''

  const html = layout(ctx, {
    title: subject,
    content: `${block.paragraphs.map(para).join('\n')}\n${orderHtml}`,
    button: block.button,
    internal: block.internal,
  })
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
  'welcome', // a new customer account (Supabase Auth confirmed it)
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
): {
  subject: string
  paragraphs: string[]
  internal: boolean
  button?: { label: string; url: string }
} | null {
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
          `To accept, sign in at ${site}/account with this email address: continue with Google if it is that account's address, or use email (create a password, or ask for a sign-in link).`,
          ...(expires
            ? [
                `The invitation expires on ${new Date(expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' })}.`,
              ]
            : []),
          'If you were not expecting this, you can ignore this email.',
        ],
      }
    }
    case 'business_abandoned_cart': {
      const items = Array.isArray(d.items) ? (d.items as Payload[]) : []
      const stage =
        {
          cart: 'Cart',
          checkout: 'Checkout (no contact details yet)',
          contact: 'Checkout, contact details entered',
          submitted: 'Submitted',
        }[str(d.stage) ?? ''] ??
        str(d.stage) ??
        'unknown'
      return {
        subject: `Abandoned cart: ${str(d.contact_name) ?? str(d.email) ?? str(d.phone_e164) ?? 'a shopper'} · ${formatNaira(Number(d.subtotal_kobo) || 0)}`,
        internal: true,
        paragraphs: [
          'A shopper left items in their cart without ordering. They may not have pressed submit: these are the details they typed.',
          ...items.map((i) => {
            const opts = Array.isArray(i.options)
              ? (i.options as Payload[])
                  .map((o) => `${String(o.label)}: ${String(o.value_label)}`)
                  .join(', ')
              : ''
            return `• ${String(i.name)} × ${String(i.quantity)}${opts ? ` (${opts})` : ''}: ${formatNaira(Number(i.line_total_kobo) || 0)}`
          }),
          `Subtotal: ${formatNaira(Number(d.subtotal_kobo) || 0)}`,
          `Got as far as: ${stage}`,
          `Name: ${str(d.contact_name) ?? '(not given)'}`,
          `Email: ${str(d.email) ?? '(not given)'}`,
          `Phone: ${str(d.phone_e164) ?? '(not given)'}`,
          `Marketing emails: ${d.marketing_opt_in === true ? 'opted in' : 'not opted in (do not add them to marketing)'}`,
        ],
        button: {
          label: 'Open the cart in Admin',
          url: `${site}/admin/abandoned-carts/${String(d.cart_id)}`,
        },
      }
    }
    case 'offline_order_preparing':
    case 'offline_order_dispatched':
    case 'offline_order_delivered': {
      const ref = str(d.reference) ?? 'your order'
      const items = Array.isArray(d.items) ? (d.items as Payload[]) : []
      const greeting = str(d.customer_name) ? `Hello ${String(d.customer_name)},` : 'Hello,'
      const total = Number(d.total_kobo) || 0
      const paid = Number(d.amount_paid_kobo) || 0
      const summary = [
        ...items.map(
          (i) =>
            `• ${String(i.name)} ${i.unit_label === 'litre' ? `· ${String(i.quantity)} L` : `× ${String(i.quantity)}`}: ${formatNaira(Number(i.line_total_kobo) || 0)}`,
        ),
        `Total: ${formatNaira(total)}${paid < total ? ` (${formatNaira(total - paid)} still to pay)` : ''}`,
      ]
      const [subject, line] = {
        offline_order_preparing: [
          `Your order ${ref} is being prepared`,
          `We have started preparing your order ${ref}.`,
        ],
        offline_order_dispatched: [
          `Your order ${ref} is on its way`,
          `Your order ${ref} has been dispatched and is on its way to you.`,
        ],
        offline_order_delivered: [
          `Your order ${ref} has been delivered`,
          `Your order ${ref} has been delivered. Thank you for buying from us.`,
        ],
      }[event] as [string, string]
      return { subject, internal: false, paragraphs: [greeting, line, ...summary] }
    }
    case 'welcome':
      return {
        subject: 'Welcome to Agoyin Sauce Special',
        internal: false,
        paragraphs: [
          hello,
          'Welcome, and thank you for creating an account with Agoyin Sauce Special.',
          'We make Lagos-style Ewa Agoyin sauce, and sell it with the beans and oil to go with it. With your account you can check out faster, follow your orders and see your order history.',
          'You can always shop as a guest too; your account is there when it helps.',
        ],
        button: { label: 'Visit the shop', url: `${site}/shop` },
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
  const text = textEmail(
    ctx,
    content.paragraphs,
    content.internal,
    content.button ? ['', `${content.button.label}: ${content.button.url}`] : [],
  )
  const html = layout(ctx, {
    title: content.subject,
    content: content.paragraphs.map(para).join('\n'),
    button: content.button,
    internal: content.internal,
  })
  return { subject: content.subject, html, text }
}
