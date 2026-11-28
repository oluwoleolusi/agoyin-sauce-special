import { Link } from 'react-router'
import { ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { business, whatsappLink, deliveryPolicy } from '../config/business'
import { stateLabel } from '../features/checkout/nigerian-states'
import { useAsync } from '../hooks/useAsync'
import { formatNaira } from '../lib/money'
import { callRpc, supabase } from '../lib/supabase'

export function AboutPage() {
  return (
    <>
      <PageHeader eyebrow="About" title="Agoyin Sauce Special">
        A premium African food brand celebrating authentic African cuisine and culinary heritage.
      </PageHeader>
      <section className="container-page max-w-3xl space-y-6 py-12 text-lg text-ink-soft">
        <p>
          Our mission is to bring authentic African cuisine to your table, and to help preserve the
          foods and culinary traditions behind it.
        </p>
        <p>
          It starts with Ewa Agoyin sauce, made with chilli peppers, palm oil, onions, salt and
          seasoning, alongside the beans and spicy oil that complete the dish.
        </p>
        <ButtonLink to="/shop" size="lg">
          Shop the range
        </ButtonLink>
      </section>
    </>
  )
}

export function WholesalePage() {
  const whatsapp = whatsappLink('Hello, I would like to ask about wholesale supply.')
  return (
    <>
      <PageHeader eyebrow="Wholesale" title="Buying for your business?">
        Restaurants, stores, caterers and event organisers can buy in larger quantities with a
        business account.
      </PageHeader>
      <section className="container-page grid max-w-5xl gap-8 py-12 md:grid-cols-2">
        <div className="space-y-4 text-ink-soft">
          <h2 className="text-2xl font-semibold">How it will work</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>Apply for a business account.</li>
            <li>Once approved, you can see wholesale prices and order in bulk.</li>
            <li>Minimum quantities apply separately to each product category.</li>
            <li>Delivery is charged separately.</li>
          </ul>
        </div>
        <div className="rounded-[var(--radius-card)] bg-cream p-6">
          <h2 className="text-xl font-semibold">Business applications are opening soon</h2>
          <p className="mt-2 text-sm text-ink-muted">
            In the meantime, get in touch to discuss your requirements.
          </p>
          <div className="mt-5">
            {whatsapp ? (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline"
              >
                Message us on WhatsApp
              </a>
            ) : (
              <ButtonLink to="/contact" variant="secondary">
                Contact us
              </ButtonLink>
            )}
          </div>
        </div>
      </section>
    </>
  )
}

export function ContactPage() {
  const whatsapp = whatsappLink('Hello Agoyin Sauce Special')
  const hasAny = Boolean(whatsapp ?? business.supportEmail ?? business.supportPhone)
  return (
    <>
      <PageHeader eyebrow="Contact" title="We’re here to help">
        Questions about products, delivery or an existing order? Reach us below.
      </PageHeader>
      <section className="container-page max-w-3xl space-y-4 py-12">
        {whatsapp && (
          <p>
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className="text-lg font-semibold text-brand-deep underline"
            >
              Chat with us on WhatsApp
            </a>
          </p>
        )}
        {business.supportPhone && <p>Phone: {business.supportPhone}</p>}
        {business.supportEmail && (
          <p>
            Email:{' '}
            <a className="underline" href={`mailto:${business.supportEmail}`}>
              {business.supportEmail}
            </a>
          </p>
        )}
        {!hasAny && (
          <Notice title="Contact details coming soon">
            Our WhatsApp, phone and email details will be published here shortly.
          </Notice>
        )}
        <p className="text-sm text-ink-muted">
          If you are contacting us about an order, please include your order number.
        </p>
      </section>
    </>
  )
}

interface DeliveryOptions {
  zones: {
    code: string
    name: string
    description: string | null
    states: string[]
    fee_kobo: number | null
    requires_confirmation: boolean
    delivery_method: 'doorstep' | 'waybill'
    transit_min: number | null
    transit_max: number | null
    transit_unit: 'hours' | 'working_days' | null
  }[]
  areas: { state: string; area_label: string; status: string }[]
}

export function DeliveryPage() {
  const options = useAsync(async () => {
    if (!supabase) return null
    return callRpc<DeliveryOptions>('list_delivery_options')
  }, [])

  return (
    <>
      <PageHeader eyebrow="Delivery & payment" title="Delivery information">
        Delivery is charged separately from product prices. Your exact fee is shown at checkout
        before you pay.
      </PageHeader>
      <section className="container-page max-w-3xl space-y-8 py-12">
        {options.status === 'loading' && <Spinner />}
        {options.data && (
          <div>
            <h2 className="text-2xl font-semibold">Delivery fees</h2>
            <ul className="mt-4 divide-y divide-stone rounded-[var(--radius-card)] border border-stone">
              {options.data.zones.map((z) => (
                <li key={z.code} className="flex flex-wrap justify-between gap-2 p-4">
                  <span>
                    <span className="font-semibold text-ink">{z.name}</span>
                    {z.description && (
                      <span className="block text-sm text-ink-muted">{z.description}</span>
                    )}
                    {z.transit_min != null && z.transit_max != null && (
                      <span className="block text-sm text-ink-muted">
                        {z.delivery_method === 'doorstep' ? 'Doorstep' : 'Waybill'}, usually{' '}
                        {z.transit_min}–{z.transit_max}{' '}
                        {z.transit_unit === 'hours' ? 'hours' : 'working days'}
                      </span>
                    )}
                    {z.states.length > 0 && (
                      <span className="block text-sm text-ink-muted">
                        {z.states.map(stateLabel).join(', ')}
                      </span>
                    )}
                  </span>
                  <span className="font-semibold text-ink">
                    {z.fee_kobo != null ? formatNaira(z.fee_kobo) : 'On request'}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-ink-muted">
              For other destinations, please{' '}
              <Link to="/contact" className="underline">
                contact us
              </Link>{' '}
              for a delivery quote.
            </p>
          </div>
        )}
        {options.data === null && options.status === 'ready' && (
          <Notice>Delivery fees are calculated at checkout from your state and area.</Notice>
        )}
        <div className="space-y-2 text-ink-soft">
          <h2 className="text-2xl font-semibold">How we deliver</h2>
          <ul className="list-disc space-y-1 pl-5">
            {deliveryPolicy.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>
            Kitchen Power sauce, ordered by the litre, is made to order: production takes 3–5
            working days after payment is confirmed, and delivery starts once production is
            complete.
          </p>
          <p>
            We will contact you to confirm dispatch timing. Delivery dates are not guaranteed until
            confirmed.
          </p>
        </div>
        <div className="space-y-2 text-ink-soft">
          <h2 className="text-2xl font-semibold">Payment</h2>
          <p>
            Pay securely online through Paystack. Pay on Delivery is available for deliveries in
            Lagos, with or without an account.
          </p>
        </div>
      </section>
    </>
  )
}

export function PolicyPlaceholderPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <section className="container-page max-w-3xl py-12">
        <Notice title="This policy is being prepared">
          It will be published here before the store launches. If you have a question in the
          meantime, please{' '}
          <Link to="/contact" className="underline">
            contact us
          </Link>
          .
        </Notice>
      </section>
    </>
  )
}
