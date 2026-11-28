/**
 * Public business details. Values are null until the owner supplies and
 * verifies them; the UI hides anything that is null. Do not add unverified
 * social links or contact numbers (master plan 2.3).
 */
export const business = {
  name: 'Agoyin Sauce Special',
  /** WhatsApp number in international format without "+", e.g. "2348012345678". */
  whatsappNumber: null as string | null,
  supportEmail: null as string | null,
  supportPhone: null as string | null,
  /**
   * Official profiles, as linked from the business's own Selar storefront
   * (checked 2026-11-28, docs/SELAR_PRODUCT_RESEARCH.md). X/Twitter is not
   * linked there and is omitted.
   */
  social: [
    { label: 'Instagram', url: 'https://instagram.com/ewa_agoyinspecialist' },
    { label: 'TikTok', url: 'https://tiktok.com/@ewa_agoyinspecialist' },
    { label: 'Facebook', url: 'https://www.facebook.com/ewaagoyinspecialist' },
    { label: 'YouTube', url: 'https://youtube.com/@ewa_agoyinspecialist' },
  ] as { label: string; url: string }[],
  /** The owner-supplied logo, unaltered, at public/brand/logo.jpeg. */
  logoPath: '/brand/logo.jpeg',
} as const

/**
 * Owner-confirmed delivery policy, shown as general guidance on product pages.
 * Checkout shows the fee and timing for the customer's actual destination,
 * from the delivery zones in the database.
 */
export const deliveryPolicy = [
  'Lagos: doorstep delivery, usually within 24–48 hours.',
  'Other states: sent by waybill for pickup at your chosen terminal, usually within 3–5 working days.',
] as const

export function whatsappLink(message?: string): string | null {
  if (!business.whatsappNumber) return null
  const text = message ? `?text=${encodeURIComponent(message)}` : ''
  return `https://wa.me/${business.whatsappNumber}${text}`
}
