import { env } from '../../config/env'
import { callRpc, supabase } from '../../lib/supabase'
import type { CartLine, LineOptions } from '../cart/pricing'
import { getCartId } from '../cart/cart-tracking'
import { getVisitorId } from '../attribution/attribution'

export type PaymentMethod = 'paystack' | 'pay_on_delivery'
export type DeliveryMethod = 'doorstep' | 'waybill'

export interface CheckoutForm {
  name: string
  email: string
  phone: string
  state: string
  area: string
  addressLine1: string
  addressLine2: string
  /**
   * Chosen delivery method; '' lets the server pick when only one method is
   * available for the destination.
   */
  deliveryMethod: DeliveryMethod | ''
  /** Waybill destinations only: the terminal or park the customer collects from. */
  waybillTerminal: string
  notes: string
  paymentMethod: PaymentMethod
  marketingOptIn: boolean
}

export interface ServerError {
  code: string
  message: string
  field?: string
  product_id?: string
  /** For delivery_not_available_online: 'no_rate', 'over_max_weight', ... */
  reason?: string
}

export interface DeliveryMethodQuote {
  method: DeliveryMethod
  status: 'serviceable' | 'quote_required'
  reason: string
  fee_kobo: number | null
  transit_min: number | null
  transit_max: number | null
  transit_unit: 'hours' | 'working_days' | null
  max_weight_grams: number | null
}

export interface Quote {
  ok: boolean
  errors: ServerError[]
  lines: {
    product_id: string
    name: string
    unit_label: string
    unit_price_kobo: number
    quantity: number
    line_total_kobo: number
    option_key: string
    options: { code: string; label: string; value: string; value_label: string }[]
  }[]
  subtotal_kobo: number
  discount_kobo: number
  delivery_fee_kobo: number | null
  total_kobo: number | null
  /** Gift Service charge (server-set; 0 when not a gift). */
  gift_fee_kobo?: number
  delivery: {
    status: string
    zone_code: string | null
    zone_name: string | null
    fee_kobo: number | null
    requires_confirmation: boolean
    method: DeliveryMethod | null
    transit_min: number | null
    transit_max: number | null
    transit_unit: 'hours' | 'working_days' | null
  } | null
  /** Every method enabled for the destination, priced for this order. */
  delivery_methods: DeliveryMethodQuote[]
  /** From stated product weights; not a courier weight. null = not known. */
  estimated_weight_grams: number | null
  production: { min_working_days: number; max_working_days: number } | null
  payment_options: { paystack: boolean; pay_on_delivery: boolean; pay_on_delivery_reason: string }
}

function itemsPayload(lines: CartLine[]) {
  return lines.map((l) => {
    const options: LineOptions = l.options ?? {}
    return Object.keys(options).length > 0
      ? { product_id: l.productId, quantity: l.quantity, options }
      : { product_id: l.productId, quantity: l.quantity }
  })
}

/** Wholesale orders (approved businesses only; the server checks). */
export interface WholesaleOrder {
  quoteId?: string
}

const pricingPayload = (w?: WholesaleOrder) =>
  w ? { pricing_context: 'wholesale', ...(w.quoteId ? { quote_id: w.quoteId } : {}) } : {}

export function quotePayload(
  lines: CartLine[],
  form: CheckoutForm,
  wholesale?: WholesaleOrder,
  isGift = false,
) {
  return {
    ...pricingPayload(wholesale),
    ...(isGift ? { gift: true } : {}),
    items: itemsPayload(lines),
    delivery: {
      state: form.state,
      area: form.area,
      ...(form.deliveryMethod ? { method: form.deliveryMethod } : {}),
    },
    payment_method: form.paymentMethod,
    phone: form.phone,
    // Lets a refusal for stock be recorded as lost demand (never used to price).
    visitor_id: getVisitorId(),
    contact: { name: form.name, email: form.email, phone: form.phone },
  }
}

/** Authoritative server quote (prices, delivery, POD eligibility). */
export async function fetchQuote(
  lines: CartLine[],
  form: CheckoutForm,
  wholesale?: WholesaleOrder,
  isGift = false,
): Promise<Quote> {
  if (!supabase) throw new Error('Checkout is not available in preview mode.')
  return callRpc<Quote>('quote_order', { p: quotePayload(lines, form, wholesale, isGift) })
}

export interface CheckoutResponse {
  order_number?: string
  token?: string
  payment_method?: PaymentMethod
  next?: 'redirect' | 'confirmation'
  authorization_url?: string
  error?: string
  message?: string
  errors?: ServerError[]
}

async function callCheckoutFunction(body: Record<string, unknown>): Promise<CheckoutResponse> {
  if (!supabase || !env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error('Checkout is not available in preview mode.')
  }
  const { data } = await supabase.auth.getSession()
  const response = await fetch(`${env.supabaseUrl}/functions/v1/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.supabaseAnonKey,
      Authorization: `Bearer ${data.session?.access_token ?? env.supabaseAnonKey}`,
    },
    body: JSON.stringify(body),
  })
  const json = (await response.json().catch(() => ({}))) as CheckoutResponse
  if (!response.ok && !json.error) json.error = `http_${String(response.status)}`
  return json
}

export function submitCheckout(
  lines: CartLine[],
  form: CheckoutForm,
  idempotencyKey: string,
  attribution: { visitor_id: string; referral_code: string | null },
  wholesale?: WholesaleOrder,
  gift?: Record<string, unknown>,
): Promise<CheckoutResponse> {
  return callCheckoutFunction({
    ...pricingPayload(wholesale),
    action: 'create',
    idempotency_key: idempotencyKey,
    items: itemsPayload(lines),
    contact: { name: form.name, email: form.email, phone: form.phone },
    delivery: {
      state: form.state,
      area: form.area,
      address_line1: form.addressLine1,
      address_line2: form.addressLine2,
      ...(form.deliveryMethod ? { method: form.deliveryMethod } : {}),
      waybill_terminal: form.waybillTerminal,
      notes: form.notes,
    },
    payment_method: form.paymentMethod,
    marketing_opt_in: form.marketingOptIn,
    ...(wholesale ? {} : { cart_id: getCartId() }),
    ...(gift ? { gift } : {}),
    ...attribution,
  })
}

export function retryPayment(orderNumber: string, token: string): Promise<CheckoutResponse> {
  return callCheckoutFunction({ action: 'retry_payment', order_number: orderNumber, token })
}

export interface ClientErrors {
  name?: string
  email?: string
  phone?: string
  state?: string
  area?: string
  addressLine1?: string
  waybillTerminal?: string
}
