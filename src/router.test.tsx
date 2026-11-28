import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthProvider } from './features/auth/AuthProvider'
import { CartProvider } from './features/cart/CartProvider'
import { routes } from './router'

afterEach(cleanup)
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
  it('renders the homepage with a Shop call to action and the preview notice', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveProperty(
      'textContent',
      expect.stringContaining('Ewa Agoyin'),
    )
    expect(screen.getAllByRole('link', { name: 'Shop now' }).length).toBeGreaterThan(0)
    expect(screen.getByText(/Preview mode/)).toBeDefined()
  })

  it('lists the eight products, with Kitchen Power sold by the litre, and their photos', async () => {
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

  it('renders the not-found page for unknown routes', async () => {
    renderAt('/does-not-exist')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeDefined()
  })
})
