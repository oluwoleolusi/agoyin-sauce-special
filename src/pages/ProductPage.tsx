import { useEffect, useRef, useState, type ReactNode } from 'react'
import { VideoCredit } from '../components/Brand'
import { Link, Navigate, useParams } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { VideoPlayer } from '../components/VideoPlayer'
import { imageUrl } from '../config/siteImages'
import { whatsappLink } from '../config/business'
import { useCart } from '../features/cart/cart-context'
import { retailUnitPriceKobo, type LineOptions } from '../features/cart/pricing'
import { AvailabilityBadge } from '../features/catalogue/AvailabilityBadge'
import { leadTimeLabel, minimumLabel, priceLabel } from '../features/catalogue/format'
import { Price } from '../features/catalogue/Price'
import { ProductCard } from '../features/catalogue/ProductCard'
import { ProductImage } from '../features/catalogue/ProductImage'
import { productMedia } from '../features/catalogue/productMedia'
import { QuantityStepper } from '../features/catalogue/QuantityStepper'
import type { BundleItem, Product, ProductOption } from '../features/catalogue/types'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import { formatNaira } from '../lib/money'
import { NotFoundPage } from './NotFoundPage'

/** A product information section: heading on the left, content on the right (wide screens). */
function Detail({
  title,
  children,
  media,
}: {
  title: string
  children: ReactNode
  media?: ReactNode
}) {
  return (
    <div className="grid gap-3 border-t border-ink/15 py-7 sm:py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)] lg:gap-12">
      <h2 className="text-lg font-semibold tracking-[-0.01em] sm:text-xl">{title}</h2>
      <div className="min-w-0">
        <div className="max-w-2xl leading-relaxed whitespace-pre-line text-ink-soft">
          {children}
        </div>
        {media && <div className="mt-6">{media}</div>}
      </div>
    </div>
  )
}

/** The product's own photo, then any storefront gallery images, with thumbnails. */
function Gallery({ product }: { product: Product }) {
  const extra = productMedia[product.sku]?.gallery ?? []
  const [index, setIndex] = useState(0)
  const current = index === 0 ? undefined : extra[index - 1]
  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-[2rem] bg-stone">
        {current ? (
          <SiteImg
            image={current}
            sizes="(min-width: 1344px) 680px, (min-width: 1024px) 52vw, 100vw"
            className="size-full object-cover"
          />
        ) : (
          <ProductImage product={product} eager fit="contain" />
        )}
      </div>
      {extra.length > 0 && (
        <div className="mt-4 flex gap-3">
          {[undefined, ...extra].map((image, i) => (
            <button
              key={image?.base ?? 'product'}
              type="button"
              aria-label={`Show image ${String(i + 1)} of ${String(extra.length + 1)}`}
              aria-pressed={index === i}
              onClick={() => {
                setIndex(i)
              }}
              className={`size-18 overflow-hidden rounded-2xl border-[3px] bg-stone transition-colors sm:size-22 ${index === i ? 'border-brand' : 'border-transparent hover:border-sand'}`}
            >
              {image ? (
                <img
                  src={imageUrl(image)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
              ) : (
                <ProductImage product={product} fit="contain" className="pointer-events-none" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function shelfLifeText(item: { shelfLife: string | null; storageInfo: string | null }) {
  return [item.shelfLife && `Shelf life: ${item.shelfLife}.`, item.storageInfo]
    .filter(Boolean)
    .join(' ')
}

/**
 * Ingredients and storage come from each product's own approved wording.
 * A bundle shows them per item, labelled, so a list is never mistaken for
 * the whole bundle's contents; items without published wording are omitted.
 */
function ProductFacts({ product }: { product: Product }) {
  const items: (BundleItem & { label: string | null })[] =
    product.kind === 'bundle'
      ? (product.bundleContents ?? []).map((item) => ({ ...item, label: item.name }))
      : [
          {
            name: product.name,
            label: null,
            quantity: 1,
            ingredients: product.ingredients,
            shelfLife: product.shelfLife,
            storageInfo: product.storageInfo,
          },
        ]
  const withIngredients = items.filter((i) => i.ingredients)
  const withStorage = items.filter((i) => shelfLifeText(i))
  const media = productMedia[product.sku]
  const list = (rows: typeof items, text: (i: (typeof items)[number]) => string) =>
    rows.length === 1 && rows[0]?.label === null ? (
      <p>{text(rows[0])}</p>
    ) : (
      <ul className="space-y-3">
        {rows.map((i) => (
          <li key={i.name}>
            <span className="font-bold text-ink">{i.label}:</span> {text(i)}
          </li>
        ))}
      </ul>
    )
  return (
    <>
      {withIngredients.length > 0 && (
        <Detail
          title="Ingredients"
          media={
            media?.ingredientsImage && (
              <SiteImg
                image={media.ingredientsImage}
                sizes="(min-width: 1344px) 860px, (min-width: 1024px) 62vw, 100vw"
                className="aspect-[3/2] w-full rounded-tl-[6rem] rounded-tr-[1.5rem] rounded-br-[6rem] rounded-bl-[1.5rem] object-cover"
              />
            )
          }
        >
          {list(withIngredients, (i) => i.ingredients ?? '')}
        </Detail>
      )}
      {product.preparation && (
        <Detail
          title="How to prepare"
          media={
            media?.video && (
              <figure className="on-dark grid items-center gap-5 rounded-[1.5rem] bg-ink p-4 text-cream sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-7 sm:p-6">
                <VideoPlayer video={media.video} className="w-full rounded-[1.1rem]" />
                <figcaption className="text-[0.95rem] text-cream/85">
                  <span className="mb-2 block text-lg font-semibold text-cream">See it in use</span>
                  <VideoCredit credit={media.video.credit} />
                  <span className="mt-2 block">{media.videoText}</span>
                </figcaption>
              </figure>
            )
          }
        >
          {product.preparation}
        </Detail>
      )}
      {withStorage.length > 0 && (
        <Detail title="Shelf life and storage">{list(withStorage, shelfLifeText)}</Detail>
      )}
    </>
  )
}

function OptionPicker({
  option,
  value,
  error,
  onChange,
}: {
  option: ProductOption
  value: string | undefined
  error: boolean
  onChange: (value: string) => void
}) {
  const errorId = `option-${option.code}-error`
  return (
    <fieldset id={`option-${option.code}`} aria-describedby={error ? errorId : undefined}>
      <legend className="text-sm font-bold text-ink">
        {option.label}
        {option.required && <span className="font-semibold text-ink-muted"> (required)</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {option.values.map((v) => (
          <label
            key={v.code}
            className="flex min-h-11 cursor-pointer items-center rounded-full border-2 border-ink/20 bg-cream px-5 text-[0.95rem] font-bold text-ink transition-colors hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-cream has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name={`option-${option.code}`}
              value={v.code}
              checked={value === v.code}
              required={option.required}
              onChange={() => {
                onChange(v.code)
              }}
              className="sr-only"
            />
            {v.label}
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-sm font-bold text-brand-deep">
          Choose a {option.label.toLowerCase()} to continue.
        </p>
      )}
    </fieldset>
  )
}

function Purchase({ product }: { product: Product }) {
  const cart = useCart()
  const [quantity, setQuantity] = useState(product.minQuantity)
  const [options, setOptions] = useState<LineOptions>({})
  const [showOptionErrors, setShowOptionErrors] = useState(false)
  const [added, setAdded] = useState(false)
  const [barVisible, setBarVisible] = useState(false)
  const actionsRef = useRef<HTMLDivElement>(null)
  const litre = product.unitLabel === 'litre'
  const missing = product.options.filter((o) => o.required && options[o.code] === undefined)

  // Phones: once the main Add to cart button scrolls above the screen, a slim
  // bar keeps it in reach. Browsers without IntersectionObserver never show it.
  useEffect(() => {
    const el = actionsRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setBarVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])

  const addToCart = (fromBar = false) => {
    const firstMissing = missing[0]
    if (firstMissing) {
      setShowOptionErrors(true)
      if (!fromBar) return
      // From the sticky bar the choice is off screen: bring it into view.
      const fieldset = document.getElementById(`option-${firstMissing.code}`)
      fieldset?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      fieldset?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
      return
    }
    cart.add(product.id, quantity, options)
    setAdded(true)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-6 rounded-[2rem] bg-stone p-5 sm:p-7">
        {product.options.map((option) => (
          <OptionPicker
            key={option.code}
            option={option}
            value={options[option.code]}
            error={showOptionErrors && missing.includes(option)}
            onChange={(value) => {
              setOptions((current) => ({ ...current, [option.code]: value }))
              setAdded(false)
            }}
          />
        ))}
        <div className="flex flex-wrap items-end gap-6">
          <QuantityStepper
            product={product}
            value={quantity}
            onChange={(q) => {
              setQuantity(q)
              setAdded(false)
            }}
            label={litre ? 'Litres' : 'Quantity'}
          />
          {litre && (
            <div>
              <p className="text-sm font-semibold text-ink-muted">Estimated product price</p>
              <p className="text-3xl font-extrabold tracking-tight text-ink tabular-nums">
                {formatNaira(retailUnitPriceKobo(product, quantity) * quantity)}
              </p>
            </div>
          )}
        </div>
        <div ref={actionsRef} className="flex flex-wrap gap-3">
          <Button
            size="lg"
            className="flex-1 sm:flex-none"
            disabled={!product.isAvailable}
            onClick={() => {
              addToCart()
            }}
          >
            {product.isAvailable ? 'Add to cart' : 'Currently unavailable'}
          </Button>
          {added && (
            <ButtonLink to="/cart" variant="dark" size="lg">
              View cart
            </ButtonLink>
          )}
        </div>
        {added && (
          <p role="status" className="text-sm font-bold text-success">
            Added to your cart.
          </p>
        )}
      </div>
      {barVisible && product.isAvailable && (
        <div className="on-dark fixed inset-x-0 bottom-0 z-30 border-t border-cream/10 bg-ink/95 px-4 py-3 text-cream backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-cream/80">{product.name}</p>
              <p className="font-extrabold text-cream tabular-nums">{priceLabel(product)}</p>
            </div>
            {added ? (
              <ButtonLink to="/cart" variant="light" size="md">
                View cart
              </ButtonLink>
            ) : (
              <Button
                size="md"
                onClick={() => {
                  addToCart(true)
                }}
                aria-label={`Add ${product.name} to cart`}
              >
                Add to cart
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Purchasing conditions that apply to this product only (production time,
 * payment, minimum quantity, urgent orders), after the product information.
 * Not rendered when none apply.
 */
function MoreInformation({ product }: { product: Product }) {
  const litre = product.unitLabel === 'litre'
  const lead = leadTimeLabel(product.leadTime)
  const minimum = !litre && product.minQuantity > 1 ? minimumLabel(product) : null
  if (!lead && product.podAllowed && !litre && !minimum) return null
  const whatsapp = whatsappLink(`Hello, I would like to ask about an order of ${product.name}.`)
  return (
    <Detail title="More information">
      <ul className="space-y-3">
        {lead && <InfoLine>{lead}</InfoLine>}
        {!product.podAllowed && (
          <InfoLine strong>
            Online payment only: Pay on Delivery is not available for orders that include this
            product.
          </InfoLine>
        )}
        {litre && (
          <InfoLine>
            Minimum order {product.minQuantity} litres, in whole litres. Price is the number of
            litres × the current price per litre.
          </InfoLine>
        )}
        {minimum && <InfoLine>{minimum}.</InfoLine>}
        {litre && (
          <InfoLine>
            Ordering a larger quantity, or need it sooner? Urgent orders need management approval,
            immediate payment and available production capacity, so please{' '}
            {whatsapp ? (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-ink underline"
              >
                contact us on WhatsApp
              </a>
            ) : (
              <Link to="/contact" className="font-bold text-ink underline">
                contact us
              </Link>
            )}{' '}
            to confirm production capacity before ordering.
          </InfoLine>
        )}
      </ul>
    </Detail>
  )
}

function InfoLine({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  return (
    <li className={`flex gap-3 ${strong ? 'font-bold text-ink' : ''}`}>
      <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand" />
      <span>{children}</span>
    </li>
  )
}

function Related({ product, all }: { product: Product; all: Product[] }) {
  const others = all.filter((p) => p.id !== product.id && p.offer?.type !== 'gift_set')
  const sameCategory = others.filter((p) => p.category?.id === product.category?.id)
  const picks = [...sameCategory, ...others.filter((p) => !sameCategory.includes(p))].slice(0, 4)
  if (picks.length === 0) return null
  return (
    <section className="bg-stone">
      <div className="container-page py-12 sm:py-16">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-title">More from our range</h2>
          <ButtonLink to="/shop" variant="outline-brand">
            View all products
          </ButtonLink>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-x-4 gap-y-10 min-[360px]:grid-cols-2 sm:gap-x-6 lg:grid-cols-4">
          {picks.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </div>
    </section>
  )
}

export function ProductPage() {
  const { slug } = useParams()
  const { status, catalogue, error } = useCatalogue()

  if (status === 'loading') {
    return (
      // Full-height placeholder: keeps the footer below the fold while the
      // catalogue loads, so the page doesn't jump (layout shift) when it arrives.
      <div className="container-page min-h-[100svh]">
        <Spinner label="Loading product" />
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div className="container-page py-10">
        <Notice tone="error" title="We could not load this product">
          {error}
        </Notice>
      </div>
    )
  }
  const product = catalogue.products.find((p) => p.slug === slug)
  if (!product) return <NotFoundPage />
  // Gift sets need the recipient and card details collected on the gift page.
  if (product.offer?.type === 'gift_set') return <Navigate to="/christmas-gifts" replace />

  return (
    <>
      <div className="container-page pt-6 pb-16 sm:pt-8">
        <nav aria-label="Breadcrumb" className="text-sm font-semibold text-ink-muted">
          <Link to="/shop" className="hover:text-ink">
            Shop
          </Link>
          {product.category && (
            <>
              <span aria-hidden="true" className="mx-2 text-sand">
                /
              </span>
              <Link to={`/shop?category=${product.category.slug}`} className="hover:text-ink">
                {product.category.name}
              </Link>
            </>
          )}
        </nav>

        {/* Purchase: image, name, price, short description and the controls only.
            Production, payment and minimum-order conditions are in More information. */}
        <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
          <Gallery key={product.id} product={product} />

          <div className="space-y-7">
            {!product.isAvailable && <AvailabilityBadge product={product} />}
            <h1 className="text-[clamp(2.125rem,4.2vw,3.25rem)] leading-[1.02]">{product.name}</h1>
            <Price product={product} size="lg" />
            {product.shortDescription && (
              <p className="text-xl leading-relaxed text-ink-soft">{product.shortDescription}</p>
            )}
            <Purchase key={product.id} product={product} />
          </div>
        </div>

        <div className="mt-12">
          {product.description && <Detail title="About this product">{product.description}</Detail>}
          {product.kind === 'bundle' && (
            <div className="grid gap-3 border-t border-ink/15 py-7 sm:py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)] lg:gap-12">
              <h2 className="text-lg font-semibold tracking-[-0.01em] sm:text-xl">
                What’s in the bundle
              </h2>
              {product.bundleContents ? (
                <div className="max-w-2xl">
                  <ul className="grid gap-3 sm:grid-cols-3">
                    {product.bundleContents.map((item) => {
                      // Each component is also sold on its own: show its own photo.
                      const own = catalogue.products.find((p) => p.name === item.name)
                      const body = (
                        <>
                          <span className="block aspect-square overflow-hidden rounded-2xl bg-stone">
                            {own && <ProductImage product={own} fit="contain" />}
                          </span>
                          <span className="mt-3 flex items-start justify-between gap-3">
                            <span className="font-bold text-ink">{item.name}</span>
                            <span className="shrink-0 font-extrabold whitespace-nowrap text-ink">
                              × {item.quantity}
                            </span>
                          </span>
                        </>
                      )
                      return (
                        <li key={item.name}>
                          {own ? (
                            <Link
                              to={`/products/${own.slug}`}
                              className="group block hover:[&_.font-bold]:text-brand-deep"
                            >
                              {body}
                            </Link>
                          ) : (
                            body
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  {product.options.length > 0 && (
                    <p className="mt-3 text-ink-muted">
                      The beans come in the type you choose above.
                    </p>
                  )}
                </div>
              ) : (
                <p className="max-w-2xl text-lg text-ink-muted">
                  The full list of items in this bundle is being confirmed. Please contact us if you
                  need the contents before ordering.
                </p>
              )}
            </div>
          )}
          <ProductFacts product={product} />
          <MoreInformation product={product} />
        </div>
      </div>
      <Related product={product} all={catalogue.products} />
    </>
  )
}
