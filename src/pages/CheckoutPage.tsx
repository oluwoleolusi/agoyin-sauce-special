import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { whatsappLink } from '../config/business'
import { checkoutAttribution } from '../features/attribution/attribution'
import { useAuth } from '../features/auth/auth-context'
import { useCart } from '../features/cart/cart-context'
import { priceCart } from '../features/cart/pricing'
import { leadTimeLabel } from '../features/catalogue/format'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import {
  fetchQuote,
  submitCheckout,
  type CheckoutForm,
  type ClientErrors,
  type Quote,
  type ServerError,
} from '../features/checkout/checkout-api'
import { NIGERIAN_STATES, stateLabel } from '../features/checkout/nigerian-states'
import { fieldForServerError, validateCheckoutForm } from '../features/checkout/validation'
import { rememberOrderToken } from '../features/orders/order-tokens'
import { useAsync } from '../hooks/useAsync'
import { formatNaira } from '../lib/money'
import { readJson, removeKey, writeJson } from '../lib/storage'
import { callRpc, supabase } from '../lib/supabase'

const KEY_STORAGE = 'agoyin.checkout-key.v1'

const emptyForm: CheckoutForm = {
  name: '',
  email: '',
  phone: '',
  state: '',
  area: '',
  addressLine1: '',
  addressLine2: '',
  deliveryMethod: '',
  waybillTerminal: '',
  notes: '',
  paymentMethod: 'paystack',
  marketingOptIn: false,
}

const podReasons: Record<string, string> = {
  zone_not_enabled:
    'Pay on Delivery is available in Lagos, Mowe and Redemption Camp. Please pay online for this location.',
  product_not_eligible:
    'This order includes Kitchen Power sauce, which is made to order and must be paid online, so Pay on Delivery is not available.',
  restricted: 'Pay on Delivery is not available for this order. Please pay online.',
}

const methodNames: Record<string, string> = {
  doorstep: 'Doorstep delivery',
  waybill: 'Waybill to your chosen terminal',
}

function transitLabel(delivery: {
  method: string | null
  transit_min: number | null
  transit_max: number | null
  transit_unit: string | null
}): string | null {
  if (delivery.transit_min === null || delivery.transit_max === null) return null
  const range = `${String(delivery.transit_min)}–${String(delivery.transit_max)}`
  const unit = delivery.transit_unit === 'hours' ? 'hours' : 'working days'
  return delivery.method === 'doorstep'
    ? `Doorstep delivery, usually within ${range} ${unit}.`
    : `Sent by waybill for pickup at your chosen terminal, usually within ${range} ${unit}.`
}

/** One key per checkout attempt; reused on resubmission so no duplicate order is created. */
function checkoutKey(): string {
  const existing = readJson<string>(KEY_STORAGE)
  if (existing) return existing
  const key = crypto.randomUUID()
  writeJson(KEY_STORAGE, key)
  return key
}

function Field({
  label,
  error,
  hint,
  children,
  id,
}: {
  label: string
  error?: string
  hint?: string
  children: ReactNode
  id: string
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-brand-deep">
          {error}
        </p>
      )}
    </div>
  )
}

const inputClass =
  'w-full rounded-xl border border-ink/15 bg-white px-4 py-3 text-base text-ink placeholder:text-ink-muted/60 focus:border-ink focus:ring-2 focus:ring-ink/25 focus:outline-none aria-[invalid=true]:border-brand'

export function CheckoutPage() {
  const cart = useCart()
  const auth = useAuth()
  const navigate = useNavigate()
  const { status, catalogue } = useCatalogue()
  const ids = { base: useId() }
  const id = (name: string) => `${ids.base}-${name}`

  const [form, setForm] = useState<CheckoutForm>(() => ({
    ...emptyForm,
    email: auth.session?.user.email ?? '',
  }))
  const [touched, setTouched] = useState(false)
  const [serverErrors, setServerErrors] = useState<ServerError[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const deliveryOptions = useAsync(async () => {
    if (!supabase) return { areas: [] as { state: string; area_label: string; status: string }[] }
    return callRpc<{ areas: { state: string; area_label: string; status: string }[] }>(
      'list_delivery_options',
    )
  }, [])

  const set = <K extends keyof CheckoutForm>(key: K, value: CheckoutForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
  }

  // Authoritative quote, refreshed (debounced) when inputs that affect price change.
  const [latestQuote, setQuote] = useState<Quote | null>(null)
  const [quoteError, setQuoteError] = useState<string | null>(null)
  const quoteInputs = JSON.stringify([
    cart.lines,
    form.state,
    form.area,
    form.deliveryMethod,
    form.paymentMethod,
    form.phone,
  ])
  const canQuote =
    Boolean(supabase) &&
    cart.lines.length > 0 &&
    Boolean(form.state) &&
    form.area.trim().length >= 2
  const quote = canQuote ? latestQuote : null
  useEffect(() => {
    if (!canQuote) return
    let active = true
    const timer = window.setTimeout(() => {
      fetchQuote(cart.lines, form)
        .then((q) => {
          if (!active) return
          setQuote(q)
          setQuoteError(null)
          if (form.paymentMethod === 'pay_on_delivery' && !q.payment_options.pay_on_delivery) {
            setForm((f) => ({ ...f, paymentMethod: 'paystack' }))
          }
          // Drop a chosen method the new destination does not offer.
          const offered = q.delivery_methods.filter((m) => m.status === 'serviceable')
          if (form.deliveryMethod && !offered.some((m) => m.method === form.deliveryMethod)) {
            setForm((f) => ({ ...f, deliveryMethod: '' }))
          }
        })
        .catch((e: unknown) => {
          if (active) setQuoteError(e instanceof Error ? e.message : 'Could not calculate totals')
        })
    }, 400)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- quoteInputs captures the relevant fields
  }, [quoteInputs])

  const deliveryMethod = quote?.delivery?.method ?? null
  const clientErrors: ClientErrors = useMemo(
    () => (touched ? validateCheckoutForm(form, deliveryMethod) : {}),
    [touched, form, deliveryMethod],
  )
  const fieldErrors: ClientErrors = { ...clientErrors }
  for (const e of serverErrors) {
    const field = fieldForServerError(e.field)
    if (field) fieldErrors[field] ??= e.message
  }
  const generalErrors = [
    ...serverErrors.filter((e) => !fieldForServerError(e.field)),
    ...(quote?.errors ?? []).filter(
      (e) =>
        ![
          'delivery_required',
          'delivery_not_available_online',
          'delivery_method_required',
          'invalid_delivery_method',
        ].includes(e.code),
    ),
  ].filter((e, i, all) => all.findIndex((x) => x.code === e.code && x.message === e.message) === i)

  if (cart.lines.length === 0) {
    return (
      <>
        <PageHeader title="Checkout" />
        <div className="container-page py-14">
          <p className="text-ink-muted">Your cart is empty.</p>
          <ButtonLink to="/shop" className="mt-6">
            Shop products
          </ButtonLink>
        </div>
      </>
    )
  }
  if (status !== 'ready') return <Spinner label="Preparing checkout" />

  const estimate = priceCart(cart.lines, catalogue.products)
  const areas = (deliveryOptions.data?.areas ?? []).filter((a) => a.state === form.state)
  const podAvailable = quote?.payment_options.pay_on_delivery ?? false
  const podReason = quote ? podReasons[quote.payment_options.pay_on_delivery_reason] : null
  const offeredMethods = (quote?.delivery_methods ?? []).filter((m) => m.status === 'serviceable')
  const quoteNeeded = quote?.errors.find((e) => e.code === 'delivery_not_available_online')
  const support = whatsappLink('Hello, I need help with my order.')

  async function onSubmit(event: { preventDefault: () => void }) {
    event.preventDefault()
    setTouched(true)
    setSubmitError(null)
    if (Object.keys(validateCheckoutForm(form, deliveryMethod)).length > 0) return
    setSubmitting(true)
    try {
      const result = await submitCheckout(cart.lines, form, checkoutKey(), checkoutAttribution())
      if (result.errors?.length) {
        setServerErrors(result.errors)
        return
      }
      if (!result.order_number || !result.token) {
        setSubmitError(
          result.error === 'payments_unavailable'
            ? 'Online payment is not available yet. Please try again later.'
            : 'We could not place your order. Please try again.',
        )
        return
      }
      rememberOrderToken(result.order_number, result.token)
      removeKey(KEY_STORAGE)
      cart.clear()
      if (result.next === 'redirect' && result.authorization_url) {
        window.location.assign(result.authorization_url)
        return
      }
      void navigate(`/order/${result.order_number}?token=${result.token}`)
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'We could not place your order.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHeader title="Checkout">
        No account needed. We only ask for what we need to deliver your order.
      </PageHeader>
      <form
        noValidate
        onSubmit={(e) => void onSubmit(e)}
        className="container-page grid gap-10 py-10 lg:grid-cols-[1fr_24rem]"
      >
        <div className="space-y-10">
          {!supabase && (
            <Notice tone="warning" title="Checkout is disabled in preview mode">
              The store backend is not connected yet, so orders cannot be placed.
            </Notice>
          )}

          <fieldset className="space-y-4">
            <legend className="font-display text-2xl font-semibold text-ink">Your details</legend>
            <Field id={id('name')} label="Full name" error={fieldErrors.name}>
              <input
                id={id('name')}
                className={inputClass}
                autoComplete="name"
                value={form.name}
                aria-invalid={Boolean(fieldErrors.name)}
                onChange={(e) => {
                  set('name', e.target.value)
                }}
              />
            </Field>
            <Field
              id={id('email')}
              label="Email"
              error={fieldErrors.email}
              hint="For your order confirmation and payment receipt."
            >
              <input
                id={id('email')}
                type="email"
                className={inputClass}
                autoComplete="email"
                value={form.email}
                aria-invalid={Boolean(fieldErrors.email)}
                onChange={(e) => {
                  set('email', e.target.value)
                }}
              />
            </Field>
            <Field
              id={id('phone')}
              label="Phone number"
              error={fieldErrors.phone}
              hint="Our dispatch rider uses this to coordinate your delivery."
            >
              <input
                id={id('phone')}
                type="tel"
                inputMode="tel"
                className={inputClass}
                autoComplete="tel"
                placeholder="0803 123 4567"
                value={form.phone}
                aria-invalid={Boolean(fieldErrors.phone)}
                onChange={(e) => {
                  set('phone', e.target.value)
                }}
              />
            </Field>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="font-display text-2xl font-semibold text-ink">
              Delivery address
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={id('state')} label="State" error={fieldErrors.state}>
                <select
                  id={id('state')}
                  className={inputClass}
                  value={form.state}
                  autoComplete="address-level1"
                  aria-invalid={Boolean(fieldErrors.state)}
                  onChange={(e) => {
                    set('state', e.target.value)
                  }}
                >
                  <option value="">Choose state</option>
                  {NIGERIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {stateLabel(s)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={id('area')} label="Area / town" error={fieldErrors.area}>
                <input
                  id={id('area')}
                  className={inputClass}
                  list={id('areas')}
                  autoComplete="address-level2"
                  value={form.area}
                  aria-invalid={Boolean(fieldErrors.area)}
                  onChange={(e) => {
                    set('area', e.target.value)
                  }}
                />
                <datalist id={id('areas')}>
                  {areas.map((a) => (
                    <option key={a.area_label} value={a.area_label} />
                  ))}
                </datalist>
              </Field>
            </div>
            <Field
              id={id('line1')}
              label={deliveryMethod === 'waybill' ? 'Your address' : 'Street address'}
              error={fieldErrors.addressLine1}
            >
              <input
                id={id('line1')}
                className={inputClass}
                autoComplete="address-line1"
                value={form.addressLine1}
                aria-invalid={Boolean(fieldErrors.addressLine1)}
                onChange={(e) => {
                  set('addressLine1', e.target.value)
                }}
              />
            </Field>
            <Field id={id('line2')} label="Apartment, landmark (optional)">
              <input
                id={id('line2')}
                className={inputClass}
                autoComplete="address-line2"
                value={form.addressLine2}
                onChange={(e) => {
                  set('addressLine2', e.target.value)
                }}
              />
            </Field>
            {deliveryMethod === 'waybill' && (
              <Field
                id={id('terminal')}
                label="Waybill terminal or park"
                error={fieldErrors.waybillTerminal}
                hint="Orders outside Lagos are sent by waybill. Tell us the terminal or motor park in your town where you will collect it."
              >
                <input
                  id={id('terminal')}
                  className={inputClass}
                  value={form.waybillTerminal}
                  aria-invalid={Boolean(fieldErrors.waybillTerminal)}
                  onChange={(e) => {
                    set('waybillTerminal', e.target.value)
                  }}
                />
              </Field>
            )}
            {offeredMethods.length > 1 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-ink">Delivery method</legend>
                {offeredMethods.map((m) => (
                  <label
                    key={m.method}
                    className="flex cursor-pointer items-start gap-3 rounded-2xl border border-ink/15 p-4 has-[:checked]:border-ink"
                  >
                    <input
                      type="radio"
                      name="delivery-method"
                      className="mt-1 accent-brand"
                      checked={form.deliveryMethod === m.method}
                      onChange={() => {
                        set('deliveryMethod', m.method)
                      }}
                    />
                    <span className="flex-1">
                      <span className="flex justify-between gap-3 font-semibold text-ink">
                        <span>{methodNames[m.method]}</span>
                        {m.fee_kobo !== null && <span>{formatNaira(m.fee_kobo)}</span>}
                      </span>
                      {transitLabel(m) && (
                        <span className="text-sm text-ink-muted">{transitLabel(m)}</span>
                      )}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            {quote?.delivery?.status === 'serviceable' &&
              offeredMethods.length <= 1 &&
              transitLabel(quote.delivery) && (
                <Notice tone="info">{transitLabel(quote.delivery)}</Notice>
              )}
            <Field id={id('notes')} label="Delivery notes (optional)">
              <textarea
                id={id('notes')}
                rows={2}
                className={inputClass}
                value={form.notes}
                onChange={(e) => {
                  set('notes', e.target.value)
                }}
              />
            </Field>
            {quoteNeeded && (
              <Notice tone="warning" title="Delivery quote needed">
                {quoteNeeded.reason === 'over_max_weight'
                  ? 'This order is heavier than we can price online for this destination.'
                  : 'We cannot price delivery to this location online yet.'}{' '}
                {support ? (
                  <a
                    href={support}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline"
                  >
                    Message us on WhatsApp
                  </a>
                ) : (
                  <Link to="/contact" className="font-semibold underline">
                    Contact us
                  </Link>
                )}{' '}
                for a delivery quote.
              </Notice>
            )}
            {quote?.delivery?.requires_confirmation && (
              <Notice tone="info">
                We will confirm the delivery arrangements for this destination with you before
                dispatch.
              </Notice>
            )}
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="font-display text-2xl font-semibold text-ink">Payment</legend>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-ink/15 p-4 has-[:checked]:border-ink">
              <input
                type="radio"
                name="payment"
                className="mt-1 accent-brand"
                checked={form.paymentMethod === 'paystack'}
                onChange={() => {
                  set('paymentMethod', 'paystack')
                }}
              />
              <span>
                <span className="block font-semibold text-ink">Pay online with Paystack</span>
                <span className="text-sm text-ink-muted">
                  You will be taken to Paystack’s secure page to pay.
                </span>
              </span>
            </label>
            <label
              className={`flex items-start gap-3 rounded-2xl border border-ink/15 p-4 has-[:checked]:border-ink ${podAvailable ? 'cursor-pointer' : 'opacity-60'}`}
            >
              <input
                type="radio"
                name="payment"
                className="mt-1 accent-brand"
                disabled={!podAvailable}
                checked={form.paymentMethod === 'pay_on_delivery'}
                onChange={() => {
                  set('paymentMethod', 'pay_on_delivery')
                }}
              />
              <span>
                <span className="block font-semibold text-ink">Pay on Delivery</span>
                <span className="text-sm text-ink-muted">
                  {podAvailable
                    ? 'Pay the full order amount when it arrives. Once dispatched, quantities cannot be reduced or exchanged at the door.'
                    : (podReason ??
                      'Available for delivery in Lagos, Mowe and Redemption Camp. Enter your address to check.')}
                </span>
              </span>
            </label>
          </fieldset>

          <label className="flex items-start gap-3 text-sm text-ink-soft">
            <input
              type="checkbox"
              className="mt-0.5 accent-brand"
              checked={form.marketingOptIn}
              onChange={(e) => {
                set('marketingOptIn', e.target.checked)
              }}
            />
            <span>
              Send me occasional news and offers by email (optional). You can unsubscribe at any
              time. Emails about your order are sent either way. See our{' '}
              <Link to="/privacy" className="underline">
                Privacy Policy
              </Link>
              .
            </span>
          </label>
        </div>

        <aside className="h-fit space-y-4 rounded-[var(--radius-card)] bg-cream p-6 lg:sticky lg:top-28">
          <h2 className="text-xl font-semibold">Order summary</h2>
          <ul className="space-y-2 text-sm">
            {(quote?.lines.length
              ? quote.lines.map((l) => ({
                  key: `${l.product_id}|${l.option_key}`,
                  name: l.name,
                  options: l.options.map((o) => `${o.label}: ${o.value_label}`),
                  qty: l.quantity,
                  unit: l.unit_label,
                  total: l.line_total_kobo,
                }))
              : estimate.lines.map((l) => ({
                  key: l.key,
                  name: l.product.name,
                  options: l.options.map((o) => `${o.label}: ${o.valueLabel}`),
                  qty: l.quantity,
                  unit: l.product.unitLabel,
                  total: l.lineTotalKobo,
                }))
            ).map((l) => (
              <li key={l.key} className="flex justify-between gap-4">
                <span>
                  {l.name}{' '}
                  <span className="text-ink-muted">
                    {l.unit === 'litre' ? `· ${String(l.qty)} L` : `× ${String(l.qty)}`}
                  </span>
                  {l.options.map((o) => (
                    <span key={o} className="block text-xs text-ink-muted">
                      {o}
                    </span>
                  ))}
                </span>
                <span className="font-semibold text-ink">{formatNaira(l.total)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-2 border-t border-sand pt-4 text-sm">
            <div className="flex justify-between">
              <dt>Products</dt>
              <dd className="font-semibold text-ink">
                {formatNaira(quote?.subtotal_kobo ?? estimate.subtotalKobo)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Discounts</dt>
              <dd className="font-semibold text-ink">
                {quote && quote.discount_kobo > 0 ? `−${formatNaira(quote.discount_kobo)}` : 'None'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>
                Delivery
                {quote?.delivery?.method ? ` (${methodNames[quote.delivery.method] ?? ''})` : ''}
              </dt>
              <dd className="font-semibold text-ink">
                {quote?.delivery_fee_kobo != null
                  ? formatNaira(quote.delivery_fee_kobo)
                  : quoteNeeded
                    ? 'Quote needed'
                    : offeredMethods.length > 1
                      ? 'Choose a method'
                      : 'Enter your address'}
              </dd>
            </div>
            <div className="flex justify-between border-t border-sand pt-3 text-base">
              <dt className="font-semibold text-ink">Total</dt>
              <dd className="font-bold text-ink">
                {quote?.total_kobo != null ? formatNaira(quote.total_kobo) : '—'}
              </dd>
            </div>
          </dl>
          {(quote?.production ?? estimate.production) && (
            <p className="text-xs text-ink-muted">
              {leadTimeLabel(
                quote?.production
                  ? {
                      minDays: quote.production.min_working_days,
                      maxDays: quote.production.max_working_days,
                    }
                  : estimate.production,
              )}
            </p>
          )}
          <p className="text-xs text-ink-muted">
            We will confirm dispatch timing with you. Delivery dates are not guaranteed until
            confirmed. By placing an order you agree to our{' '}
            <Link to="/terms" className="underline">
              Terms &amp; Conditions
            </Link>{' '}
            and{' '}
            <Link to="/returns" className="underline">
              Returns &amp; refunds
            </Link>{' '}
            policy.
          </p>
          {quoteError && <Notice tone="error">{quoteError}</Notice>}
          {generalErrors.map((e) => (
            <Notice key={`${e.code}${e.message}`} tone="error">
              {e.message}
            </Notice>
          ))}
          {submitError && <Notice tone="error">{submitError}</Notice>}
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={!supabase || submitting || !quote?.ok}
          >
            {submitting
              ? 'Placing order…'
              : form.paymentMethod === 'paystack'
                ? 'Continue to payment'
                : 'Place order'}
          </Button>
          {support && (
            <p className="text-center text-xs text-ink-muted">
              Need help?{' '}
              <a
                href={support}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline"
              >
                Chat with us on WhatsApp
              </a>
            </p>
          )}
        </aside>
      </form>
    </>
  )
}
