import type { Product } from '../catalogue/types'

/**
 * Client-side price ESTIMATES for display. The database recalculates every
 * price, discount and total at checkout (quote_order / create_order); nothing
 * computed here is ever sent to or trusted by the server.
 *
 * Pricing is context-based so wholesale tiers (Phase 3) can be added as a new
 * context without changing the cart.
 */
export type PricingContext = 'retail'

/** Chosen option values by option code, e.g. { bean_type: 'drum' }. */
export type LineOptions = Record<string, string>

export interface CartLine {
  productId: string
  quantity: number
  options?: LineOptions
}

/** Identifies a cart line: the same product with different options is a separate line. */
export function lineKey(line: { productId: string; options?: LineOptions }): string {
  const options = Object.entries(line.options ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, value]) => `${code}=${value}`)
    .join(';')
  return `${line.productId}|${options}`
}

export interface ChosenOption {
  code: string
  label: string
  value: string
  valueLabel: string
}

export type OptionIssue = 'option_required' | 'invalid_option'

/** Checks a line's options against the product's current options. */
export function resolveOptions(
  product: Product,
  options: LineOptions = {},
): { chosen: ChosenOption[]; issue: OptionIssue | null } {
  const chosen: ChosenOption[] = []
  let issue: OptionIssue | null = null
  for (const code of Object.keys(options)) {
    if (!product.options.some((o) => o.code === code)) issue = 'invalid_option'
  }
  for (const option of product.options) {
    const value = options[option.code]
    if (value === undefined) {
      if (option.required) issue ??= 'option_required'
      continue
    }
    const match = option.values.find((v) => v.code === value)
    if (!match) {
      issue = 'invalid_option'
      continue
    }
    chosen.push({ code: option.code, label: option.label, value, valueLabel: match.label })
  }
  return { chosen, issue }
}

export type QuantityIssue = 'not_whole_number' | 'below_minimum' | 'invalid_step' | 'above_maximum'

export function quantityIssue(product: Product, quantity: number): QuantityIssue | null {
  if (!Number.isInteger(quantity) || quantity < 1) return 'not_whole_number'
  if (quantity < product.minQuantity) return 'below_minimum'
  if ((quantity - product.minQuantity) % product.quantityStep !== 0) return 'invalid_step'
  if (product.maxQuantity !== null && quantity > product.maxQuantity) return 'above_maximum'
  return null
}

export function quantityIssueMessage(product: Product, issue: QuantityIssue): string {
  const unit = product.unitLabel === 'litre' ? 'litres' : 'items'
  switch (issue) {
    case 'not_whole_number':
      return `Please choose a whole number of ${unit}.`
    case 'below_minimum':
      return `Minimum order is ${String(product.minQuantity)} ${unit}.`
    case 'invalid_step':
      return `Choose quantities in steps of ${String(product.quantityStep)}.`
    case 'above_maximum':
      return `Maximum order is ${String(product.maxQuantity)} ${unit}.`
  }
}

/** Customer-facing explanation of a cart line problem. */
export function lineIssueMessage(line: PricedLine): string | null {
  switch (line.issue) {
    case null:
      return null
    case 'unavailable':
      return 'This product is currently unavailable.'
    case 'option_required': {
      const option = line.product.options.find((o) => o.required && !(o.code in line.optionCodes))
      return `Choose a ${option?.label.toLowerCase() ?? 'option'} for this product.`
    }
    case 'invalid_option':
      return 'This choice is no longer available. Please remove it and choose again.'
    default:
      return quantityIssueMessage(line.product, line.issue)
  }
}

/** Nearest valid quantity at or above the requested one (for steppers). */
export function normaliseQuantity(product: Product, quantity: number): number {
  const whole = Math.max(Math.floor(Number.isFinite(quantity) ? quantity : 0), product.minQuantity)
  const offset = (whole - product.minQuantity) % product.quantityStep
  const stepped = offset === 0 ? whole : whole + (product.quantityStep - offset)
  return product.maxQuantity !== null ? Math.min(stepped, product.maxQuantity) : stepped
}

/** A campaign offer is live now (the server checks again at checkout). */
export function offerLive(product: Product, now: number = Date.now()): boolean {
  const o = product.offer
  return Boolean(o?.isActive && now >= Date.parse(o.startsAt) && now < Date.parse(o.endsAt))
}

/** The campaign price applies to this line (Kitchen Power: only at its exact quantity). */
export function offerApplies(product: Product, quantity: number, now?: number): boolean {
  const o = product.offer
  return offerLive(product, now) && (o?.exactQuantity == null || o.exactQuantity === quantity)
}

/** One price rule per context; wholesale tiers will add an entry here. */
const unitPrice: Record<PricingContext, (product: Product, quantity: number) => number> = {
  retail: (product, quantity) =>
    offerApplies(product, quantity) && product.offer
      ? product.offer.unitPriceKobo
      : product.unitPriceKobo,
}

/** Retail unit price for a quantity, campaign offer included (display estimate). */
export const retailUnitPriceKobo = (product: Product, quantity: number) =>
  unitPrice.retail(product, quantity)

function unitPriceKobo(product: Product, context: PricingContext, quantity: number): number {
  return unitPrice[context](product, quantity)
}

export interface PricedLine {
  key: string
  product: Product
  quantity: number
  options: ChosenOption[]
  /** Raw option codes, as sent to the server. */
  optionCodes: LineOptions
  unitPriceKobo: number
  lineTotalKobo: number
  issue: QuantityIssue | OptionIssue | 'unavailable' | null
}

export interface PricedCart {
  lines: PricedLine[]
  /** Keys of cart lines whose product is no longer sold. */
  unknownLineKeys: string[]
  subtotalKobo: number
  itemCount: number
  canCheckout: boolean
  /** Longest production lead time among lines (e.g. custom sauce). */
  production: { minDays: number; maxDays: number } | null
}

export function priceCart(
  cart: CartLine[],
  products: Product[],
  context: PricingContext = 'retail',
): PricedCart {
  const byId = new Map(products.map((p) => [p.id, p]))
  const lines: PricedLine[] = []
  const unknownLineKeys: string[] = []
  let production = null as PricedCart['production']

  for (const entry of cart) {
    const product = byId.get(entry.productId)
    if (!product) {
      unknownLineKeys.push(lineKey(entry))
      continue
    }
    const unit = unitPriceKobo(product, context, entry.quantity)
    const resolved = resolveOptions(product, entry.options)
    // Gift sets are sold only while their campaign offer is live.
    const sellable = product.offer?.type === 'gift_set' ? offerLive(product) : true
    const issue =
      product.isAvailable && sellable
        ? (resolved.issue ?? quantityIssue(product, entry.quantity))
        : 'unavailable'
    lines.push({
      key: lineKey(entry),
      product,
      quantity: entry.quantity,
      options: resolved.chosen,
      optionCodes: entry.options ?? {},
      unitPriceKobo: unit,
      lineTotalKobo: unit * entry.quantity,
      issue,
    })
    if (product.leadTime) {
      production = {
        minDays: Math.max(production?.minDays ?? 0, product.leadTime.minDays),
        maxDays: Math.max(production?.maxDays ?? 0, product.leadTime.maxDays),
      }
    }
  }

  const valid = lines.filter((l) => l.issue === null)
  return {
    lines,
    unknownLineKeys,
    subtotalKobo: valid.reduce((sum, l) => sum + l.lineTotalKobo, 0),
    itemCount: lines.reduce(
      (sum, l) => sum + (l.product.unitLabel === 'litre' ? 1 : l.quantity),
      0,
    ),
    canCheckout: lines.length > 0 && valid.length === lines.length,
    production,
  }
}
