import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ButtonLink } from '../components/Button'
import { buttonClasses } from '../components/buttonClasses'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { business, whatsappLink, deliveryPolicy } from '../config/business'
import { imageSrcSet, imageUrl, siteImages } from '../config/siteImages'
import { ProductImage } from '../features/catalogue/ProductImage'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import { stateLabel } from '../features/checkout/nigerian-states'
import { useAsync } from '../hooks/useAsync'
import { formatNaira } from '../lib/money'
import { callRpc, supabase } from '../lib/supabase'

export function AboutPage() {
  const lead = siteImages.aboutLeadDesktop
  const prose = 'max-w-xl space-y-4 text-lg leading-relaxed text-ink-soft'
  return (
    <>
      {/* 1. What we make. */}
      <PageHeader
        eyebrow="About us"
        title={
          <>
            The sauce at the heart of <span className="accent text-brand">Ewa Agoyin</span>
          </>
        }
        tone="cream"
      >
        Agoyin Sauce Special makes ready-to-eat Agoyin sauce: the spicy pepper sauce spooned over
        soft, mashed beans to make Ewa Agoyin.
      </PageHeader>
      <div className="container-page">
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
            className="aspect-[4/3] w-full rounded-[var(--radius-card)] object-cover sm:aspect-[3/1]"
          />
        </picture>
      </div>

      {/* 2. The dish and the food tradition behind it. */}
      <section className="container-page grid items-center gap-10 py-14 sm:py-20 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
        <SiteImg
          image={siteImages.aboutCulture}
          sizes="(min-width: 1344px) 600px, (min-width: 768px) 46vw, 100vw"
          className="aspect-[3/2] w-full rounded-[var(--radius-card)] object-cover"
        />
        <div className={prose}>
          <h2 className="text-headline">Ewa Agoyin</h2>
          <p>
            Ewa Agoyin is a Lagos street food: soft, mashed beans with a spicy pepper sauce spooned
            over the top, often eaten early in the day with fresh bread or fried plantain.
          </p>
        </div>
      </section>

      {/* 3. The sauce, and what goes with it. */}
      <section className="bg-stone">
        <div className="container-page grid gap-10 py-14 sm:py-16 md:grid-cols-2 lg:gap-16">
          <div className={prose}>
            <h2 className="text-headline">The sauce</h2>
            <p>
              Ours is made with chilli peppers, palm oil, onions, salt and seasoning. It comes ready
              to eat: warm it in a pan for about a minute, then spoon it over your beans.
            </p>
          </div>
          <div className={prose}>
            <h2 className="text-headline">Everything for the plate</h2>
            <p>
              Alongside the sauce we sell clean, handpicked beans in 3kg packs and Spicy Ewa Agoyin
              Oil in 1-litre bottles, and bundles that bring them together.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Who it is for. */}
      <section className="container-page grid gap-8 py-14 sm:py-16 md:grid-cols-2 lg:gap-16">
        <div>
          <h2 className="text-title">For the home kitchen</h2>
          <p className="mt-3 max-w-md text-ink-soft">
            The 800g jar, and bundles with beans and spicy oil.
          </p>
          <ButtonLink to="/shop" size="md" className="mt-5">
            Shop the range
          </ButtonLink>
        </div>
        <div>
          <h2 className="text-title">For food businesses</h2>
          <p className="mt-3 max-w-md text-ink-soft">
            Kitchen Power, our sauce by the litre, made to order from 4 litres. Business accounts
            are planned.
          </p>
          <ButtonLink to="/wholesale" variant="secondary" size="md" className="mt-5">
            Wholesale
          </ButtonLink>
        </div>
      </section>
    </>
  )
}

export function WholesalePage() {
  const whatsapp = whatsappLink('Hello, I would like to ask about wholesale supply.')
  const { catalogue } = useCatalogue()
  const kitchenPower = catalogue?.products.find(
    (p) => p.slug === 'kitchen-power-sauce-by-the-litre',
  )
  const steps = [
    'Apply for a business account. A CAC number helps but is not required.',
    'Our team reviews every application.',
    'Once approved, you see wholesale prices and order in bulk from your account.',
    'Minimums and price tiers apply to each product separately. Delivery is charged separately.',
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
            className="aspect-[3/2] w-full rounded-[var(--radius-card)] object-cover"
          />
        }
      >
        Business accounts for restaurants, shops, food vendors, caterers and distributors: wholesale
        prices on larger quantities, after a quick review by our team.
      </PageHeader>

      <section className="container-page grid gap-10 py-16 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-20">
        <div>
          <h2 className="text-headline">How business accounts work</h2>
          <ButtonLink to="/account/business" size="lg" className="mt-6">
            Apply for a business account
          </ButtonLink>
        </div>
        <ol className="border-t border-ink/15">
          {steps.map((step, i) => (
            <li
              key={step}
              className="flex items-baseline gap-5 border-b border-ink/15 py-5 text-lg text-ink"
            >
              <span className="w-10 shrink-0 text-3xl leading-none font-extrabold tracking-tighter text-brand">
                0{i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      <section className="container-page pb-16 sm:pb-20">
        <div className="grid overflow-hidden rounded-[2rem] bg-gold md:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
          <div className="aspect-square bg-stone md:aspect-auto">
            {kitchenPower && <ProductImage product={kitchenPower} />}
          </div>
          <div className="self-center p-7 sm:p-10 lg:p-14">
            <p className="eyebrow text-ink">Available now</p>
            <h2 className="mt-3 text-title">Kitchen Power: our sauce by the litre</h2>
            <p className="mt-4 text-lg text-ink">
              Made to order for food businesses, caterers and bulk buyers, from 4 litres in whole
              litres. Online payment only. Approved business accounts get wholesale prices from 10
              litres.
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
        <div className="container-page flex flex-wrap items-center justify-between gap-8 py-12 sm:py-14">
          <div className="max-w-xl">
            <h2 className="text-title text-cream">Questions about wholesale?</h2>
            <p className="mt-3 text-lg">
              Message us with what you need and we will reply. Approved businesses can also request
              a quotation from their account.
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

/** A secondary contact row: label, value, link. */
function ContactRow({ href, label, value }: { href: string; label: string; value: ReactNode }) {
  return (
    <a
      href={href}
      className="group flex items-center justify-between gap-4 border-b border-ink/15 py-5 last:border-b-0"
    >
      <span className="min-w-0">
        <span aria-hidden="true" className="block eyebrow text-ink-muted">
          {label}
        </span>
        <span className="mt-1 block text-base font-bold [overflow-wrap:anywhere] text-ink group-hover:text-brand-deep sm:text-lg">
          {value}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="text-xl text-ink transition-transform group-hover:translate-x-1"
      >
        →
      </span>
    </a>
  )
}

export function ContactPage() {
  const whatsapp = whatsappLink('Hello Agoyin Sauce Special')
  const hasAny = Boolean(whatsapp ?? business.supportEmail ?? business.supportPhone)
  return (
    <>
      <div className="hidden bg-brand text-cream lg:block">
        <div className="container-page py-9">
          <p className="flex items-center gap-3 eyebrow text-cream">
            <span aria-hidden="true" className="h-0.5 w-8 bg-current" />
            Contact
          </p>
          <p
            aria-hidden="true"
            className="mt-2 font-display text-[clamp(2rem,4vw,2.75rem)] leading-[1.08] font-bold tracking-[-0.03em] text-cream"
          >
            We’re here to help
          </p>
        </div>
      </div>
      <section className="container-page grid gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-20">
        <div>
          <p className="eyebrow text-brand-deep lg:hidden">Contact</p>
          <h1 className="mt-3 text-headline lg:sr-only">
            We’re here <span className="accent text-brand">to help</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg text-ink-muted lg:mt-0">
            Questions about products, delivery or an existing order? WhatsApp is the quickest way to
            reach us.
          </p>
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses('primary', 'lg', 'mt-8 w-full sm:w-auto')}
            >
              Chat with us on WhatsApp
            </a>
          )}
          <ul className="mt-10 max-w-xl space-y-3 text-ink-soft">
            <li>If you are contacting us about an order, please include your order number.</li>
            <li>
              Quick answers on ordering, delivery and payment are in our{' '}
              <Link
                to="/faq"
                className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-4"
              >
                FAQ
              </Link>
              .
            </li>
          </ul>
        </div>
        <div className="self-start rounded-[var(--radius-card)] bg-stone px-6 py-2 sm:px-8">
          {business.supportPhone && (
            <ContactRow
              href={`tel:${business.supportPhone.replace(/\s/g, '')}`}
              label="Call us"
              value={`Phone: ${business.supportPhone}`}
            />
          )}
          {business.supportEmail && (
            <ContactRow
              href={`mailto:${business.supportEmail}`}
              label="Email"
              value={
                // Let a long address wrap after the @ rather than mid-word.
                <>
                  {business.supportEmail.split('@')[0]}@<wbr />
                  {business.supportEmail.split('@')[1]}
                </>
              }
            />
          )}
          {!hasAny && (
            <Notice title="Contact details coming soon">
              Our WhatsApp, phone and email details will be published here shortly.
            </Notice>
          )}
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
      <PageHeader eyebrow="Delivery & payment" title="Delivery information" tone="gold" size="md">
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
                <span
                  aria-hidden="true"
                  className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand"
                />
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
