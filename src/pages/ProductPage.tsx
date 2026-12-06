import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { SiteImg } from '../components/SiteImg'
import { Spinner } from '../components/Spinner'
import { VideoPlayer } from '../components/VideoPlayer'
import { imageUrl } from '../config/siteImages'
import { deliveryPolicy, whatsappLink } from '../config/business'
import { useCart } from '../features/cart/cart-context'
import type { LineOptions } from '../features/cart/pricing'
import { AvailabilityBadge } from '../features/catalogue/AvailabilityBadge'
import { leadTimeLabel, minimumLabel } from '../features/catalogue/format'
import { Price } from '../features/catalogue/Price'
import { ProductImage } from '../features/catalogue/ProductImage'
import { productMedia } from '../features/catalogue/productMedia'
import { QuantityStepper } from '../features/catalogue/QuantityStepper'
import type { BundleItem, Product, ProductOption } from '../features/catalogue/types'
import { useCatalogue } from '../features/catalogue/useCatalogue'
import { formatNaira } from '../lib/money'
import { NotFoundPage } from './NotFoundPage'

function Detail({
  title,
  children,
  media,
}: {
  title: string
  children: React.ReactNode
  media?: React.ReactNode
}) {
  return (
    <div className="border-t border-stone py-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-2 whitespace-pre-line text-ink-soft">{children}</div>
      {media && <div className="mt-5">{media}</div>}
    </div>
  )
}

/** The product's own photo, then any storefront gallery images, with thumbnails. */
function Gallery({ product }: { product: Product }) {
  const extra = productMedia[product.sku]?.gallery ?? []
  const [index, setIndex] = useState(0)
  const current = index === 0 ? undefined : extra[index - 1]
  const frame = 'aspect-square overflow-hidden rounded-[2rem] border border-stone bg-cream'
  return (
    <div className="lg:sticky lg:top-24">
      <div className={frame}>
        {current ? (
          <SiteImg
            image={current}
            sizes="(min-width: 1024px) 524px, 100vw"
            className="size-full object-cover"
          />
        ) : (
          <ProductImage product={product} eager fit="contain" />
        )}
      </div>
      {extra.length > 0 && (
        <div className="mt-3 flex gap-3">
          {[undefined, ...extra].map((image, i) => (
            <button
              key={image?.base ?? 'product'}
              type="button"
              aria-label={`Show image ${String(i + 1)} of ${String(extra.length + 1)}`}
              aria-pressed={index === i}
              onClick={() => {
                setIndex(i)
              }}
              className={`size-16 overflow-hidden rounded-xl border-2 bg-cream sm:size-20 ${index === i ? 'border-ink' : 'border-transparent hover:border-sand'}`}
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
      <ul className="space-y-2">
        {rows.map((i) => (
          <li key={i.name}>
            <span className="font-semibold text-ink">{i.label}:</span> {text(i)}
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
                sizes="(min-width: 1024px) 524px, 100vw"
                className="aspect-[3/2] w-full rounded-2xl object-cover"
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
              <figure className="grid items-center gap-5 sm:grid-cols-[minmax(0,15rem)_1fr]">
                <VideoPlayer video={media.video} className="w-full max-w-60" />
                <figcaption className="text-sm text-ink-muted">
                  <span className="block font-semibold text-ink">See it in use</span>
                  {media.videoText}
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
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="text-sm font-semibold text-ink">
        {option.label}
        {option.required && <span className="text-ink-muted"> (required)</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {option.values.map((v) => (
          <label
            key={v.code}
            className="cursor-pointer rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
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
        <p id={errorId} role="alert" className="mt-2 text-sm font-semibold text-brand-deep">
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
  const litre = product.unitLabel === 'litre'
  const urgent = whatsappLink(
    `Hello, I would like to ask about an urgent order of ${product.name}.`,
  )
  const missing = product.options.filter((o) => o.required && options[o.code] === undefined)

  return (
    <div className="space-y-5">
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
            <p className="text-sm text-ink-muted">Estimated product price</p>
            <p className="text-2xl font-bold text-ink">
              {formatNaira(product.unitPriceKobo * quantity)}
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          size="lg"
          disabled={!product.isAvailable}
          onClick={() => {
            if (missing.length > 0) {
              setShowOptionErrors(true)
              return
            }
            cart.add(product.id, quantity, options)
            setAdded(true)
          }}
        >
          {product.isAvailable ? 'Add to cart' : 'Currently unavailable'}
        </Button>
        {added && (
          <ButtonLink to="/cart" variant="secondary" size="lg">
            View cart
          </ButtonLink>
        )}
      </div>
      {added && (
        <p role="status" className="text-sm font-semibold text-success">
          Added to your cart.
        </p>
      )}
      <ul className="space-y-2 text-sm text-ink-muted">
        {product.leadTime && <li>{leadTimeLabel(product.leadTime)}</li>}
        {!product.podAllowed && (
          <li className="font-semibold text-ink">
            Online payment only: Pay on Delivery is not available for orders that include this
            product.
          </li>
        )}
        {litre && (
          <li>
            Minimum order {product.minQuantity} litres, in whole litres. Price is the number of
            litres × the current price per litre.
          </li>
        )}
        {deliveryPolicy.map((line) => (
          <li key={line}>{line}</li>
        ))}
        <li>
          Delivery is charged separately. You will see the fee at checkout before paying, or we will
          quote it for you first where it cannot be priced online.
        </li>
        {litre && (
          <li>
            Need it sooner? Urgent orders need management approval, immediate payment and available
            production capacity, so please{' '}
            {urgent ? (
              <a href={urgent} target="_blank" rel="noreferrer" className="font-semibold underline">
                contact us on WhatsApp
              </a>
            ) : (
              <Link to="/contact" className="font-semibold underline">
                contact us
              </Link>
            )}{' '}
            before ordering.
          </li>
        )}
      </ul>
    </div>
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
  const minimum = minimumLabel(product)

  return (
    <div className="container-page py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <Link to="/shop" className="hover:text-ink">
          Shop
        </Link>
        {product.category && (
          <>
            {' / '}
            <Link to={`/shop?category=${product.category.slug}`} className="hover:text-ink">
              {product.category.name}
            </Link>
          </>
        )}
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <Gallery key={product.id} product={product} />

        <div className="space-y-6">
          <AvailabilityBadge product={product} />
          <h1 className="text-3xl leading-tight font-semibold sm:text-5xl">{product.name}</h1>
          <div>
            <Price product={product} size="lg" />
            {minimum && <p className="text-sm text-ink-muted">{minimum}</p>}
          </div>
          {product.shortDescription && (
            <p className="text-lg text-ink-soft">{product.shortDescription}</p>
          )}
          <Purchase key={product.id} product={product} />

          <div>
            {product.description && (
              <Detail title="About this product">{product.description}</Detail>
            )}
            {product.kind === 'bundle' && (
              <div className="border-t border-stone py-6">
                <h2 className="text-xl font-semibold">What’s in the bundle</h2>
                {product.bundleContents ? (
                  <>
                    <ul className="mt-3 space-y-1">
                      {product.bundleContents.map((item) => (
                        <li key={item.name} className="flex justify-between gap-4">
                          <span>{item.name}</span>
                          <span className="font-semibold">× {item.quantity}</span>
                        </li>
                      ))}
                    </ul>
                    {product.options.length > 0 && (
                      <p className="mt-3 text-sm text-ink-muted">
                        The beans come in the type you choose above.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-2 text-ink-muted">
                    The full list of items in this bundle is being confirmed. Please contact us if
                    you need the contents before ordering.
                  </p>
                )}
              </div>
            )}
            <ProductFacts product={product} />
          </div>
        </div>
      </div>
    </div>
  )
}
