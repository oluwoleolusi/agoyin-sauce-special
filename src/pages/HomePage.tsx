import { Link } from 'react-router'
import { ButtonLink } from '../components/Button'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { VideoPlayer } from '../components/VideoPlayer'
import { imageSrcSet, imageUrl, siteImages, siteVideos } from '../config/siteImages'
import { ProductCard } from '../features/catalogue/ProductCard'
import { useCatalogue } from '../features/catalogue/useCatalogue'

const needs = [
  {
    title: 'Everyday home cooking',
    body: 'Our signature Ewa Agoyin sauce in the 800g jar, or made to order by the litre.',
    to: '/shop?category=sauce',
    cta: 'Shop sauce',
    image: siteImages.needEveryday,
  },
  {
    title: 'Bundles & stock-up',
    body: 'Sauce, beans and spicy oil brought together so your kitchen is ready.',
    to: '/shop?category=bundles',
    cta: 'Shop bundles',
    image: siteImages.needBundles,
  },
  {
    title: 'Business & wholesale',
    body: 'Buying for a restaurant, store or event? Ask about wholesale supply.',
    to: '/wholesale',
    cta: 'Wholesale',
    image: siteImages.needBusiness,
  },
]

const heroFacts = ['Ready in about a minute', 'Lagos doorstep delivery', 'Waybill to other states']

const potToPlate = [
  { image: siteImages.stepMash, text: 'Cook your beans until soft, then mash them.' },
  { image: siteImages.stepHeat, text: 'Warm the sauce gently in a pan with a little oil.' },
  {
    image: siteImages.stepServe,
    text: 'Spoon it over the beans and serve, with plantain or bread.',
  },
]

export function HomePage() {
  const { status, catalogue, error, retry } = useCatalogue()
  const featured = catalogue?.products.slice(0, 6) ?? []
  const sauce = catalogue?.products.find((p) => p.sku === 'SAUCE-800G')

  return (
    <>
      {/* Hero: photo first on phones; from lg a split that fills the first screen. */}
      <section className="bg-cream lg:grid lg:h-[clamp(500px,calc(100svh-81px),720px)] lg:grid-cols-2">
        <div className="relative lg:order-2 lg:overflow-hidden lg:rounded-l-[2rem]">
          <picture>
            <source
              media="(min-width: 1024px)"
              srcSet={imageSrcSet(siteImages.heroDesktop)}
              sizes="50vw"
            />
            <img
              src={imageUrl(siteImages.heroMobile)}
              srcSet={imageSrcSet(siteImages.heroMobile)}
              sizes="100vw"
              width={siteImages.heroMobile.width}
              height={siteImages.heroMobile.height}
              alt={siteImages.heroMobile.alt}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="aspect-[3/2] w-full object-cover lg:aspect-auto lg:h-full"
            />
          </picture>
          <ul className="absolute inset-x-0 bottom-0 flex h-8 items-center justify-center gap-3 bg-brand px-4 text-xs font-semibold text-white sm:h-10 sm:text-sm lg:h-14 lg:justify-start lg:px-8">
            {heroFacts.map((fact, i) => (
              <li
                key={fact}
                className={
                  i === 0 ? 'flex items-center gap-3' : 'hidden items-center gap-3 sm:flex'
                }
              >
                {i > 0 && (
                  <span aria-hidden="true" className="text-white/60">
                    ·
                  </span>
                )}
                {fact}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col justify-center px-4 pt-6 pb-10 sm:px-6 sm:pt-10 lg:py-10 lg:pr-12 lg:pl-[max(2rem,calc((100vw-72rem)/2+2rem))]">
          <p className="text-xs font-semibold tracking-[0.22em] text-brand uppercase">
            Authentic African cuisine
          </p>
          <h1 className="mt-3 text-[2.25rem] leading-[1.05] font-semibold sm:text-5xl lg:mt-4 lg:text-[clamp(2.5rem,4.2vw,3.5rem)] lg:leading-[1.02]">
            The taste of Ewa Agoyin, <span className="text-brand italic">ready when you are.</span>
          </h1>
          <p className="mt-4 max-w-xl text-ink-muted sm:text-lg lg:mt-5">
            Bringing authentic African cuisine to your table, and helping preserve the foods and
            culinary traditions behind it.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:mt-7">
            <ButtonLink to="/shop" size="lg">
              Shop now
            </ButtonLink>
            <ButtonLink
              to="/products/kitchen-power-sauce-by-the-litre"
              variant="secondary"
              size="lg"
            >
              Order sauce by the litre
            </ButtonLink>
          </div>
          <p className="mt-4 text-sm text-ink-muted">Pay online, or pay on delivery in Lagos.</p>
        </div>
      </section>

      {/* Range */}
      <section className="container-page py-16 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-brand uppercase">
              Our range
            </p>
            <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">Shop the kitchen</h2>
          </div>
          <Link to="/shop" className="text-sm font-semibold text-ink underline underline-offset-4">
            View all products
          </Link>
        </div>
        <div className="mt-8">
          {status === 'loading' && <Spinner label="Loading products" />}
          {status === 'error' && (
            <p className="text-sm text-brand-deep">
              {error}{' '}
              <button type="button" className="underline" onClick={retry}>
                Try again
              </button>
            </p>
          )}
          {status === 'ready' && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Shop by need */}
      <section className="bg-ink text-white">
        <div className="container-page py-16 sm:py-20">
          <h2 className="text-3xl font-semibold text-white sm:text-4xl">Shop by need</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {needs.map((need) => (
              <Link
                key={need.title}
                to={need.to}
                className="group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-white/15 transition-colors hover:border-brand hover:bg-white/5"
              >
                <SiteImg
                  image={need.image}
                  sizes="(min-width: 1152px) 350px, (min-width: 768px) 31vw, 100vw"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="flex flex-1 flex-col p-6">
                  <h3 className="text-xl font-semibold text-white">{need.title}</h3>
                  <p className="mt-3 text-sm text-white/70">{need.body}</p>
                  <span className="mt-auto pt-6 text-sm font-semibold text-brand-tint group-hover:underline">
                    {need.cta} →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Serving */}
      <section className="container-page py-16 sm:py-20">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-brand uppercase">
              How to serve
            </p>
            <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">Hot and ready in minutes</h2>
            <p className="mt-4 text-ink-muted">
              Warm the sauce gently and serve it with beans, the classic Ewa Agoyin way.
            </p>
            {sauce?.preparation && (
              <ol className="mt-8 space-y-4">
                {[
                  'Heat a pan and add palm oil or our Spicy Ewa Agoyin Oil.',
                  'Reduce the heat to low and add the sauce.',
                  'Stir and heat for about one minute, then serve.',
                ].map((step, i) => (
                  <li key={step} className="flex gap-4 rounded-2xl bg-cream p-5">
                    <span className="font-display text-2xl font-semibold text-brand">{i + 1}</span>
                    <span className="pt-1 text-ink-soft">{step}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <figure className="mx-auto w-full max-w-sm lg:mx-0 lg:justify-self-end">
            <VideoPlayer video={siteVideos.preparationGuide} className="max-h-[80svh]" />
            <figcaption className="mt-4 text-sm text-ink-muted">
              <span className="font-semibold text-ink">Watch it made at home.</span> A food creator
              cooks and mashes her beans, warms our ready-to-eat sauce in a pan with her choice of
              protein, then serves it over the beans. One minute, with captions.{' '}
              <Link to="/products/ewa-agoyin-sauce-800g" className="font-semibold underline">
                Get the 800g jar
              </Link>
            </figcaption>
          </figure>
        </div>

        <div className="mt-16">
          <h3 className="text-2xl font-semibold">From pot to plate</h3>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3">
            {potToPlate.map((step, i) => (
              <li key={step.image.base}>
                <SiteImg
                  image={step.image}
                  sizes="(min-width: 1152px) 347px, (min-width: 640px) 31vw, 100vw"
                  className="aspect-[4/3] w-full rounded-[var(--radius-card)] object-cover"
                />
                <p className="mt-3 flex gap-3 text-ink-soft">
                  <span className="font-display text-xl font-semibold text-brand">{i + 1}</span>
                  <span className="pt-0.5">{step.text}</span>
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Reassurance */}
      <section className="border-t border-stone bg-cream">
        <div className="container-page grid gap-8 py-14 sm:grid-cols-3">
          {[
            {
              title: 'Clear delivery fees',
              body: 'Your delivery fee is shown at checkout before you pay. Delivery is charged separately from products.',
            },
            {
              title: 'Secure payment',
              body: 'Pay online through Paystack, or pay on delivery in Lagos. No account needed.',
            },
            {
              title: 'Here to help',
              body: 'Questions about an order or a large quantity? Get in touch and we will help.',
            },
          ].map((item) => (
            <div key={item.title}>
              <h3 className="text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm text-ink-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
