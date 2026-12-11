import { formatNaira } from '../../lib/money'
import { offerLive } from '../cart/pricing'
import { priceLabel } from './format'
import type { Product } from './types'

/**
 * Product price, with the crossed-out comparison price and the saving when
 * the catalogue sets one (e.g. the 3-jar bundle against three single jars).
 */
export function Price({ product, size = 'md' }: { product: Product; size?: 'md' | 'lg' }) {
  const big = size === 'lg'
  const offer = offerLive(product) ? product.offer : null
  if (offer) {
    // Christmas price; the server applies the same offer at checkout.
    return (
      <div>
        <p
          className={`tabular-nums ${big ? 'text-4xl' : 'text-lg'} font-extrabold tracking-tight text-ink`}
        >
          {formatNaira(offer.unitPriceKobo)}
          {product.unitLabel === 'litre' && ' per litre'}
        </p>
        {/* Free delivery is the benefit, so it leads; the offer label is secondary. */}
        <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full bg-success font-extrabold tracking-wide whitespace-nowrap text-white uppercase ${big ? 'px-3 py-1 text-sm' : 'px-2.5 py-1 text-[0.7rem] leading-none'}`}
          >
            <TruckIcon className={big ? 'size-4' : 'size-3.5'} />
            Free delivery
          </span>
          <span
            className={`rounded-full bg-success/10 font-semibold whitespace-nowrap text-success ring-1 ring-success/30 ring-inset ${big ? 'px-2.5 py-0.5 text-xs' : 'px-2 py-0.5 text-[0.65rem]'}`}
          >
            Christmas offer
          </span>
        </p>
      </div>
    )
  }
  const compareAt = product.compareAtPriceKobo
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
        <span
          className={
            big
              ? 'text-4xl font-extrabold tracking-tight text-ink'
              : 'text-lg font-extrabold tracking-tight text-ink'
          }
        >
          {priceLabel(product)}
        </span>
        {compareAt !== null && (
          <s className={big ? 'text-xl text-ink-muted' : 'text-sm text-ink-muted'}>
            <span className="sr-only">Was </span>
            {formatNaira(compareAt)}
          </s>
        )}
      </p>
      {compareAt !== null && (
        <p
          className={`mt-1 inline-block rounded-full bg-success px-2.5 py-0.5 font-bold text-white ${big ? 'text-sm' : 'text-xs'}`}
        >
          Save {formatNaira(compareAt - product.unitPriceKobo)}
          {big && ' compared with buying the items separately'}
        </p>
      )}
    </div>
  )
}

function TruckIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d="M3 6h11v9H3zM14 9h4l3 3v3h-7z" />
      <circle cx="7" cy="17.5" r="1.75" />
      <circle cx="17" cy="17.5" r="1.75" />
    </svg>
  )
}
