import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { previewCatalogue } from '../catalogue/catalogue-api'
import type { Product } from '../catalogue/types'
import { CartProvider } from '../cart/CartProvider'
import { useCart } from '../cart/cart-context'
import { priceCart } from '../cart/pricing'
import {
  CHRISTMAS,
  CHRISTMAS_OFFERS,
  campaignState,
  offerPriceKobo,
  offerValueKobo,
} from './christmas'
import { emptyGift, giftPayload, validateGift } from './gift'

const LIVE = Date.parse('2026-12-15T12:00:00+01:00')
const base = previewCatalogue().products

/** The preview catalogue with the Christmas offers attached, as the live catalogue loads them. */
function withOffers(): Product[] {
  const products: Product[] = base.map((seed) => {
    // Production's current beans price (the preview seed predates it).
    const p = seed.sku === 'BEANS-3KG' ? { ...seed, unitPriceKobo: 1_041_000 } : seed
    const o = CHRISTMAS_OFFERS.find((x) => x.sku === p.sku)
    return o
      ? {
          ...p,
          offer: {
            type: o.type,
            unitPriceKobo: o.priceKobo,
            exactQuantity: null,
            startsAt: CHRISTMAS.startsAt,
            endsAt: CHRISTMAS.endsAt,
            isActive: true,
          },
        }
      : p
  })
  const tasteOfHome = products.find((p) => p.sku === 'BNDL-TASTE-OF-HOME')
  if (!tasteOfHome) throw new Error('fixture')
  products.push({
    ...tasteOfHome,
    id: 'gift-taste',
    sku: 'GIFT-TASTE-OF-HOME',
    slug: 'taste-of-home-christmas-gift-set',
    name: 'Taste of Home Christmas Gift Set',
    unitPriceKobo: 3_185_000,
    images: [],
    offer: {
      type: 'gift_set',
      unitPriceKobo: 3_185_000,
      exactQuantity: null,
      startsAt: CHRISTMAS.startsAt,
      endsAt: CHRISTMAS.endsAt,
      isActive: true,
    },
  })
  return products
}

const catalogue = { products: withOffers(), categories: [], source: 'live' as const }
vi.mock('../catalogue/useCatalogue', () => ({
  useCatalogue: () => ({ status: 'ready', catalogue, error: null, retry: () => undefined }),
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(LIVE)
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('campaign dates (Africa/Lagos)', () => {
  it('starts at midnight on 11 December and ends at midnight after 19 December', () => {
    expect(campaignState(Date.parse('2026-12-10T23:59:59+01:00'))).toBe('upcoming')
    expect(campaignState(Date.parse('2026-12-11T00:00:00+01:00'))).toBe('live')
    expect(campaignState(Date.parse('2026-12-19T23:59:59+01:00'))).toBe('live')
    expect(campaignState(Date.parse('2026-12-20T00:00:00+01:00'))).toBe('ended')
  })
})

describe('value comparisons', () => {
  it('are today’s item prices plus ₦5,000 delivery (and ₦10,000 packaging for gifts)', () => {
    const value = (sku: string) => {
      const offer = CHRISTMAS_OFFERS.find((o) => o.sku === sku)
      return offer ? offerValueKobo(offer, catalogue.products) : undefined
    }
    expect(value('BNDL-TASTE-OF-HOME')).toBe(2_538_000)
    expect(value('BNDL-10-MINUTE')).toBe(2_794_000)
    expect(value('BNDL-COMPLETE')).toBe(3_579_000)
    expect(value('BNDL-SAUCE-3JAR')).toBe(4_259_000)
    expect(value('SAUCE-LITRE')).toBe(6_760_000)
    expect(value('GIFT-TASTE-OF-HOME')).toBe(3_538_000)
    // Every Christmas price is below its value.
    for (const o of CHRISTMAS_OFFERS) {
      const v = offerValueKobo(o, catalogue.products)
      if (v !== null) expect(v).toBeGreaterThan(offerPriceKobo(o))
    }
  })
})

describe('cart estimate', () => {
  it('uses Christmas prices while live; Kitchen Power ₦15,000 a litre from 4 litres', () => {
    const p = (sku: string) => catalogue.products.find((x) => x.sku === sku)?.id ?? ''
    const priced = priceCart(
      [
        { productId: p('BNDL-TASTE-OF-HOME'), quantity: 1 },
        { productId: p('SAUCE-800G'), quantity: 1 },
      ],
      catalogue.products,
    )
    expect(priced.lines.map((l) => l.lineTotalKobo)).toEqual([2_385_000, 1_253_000])
    for (const [litres, total] of [
      [4, 6_000_000],
      [5, 7_500_000],
      [8, 12_000_000],
      [12, 18_000_000],
      [20, 30_000_000],
    ] as const) {
      const kp = priceCart([{ productId: p('SAUCE-LITRE'), quantity: litres }], catalogue.products)
      expect(kp.lines[0]?.lineTotalKobo).toBe(total)
      expect(kp.canCheckout).toBe(true)
    }
    const three = priceCart([{ productId: p('SAUCE-LITRE'), quantity: 3 }], catalogue.products)
    expect(three.canCheckout).toBe(false)
  })

  it('returns to normal prices after the campaign', () => {
    vi.setSystemTime(Date.parse(CHRISTMAS.endsAt))
    const id = catalogue.products.find((x) => x.sku === 'SAUCE-LITRE')?.id ?? ''
    const kp = priceCart([{ productId: id, quantity: 4 }], catalogue.products)
    expect(kp.lines[0]?.lineTotalKobo).toBe(4 * 1_565_000)
  })

  it('stops selling gift sets once the campaign ends', () => {
    vi.setSystemTime(Date.parse(CHRISTMAS.endsAt))
    const priced = priceCart([{ productId: 'gift-taste', quantity: 1 }], catalogue.products)
    expect(priced.canCheckout).toBe(false)
  })
})

describe('gift details', () => {
  const valid = {
    ...emptyGift,
    deliverTo: 'recipient' as const,
    recipientName: 'Mama Ade',
    recipientPhone: '0803 222 3333',
    senderName: 'Tunde',
    message: 'Merry Christmas',
  }
  it('accepts complete details and sends the customer’s own words', () => {
    expect(validateGift(valid)).toEqual({})
    expect(giftPayload({ ...valid, message: '  Merry Christmas  ' }).message).toBe(
      'Merry Christmas',
    )
  })
  it('needs a recipient phone only when delivering to the recipient', () => {
    expect(validateGift({ ...valid, recipientPhone: '' })).toHaveProperty('recipientPhone')
    expect(validateGift({ ...valid, deliverTo: 'sender', recipientPhone: '' })).toEqual({})
  })
  it('needs a message, or a request for help with what to say', () => {
    expect(validateGift({ ...valid, message: '' })).toHaveProperty('message')
    const help = { ...valid, message: '', messageHelp: true }
    expect(validateGift(help)).toHaveProperty('helpMessage')
    expect(
      validateGift({ ...help, helpRelationship: 'My mother', helpMessage: 'Thank her' }),
    ).toEqual({})
  })
})

function CartCount() {
  const cart = useCart()
  return (
    <output data-testid="cart">
      {cart.lines.map((l) => `${l.productId}×${String(l.quantity)}`).join(',')}
    </output>
  )
}

async function renderPage(path: string) {
  const { ChristmasGiftsPage, ChristmasKitchenPowerPage, ChristmasSalePage } =
    await import('../../pages/ChristmasPages')
  const router = createMemoryRouter(
    [
      {
        path: '/christmas-sale',
        element: (
          <>
            <ChristmasSalePage />
            <CartCount />
          </>
        ),
      },
      {
        path: '/christmas-kitchen-power',
        element: (
          <>
            <ChristmasKitchenPowerPage />
            <CartCount />
          </>
        ),
      },
      {
        path: '/christmas-gifts',
        element: (
          <>
            <ChristmasGiftsPage />
            <CartCount />
          </>
        ),
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <CartProvider>
      <RouterProvider router={router} />
    </CartProvider>,
  )
}

describe('landing pages', () => {
  it('sale page: headline, featured Complete bundle, free delivery by every price', async () => {
    await renderPage('/christmas-sale')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(
      /Another Christmas\. Another jollof rice and chicken\?/i,
    )
    const cards = screen.getAllByRole('article')
    expect(cards).toHaveLength(5)
    expect(cards[0]?.textContent).toContain('Complete Ewa Agoyin')
    expect(cards[0]?.textContent).toContain('₦32,410')
    expect(screen.getAllByText('FREE DELIVERY INCLUDED')).toHaveLength(5)
    expect(document.body.textContent).not.toMatch(/\bWas\b/)
    expect(screen.queryByText(/review/i)).toBeNull()
  })

  it('sale page Kitchen Power: 4 litres by default, any larger quantity at ₦15,000 a litre', async () => {
    await renderPage('/christmas-sale')
    const card = screen.getAllByRole('article').find((a) => a.textContent.includes('Kitchen Power'))
    expect(card?.textContent).toContain('₦15,000 per litre')
    expect(card?.textContent).toContain('4 litres for ₦60,000')
    fireEvent.click(screen.getByRole('button', { name: 'Get Kitchen Power' }))
    const litre = catalogue.products.find((p) => p.sku === 'SAUCE-LITRE')?.id ?? ''
    expect(screen.getByTestId('cart').textContent).toBe(`${litre}×4`)
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }))
    expect(card?.textContent).toContain('₦75,000')
  })

  it('Kitchen Power page: quantity selector adds the exact litres at the Christmas total', async () => {
    await renderPage('/christmas-kitchen-power')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(
      /don’t let the Agoyin Sauce finish before the party!/i,
    )
    expect(document.body.textContent).toContain('You save ₦7,600!')
    expect(document.body.textContent).toContain('₦67,600') // regular 4 L + delivery
    expect(document.body.textContent).not.toContain('for comparison')
    expect(document.body.textContent).not.toMatch(/\bWas\b|review/i)
    fireEvent.click(screen.getByRole('button', { name: '12 L' }))
    expect(screen.getByText('₦180,000', { selector: 'span' })).toBeTruthy()
    const input = screen.getByLabelText('Quantity (litres)')
    fireEvent.change(input, { target: { value: '7' } })
    fireEvent.blur(input)
    expect(screen.getByText('₦105,000', { selector: 'span' })).toBeTruthy()
    // Below the minimum and part-litres are corrected to valid whole litres.
    fireEvent.change(input, { target: { value: '2' } })
    fireEvent.blur(input)
    expect((input as HTMLInputElement).value).toBe('4')
    fireEvent.change(input, { target: { value: '5.5' } })
    fireEvent.blur(input)
    expect(Number.isInteger(Number((input as HTMLInputElement).value))).toBe(true)
    fireEvent.change(input, { target: { value: '20' } })
    fireEvent.blur(input)
    fireEvent.click(screen.getByRole('button', { name: 'Order your Kitchen Power now' }))
    const litre = catalogue.products.find((p) => p.sku === 'SAUCE-LITRE')?.id ?? ''
    expect(screen.getByTestId('cart').textContent).toBe(`${litre}×20`)
  })

  it('Kitchen Power page stops promotional purchases after the campaign', async () => {
    vi.setSystemTime(Date.parse(CHRISTMAS.endsAt))
    await renderPage('/christmas-kitchen-power')
    expect(screen.queryByRole('button', { name: 'Order your Kitchen Power now' })).toBeNull()
    expect(screen.getByText('Our Christmas promotion has ended')).toBeTruthy()
  })

  it('disables buying before the start date', async () => {
    vi.setSystemTime(Date.parse('2026-12-10T12:00:00+01:00'))
    await renderPage('/christmas-sale')
    const buttons = screen.getAllByRole('button', { name: 'Available from 11 December' })
    expect(buttons).toHaveLength(5)
    expect(buttons.every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
  })

  it('gift page: dedicated desktop and mobile hero photos, and each set’s own photo', async () => {
    await renderPage('/christmas-gifts')
    const source = document.querySelector('header picture source')
    expect(source?.getAttribute('media')).toBe('(min-width: 1024px)')
    expect(source?.getAttribute('srcset')).toContain(
      'christmas-gift-baskets-hero-desktop-1672.webp',
    )
    const hero = document.querySelector('header picture img')
    expect(hero?.getAttribute('src')).toContain('christmas-gift-baskets-hero-mobile')
    expect(hero?.getAttribute('loading')).toBe('eager')
    // Every gift set's card shows its own photograph (the fixture stocks Taste of Home).
    for (const offer of CHRISTMAS_OFFERS.filter((o) => o.type === 'gift_set')) {
      expect(offer.image?.base).toBe(
        {
          'GIFT-TASTE-OF-HOME': 'christmas-gifts/gift-set-taste-of-home',
          'GIFT-10-MINUTE': 'christmas-gifts/gift-set-10-minute-survival',
          'GIFT-COMPLETE': 'christmas-gifts/gift-set-complete-ewa-agoyin',
        }[offer.sku],
      )
    }
    const img = screen.getAllByRole('article')[0]?.querySelector('img')
    expect(img?.getAttribute('src')).toContain('gift-set-taste-of-home-480.webp')
    expect(img?.getAttribute('loading')).toBe('lazy')
    expect(img?.getAttribute('alt')).toMatch(/^Taste of Home gift basket/)
  })

  it('gift page states Lagos only before add-to-cart', async () => {
    await renderPage('/christmas-gifts')
    const card = screen.getAllByRole('article')[0]
    expect(card?.textContent).toContain('Delivered within Lagos State only')
    fireEvent.click(screen.getByRole('button', { name: 'Send this gift' }))
    expect(screen.getByTestId('cart').textContent).toBe('gift-taste×1')
  })

  it('shows no buy buttons after the campaign ends', async () => {
    vi.setSystemTime(Date.parse(CHRISTMAS.endsAt))
    await renderPage('/christmas-sale')
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByText('Our Christmas promotion has ended')).toBeTruthy()
  })
})
