import { Link } from 'react-router'
import { SectionHeading, Spark, Sticker, Ticker } from '../components/Brand'
import { brandFacts } from '../config/brand'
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

const promises = [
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
]

function Hero() {
  return (
    <section className="on-dark relative overflow-hidden bg-ink text-cream">
      <div className="lg:container-page lg:grid lg:min-h-[clamp(560px,calc(100svh-116px),780px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-14 lg:py-14">
        {/* Photo first on phones; on the right from lg. */}
        <div className="relative lg:order-2">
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
              className="aspect-[3/2] w-full object-cover lg:aspect-[5/4] lg:rounded-[2.5rem]"
            />
          </picture>
          <Sticker className="absolute right-5 -bottom-10 w-28 -rotate-[10deg] text-[0.8rem] sm:w-32 sm:text-sm lg:right-auto lg:-bottom-8 lg:-left-10 lg:w-40 lg:text-base">
            Ready in about a minute
          </Sticker>
        </div>
        <div className="container-page pt-16 pb-14 sm:pt-14 lg:w-auto lg:px-0 lg:py-0">
          <p className="flex items-center gap-3 eyebrow text-gold">
            <Spark className="size-3.5" /> A Lagos street-food classic
          </p>
          <h1 className="mt-5 max-w-[12ch] text-display text-cream">
            The taste of Ewa Agoyin, <span className="accent text-gold">ready when you are.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-cream/80">
            Bringing authentic African cuisine to your table, and helping preserve the foods and
            culinary traditions behind it.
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
          <p className="mt-5 text-sm text-cream/70">Pay online, or pay on delivery in Lagos.</p>
        </div>
      </div>
    </section>
  )
}

function Range() {
  const { status, catalogue, error, retry } = useCatalogue()
  // Staff control the order through each product's sort order (admin).
  const featured = catalogue?.products.slice(0, 4) ?? []
  return (
    <section className="container-page py-20 sm:py-28">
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
        <Link
          to="/shop"
          className="group inline-flex items-center gap-2 text-base font-bold text-ink"
        >
          <span className="underline decoration-brand decoration-2 underline-offset-[6px]">
            View all products
          </span>
          <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">
            →
          </span>
        </Link>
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
          <div className="grid grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-6 lg:grid-cols-4">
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
      <div className="container-page py-20 sm:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="max-w-[14ch] text-headline">
            Shop by <span className="accent">need</span>
          </h2>
          <p className="max-w-sm text-lg">
            For the family table, a full store cupboard, or a whole event.
          </p>
        </div>
        <div className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-2">
          {first && (
            <Link
              to={first.to}
              className="group relative flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-[var(--radius-card)] bg-ink text-cream lg:row-span-2"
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
              className="group grid overflow-hidden rounded-[var(--radius-card)] bg-cream sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
            >
              <SiteImg
                image={need.image}
                sizes="(min-width: 1024px) 280px, (min-width: 640px) 48vw, 100vw"
                className="aspect-[4/3] size-full object-cover transition-transform duration-700 group-hover:scale-[1.04] sm:aspect-auto"
              />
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

function Story() {
  return (
    <section className="on-dark bg-cocoa text-cream">
      <div className="container-page grid items-center gap-14 py-20 sm:py-28 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-20">
        <div>
          <p className="flex items-center gap-3 eyebrow text-cream">
            <span aria-hidden="true" className="h-0.5 w-8 bg-current" />
            Our story
          </p>
          <h2 className="mt-5 text-headline text-cream">A Lagos street-food classic</h2>
          <blockquote className="mt-8 border-l-4 border-gold pl-6">
            <p className="accent text-[clamp(1.6rem,3vw,2.5rem)] leading-[1.15] text-cream">
              Soft, mashed beans with a spicy pepper sauce, often eaten early in the day with fresh
              bread or fried plantain.
            </p>
          </blockquote>
          <p className="mt-8 max-w-xl text-lg text-cream/85">
            Our mission is to bring authentic African cuisine to your table, and to help preserve
            the foods and culinary traditions behind it.
          </p>
          <ButtonLink to="/about" variant="light" size="lg" className="mt-9">
            Read our story
          </ButtonLink>
        </div>
        <div className="relative mx-auto w-full max-w-md lg:max-w-none">
          <SiteImg
            image={siteImages.aboutCraft}
            sizes="(min-width: 1024px) 520px, 90vw"
            className="aspect-[4/5] w-[82%] rounded-t-full rounded-b-[2rem] object-cover"
          />
          <SiteImg
            image={siteImages.aboutCulture}
            sizes="(min-width: 1024px) 300px, 50vw"
            className="absolute right-0 -bottom-8 aspect-[3/2] w-[55%] rounded-[1.5rem] border-[6px] border-cocoa object-cover"
          />
        </div>
      </div>
    </section>
  )
}

function Serving() {
  return (
    <section className="py-20 sm:py-28">
      <div className="container-page grid items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:gap-20">
        <div>
          <SectionHeading
            eyebrow="How to serve"
            title={
              <>
                Hot and ready <span className="accent text-brand">in minutes</span>
              </>
            }
          >
            Warm the sauce gently and serve it with beans, the classic Ewa Agoyin way.
          </SectionHeading>
          <ol className="mt-10 space-y-3">
            {steps.map((step, i) => (
              <li
                key={step}
                className="flex items-center gap-5 rounded-[var(--radius-card)] bg-stone p-5 sm:p-6"
              >
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand text-xl font-extrabold text-cream">
                  {i + 1}
                </span>
                <span className="text-lg text-ink">{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <figure className="on-dark relative mx-auto w-full max-w-[26rem] rounded-[2.5rem] bg-brand p-5 sm:p-7 lg:mx-0 lg:justify-self-end">
          <VideoPlayer
            video={siteVideos.preparationGuide}
            className="max-h-[78svh] rounded-[1.75rem]"
          />
          <figcaption className="mt-5 text-[0.95rem] text-cream">
            <span className="block text-lg font-bold">Watch it made at home.</span>A food creator
            cooks and mashes her beans, warms our ready-to-eat sauce in a pan with her choice of
            protein, then serves it over the beans. One minute, with captions.{' '}
            <Link
              to="/products/ewa-agoyin-sauce-800g"
              className="font-bold underline underline-offset-4"
            >
              Get the 800g jar
            </Link>
          </figcaption>
        </figure>
      </div>
    </section>
  )
}

function PotToPlate() {
  return (
    <section className="bg-stone py-20 sm:py-28">
      <div className="container-page">
        <h2 className="text-headline">
          From pot <span className="accent text-brand">to plate</span>
        </h2>
        <ol className="mt-14 grid gap-10 sm:grid-cols-3 sm:gap-6 lg:gap-10">
          {potToPlate.map((step, i) => (
            <li key={step.image.base} className={i === 1 ? 'sm:mt-16' : i === 2 ? 'sm:mt-8' : ''}>
              <SiteImg
                image={step.image}
                sizes="(min-width: 1344px) 400px, (min-width: 640px) 31vw, 100vw"
                className="aspect-[4/5] w-full rounded-[var(--radius-card)] object-cover"
              />
              <p className="mt-5 flex items-start gap-4">
                <span className="text-5xl leading-none font-extrabold tracking-tighter text-brand">
                  0{i + 1}
                </span>
                <span className="pt-1 text-lg text-ink">{step.text}</span>
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Promises() {
  return (
    <section className="on-dark bg-brand text-cream">
      <div className="container-page grid gap-10 py-16 sm:grid-cols-3 sm:py-20">
        {promises.map((item) => (
          <div key={item.title}>
            <Spark className="size-6 text-gold" />
            <h3 className="mt-4 text-2xl text-cream">{item.title}</h3>
            <p className="mt-2 text-cream">{item.body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export function HomePage() {
  return (
    <>
      <Hero />
      <Ticker items={brandFacts} />
      <Range />
      <Needs />
      <Story />
      <Serving />
      <PotToPlate />
      <Promises />
    </>
  )
}
