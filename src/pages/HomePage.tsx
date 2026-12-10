import { Link } from 'react-router'
import { SectionHeading, Sticker, VideoCredit } from '../components/Brand'
import { ButtonLink } from '../components/Button'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { VideoPlayer } from '../components/VideoPlayer'
import { imageSrcSet, imageUrl, siteImages, siteVideos } from '../config/siteImages'
import { ProductCard } from '../features/catalogue/ProductCard'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import { NewsletterForm } from '../features/marketing/NewsletterForm'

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

const potToPlate = [
  { image: siteImages.stepMash, text: 'Cook your beans until soft, then mash them.' },
  { image: siteImages.stepHeat, text: 'Warm the sauce gently in a pan with a little oil.' },
  {
    image: siteImages.stepServe,
    text: 'Spoon it over the beans and serve, with plantain or bread.',
  },
]

const steps = [
  'Heat a pan and add palm oil or our Spicy Ewa Agoyin Oil.',
  'Reduce the heat to low and add the sauce.',
  'Stir and heat for about one minute, then serve.',
]

function Hero() {
  return (
    <section className="on-dark relative overflow-hidden bg-ink text-cream">
      <div className="hero-fill lg:container-page lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-16 lg:py-14">
        {/* Photo first on phones (cropped closer to the dish); on the right from lg,
            with the full frame. */}
        <div className="relative lg:order-2">
          <picture className="block overflow-hidden lg:overflow-visible">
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
              className="aspect-[3/2] w-full origin-[50%_24%] scale-[1.42] object-cover lg:aspect-[5/4] lg:scale-100 lg:rounded-[2.5rem]"
            />
          </picture>
          <Sticker className="absolute right-5 -bottom-10 w-28 -rotate-[10deg] text-[0.8rem] sm:w-32 sm:text-sm lg:right-auto lg:-bottom-8 lg:-left-10 lg:w-40 lg:text-base">
            Ready in about a minute
          </Sticker>
        </div>
        <div className="container-page pt-16 pb-14 sm:pt-14 lg:w-auto lg:px-0 lg:py-0">
          <p className="eyebrow text-gold">Ewa Agoyin sauce</p>
          <h1 className="mt-5 max-w-[12ch] text-display text-cream">
            The taste of Ewa Agoyin, <span className="accent text-gold">ready when you are.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-cream/80">
            Our ready-to-eat Agoyin sauce, in an 800g jar for the home kitchen or by the litre for
            food businesses.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <ButtonLink to="/shop" size="lg">
              Shop now
            </ButtonLink>
            <ButtonLink
              to="/products/kitchen-power-sauce-by-the-litre"
              variant="outline-light"
              size="lg"
            >
              Order sauce by the litre
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  )
}

function Range() {
  const { status, catalogue, error, retry } = useCatalogue()
  // Staff control the order through each product's sort order (admin).
  const featured = catalogue?.products.filter((p) => p.offer?.type !== 'gift_set').slice(0, 4) ?? []
  return (
    <section className="container-page py-16 sm:py-24">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <SectionHeading
          eyebrow="Our range"
          title={
            <>
              Shop the <span className="accent text-brand">kitchen</span>
            </>
          }
        >
          Sauce, beans and spicy oil for the classic plate, in the jar or by the litre.
        </SectionHeading>
        <ButtonLink to="/shop" variant="outline-brand">
          View all products
        </ButtonLink>
      </div>
      <div className="mt-12 min-h-[24rem]">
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
          <div className="grid grid-cols-1 gap-x-4 gap-y-10 min-[360px]:grid-cols-2 sm:gap-x-6 lg:grid-cols-4">
            {featured.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function Needs() {
  const [first, ...rest] = needs
  return (
    <section className="bg-gold text-ink">
      <div className="container-page py-16 sm:py-24">
        <div className="max-w-2xl">
          <h2 className="text-headline">
            Shop by <span className="accent">need</span>
          </h2>
          <p className="mt-3 text-lg">
            For the family table, a full store cupboard or a whole event.
          </p>
        </div>
        <div className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-2">
          {first && (
            <Link
              to={first.to}
              className="group relative flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-[var(--radius-card)] bg-ink text-cream shadow-[var(--shadow-photo)] transition-transform active:scale-[0.99] lg:row-span-2"
            >
              <SiteImg
                image={first.image}
                sizes="(min-width: 1344px) 700px, (min-width: 1024px) 54vw, 100vw"
                className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
              />
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-transparent"
              />
              <span className="relative p-7 sm:p-9">
                <span className="block text-title font-bold text-cream">{first.title}</span>
                <span className="mt-3 block max-w-md text-cream/85">{first.body}</span>
                <span className="mt-6 inline-flex items-center gap-2 font-bold text-gold">
                  {first.cta} <span aria-hidden="true">→</span>
                </span>
              </span>
            </Link>
          )}
          {rest.map((need) => (
            <Link
              key={need.title}
              to={need.to}
              className="group grid rounded-[var(--radius-card)] bg-cream transition-transform active:scale-[0.99] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
            >
              <span className="relative block overflow-hidden rounded-[var(--radius-card)] shadow-[var(--shadow-photo)]">
                <SiteImg
                  image={need.image}
                  sizes="(min-width: 1024px) 280px, (min-width: 640px) 48vw, 100vw"
                  className="aspect-[4/3] size-full object-cover transition-transform duration-700 group-hover:scale-[1.04] sm:absolute sm:inset-0 sm:aspect-auto"
                />
              </span>
              <span className="flex flex-col p-6 sm:p-7">
                <span className="text-xl font-bold tracking-tight text-ink">{need.title}</span>
                <span className="mt-2 text-[0.95rem] text-ink-muted">{need.body}</span>
                <span className="mt-auto inline-flex items-center gap-2 pt-5 font-bold text-brand-deep">
                  {need.cta} <span aria-hidden="true">→</span>
                </span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

/** The dish itself: what Ewa Agoyin is, and where the sauce fits. */
function TheDish() {
  return (
    <section className="container-page grid items-center gap-10 py-16 sm:py-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
      <SiteImg
        image={siteImages.aboutCulture}
        sizes="(min-width: 1344px) 680px, (min-width: 1024px) 52vw, 100vw"
        className="aspect-[3/2] w-full rounded-[var(--radius-card)] object-cover"
      />
      <div>
        <SectionHeading
          eyebrow="The dish"
          title={
            <>
              Beans, bread and <span className="accent text-brand">a generous spoon of sauce</span>
            </>
          }
        >
          <p>
            Ewa Agoyin is soft, mashed beans with a spicy pepper sauce spooned over the top, often
            eaten early in the day with fresh bread or fried plantain. The sauce is what makes the
            plate, and the sauce is what we make.
          </p>
        </SectionHeading>
        <ButtonLink to="/about" variant="secondary" size="md" className="mt-8">
          About our sauce
        </ButtonLink>
      </div>
    </section>
  )
}

/** Using the ready-made sauce: a minute in a pan. */
function Serving() {
  return (
    <section className="on-dark bg-ink text-cream">
      <div className="container-page grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-[20rem_minmax(0,34rem)] lg:justify-center lg:gap-16">
        <div className="lg:order-2">
          <SectionHeading
            dark
            eyebrow="Using the sauce"
            title={
              <>
                Hot and ready <span className="accent text-gold">in minutes</span>
              </>
            }
          >
            <p>It comes ready to eat. All it needs is a minute in a warm pan.</p>
          </SectionHeading>
          <ol className="mt-8 border-t border-cream/15">
            {steps.map((step, i) => (
              <li
                key={step}
                className="flex items-baseline gap-5 border-b border-cream/15 py-4 text-lg text-cream"
              >
                <span className="w-6 shrink-0 text-2xl font-extrabold text-gold">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <ButtonLink to="/products/ewa-agoyin-sauce-800g" variant="outline-gold" className="mt-7">
            Get the 800g jar
          </ButtonLink>
        </div>
        <figure className="mx-auto w-full max-w-[20rem] lg:order-1">
          <VideoPlayer
            video={siteVideos.preparationGuide}
            className="max-h-[70svh] rounded-[1.75rem]"
          />
          <figcaption className="mt-4 text-sm text-cream/75">
            {/* Creator credit supplied by the owner. No profile link is shown until
                a verified destination is supplied. */}
            <VideoCredit credit={siteVideos.preparationGuide.credit} />
            <span className="mt-2 block">
              Grace makes Ewa Agoyin at home: she mashes her beans, warms our sauce in a pan with
              her choice of protein, and spoons it over the top. One minute, with captions.
            </span>
          </figcaption>
        </figure>
      </div>
    </section>
  )
}

/** The whole plate: beans cooked and mashed, sauce warmed, served. */
function PotToPlate() {
  return (
    <section className="bg-stone py-16 sm:py-24">
      <div className="container-page">
        <SectionHeading
          eyebrow="The full plate"
          title={
            <>
              From pot <span className="accent text-brand">to plate</span>
            </>
          }
        >
          <p>Ewa Agoyin is beans and sauce together. Here is the whole plate, from the beans up.</p>
        </SectionHeading>
        <ol className="mt-10 grid max-w-5xl gap-8 sm:grid-cols-3 sm:gap-6 lg:gap-8">
          {potToPlate.map((step, i) => (
            <li key={step.image.base}>
              <SiteImg
                image={step.image}
                sizes="(min-width: 1024px) 320px, (min-width: 640px) 31vw, 100vw"
                className="aspect-[4/3] w-full rounded-2xl object-cover"
              />
              <p className="mt-4 flex items-baseline gap-3">
                <span className="text-2xl leading-none font-bold text-brand">0{i + 1}</span>
                <span className="text-ink">{step.text}</span>
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

const newsletterItems = [
  'New products and restocks',
  'Offers and promotions',
  'News from our kitchen',
]

/** Newsletter sign-up, the last section before the footer. */
function Newsletter() {
  return (
    <section aria-labelledby="newsletter-heading" className="on-dark bg-brand text-cream">
      <div className="container-page grid gap-10 py-16 sm:py-20 lg:grid-cols-2 lg:items-center lg:gap-16">
        <div>
          <p className="flex items-center gap-3 eyebrow text-cream">
            <span aria-hidden="true" className="h-0.5 w-8 bg-current" />
            Newsletter
          </p>
          <h2 id="newsletter-heading" className="mt-4 text-headline text-cream">
            News and offers, <span className="accent">straight to your inbox</span>
          </h2>
          <p className="mt-5 text-lg text-cream">Join our email list to hear about:</p>
          <ul className="mt-3 space-y-2 text-lg">
            {newsletterItems.map((item) => (
              <li key={item} className="flex items-baseline gap-3">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 translate-y-[-0.1em] rounded-full bg-gold"
                />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[2rem] bg-ink/25 p-6 sm:p-8">
          <p className="mb-4 font-semibold text-cream">
            Order emails are separate: you get those whether or not you subscribe.
          </p>
          <NewsletterForm source="homepage" />
        </div>
      </div>
    </section>
  )
}

export function HomePage() {
  return (
    <>
      <Hero />
      <Range />
      <Needs />
      <TheDish />
      <Serving />
      <PotToPlate />
      <Newsletter />
    </>
  )
}
