import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthProvider } from './features/auth/AuthProvider'
import { CartProvider } from './features/cart/CartProvider'
import { imageUrl, siteImages } from './config/siteImages'
import { CHRISTMAS } from './features/campaign/christmas'
import { routes } from './router'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** Preview shows Christmas prices only during the campaign: pin the date so prices are stable. */
function at(date: string | number) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
}
const BEFORE_CHRISTMAS = '2026-12-01T12:00:00+01:00'
beforeEach(() => {
  window.localStorage.clear()
})

function renderAt(path: string) {
  render(
    <AuthProvider>
      <CartProvider>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
      </CartProvider>
    </AuthProvider>,
  )
}

describe('storefront (preview mode, no backend configured)', () => {
  it('renders the Christmas homepage with a Shop call to action and the preview notice', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveProperty(
      'textContent',
      expect.stringContaining('Make this Christmas taste'),
    )
    expect(screen.getByRole('link', { name: 'Shop All Products' }).getAttribute('href')).toBe(
      '/shop',
    )
    expect(screen.getByText(/Preview mode/)).toBeDefined()
  })

  it('lists the eight products, with Kitchen Power sold by the litre, and their photos', async () => {
    at(BEFORE_CHRISTMAS)
    renderAt('/shop')
    expect(await screen.findByRole('heading', { name: 'Ewa Agoyin Sauce — 800g' })).toBeDefined()
    const headings = screen.getAllByRole('heading', { level: 3 })
    expect(headings).toHaveLength(8)
    expect(screen.getByText('₦12,530')).toBeDefined()
    expect(screen.getByText('₦15,650 per litre')).toBeDefined()
    expect(screen.queryByText(/₦62,600/)).toBeNull()
    // Card photos sit in decorative (aria-hidden) links, so query the DOM directly.
    const photos = document.querySelectorAll('img[src^="/products/"]')
    expect(photos).toHaveLength(8)
  })

  it('shows the Kitchen Power minimum and production time on its product page', async () => {
    renderAt('/products/kitchen-power-sauce-by-the-litre')
    expect(
      await screen.findByRole('heading', {
        name: 'Kitchen Power — Ewa Agoyin Sauce by the Litre',
      }),
    ).toBeDefined()
    expect(screen.getByLabelText('Litres (litres)')).toHaveProperty('value', '4')
    expect(
      screen.getAllByText(/3–5 working days after payment is confirmed/).length,
    ).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Decrease litres' })).toHaveProperty('disabled', true)
  })

  it('shows confirmed bundle contents', async () => {
    renderAt('/products/complete-ewa-agoyin-bundle')
    const heading = await screen.findByRole('heading', { name: 'What’s in the bundle' })
    const list = heading.parentElement?.querySelector('ul')
    expect(list?.textContent).toContain('Ewa Agoyin Sauce — 800g')
    expect(list?.textContent).toContain('Beans (Clean & Handpicked) — 3kg')
    expect(list?.textContent).toContain('Spicy Ewa Agoyin Oil — 1 Litre')
  })

  it('requires a bean type before adding a bean bundle to the cart', async () => {
    renderAt('/products/10-minute-survival-bundle')
    fireEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect(screen.getByRole('alert').textContent).toBe('Choose a bean type to continue.')
    expect(window.localStorage.getItem('agoyin.cart.v1') ?? '').not.toContain('000000000004')

    fireEvent.click(screen.getByRole('radio', { name: 'Drum Beans' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    fireEvent.click(screen.getByRole('link', { name: 'View cart' }))
    const items = await screen.findByRole('region', { name: 'Cart items' })
    expect(within(items).getByText('Bean type: Drum Beans')).toBeDefined()
    expect(JSON.parse(window.localStorage.getItem('agoyin.cart.v1') ?? '{}')).toMatchObject({
      lines: [
        {
          productId: '00000000-0000-4000-8000-000000000004',
          quantity: 1,
          options: { bean_type: 'drum' },
        },
      ],
    })
  })

  it('adds a product to the cart and shows line totals', async () => {
    renderAt('/products/ewa-agoyin-sauce-800g')
    fireEvent.click(await screen.findByRole('button', { name: 'Increase quantity' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    fireEvent.click(screen.getByRole('link', { name: 'View cart' }))
    const items = await screen.findByRole('region', { name: 'Cart items' })
    expect(within(items).getByText('₦25,060')).toBeDefined()
    expect(JSON.parse(window.localStorage.getItem('agoyin.cart.v1') ?? '{}')).toMatchObject({
      lines: [{ productId: '00000000-0000-4000-8000-000000000001', quantity: 2 }],
    })
  })

  it('disables checkout in preview mode', async () => {
    window.localStorage.setItem(
      'agoyin.cart.v1',
      JSON.stringify({
        lines: [{ productId: '00000000-0000-4000-8000-000000000001', quantity: 1 }],
      }),
    )
    renderAt('/checkout')
    expect(await screen.findByText(/Checkout is disabled in preview mode/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Continue to payment' })).toHaveProperty(
      'disabled',
      true,
    )
  })

  it('shows admin as unavailable without a backend', async () => {
    renderAt('/admin')
    // Admin is a lazily loaded chunk; allow time for the dynamic import.
    expect(
      await screen.findByText(/Admin is unavailable in preview mode/, {}, { timeout: 10_000 }),
    ).toBeDefined()
  })

  it('shows Christmas prices in the shop during the campaign', async () => {
    at(CHRISTMAS.startsAt)
    renderAt('/shop')
    expect(await screen.findByText('₦15,000 per litre')).toBeDefined()
    expect(screen.queryByText('₦15,650 per litre')).toBeNull()
    expect(screen.getAllByText('Free delivery').length).toBeGreaterThan(0)
  })

  it('lists the gift sets in the shop during the campaign, with their own filter', async () => {
    at(CHRISTMAS.startsAt)
    renderAt('/shop')
    const gifts = [
      'Taste of Home Christmas Gift Set',
      '10-Minute Survival Christmas Gift Set',
      'Complete Ewa Agoyin Christmas Gift Set',
    ]
    const cards = await screen.findAllByRole('heading', { level: 3 })
    expect(cards).toHaveLength(11)
    // Gift sets lead the grid and the filters.
    expect(cards.slice(0, 3).map((h) => h.textContent)).toEqual(gifts)
    const chips = within(screen.getByRole('group', { name: 'Filter by category' }))
    expect(chips.getAllByRole('button')[1]?.textContent).toBe('Gift Sets')
    fireEvent.click(screen.getByRole('button', { name: 'Gift Sets' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(gifts)
    fireEvent.click(screen.getByRole('button', { name: 'Bundles' }))
    const bundles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(bundles.length).toBeGreaterThan(0)
    expect(bundles.some((n) => n.includes('Gift Set'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(11)
  })

  it('shows the 3-jar bundle with the crossed-out price and the saving', async () => {
    at(BEFORE_CHRISTMAS)
    renderAt('/products/ewa-agoyin-sauce-3-jar-bundle')
    expect(await screen.findByText('₦35,618')).toBeDefined()
    const was = document.querySelector('s')
    expect(was?.textContent).toBe('Was ₦37,590')
    expect(screen.getByText(/Save ₦1,972/)).toBeDefined()
  })

  it('marks Kitchen Power as online payment only and shows the approved sauce facts', async () => {
    renderAt('/products/kitchen-power-sauce-by-the-litre')
    expect(await screen.findByText(/Online payment only/)).toBeDefined()
    expect(screen.getByText('Chilli peppers, palm oil, onions, salt and seasoning.')).toBeDefined()
    expect(
      screen.getByText(
        'Shelf life: 3 months. Store in a cool place and refrigerate after opening.',
      ),
    ).toBeDefined()
    expect(screen.queryByText(/freez/i)).toBeNull()
  })

  it('labels bundle ingredients by item rather than as the whole bundle', async () => {
    renderAt('/products/taste-of-home-bundle')
    const heading = await screen.findByRole('heading', { name: 'Ingredients' })
    const section = heading.parentElement
    expect(section?.textContent).toContain(
      'Ewa Agoyin Sauce — 800g: Chilli peppers, palm oil, onions, salt and seasoning.',
    )
    expect(section?.textContent).not.toContain('Spicy Ewa Agoyin Oil')
  })

  it('requires a bean type on the standalone beans', async () => {
    renderAt('/products/clean-handpicked-beans-3kg')
    fireEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect(await screen.findByText('Choose a bean type to continue.')).toBeDefined()
  })

  it('shows the affiliate terms as a draft with open provisions marked', async () => {
    renderAt('/affiliate-terms')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Affiliate programme terms' }),
    ).toBeDefined()
    expect(screen.getByText('Draft for review: not yet in force')).toBeDefined()
    expect(screen.getAllByText(/Still to be decided/).length).toBeGreaterThanOrEqual(6)
  })

  it('publishes the privacy policy and terms as labelled preliminary drafts', async () => {
    for (const [path, title] of [
      ['/privacy', 'Privacy Policy'],
      ['/terms', 'Terms & Conditions'],
    ] as const) {
      renderAt(path)
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeDefined()
      expect(screen.getByText('Preliminary draft')).toBeDefined()
      expect(screen.getByText(/not yet been finalised by a lawyer/)).toBeDefined()
      cleanup()
    }
    renderAt('/privacy')
    expect(await screen.findByText(/random visitor ID/)).toBeDefined()
    expect(screen.getByText(/do not collect your IP address/)).toBeDefined()
  })

  it('states the approved returns and refund rules', async () => {
    renderAt('/returns')
    expect(await screen.findByRole('heading', { name: 'Damaged products' })).toBeDefined()
    expect(screen.getByText(/photo or video showing the damage/)).toBeDefined()
    expect(screen.getByText(/quantities cannot be reduced/)).toBeDefined()
    expect(screen.getByText(/minus the original delivery fee and the/)).toBeDefined()
  })

  it('shows the business contact details, and no unconfirmed social links', async () => {
    renderAt('/contact')
    expect(await screen.findByText('Phone: +234 907 951 7387')).toBeDefined()
    expect(screen.getAllByText('agoyinsaucespecial@gmail.com').length).toBeGreaterThan(0)
    const whatsapp = screen.getByRole('link', { name: 'Chat with us on WhatsApp' })
    expect(whatsapp.getAttribute('href')).toContain('https://wa.me/2349079517387')
    expect(screen.queryByRole('link', { name: 'Instagram' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'TikTok' })).toBeNull()
  })

  it('shows the Christmas homepage hero and media without loading any video', async () => {
    renderAt('/')
    await screen.findByRole('heading', { level: 1 })
    const hero = document.querySelector('img[fetchpriority="high"]')
    expect(hero?.getAttribute('src')).toBe(imageUrl(siteImages.giftsHeroMobile))
    expect(document.querySelector('picture source[media="(min-width: 1280px)"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: /^Play video: making Ewa Agoyin/ })).toBeDefined()
    expect(document.querySelector('video')).toBeNull()
    expect(
      document.querySelectorAll('img[src^="/images/need-"], img[src*="catering"]'),
    ).toHaveLength(2)
  })

  it('adds the demo video to the 800g sauce page only, and holds back the ingredients photo', async () => {
    renderAt('/products/ewa-agoyin-sauce-800g')
    expect(await screen.findByRole('heading', { name: 'How to prepare' })).toBeDefined()
    expect(
      screen.getByRole('button', { name: /^Play video: Ewa Agoyin Sauce in use/ }),
    ).toBeDefined()
    // The photo shows ginger, which the published ingredients do not list.
    expect(document.querySelector('img[src^="/images/ingredients-flatlay"]')).toBeNull()
    cleanup()
    renderAt('/products/clean-handpicked-beans-3kg')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('button', { name: /^Play video/ })).toBeNull()
  })

  it('shows only the Kitchen Power product photo (no catering shot in its gallery)', async () => {
    renderAt('/products/kitchen-power-sauce-by-the-litre')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('button', { name: /^Show image/ })).toBeNull()
    expect(screen.queryByAltText(/served from a catering tray/)).toBeNull()
  })

  it('credits the creator on both videos, without a duration badge', async () => {
    const credit = 'Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies'
    for (const path of ['/', '/products/ewa-agoyin-sauce-800g']) {
      renderAt(path)
      await screen.findByRole('button', { name: /^Play video/ })
      expect(screen.getByText(credit)).toBeDefined()
      expect(screen.queryByText('1 min')).toBeNull()
      cleanup()
    }
  })

  it('illustrates the About and Wholesale pages', async () => {
    renderAt('/about')
    expect(await screen.findByRole('heading', { name: 'The sauce' })).toBeDefined()
    expect(document.querySelectorAll('img[src^="/images/about-"]')).toHaveLength(2)
    cleanup()
    renderAt('/wholesale')
    expect(await screen.findByAltText(/catering counter/)).toBeDefined()
    // The Kitchen Power card shows the product's own photo, not a catering shot.
    await waitFor(() => {
      expect(document.querySelector('img[src*="kitchen-power"]')).not.toBeNull()
    })
    expect(
      screen.getByRole('link', { name: 'Apply for a business account' }).getAttribute('href'),
    ).toBe('/account/business')
  })

  it('has no interactive announcement bar (the Christmas marquee is text only), and names the brand beside the logo', async () => {
    renderAt('/')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('complementary', { name: 'Delivery and payment' })).toBeNull()
    expect(screen.queryByRole('button', { name: /announcements/ })).toBeNull()
    expect(document.querySelector('[class*="animate-ticker"]')).toBeNull()
    expect(screen.getByRole('link', { name: 'Agoyin Sauce Special home' }).textContent).toContain(
      'Agoyin Sauce Special',
    )
  })

  it('uses the full footer on Home and About, compact elsewhere, minimal at checkout', async () => {
    const footer = () => {
      const el = document.querySelector<HTMLElement>('footer:last-of-type')
      if (!el) throw new Error('no footer')
      return el
    }
    const promo = /cooking for a crowd/
    for (const path of ['/', '/about']) {
      renderAt(path)
      await screen.findAllByRole('heading', { level: 1 })
      expect(within(footer()).getByText(promo)).toBeDefined()
      cleanup()
    }
    for (const path of ['/shop', '/faq', '/contact', '/wholesale', '/cart', '/account']) {
      renderAt(path)
      await screen.findAllByRole('heading', { level: 1 })
      expect(within(footer()).queryByText(promo)).toBeNull()
      expect(within(footer()).getByRole('link', { name: 'Returns & refunds' })).toBeDefined()
      expect(footer().textContent).toContain('All rights reserved.')
      expect(footer().textContent).not.toContain('Prices in Nigerian naira')
      cleanup()
    }
    // FAQ, Contact and Wholesale end with their own contact call to action.
    renderAt('/faq')
    await screen.findByRole('heading', { level: 1, name: 'Questions answered' })
    expect(within(footer()).queryByRole('link', { name: /WhatsApp/ })).toBeNull()
    cleanup()
    renderAt('/checkout')
    await screen.findAllByRole('heading', { level: 1 })
    expect(within(footer()).queryByRole('link', { name: 'All products' })).toBeNull()
    expect(footer().textContent).toContain('All rights reserved.')
  })

  it('opens and closes the mobile menu from the keyboard', async () => {
    renderAt('/')
    const toggle = await screen.findByRole('button', { name: 'Open menu' })
    fireEvent.click(toggle)
    const panel = document.getElementById('mobile-nav')
    expect(panel).not.toBeNull()
    // Focus moves into the menu, and the page behind it does not scroll.
    expect(panel?.contains(document.activeElement)).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.getElementById('mobile-nav')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open menu' }))
    expect(document.body.style.overflow).toBe('')
  })

  it('publishes the FAQ from approved policy wording, linked from the footer', async () => {
    renderAt('/faq')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveProperty(
      'textContent',
      'Questions answered',
    )
    for (const topic of [
      'Ordering',
      'Delivery',
      'Payment',
      'Cancellations & returns',
      'Products',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name: topic })).toBeDefined()
    }
    expect(screen.getByText(/Pay on Delivery is not available for any order/)).toBeDefined()
    expect(screen.getAllByRole('link', { name: 'FAQ' }).length).toBeGreaterThan(0)
  })

  it('renders the not-found page for unknown routes', async () => {
    renderAt('/does-not-exist')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeDefined()
  })
})
