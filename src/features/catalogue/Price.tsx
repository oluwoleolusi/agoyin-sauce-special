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
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className={big ? 'text-2xl font-bold text-ink' : 'text-lg font-bold text-ink'}>
          {priceLabel(product)}
        </span>
        {compareAt !== null && (
          <s className={big ? 'text-lg text-ink-muted' : 'text-sm text-ink-muted'}>
            <span className="sr-only">Was </span>
            {formatNaira(compareAt)}
          </s>
        )}
      </p>
      {compareAt !== null && (
        <p
          className={
            big ? 'text-sm font-semibold text-success' : 'text-xs font-semibold text-success'
          }
        >
          Save {formatNaira(compareAt - product.unitPriceKobo)}
          {big && ' compared with buying the items separately'}
        </p>
      )}
    </div>
  )
}
