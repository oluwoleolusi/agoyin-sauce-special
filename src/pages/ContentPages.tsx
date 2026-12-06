import { Link } from 'react-router'
import { ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { business, whatsappLink, deliveryPolicy } from '../config/business'
import { imageSrcSet, imageUrl, siteImages } from '../config/siteImages'
import { stateLabel } from '../features/checkout/nigerian-states'
import { useAsync } from '../hooks/useAsync'
import { formatNaira } from '../lib/money'
import { callRpc, supabase } from '../lib/supabase'

export function AboutPage() {
  const lead = siteImages.aboutLeadDesktop
  return (
    <>
      <PageHeader eyebrow="About" title="Agoyin Sauce Special">
        A premium African food brand celebrating authentic African cuisine and culinary heritage.
      </PageHeader>
      <div className="container-page pt-8 sm:pt-10">
        <picture>
          <source
            media="(min-width: 640px)"
            srcSet={imageSrcSet(lead)}
            sizes="(min-width: 1152px) 1088px, 100vw"
          />
          <img
            src={imageUrl(siteImages.aboutLeadMobile)}
            srcSet={imageSrcSet(siteImages.aboutLeadMobile)}
            sizes="100vw"
            width={siteImages.aboutLeadMobile.width}
            height={siteImages.aboutLeadMobile.height}
            alt={lead.alt}
            decoding="async"
            className="aspect-[4/3] w-full rounded-[2rem] object-cover sm:aspect-[2/1]"
          />
        </picture>
      </div>
      <section className="container-page max-w-3xl space-y-6 pt-12 text-lg text-ink-soft">
        <p>
          Our mission is to bring authentic African cuisine to your table, and to help preserve the
          foods and culinary traditions behind it.
        </p>
        <p>
          It starts with Ewa Agoyin sauce, made with chilli peppers, palm oil, onions, salt and
          seasoning, alongside the beans and spicy oil that complete the dish.
        </p>
      </section>
      <section className="container-page grid max-w-5xl items-center gap-8 pt-14 md:grid-cols-2 md:gap-12">
        <SiteImg
          image={siteImages.aboutCraft}
          sizes="(min-width: 768px) 460px, 100vw"
          className="aspect-[4/5] w-full rounded-[2rem] object-cover"
        />
        <div className="space-y-4 text-lg text-ink-soft">
          <h2 className="text-3xl font-semibold">Deep, dark and slow-fried</h2>
          <p>
            Agoyin sauce takes its colour and flavour from peppers and onions fried down in palm oil
            until the sauce turns dark and rich. It is meant to be spooned generously over soft
            beans, never stirred in.
          </p>
          <p>Our ready-to-eat sauce brings that taste home in about a minute.</p>
        </div>
      </section>
      <section className="container-page grid max-w-5xl items-center gap-8 pt-14 pb-12 md:grid-cols-2 md:gap-12">
        <SiteImg
          image={siteImages.aboutCulture}
          sizes="(min-width: 768px) 460px, 100vw"
          className="aspect-[3/2] w-full rounded-[2rem] object-cover md:order-2"
        />
        <div className="space-y-4 text-lg text-ink-soft">
          <h2 className="text-3xl font-semibold">A Lagos street-food classic</h2>
          <p>
            Ewa Agoyin is one of Lagos’s best-loved street foods: soft, mashed beans with a spicy
            pepper sauce, often eaten early in the day with fresh bread or fried plantain.
          </p>
          <p>We want it to be easy to enjoy wherever you are.</p>
          <ButtonLink to="/shop" size="lg">
            Shop the range
          </ButtonLink>
        </div>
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
      <section className="container-page grid max-w-5xl items-center gap-8 py-12 md:grid-cols-2 md:gap-12">
        <SiteImg
          image={siteImages.cateringWide}
          sizes="(min-width: 1024px) 460px, (min-width: 768px) 45vw, 100vw"
          className="aspect-[3/2] w-full rounded-[2rem] object-cover"
        />
        <div className="space-y-4 text-ink-soft">
          <h2 className="text-2xl font-semibold">How it will work</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>Apply for a business account.</li>
            <li>Once approved, you can see wholesale prices and order in bulk.</li>
            <li>Minimum quantities apply separately to each product category.</li>
            <li>Delivery is charged separately.</li>
          </ul>
        </div>
      </section>
      <section className="container-page max-w-5xl pb-12">
        <div className="rounded-[var(--radius-card)] bg-cream p-6 sm:p-8">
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

interface DeliveryBand {
  max_weight_grams: number | null
  fee_kobo: number
}

interface DeliveryOptions {
  zones: {
    code: string
    name: string
    description: string | null
    states: string[]
    services: {
      method: 'doorstep' | 'waybill'
      transit_min: number | null
      transit_max: number | null
      transit_unit: 'hours' | 'working_days' | null
      max_weight_grams: number | null
      bands: DeliveryBand[]
    }[]
  }[]
  areas: { state: string; area_label: string; status: string; zone_code: string | null }[]
}

const kg = (grams: number) => `${String(Math.round(grams / 100) / 10)} kg`

function bandLabel(band: DeliveryBand, previous: DeliveryBand | undefined): string {
  if (band.max_weight_grams === null) {
    return previous?.max_weight_grams ? `Over ${kg(previous.max_weight_grams)}` : 'Any weight'
  }
  return previous?.max_weight_grams
    ? `Over ${kg(previous.max_weight_grams)}, up to ${kg(band.max_weight_grams)}`
    : `Up to ${kg(band.max_weight_grams)}`
}

export function DeliveryPage() {
  const options = useAsync(async () => {
    if (!supabase) return null
    return callRpc<DeliveryOptions>('list_delivery_options')
  }, [])

  // Only categories with a published fee are listed; destinations without an
  // approved online rate are quoted on request.
  const priced = (options.data?.zones ?? [])
    .map((z) => ({ ...z, services: z.services.filter((s) => s.bands.length > 0) }))
    .filter((z) => z.services.length > 0)

  return (
    <>
      <PageHeader eyebrow="Delivery & payment" title="Delivery information">
        Delivery is charged separately from product prices. Your fee is shown at checkout before you
        pay, or quoted to you first where it cannot be priced online.
      </PageHeader>
      <section className="container-page max-w-3xl space-y-8 py-12">
        {options.status === 'loading' && <Spinner />}
        {options.data && (
          <div>
            <h2 className="text-2xl font-semibold">Delivery fees</h2>
            <ul className="mt-4 divide-y divide-stone rounded-[var(--radius-card)] border border-stone">
              {priced.map((z) => {
                const areas = (options.data?.areas ?? []).filter(
                  (a) => a.zone_code === z.code && a.status === 'serviceable',
                )
                return (
                  <li key={z.code} className="space-y-2 p-4">
                    <p className="font-semibold text-ink">
                      {[z.states.map(stateLabel).join(', '), ...areas.map((a) => a.area_label)]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    {z.services.map((s) => (
                      <div key={s.method} className="text-sm">
                        <p className="text-ink-muted">
                          {s.method === 'doorstep'
                            ? 'Doorstep delivery'
                            : 'Waybill to your chosen terminal'}
                          {s.transit_min != null && s.transit_max != null && (
                            <>
                              , usually {s.transit_min}–{s.transit_max}{' '}
                              {s.transit_unit === 'hours' ? 'hours' : 'working days'}
                            </>
                          )}
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {s.bands.map((b, i) => (
                            <li
                              key={String(b.max_weight_grams)}
                              className="flex justify-between gap-4"
                            >
                              <span>
                                {s.bands.length > 1 ? bandLabel(b, s.bands[i - 1]) : 'Flat fee'}
                              </span>
                              <span className="font-semibold text-ink">
                                {formatNaira(b.fee_kobo)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {s.max_weight_grams !== null && (
                          <p className="mt-1 text-ink-muted">
                            Orders over {kg(s.max_weight_grams)} are quoted individually.
                          </p>
                        )}
                      </div>
                    ))}
                  </li>
                )
              })}
              <li className="p-4">
                <p className="font-semibold text-ink">Heavier orders and anything else</p>
                <p className="text-sm text-ink-muted">
                  Interstate orders go by waybill to the terminal or park you choose, usually 3–5
                  working days. Where the fee is not shown at checkout (for example, orders over the
                  weight limit),{' '}
                  <Link to="/contact" className="underline">
                    contact us
                  </Link>{' '}
                  for a delivery quote before paying.
                </p>
              </li>
            </ul>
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
          <p>Interstate fees depend on your destination and the estimated weight of your order.</p>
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
            Lagos, Mowe and Redemption Camp, with or without an account. Pay on Delivery orders are
            paid in full at delivery; quantities cannot be changed at the door.
          </p>
          <p>
            Kitchen Power sauce is online payment only, so orders that include it must be paid
            online.
          </p>
          <p>
            See{' '}
            <Link to="/returns" className="underline">
              Returns &amp; refunds
            </Link>{' '}
            for cancellations, damaged items and returns.
          </p>
        </div>
      </section>
    </>
  )
}
