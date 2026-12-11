import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'

const SUMMARY = {
  order_number: 'AGY-100001',
  status: 'payment_confirmed',
  payment_method: 'paystack',
  payment_status: 'paid',
  contact_name: 'Ada Customer',
  email: 'ada@example.test',
  phone_e164: '+2348031234567',
  address_line1: '12 Example Street',
  address_line2: null,
  area: 'Yaba',
  state: 'Lagos',
  waybill_terminal: null,
  delivery: null,
  subtotal_kobo: 785000,
  discount_kobo: 0,
  delivery_fee_kobo: 500000,
  total_kobo: 1285000,
  created_at: '2026-12-10T10:00:00Z',
  items: [
    {
      name: 'Palm Oil 1L',
      unit_label: 'jar',
      quantity: 1,
      line_total_kobo: 785000,
      options: [],
      production_lead_time_min_days: null,
      production_lead_time_max_days: null,
    },
    {
      name: 'Complete Ewa Agoyin Christmas Gift Set',
      unit_label: 'item',
      quantity: 1,
      line_total_kobo: 4041000,
      options: [{ code: 'bean_type', label: 'Bean type', value_label: 'Oloyin Beans' }],
      image_path: '/images/christmas-gifts/gift-set-complete-ewa-agoyin-800.webp',
      production_lead_time_min_days: null,
      production_lead_time_max_days: null,
    },
  ],
}

vi.mock('../lib/supabase', () => ({
  supabase: {},
  callRpc: () => Promise.resolve(SUMMARY),
}))

const { OrderConfirmationPage } = await import('./OrderConfirmationPage')

afterEach(cleanup)

describe('order confirmation (paid)', () => {
  it('shows the order details without the decorative circle', async () => {
    render(
      <RouterProvider
        router={createMemoryRouter(
          [{ path: '/order/:orderNumber', element: <OrderConfirmationPage /> }],
          {
            initialEntries: ['/order/AGY-100001?token=t'],
          },
        )}
      />,
    )
    const heading = await screen.findByRole('heading', {
      name: 'Thank you for your order',
      level: 1,
    })
    const header = heading.closest('header')
    if (!header) throw new Error('no page header')
    expect(header.textContent).toContain('Order AGY-100001')
    expect(header.textContent).toContain('Payment confirmed')
    expect(header.textContent).toMatch(/Placed .*2026/)
    // The order number appears once (the eyebrow), not again in a sticker.
    expect(header.textContent.match(/AGY-100001/g)).toHaveLength(1)
    expect(header.querySelector('.rounded-full')).toBeNull()
    expect(header.className).toContain('bg-gold')
    expect(screen.getByText('Payment received')).toBeDefined()
    expect(
      screen.getByRole('link', { name: 'Create an account to track orders' }).getAttribute('href'),
    ).toBe('/account?email=ada%40example.test&claim=AGY-100001')
  })
})

describe('order confirmation items', () => {
  it('shows the snapshot photograph of a gift set; older items without one show none', async () => {
    render(
      <RouterProvider
        router={createMemoryRouter(
          [{ path: '/order/:orderNumber', element: <OrderConfirmationPage /> }],
          { initialEntries: ['/order/AGY-100001?token=t'] },
        )}
      />,
    )
    const gift = (await screen.findByText(/Complete Ewa Agoyin Christmas Gift Set/)).closest('li')
    expect(gift?.querySelector('img')?.getAttribute('src')).toBe(
      '/images/christmas-gifts/gift-set-complete-ewa-agoyin-800.webp',
    )
    expect(gift?.textContent).toContain('Bean type: Oloyin Beans')
    const oil = screen.getByText(/Palm Oil 1L/).closest('li')
    expect(oil?.querySelector('img')).toBeNull()
  })
})
