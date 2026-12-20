import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { SectionHeading, Spark } from '../components/Brand'
import { Button, ButtonLink } from '../components/Button'
import { buttonClasses } from '../components/buttonClasses'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { imageSrcSet, imageUrl, siteImages } from '../config/siteImages'
import {
  CHRISTMAS,
  CHRISTMAS_OFFERS,
  STANDARD_DELIVERY_KOBO,
  campaignState,
  kitchenPowerTotalKobo,
  offerPriceKobo,
  offerValueKobo,
  type CampaignState,
  type ChristmasOffer,
} from '../features/campaign/christmas'
import { useCart } from '../features/cart/cart-context'
import { ProductImage } from '../features/catalogue/ProductImage'
import { QuantityStepper } from '../features/catalogue/QuantityStepper'
import type { Product } from '../features/catalogue/types'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import { formatNaira } from '../lib/money'

const bundles = CHRISTMAS_OFFERS.filter((o) => o.type === 'bundle')
const gifts = CHRISTMAS_OFFERS.filter((o) => o.type === 'gift_set')

function Section({
  children,
  tone = 'cream',
}: {
  children: ReactNode
  tone?: 'cream' | 'stone' | 'ink'
}) {
  const ground = { cream: 'bg-cream', stone: 'bg-stone', ink: 'bg-ink text-cream on-dark' }[tone]
  return (
    <section className={ground}>
      <div className="container-page py-14 sm:py-20">{children}</div>
    </section>
  )
}

function CampaignNotice({ state }: { state: CampaignState }) {
  if (state === 'upcoming')
    return (
      <Notice tone="info" title={`Available ${CHRISTMAS.period}`}>
        These Christmas prices start on 11 December. You can order from then.
      </Notice>
    )
  if (state === 'ended')
    return (
      <Notice tone="info" title="Our Christmas promotion has ended">
        Thank you for celebrating with us. Our regular products are still available in the{' '}
        <Link to="/shop" className="font-semibold underline">
          shop
        </Link>
        .
      </Notice>
    )
  return null
}

/**
 * Kitchen Power quantity: whole litres from the minimum, Christmas total shown
 * at once (the server charges the same per-litre offer). Shared by both pages.
 */
function LitreSelector({
  product,
  offer,
  state,
  cta,
}: {
  product: Product
  offer: ChristmasOffer
  state: CampaignState
  cta?: string
}) {
  const cart = useCart()
  const min = Math.max(offer.minLitres ?? 1, product.minQuantity)
  const [litres, setLitres] = useState(min)
  const [added, setAdded] = useState<number | null>(null)
  const perLitre = offer.priceKobo
  const canBuy = state === 'live' && product.isAvailable
  return (
    <div className="space-y-4 rounded-2xl bg-stone p-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Popular quantities">
        {[4, 8, 12, 20]
          .filter((n) => n >= min)
          .map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={litres === n}
              className={`min-h-11 rounded-full px-4 font-bold ${litres === n ? 'bg-ink text-cream' : 'border-2 border-ink/15 text-ink hover:border-ink'}`}
              onClick={() => {
                setLitres(n)
              }}
            >
              {n} L
            </button>
          ))}
      </div>
      <QuantityStepper product={product} value={litres} onChange={setLitres} />
      <p className="text-sm text-ink-muted">Any whole number of litres from {min}.</p>
      <p className="flex flex-wrap items-baseline justify-between gap-2" aria-live="polite">
        <span className="text-ink-muted">
          {litres} litres × {formatNaira(perLitre)}
        </span>
        <span className="text-2xl font-extrabold text-ink tabular-nums">
          {formatNaira(kitchenPowerTotalKobo(litres, perLitre))}
        </span>
      </p>
      <p className="text-sm font-semibold text-success">FREE delivery anywhere in Nigeria</p>
      <Button
        size="lg"
        className="w-full"
        disabled={!canBuy}
        onClick={() => {
          cart.add(product.id, litres)
          setAdded(litres)
        }}
      >
        {state === 'upcoming'
          ? 'Available from 11 December'
          : product.isAvailable
            ? (cta ?? offer.cta)
            : 'Currently unavailable'}
      </Button>
      {added !== null && (
        <p role="status" className="text-sm font-semibold text-success">
          {added} litres added to your cart.{' '}
          <Link to="/cart" className="underline">
            View cart
          </Link>
        </p>
      )}
    </div>
  )
}

/** One offer: price, free delivery beside it, value comparison and an exact add-to-cart. */
function OfferCard({
  offer,
  products,
  state,
  featured = false,
}: {
  offer: ChristmasOffer
  products: Product[]
  state: CampaignState
  featured?: boolean
}) {
  const cart = useCart()
  const product = products.find((p) => p.sku === offer.sku)
  const option = product?.options.find((o) => o.required)
  const [choice, setChoice] = useState(option?.values[0]?.code ?? '')
  const [added, setAdded] = useState(false)
  if (!product) return null
  const value = offerValueKobo(offer, products)
  const gift = offer.type === 'gift_set'
  const canBuy = state === 'live' && product.isAvailable
  const headline = offerPriceKobo(offer)

  return (
    <article
      className={`flex flex-col self-start overflow-hidden rounded-[2rem] bg-surface ring-1 ring-ink/10 ${featured ? 'lg:flex-row' : ''}`}
    >
      {offer.image ? (
        <SiteImg
          image={offer.image}
          sizes="(min-width: 1024px) 30vw, 90vw"
          className="h-auto w-full bg-stone"
        />
      ) : (
        <div className={`aspect-[4/3] bg-stone ${featured ? 'lg:aspect-auto lg:w-1/2' : ''}`}>
          <ProductImage product={product} />
        </div>
      )}
      {/* Featured (side by side): the photo sets the height, so centre the text beside it. */}
      <div
        className={`flex flex-1 flex-col gap-4 p-6 sm:p-8 ${featured ? 'lg:justify-center' : ''}`}
      >
        {featured && <p className="eyebrow text-brand-deep">Our featured Christmas offer</p>}
        <h3 className="text-title font-bold text-ink">{offer.title}</h3>
        <p className="font-semibold text-ink">{offer.tagline}</p>
        <ul className="space-y-1 text-ink-soft">
          {offer.contents.map((c) => (
            <li key={c} className="flex gap-2">
              <Spark className="mt-1.5 size-3 shrink-0 text-brand" />
              {c}
            </li>
          ))}
        </ul>
        {offer.body.map((b) => (
          <p key={b} className="text-ink-muted">
            {b}
          </p>
        ))}
        <div className="space-y-2 border-t border-ink/10 pt-4">
          <p className="text-sm font-bold text-ink-muted">
            {gift ? 'GIFT PRICE' : 'CHRISTMAS PRICE'}
          </p>
          <p className="flex flex-wrap items-center gap-3">
            <span className="text-3xl font-extrabold tracking-tight text-ink tabular-nums">
              {formatNaira(offer.priceKobo)}
              {offer.minLitres && <span className="text-lg font-bold"> per litre</span>}
            </span>
            <span className="rounded-full bg-success px-3 py-1 text-xs font-bold text-white">
              {gift ? 'FREE DELIVERY IN LAGOS' : 'FREE DELIVERY INCLUDED'}
            </span>
          </p>
          {offer.minLitres && (
            <p className="font-semibold text-ink">
              {String(offer.minLitres)} litres for {formatNaira(headline)} · minimum{' '}
              {String(offer.minLitres)} litres
            </p>
          )}
          {value !== null && value > headline && (
            <p className="text-sm text-ink-muted">
              {offer.minLitres
                ? `Regular value of ${String(offer.minLitres)} litres`
                : gift
                  ? 'Gift value'
                  : 'Bundle value'}{' '}
              {formatNaira(value)} · You save{' '}
              <strong className="text-ink">{formatNaira(value - headline)}</strong>
              <span className="block text-xs">
                Value = today’s prices of the items, plus standard ₦5,000 delivery
                {gift ? ' and ₦10,000 gift packaging and preparation' : ''}.
              </span>
            </p>
          )}
        </div>
        {gift && (
          <p className="text-sm font-semibold text-brand-deep">
            Delivered within Lagos State only. You’ll add the recipient and card details at
            checkout.
          </p>
        )}
        {option && state !== 'ended' && (
          <label className="block text-sm font-bold text-ink">
            {option.label}
            <select
              className="mt-2 w-full rounded-2xl border-2 border-ink/15 bg-cream px-4 py-3 text-base font-normal"
              value={choice}
              onChange={(e) => {
                setChoice(e.target.value)
              }}
            >
              {option.values.map((v) => (
                <option key={v.code} value={v.code}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {offer.minLitres && state !== 'ended' && (
          <>
            <LitreSelector product={product} offer={offer} state={state} />
            <Link to="/christmas-kitchen-power" className="text-sm font-semibold underline">
              More about Kitchen Power for Christmas
            </Link>
          </>
        )}
        {!offer.minLitres && state !== 'ended' && (
          <Button
            size="lg"
            disabled={!canBuy}
            onClick={() => {
              cart.add(product.id, 1, option ? { [option.code]: choice } : undefined)
              setAdded(true)
            }}
          >
            {state === 'upcoming'
              ? 'Available from 11 December'
              : product.isAvailable
                ? offer.cta
                : 'Currently unavailable'}
          </Button>
        )}
        {added && (
          <p role="status" className="text-sm font-semibold text-success">
            Added to your cart.{' '}
            <Link to={gift ? '/checkout' : '/cart'} className="underline">
              {gift ? 'Continue to checkout' : 'View cart'}
            </Link>
          </p>
        )}
      </div>
    </article>
  )
}

/**
 * The Christmas photo banner (gift-basket artwork): shared by the gift page and the
 * homepage. Text is real HTML over the photo's dark left side.
 */
export function ChristmasBanner({
  eyebrow,
  title,
  children,
  actions,
  sticker,
}: {
  eyebrow: string
  title: ReactNode
  children: ReactNode
  actions: ReactNode
  /** Phones only: a sticker on the photo's lower-left corner. */
  sticker?: ReactNode
}) {
  return (
    // Phones and tablets: text, then the portrait photo. From xl: one full-width banner,
    // the landscape photo anchored right at full height (baskets never cropped) and the
    // wall's dark brown carried to the left edge under the text.
    <header className="on-dark relative overflow-hidden bg-cocoa text-cream max-sm:flex max-sm:flex-col max-sm:bg-[#3d1b0b] xl:flex xl:min-h-[max(520px,calc(100svh-var(--top-chrome,0px)))] xl:items-center xl:bg-[#3d1b0b]">
      <div className="relative z-10 container-page py-12 max-sm:pt-14 sm:py-16 xl:py-14">
        <div className="max-w-4xl xl:max-w-[min(42rem,52%)]">
          <p className="flex items-center gap-3 eyebrow text-cream">
            <span aria-hidden="true" className="h-0.5 w-8 bg-current" />
            {eyebrow}
          </p>
          <h1 className="mt-4 text-display text-cream xl:text-[clamp(3rem,4.2vw,4.25rem)]">
            {title}
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-cream/85 xl:max-w-[34rem] xl:text-cream/90">
            {children}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">{actions}</div>
        </div>
      </div>
      {/* From xl the photo is as tall as the banner, up to 40vw (the approved scale): taller
          screens show more wall above, so the baskets stay clear of the text. Never cropped. */}
      {/* Phones (below sm): the photo comes first, edge to edge, like the original homepage. */}
      <div className="px-5 pb-12 max-sm:relative max-sm:order-first max-sm:p-0 sm:pb-16 xl:absolute xl:right-0 xl:bottom-0 xl:h-[min(100%,40vw)] xl:p-0">
        <picture className="mx-auto block w-full max-w-xs max-sm:max-w-none sm:max-w-sm xl:h-full xl:w-auto xl:max-w-none">
          <source
            media="(min-width: 1280px)"
            srcSet={imageSrcSet(siteImages.giftsHeroDesktop)}
            sizes="min(80vw, 1120px)"
            width={siteImages.giftsHeroDesktop.width}
            height={siteImages.giftsHeroDesktop.height}
          />
          <img
            src={imageUrl(siteImages.giftsHeroMobile)}
            srcSet={imageSrcSet(siteImages.giftsHeroMobile)}
            sizes="(min-width: 640px) 24rem, 100vw"
            width={siteImages.giftsHeroMobile.width}
            height={siteImages.giftsHeroMobile.height}
            alt={siteImages.giftsHeroMobile.alt}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            className="h-auto w-full rounded-[2rem] max-sm:aspect-[4/5] max-sm:rounded-none max-sm:object-cover max-sm:object-[50%_30%] xl:h-full xl:w-auto xl:max-w-none xl:rounded-none"
          />
        </picture>
        {sticker && <div className="sm:hidden">{sticker}</div>}
        {/* Fades the photo's left edge into the banner colour: no visible seam. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 hidden bg-[linear-gradient(90deg,#3d1b0b_0%,rgb(61_27_11/0.6)_18%,rgb(61_27_11/0)_42%)] xl:block"
        />
        {/* The same fade on the top edge, into the wall above. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 hidden bg-[linear-gradient(180deg,#3d1b0b_0%,rgb(61_27_11/0)_18%)] xl:block"
        />
      </div>
      {/* Darker behind the text, easing off before the baskets; a faint wash over all. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-[linear-gradient(90deg,rgb(24_10_4/0.72)_0%,rgb(24_10_4/0.55)_28%,rgb(24_10_4/0.2)_50%,rgb(24_10_4/0.08)_68%)] xl:block"
      />
    </header>
  )
}

function useOffers() {
  const { status, catalogue, error, retry } = useCatalogue()
  return { status, products: catalogue?.products ?? [], error, retry }
}

function Loading({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <div className="container-page min-h-[50svh] py-12">
      {error ? (
        <Notice tone="error" title="We couldn’t load the offers">
          {error}{' '}
          <button type="button" className="font-semibold underline" onClick={retry}>
            Try again
          </button>
        </Notice>
      ) : (
        <Spinner label="Loading Christmas offers" />
      )}
    </div>
  )
}

/** Homepage: the gift sets, then the bundles (Kitchen Power included), sold from the same cards. */
export function HomeChristmasCollections() {
  const { status, products, error, retry } = useOffers()
  const state = campaignState()
  const [featured, ...rest] = bundles
  const loading = status !== 'ready' && <Loading error={error} retry={retry} />
  return (
    <>
      <section id="christmas-gift-sets" className="scroll-mt-28 bg-cream">
        <div className="container-page space-y-8 py-16 sm:py-24">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHeading
              eyebrow="Christmas gift sets"
              title={
                <>
                  Gifts that taste like <span className="accent text-brand">home</span>
                </>
              }
            >
              Our Ewa Agoyin favourites in handwoven baskets, with a handwritten card and FREE
              delivery within Lagos State.
            </SectionHeading>
            <ButtonLink to="/christmas-gifts" variant="outline-brand">
              Explore all gift sets
            </ButtonLink>
          </div>
          <CampaignNotice state={state} />
          {loading || (
            <div className="grid gap-6 lg:grid-cols-3">
              {gifts.map((o) => (
                <OfferCard key={o.sku} offer={o} products={products} state={state} />
              ))}
            </div>
          )}
        </div>
      </section>
      <section id="christmas-bundles" className="scroll-mt-28 bg-stone">
        <div className="container-page space-y-8 py-16 sm:py-24">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHeading
              eyebrow="Christmas bundles"
              title={
                <>
                  Special Christmas <span className="accent text-brand">bundle prices</span>
                </>
              }
            >
              Sauce, beans and Agoyin Oil together, and Kitchen Power by the litre. Every offer
              comes with FREE delivery.
            </SectionHeading>
            <ButtonLink to="/christmas-sale" variant="outline-brand">
              Explore all Christmas bundles
            </ButtonLink>
          </div>
          {loading || (
            <>
              {featured && (
                <OfferCard offer={featured} products={products} state={state} featured />
              )}
              <div className="grid gap-6 md:grid-cols-2">
                {rest.map((o) => (
                  <OfferCard key={o.sku} offer={o} products={products} state={state} />
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </>
  )
}

export function ChristmasSalePage() {
  const { status, products, error, retry } = useOffers()
  const state = campaignState()
  const [featured, ...rest] = bundles

  return (
    <>
      <PageHeader
        eyebrow={`Christmas offers · ${CHRISTMAS.period}`}
        title={
          <>
            Another Christmas. Another jollof rice and chicken?{' '}
            <span className="accent">How about something special this year?</span>
          </>
        }
        tone="ink"
        aside={
          <SiteImg
            image={siteImages.servingSquare}
            sizes="(min-width: 1024px) 40vw, 90vw"
            eager
            className="aspect-square w-full rounded-[2rem] object-cover"
          />
        }
      >
        <p className="font-bold">
          Give your family and visitors something delicious to get excited about!
        </p>
        <p className="mt-3">
          Bring the unforgettable taste of authentic Lagos Ewa Agoyin to your Christmas table.
        </p>
        <p className="mt-3">
          And no, we’re not asking you to cancel your jollof rice and chicken. 😂 Keep your
          Christmas favourites. Just give everyone another reason to get excited about the food!
        </p>
        <div className="mt-6">
          <a href="#offers" className={buttonClasses('light', 'lg')}>
            Get your Christmas bundle
          </a>
        </div>
      </PageHeader>

      <div id="offers" className="container-page scroll-mt-28 space-y-6 py-12 sm:py-16">
        <CampaignNotice state={state} />
        {status !== 'ready' ? (
          <Loading error={error} retry={retry} />
        ) : (
          <>
            {featured && <OfferCard offer={featured} products={products} state={state} featured />}
            <SectionHeading
              eyebrow="Christmas bundles"
              title="We’ve made it even easier to get everything you need!"
            >
              Forget buying everything separately and trying to figure out what goes with what.
              Every bundle comes with FREE delivery.
            </SectionHeading>
            <div className="grid gap-6 md:grid-cols-2">
              {rest.map((o) => (
                <OfferCard key={o.sku} offer={o} products={products} state={state} />
              ))}
            </div>
          </>
        )}
      </div>

      <Section tone="stone">
        <SectionHeading title="This Christmas, bring back the taste that never gets old!">
          <p>
            You know that feeling when you taste something and suddenly, you’re transported back to
            your childhood? The soft beans. The rich, flavourful sauce. That distinctive taste that
            makes you want to scoop up just a little more.
          </p>
          <p className="mt-4">
            Picture your Christmas spread. The jollof rice is ready. The chicken is looking
            delicious. Then comes the Ewa Agoyin! Serve it with fried plantain, yam, potatoes or
            bread.
          </p>
          <p className="mt-4 font-bold text-ink">
            It’s not just about serving something different. It’s about creating another delicious
            Christmas memory.
          </p>
        </SectionHeading>
      </Section>

      <Section>
        <SectionHeading title="The best part? You don’t have to stress yourself!">
          Christmas cooking can be exhausting. We’ve already taken care of some of the most
          time-consuming parts.
        </SectionHeading>
        <ul className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            [
              'Agoyin Sauce: ready to eat!',
              'No peeling, blending, frying pepper or spending hours preparing the sauce. Simply heat and enjoy!',
            ],
            [
              'Agoyin Oil: ready to use!',
              'Your Agoyin Oil is ready for your cooking. No extra preparation required.',
            ],
            [
              'Honey beans: already hand-picked!',
              'Less time sorting through beans. More convenience when preparing your meal.',
            ],
          ].map(([title, body]) => (
            <li key={title} className="rounded-[2rem] bg-stone p-6">
              <p className="font-bold text-ink">❤️ {title}</p>
              <p className="mt-2 text-ink-muted">{body}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-lg font-bold text-ink">
          An exciting Christmas menu doesn’t have to mean extra Christmas stress.
        </p>
      </Section>

      <Section tone="ink">
        <SectionHeading dark title="And yes, we’re giving you free delivery!">
          <p>
            You’ve got enough Christmas expenses already. When you purchase any of our featured
            Christmas bundles, delivery is FREE: to your door in Lagos, or by waybill to a park or
            terminal in your town elsewhere in Nigeria.
          </p>
          <p className="mt-4">
            Each order is delivered to one address. To send to different addresses, please place a
            separate order for each.
          </p>
        </SectionHeading>
      </Section>

      <Section tone="stone">
        <SectionHeading title="Frequently asked questions" />
        <dl className="mt-8 grid gap-6 md:grid-cols-2">
          {[
            [
              'Is the Agoyin Sauce already cooked?',
              'Yes! Our Agoyin Sauce is ready to eat. Simply heat it and enjoy.',
            ],
            [
              'What can I eat Agoyin Sauce with?',
              'You can enjoy it with beans, yam, plantain, potatoes and other favourites.',
            ],
            [
              'Do I have to buy the complete bundle?',
              'Not at all! You can choose whichever bundle suits your needs and budget.',
            ],
            [
              'Is delivery really free?',
              'Yes! Free delivery is included in the featured Christmas promotional bundle offers.',
            ],
            [
              'Are these prices available on WhatsApp too?',
              'These special Christmas promotional prices are exclusive to orders placed through our website.',
            ],
            [
              'When does the promotion end?',
              'Our Christmas promotion runs from December 11 to December 19, 2026.',
            ],
          ].map(([q, a]) => (
            <div key={q} className="rounded-[2rem] bg-surface p-6">
              <dt className="font-bold text-ink">{q}</dt>
              <dd className="mt-2 text-ink-muted">{a}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section>
        <SectionHeading title="Don’t let another Christmas go by with the same old menu!">
          <p>
            Your jollof rice and chicken can stay. Your family traditions can stay. But this year,
            give everyone something new to get excited about.
          </p>
          <p className="mt-4 font-bold text-ink">
            Shop our Christmas bundles from {CHRISTMAS.period}. Choose your bundle. Place your
            order. Let us take care of the rest.
          </p>
        </SectionHeading>
        <div className="mt-8 flex flex-wrap gap-4">
          <a href="#offers" className={buttonClasses('primary', 'lg')}>
            Choose your bundle
          </a>
          <ButtonLink to="/christmas-gifts" variant="secondary" size="lg">
            See our Christmas gift sets
          </ButtonLink>
        </div>
      </Section>
    </>
  )
}

export function ChristmasGiftsPage() {
  const { status, products, error, retry } = useOffers()
  const state = campaignState()

  return (
    <>
      <ChristmasBanner
        eyebrow={`Christmas gift collection · ${CHRISTMAS.period}`}
        title={
          <>
            Still wondering what to get everyone for Christmas?{' '}
            <span className="accent">We’ve made that easy.</span>
          </>
        }
        actions={
          <a href="#gifts" className={buttonClasses('light', 'lg')}>
            Choose a gift
          </a>
        }
      >
        This Christmas, give the gift of delicious memories with the Agoyin Sauce Special Christmas
        Gift Collection: our authentic Lagos Ewa Agoyin favourites in beautifully presented gift
        sets, with a handwritten card and FREE delivery within Lagos State.
      </ChristmasBanner>

      <Section>
        <SectionHeading title="A gift that’s beautiful even before they open it. ❤️">
          <p>
            A beautifully handwoven basket, dressed with an elegant ribbon and decorative net. A
            delicious selection of Agoyin Sauce Special favourites, nestled in crinkle paper. And a
            handwritten greeting card carrying a personal message from you.
          </p>
          <p className="mt-4">
            Give us the exact message you’d like us to write, and we’ll handwrite it for you. Not
            sure what to say? Tell us who the person is and what you’d like your message to
            communicate, and we’ll help you craft something thoughtful.
          </p>
          <p className="mt-4">
            Have the gift delivered directly to the recipient, or to you so you can present it
            personally.
          </p>
        </SectionHeading>
      </Section>

      <div id="gifts" className="container-page scroll-mt-28 space-y-6 py-12 sm:py-16">
        <SectionHeading title="Choose the gift that says “I thought of you.”" />
        <Notice tone="warning" title="Lagos State only">
          Our Christmas gift hamper service and free delivery are available within Lagos State only.
          Each order goes to one address, so please place a separate order for each recipient.
        </Notice>
        <CampaignNotice state={state} />
        {status !== 'ready' ? (
          <Loading error={error} retry={retry} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            {gifts.map((o) => (
              <OfferCard key={o.sku} offer={o} products={products} state={state} />
            ))}
          </div>
        )}
      </div>

      <Section tone="stone">
        <SectionHeading title="What makes this gift special?" />
        <ul className="mt-6 grid gap-3 text-ink-soft sm:grid-cols-2">
          {[
            'A beautiful handwoven gift basket.',
            'Your selected Agoyin Sauce Special products.',
            'Elegant ribbon and decorative net finishing.',
            'Crinkle paper filler for a lovely presentation.',
            'A personalised handwritten greeting card with your own message.',
            'Careful preparation and presentation.',
            'FREE delivery within Lagos State.',
          ].map((t) => (
            <li key={t} className="flex gap-2">
              <Spark className="mt-1.5 size-3 shrink-0 text-brand" />
              {t}
            </li>
          ))}
        </ul>
      </Section>

      <Section>
        <SectionHeading title="Who can you surprise this Christmas?" />
        <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Your parents', 'Give them a taste of home and let them know they’re appreciated.'],
            ['Your siblings', 'Surprise them with something they’ll genuinely enjoy.'],
            [
              'Your friends',
              'Because friendship deserves more than another generic Christmas gift.',
            ],
            ['Your colleagues and business associates', 'Send a thoughtful gift that stands out.'],
            ['Your host', 'Visiting someone this Christmas? Don’t arrive empty-handed.'],
            [
              'Your loved ones in Lagos',
              'Surprise them at home or send a gift to their workplace.',
            ],
          ].map(([who, why]) => (
            <div key={who} className="rounded-[2rem] bg-stone p-6">
              <dt className="font-bold text-ink">{who}</dt>
              <dd className="mt-1 text-ink-muted">{why}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section tone="ink">
        <SectionHeading dark title="How to send your Christmas gift" />
        <ol className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {[
            ['Choose your gift set', 'Select the gift set you think your recipient will love.'],
            [
              'Provide the recipient’s details',
              'Tell us who the gift is going to, with their delivery address and contact information.',
            ],
            [
              'Personalise your gift card',
              'Tell us who the gift is from and the message to write on the card. Don’t know what to write? Tell us who the recipient is and what you’d like to communicate, and we’ll help.',
            ],
            [
              'Choose your delivery option',
              'Deliver directly to the recipient, or to you so you can present it personally.',
            ],
          ].map(([title, body], i) => (
            <li key={title} className="rounded-[2rem] bg-cream/5 p-6 ring-1 ring-cream/15">
              <p className="text-sm font-bold text-gold">STEP {i + 1}</p>
              <p className="mt-2 font-bold text-cream">{title}</p>
              <p className="mt-2 text-cream/80">{body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-lg font-bold text-cream">
          That’s it! We’ll take care of the rest, including FREE delivery within Lagos.
        </p>
      </Section>

      <Section>
        <SectionHeading title="Now you know what to get them!">
          <p>
            Let Agoyin Sauce Special help you make their Christmas a little more delicious, personal
            and memorable. Available {CHRISTMAS.period}.
          </p>
          <p className="mt-4 font-bold text-ink">
            A beautiful gift. A personal message. FREE delivery within Lagos.
          </p>
        </SectionHeading>
        <div className="mt-8 flex flex-wrap gap-4">
          <a href="#gifts" className={buttonClasses('primary', 'lg')}>
            Choose your gift
          </a>
          <ButtonLink to="/christmas-sale" variant="secondary" size="lg">
            See our Christmas bundles
          </ButtonLink>
        </div>
      </Section>
    </>
  )
}

const kitchenPowerOffer = bundles.find((o) => o.minLitres)

/** /christmas-kitchen-power: the same Kitchen Power offer as the sale page, in depth. */
export function ChristmasKitchenPowerPage() {
  const { status, products, error, retry } = useOffers()
  const state = campaignState()
  const product = products.find((p) => p.sku === kitchenPowerOffer?.sku)
  const offer = kitchenPowerOffer
  // Comparison from today's normal price (₦15,650/L at launch) and standard delivery.
  const regular4 = product ? product.unitPriceKobo * 4 : null
  const offer4 = offer ? offerPriceKobo(offer) : null
  const saving =
    regular4 !== null && offer4 !== null ? regular4 + STANDARD_DELIVERY_KOBO - offer4 : null
  const lead = product?.leadTime
  const production = lead
    ? `${String(lead.minDays)}–${String(lead.maxDays)} working days`
    : '3–5 working days'

  const buy =
    status !== 'ready' || !offer ? (
      <Loading error={error} retry={retry} />
    ) : product ? (
      <LitreSelector
        product={product}
        offer={offer}
        state={state}
        cta="Order your Kitchen Power now"
      />
    ) : (
      <Notice tone="info">Kitchen Power is not available to order online at the moment.</Notice>
    )

  return (
    <>
      <PageHeader
        eyebrow={`Christmas offer · ${CHRISTMAS.period}`}
        title={
          <>
            This Christmas, don’t let the Agoyin Sauce{' '}
            <span className="accent">finish before the party!</span>
          </>
        }
        tone="ink"
        aside={
          <div className="space-y-4 rounded-[2rem] bg-cream p-6 text-ink">
            <p className="eyebrow text-brand-deep">Kitchen Power Christmas price</p>
            <p className="text-4xl font-extrabold tracking-tight tabular-nums">
              4 litres for {offer4 !== null ? formatNaira(offer4) : '₦60,000'}
            </p>
            <p className="flex flex-wrap gap-2 text-sm font-bold">
              <span className="rounded-full bg-success px-3 py-1 text-white">FREE DELIVERY</span>
              {saving !== null && saving > 0 && (
                <span className="rounded-full bg-gold px-3 py-1">SAVE {formatNaira(saving)}</span>
              )}
            </p>
            <p className="text-sm text-ink-muted">
              {offer ? formatNaira(offer.priceKobo) : '₦15,000'} per litre · minimum 4 litres ·
              larger quantities available
            </p>
            {state === 'ended' ? (
              <p className="font-semibold text-brand-deep">
                This Christmas offer ended on 19 December 2026.
              </p>
            ) : (
              <a href="#order" className={buttonClasses('primary', 'lg', 'w-full')}>
                Order your Kitchen Power now
              </a>
            )}
          </div>
        }
      >
        <p>You know how it is.</p>
        <p className="mt-3">
          Christmas is here. The family is gathering. Friends are visiting. The children are home.
          Relatives are coming around, and before you know it, your house is full of people!
        </p>
        <p className="mt-3">
          Have you thought about how much Agoyin Sauce you’ll need to keep everybody happy?
        </p>
      </PageHeader>

      <div className="bg-brand px-4 py-3 text-center font-semibold text-cream">
        Christmas promotion {CHRISTMAS.period}: ₦15,000 per litre on 4 litres or more, with FREE
        delivery throughout Nigeria.
      </div>

      <Section>
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <SectionHeading title="Nobody wants to hear that the sauce has finished!">
            <p>
              There’s jollof rice, chicken, plantain, yam, beans and all the delicious things
              everyone looks forward to. But wait…
            </p>
            <p className="mt-4">
              One thing is certain: when people really enjoy that authentic Lagos Agoyin taste,
              nobody wants to hear that the sauce has finished!
            </p>
            <p className="mt-4">
              Whether you’re preparing for a big family Christmas, hosting friends and visitors,
              throwing a party or catering an event, you deserve to have enough delicious Agoyin
              Sauce to go round.
            </p>
            <p className="mt-4 font-bold text-ink">
              And that’s exactly why we created KITCHEN POWER!
            </p>
          </SectionHeading>
          {product && (
            <div className="aspect-[1080/719] overflow-hidden rounded-[2rem] bg-cream">
              <ProductImage product={product} />
            </div>
          )}
        </div>
      </Section>

      <Section tone="stone">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <SectionHeading title="Four litres of pure Agoyin goodness. Yes, four whole litres!">
              <p>
                Imagine having 4 litres of our delicious Agoyin Sauce ready for your Christmas
                preparations. No rushing to order several small jars. No worrying that you’ve
                underestimated how much your guests will enjoy it.
              </p>
              <p className="mt-4">
                Just plenty of rich, flavourful Agoyin Sauce to accompany your meals and keep
                everyone coming back for more. And if 4 litres isn’t enough for your plans, you can
                order more!
              </p>
              <p className="mt-4 font-bold text-ink">
                4 litres. 8 litres. 12 litres. 20 litres. As much as you need! Four litres is simply
                the minimum order quantity.
              </p>
            </SectionHeading>
          </div>
          <div id="order" className="scroll-mt-28 space-y-4">
            <h2 className="text-headline text-ink">Choose your quantity</h2>
            <CampaignNotice state={state} />
            {state !== 'ended' && buy}
          </div>
        </div>
      </Section>

      <Section>
        <SectionHeading title="Wait! The Christmas offer is even better!">
          Let’s do the maths. Our regular price for 4 litres of Agoyin Sauce is{' '}
          {regular4 !== null ? formatNaira(regular4) : '₦62,600'}, and that’s before delivery!
        </SectionHeading>
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <dl className="space-y-3 rounded-[2rem] bg-stone p-6 text-lg">
            <div className="flex justify-between gap-4">
              <dt>Regular 4-litre price</dt>
              <dd className="font-semibold tabular-nums">
                {regular4 !== null ? formatNaira(regular4) : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Regular delivery</dt>
              <dd className="font-semibold tabular-nums">{formatNaira(STANDARD_DELIVERY_KOBO)}</dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-ink/15 pt-3">
              <dt>Total regular cost</dt>
              <dd className="font-semibold tabular-nums">
                {regular4 !== null ? formatNaira(regular4 + STANDARD_DELIVERY_KOBO) : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-bold text-ink">Your Christmas price</dt>
              <dd className="font-extrabold text-ink tabular-nums">
                {offer4 !== null ? formatNaira(offer4) : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-bold text-ink">Delivery</dt>
              <dd className="font-extrabold text-success">FREE!</dd>
            </div>
          </dl>
          <div className="flex flex-col justify-center rounded-[2rem] bg-ink p-8 text-cream">
            <p className="text-display text-gold">
              You save {saving !== null ? formatNaira(saving) : '₦7,600'}!
            </p>
            <p className="mt-4 text-cream/85">
              You’re getting more than enough Agoyin Sauce for your gathering, paying less than the
              regular combined cost, and keeping the delivery money in your pocket.
            </p>
            <p className="mt-4 font-bold">Now, tell me, why wouldn’t you take advantage of that?</p>
          </div>
        </div>
      </Section>

      <Section tone="stone">
        <SectionHeading title="Need more than four litres? Order more!">
          <p>
            Perhaps you’re catering a Christmas event. Maybe you run a food business. Perhaps you’re
            hosting a really big family gathering. Whatever your plans, you can increase your order.
          </p>
          <p className="mt-4">
            Our Christmas Kitchen Power price is{' '}
            <strong className="text-ink">
              {offer ? formatNaira(offer.priceKobo) : '₦15,000'} per litre
            </strong>
            , with FREE delivery on orders of 4 litres and above throughout the promotion.
          </p>
        </SectionHeading>
        <table className="mt-8 w-full max-w-xl overflow-hidden rounded-[2rem] bg-surface text-lg">
          <caption className="sr-only">Christmas prices by quantity</caption>
          <thead>
            <tr className="bg-ink text-cream">
              <th scope="col" className="px-6 py-3 text-left">
                Quantity
              </th>
              <th scope="col" className="px-6 py-3 text-right">
                Christmas price
              </th>
            </tr>
          </thead>
          <tbody>
            {[4, 8, 12, 20].map((n) => (
              <tr key={n} className="border-t border-ink/10">
                <td className="px-6 py-3">{n} litres</td>
                <td className="px-6 py-3 text-right font-bold tabular-nums">
                  {formatNaira(kitchenPowerTotalKobo(n, offer?.priceKobo ?? 1_500_000))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-ink-muted">
          These are examples: you can order any whole number of litres from 4 upwards.
        </p>
      </Section>

      <Section>
        <SectionHeading title="Freshly made for your order">
          <p>
            There’s something you should know. Kitchen Power is a custom-made product. We don’t just
            pick it from a shelf and send it to you.
          </p>
          <p className="mt-4">
            Once you place your order, we get the necessary materials and prepare your Agoyin Sauce
            specially for you. Production takes approximately{' '}
            <strong className="text-ink">{production}</strong>. This gives us time to prepare the
            sauce, allow it to cool and package it properly.
          </p>
          <p className="mt-4">
            Delivery time is separate from production time. So, if you’re planning a Christmas party
            or a large gathering, please place your order early!
          </p>
        </SectionHeading>
      </Section>

      <Section tone="ink">
        <SectionHeading dark title="Free delivery throughout Nigeria">
          <p>
            Every Kitchen Power order of 4 litres or more during the promotion is delivered free: to
            your door in Lagos, or by waybill to a park or terminal in your town elsewhere in
            Nigeria, where you collect it.
          </p>
          <p className="mt-4">
            Each order goes to one address. To send to different addresses, please place a separate
            order for each.
          </p>
        </SectionHeading>
      </Section>

      <Section tone="stone">
        <SectionHeading title="Frequently asked questions" />
        <dl className="mt-8 grid gap-6 md:grid-cols-2">
          {[
            [
              'What is the minimum order?',
              '4 litres. You can order any whole number of litres above that.',
            ],
            [
              'Does the Christmas price apply to larger orders?',
              'Yes. Every litre is ₦15,000 on orders of 4 litres or more during the promotion.',
            ],
            [
              'Is delivery really free?',
              'Yes, on Kitchen Power orders of 4 litres or more during the promotion, anywhere in Nigeria.',
            ],
            [
              'How long does it take?',
              `Kitchen Power is made for your order. Production takes approximately ${production}; delivery time is separate.`,
            ],
            [
              'Are these prices available on WhatsApp too?',
              'These special Christmas promotional prices are exclusive to orders placed through our website.',
            ],
            [
              'When does the promotion end?',
              'Our Christmas promotion runs from December 11 to December 19, 2026.',
            ],
          ].map(([q, a]) => (
            <div key={q} className="rounded-[2rem] bg-surface p-6">
              <dt className="font-bold text-ink">{q}</dt>
              <dd className="mt-2 text-ink-muted">{a}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section>
        <SectionHeading title="Don’t wait until the house is full!">
          <p>
            Christmas is a time to enjoy good food, welcome people, make memories and spend time
            with the people who matter. You have enough things to organise already. Don’t leave your
            Agoyin Sauce preparation until the last minute.
          </p>
          <p className="mt-4 font-bold text-ink">
            More Agoyin Sauce. More people to enjoy it. More reasons to gather around the table!
          </p>
        </SectionHeading>
        <div className="mt-8 rounded-[2rem] bg-gold p-8 text-ink">
          <p className="text-headline">Your Christmas Kitchen Power is waiting!</p>
          <p className="mt-3 text-xl font-bold">
            4 litres for {offer4 !== null ? formatNaira(offer4) : '₦60,000'}. FREE delivery.
            {saving !== null && saving > 0 ? ` Save ${formatNaira(saving)}.` : ''}
          </p>
          <p className="mt-2">
            Minimum order: 4 litres. Larger quantities available. Christmas promotion:{' '}
            {CHRISTMAS.period}.
          </p>
          {state !== 'ended' && (
            <a href="#order" className={buttonClasses('dark', 'lg', 'mt-6')}>
              Order your Kitchen Power now
            </a>
          )}
        </div>
      </Section>
    </>
  )
}
