import { useId, useState } from 'react'
import { normaliseQuantity } from '../cart/pricing'
import type { Product } from './types'

/** Quantity control that only commits valid quantities for the product. */
export function QuantityStepper({
  product,
  value,
  onChange,
  label = 'Quantity',
  compact = false,
}: {
  product: Product
  value: number
  onChange: (quantity: number) => void
  label?: string
  compact?: boolean
}) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const unit = product.unitLabel === 'litre' ? 'litres' : ''
  const atMin = value <= product.minQuantity
  const atMax = product.maxQuantity !== null && value >= product.maxQuantity
  const size = compact ? 'size-8' : 'size-11'

  const commit = (raw: string) => {
    setDraft(null)
    const next = Number(raw)
    onChange(normaliseQuantity(product, Number.isFinite(next) ? next : value))
  }

  return (
    <div>
      <label
        htmlFor={id}
        className={compact ? 'sr-only' : 'mb-1.5 block text-sm font-semibold text-ink'}
      >
        {label}
        {unit ? ` (${unit})` : ''}
      </label>
      <div className="inline-flex items-center rounded-full border border-ink/15 bg-white">
        <button
          type="button"
          className={`${size} rounded-full text-lg font-semibold text-ink hover:bg-stone disabled:opacity-30`}
          onClick={() => {
            onChange(normaliseQuantity(product, value - product.quantityStep))
          }}
          disabled={atMin}
          aria-label={`Decrease ${label.toLowerCase()}`}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={product.minQuantity}
          step={product.quantityStep}
          max={product.maxQuantity ?? undefined}
          value={draft ?? String(value)}
          onChange={(e) => {
            setDraft(e.target.value)
          }}
          onBlur={(e) => {
            commit(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit(e.currentTarget.value)
          }}
          className={`${compact ? 'w-10 text-sm' : 'w-14 text-base'} [appearance:textfield] border-0 bg-transparent text-center font-semibold text-ink focus:rounded-md focus:ring-2 focus:ring-ink/40 focus:outline-none [&::-webkit-inner-spin-button]:appearance-none`}
        />
        <button
          type="button"
          className={`${size} rounded-full text-lg font-semibold text-ink hover:bg-stone disabled:opacity-30`}
          onClick={() => {
            onChange(normaliseQuantity(product, value + product.quantityStep))
          }}
          disabled={atMax}
          aria-label={`Increase ${label.toLowerCase()}`}
        >
          +
        </button>
      </div>
    </div>
  )
}
