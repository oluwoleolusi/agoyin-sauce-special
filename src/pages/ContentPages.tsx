import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Spark, Sticker } from '../components/Brand'
import { ButtonLink } from '../components/Button'
import { buttonClasses } from '../components/buttonClasses'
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
      <PageHeader
        eyebrow="Our story"
        title={
          <>
            Agoyin Sauce <span className="accent text-gold">Special</span>
          </>
        }
        tone="ink"
      >
        A premium African food brand celebrating authentic African cuisine and culinary heritage.
      </PageHeader>
      <div className="relative bg-ink">
        <div className="relative container-page pb-0">
          <picture>
            <source
              media="(min-width: 640px)"
              srcSet={imageSrcSet(lead)}
              sizes="(min-width: 1344px) 1264px, 100vw"
            />
            <img
              src={imageUrl(siteImages.aboutLeadMobile)}
              srcSet={imageSrcSet(siteImages.aboutLeadMobile)}
              sizes="100vw"
              width={siteImages.aboutLeadMobile.width}
              height={siteImages.aboutLeadMobile.height}
              alt={lead.alt}
              decoding="async"
              className="relative z-10 aspect-[4/3] w-full rounded-t-[2.5rem] object-cover sm:aspect-[2/1]"
            />
          </picture>
        </div>
      </div>

      <section className="container-page grid gap-10 py-20 sm:py-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-20">
        <p className="flex items-start gap-3 eyebrow text-brand-deep">
          <span aria-hidden="true" className="mt-1.5 h-0.5 w-8 bg-current" />
          Our mission
        </p>
        <div>
          <p className="accent text-[clamp(1.9rem,3.6vw,3rem)] leading-[1.1] text-ink">
            Our mission is to bring authentic African cuisine to your table, and to help preserve
            the foods and culinary traditions behind it.
          </p>
          <p className="mt-8 max-w-2xl text-lg text-ink-soft">
            It starts with Ewa Agoyin sauce, made with chilli peppers, palm oil, onions, salt and
            seasoning, alongside the beans and spicy oil that complete the dish.
          </p>
        </div>
      </section>

      <section className="on-dark bg-cocoa text-cream">
        <div className="container-page grid items-center gap-12 py-20 sm:py-28 md:grid-cols-2 lg:gap-20">
          <SiteImg
            image={siteImages.aboutCraft}
            sizes="(min-width: 1344px) 600px, (min-width: 768px) 45vw, 100vw"
            className="mx-auto aspect-[4/5] w-full max-w-md rounded-t-full rounded-b-[2rem] object-cover md:max-w-none"
          />
          <div className="space-y-5 text-lg text-cream/85">
            <h2 className="text-headline text-cream">
              Deep, dark and <span className="accent text-gold">slow-fried</span>
            </h2>
            <p>
              Agoyin sauce takes its colour and flavour from peppers and onions fried down in palm
              oil until the sauce turns dark and rich. It is meant to be spooned generously over
              soft beans, never stirred in.
            </p>
            <p>Our ready-to-eat sauce brings that taste home in about a minute.</p>
          </div>
        </div>
      </section>

      <section className="container-page grid items-center gap-12 py-20 sm:py-28 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-20">
        <div className="space-y-5 text-lg text-ink-soft">
          <h2 className="text-headline">A Lagos street-food classic</h2>
          <p>
            Ewa Agoyin is one of Lagos’s best-loved street foods: soft, mashed beans with a spicy
            pepper sauce, often eaten early in the day with fresh bread or fried plantain.
          </p>
          <p>We want it to be easy to enjoy wherever you are.</p>
          <ButtonLink to="/shop" size="lg" className="mt-3">
            Shop the range
          </ButtonLink>
        </div>
        <div className="relative">
          <SiteImg
            image={siteImages.aboutCulture}
            sizes="(min-width: 1344px) 680px, (min-width: 768px) 52vw, 100vw"
            className="aspect-[3/2] w-full rounded-tl-[6rem] rounded-tr-[1.5rem] rounded-br-[6rem] rounded-bl-[1.5rem] object-cover"
          />
          <Sticker className="absolute -top-8 -right-2 w-28 rotate-[9deg] sm:w-32">
            Ready in about a minute
          </Sticker>
        </div>
      </section>
    </>
  )
}

export function WholesalePage() {
  const whatsapp = whatsappLink('Hello, I would like to ask about wholesale supply.')
  const steps = [
    'Apply for a business account.',
    'Once approved, you can see wholesale prices and order in bulk.',
    'Minimum quantities apply separately to each product category.',
    'Delivery is charged separately.',
  ]
  return (
    <>
      <PageHeader
        eyebrow="Wholesale"
        title={
          <>
            Buying for your <span className="accent text-gold">business?</span>
          </>
        }
        tone="ink"
        aside={
          <SiteImg
            image={siteImages.cateringWide}
            sizes="(min-width: 1344px) 560px, (min-width: 1024px) 42vw, 100vw"
            eager
            className="aspect-[3/2] w-full rounded-tl-[6rem] rounded-tr-[1.5rem] rounded-br-[6rem] rounded-bl-[1.5rem] object-cover"
          />
        }
      >
        Restaurants, stores, caterers and event organisers can buy in larger quantities with a
        business account.
      </PageHeader>

      <section className="container-page grid gap-12 py-20 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-20">
        <h2 className="text-headline">How it will work</h2>
        <ol className="space-y-3">
          {steps.map((step, i) => (
            <li
              key={step}
              className="flex items-center gap-5 rounded-[var(--radius-card)] bg-stone p-5 sm:p-6"
            >
              <span className="text-4xl leading-none font-extrabold tracking-tighter text-brand">
                0{i + 1}
              </span>
              <span className="text-lg text-ink">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="container-page pb-20 sm:pb-24">
        <div className="grid overflow-hidden rounded-[2rem] bg-gold md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <SiteImg
            image={siteImages.cateringSquare}
            sizes="(min-width: 768px) 50vw, 100vw"
            className="aspect-[4/3] size-full object-cover md:aspect-auto"
          />
          <div className="p-7 sm:p-10 lg:p-14">
            <p className="eyebrow text-ink">By the litre</p>
            <h2 className="mt-3 text-title">Kitchen Power: our sauce by the litre</h2>
            <p className="mt-4 text-lg text-ink">
              Made to order for food businesses, caterers and bulk buyers, from 4 litres in whole
              litres. Online payment only.
            </p>
            <ButtonLink
              to="/products/kitchen-power-sauce-by-the-litre"
              variant="dark"
              size="lg"
              className="mt-7"
            >
              Order by the litre
            </ButtonLink>
          </div>
        </div>
      </section>

      <section className="on-dark bg-brand text-cream">
        <div className="container-page flex flex-wrap items-center justify-between gap-8 py-14 sm:py-16">
          <div className="max-w-xl">
            <h2 className="text-title text-cream">Business applications are opening soon</h2>
            <p className="mt-3 text-lg">
              In the meantime, get in touch to discuss your requirements.
            </p>
          </div>
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses('light', 'lg')}
            >
              Message us on WhatsApp
            </a>
          ) : (
            <ButtonLink to="/contact" variant="light" size="lg">
              Contact us
            </ButtonLink>
          )}
        </div>
      </section>
    </>
  )
}

function ContactCard({
  href,
  label,
  value,
  tone,
  external = false,
}: {
  href: string
  label: string
  value: ReactNode
  tone: string
  external?: boolean
}) {
  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
      className={`group flex min-h-44 flex-col justify-between rounded-[2rem] p-7 transition-transform hover:-translate-y-1 ${tone}`}
    >
      <span aria-hidden="true" className="eyebrow">
        {label}
      </span>
      <span className="mt-8 flex items-end justify-between gap-4 text-xl font-bold [overflow-wrap:anywhere] sm:text-2xl">
        <span>{value}</span>
        <span
          aria-hidden="true"
          className="text-2xl transition-transform group-hover:translate-x-1"
        >
          →
        </span>
      </span>
    </a>
  )
}

export function ContactPage() {
  const whatsapp = whatsappLink('Hello Agoyin Sauce Special')
  const hasAny = Boolean(whatsapp ?? business.supportEmail ?? business.supportPhone)
  return (
    <>
      <PageHeader
        eyebrow="Contact"
        title={
          <>
            We’re here <span className="accent text-brand">to help</span>
          </>
        }
        tone="stone"
      >
        Questions about products, delivery or an existing order? Reach us below.
      </PageHeader>
      <section className="container-page py-16 sm:py-20">
        <div className="grid gap-5 md:grid-cols-3">
          {whatsapp && (
            <ContactCard
              href={whatsapp}
              external
              label="WhatsApp"
              value="Chat with us on WhatsApp"
              tone="on-dark bg-brand text-cream"
            />
          )}
          {business.supportPhone && (
            <ContactCard
              href={`tel:${business.supportPhone.replace(/\s/g, '')}`}
              label="Call us"
              value={`Phone: ${business.supportPhone}`}
              tone="on-dark bg-ink text-cream"
            />
          )}
          {business.supportEmail && (
            <ContactCard
              href={`mailto:${business.supportEmail}`}
              label="Email"
              value={business.supportEmail}
              tone="bg-gold text-ink"
            />
          )}
        </div>
        {!hasAny && (
          <Notice title="Contact details coming soon">
            Our WhatsApp, phone and email details will be published here shortly.
          </Notice>
        )}
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <p className="flex gap-3 text-lg text-ink-soft">
            <Spark className="mt-1.5 size-4 shrink-0 text-brand" />
            If you are contacting us about an order, please include your order number.
          </p>
          <p className="flex gap-3 text-lg text-ink-soft">
            <Spark className="mt-1.5 size-4 shrink-0 text-brand" />
            <span>
              Quick answers on ordering, delivery and payment are in our{' '}
              <Link
                to="/faq"
                className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-4"
              >
                FAQ
              </Link>
              .
            </span>
          </p>
        </div>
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
      <PageHeader eyebrow="Delivery & payment" title="Delivery information" tone="gold">
        Delivery is charged separately from product prices. Your fee is shown at checkout before you
        pay, or quoted to you first where it cannot be priced online.
      </PageHeader>
      <section className="container-page max-w-4xl space-y-14 py-16 sm:py-20">
        {options.status === 'loading' && <Spinner />}
        {options.data && (
          <div>
            <h2 className="text-headline">Delivery fees</h2>
            <ul className="mt-8 divide-y-2 divide-ink/10 border-y-2 border-ink">
              {priced.map((z) => {
                const areas = (options.data?.areas ?? []).filter(
                  (a) => a.zone_code === z.code && a.status === 'serviceable',
                )
                return (
                  <li key={z.code} className="space-y-3 py-6">
                    <p className="text-xl font-bold text-ink">
                      {[z.states.map(stateLabel).join(', '), ...areas.map((a) => a.area_label)]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    {z.services.map((s) => (
                      <div key={s.method} className="text-[0.95rem]">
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
                              <span className="font-extrabold text-ink tabular-nums">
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
              <li className="py-6">
                <p className="text-xl font-bold text-ink">Heavier orders and anything else</p>
                <p className="mt-2 text-ink-muted">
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
        <div className="prose-brand space-y-3 text-lg">
          <h2 className="mb-5 text-headline">How we deliver</h2>
          <ul className="space-y-2">
            {deliveryPolicy.map((line) => (
              <li key={line} className="flex gap-3">
                <Spark className="mt-2 size-3 shrink-0 text-brand" />
                {line}
              </li>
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
        <div className="prose-brand space-y-3 text-lg">
          <h2 className="mb-5 text-headline">Payment</h2>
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
