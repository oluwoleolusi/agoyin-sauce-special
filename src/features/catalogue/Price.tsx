import { formatNaira } from '../../lib/money'
import { priceLabel } from './format'
import type { Product } from './types'

/**
 * Product price, with the crossed-out comparison price and the saving when
 * the catalogue sets one (e.g. the 3-jar bundle against three single jars).
 */
export function Price({ product, size = 'md' }: { product: Product; size?: 'md' | 'lg' }) {
  const compareAt = product.compareAtPriceKobo
  const big = size === 'lg'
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
