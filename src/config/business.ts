/**
 * Public business details. Values are null until the owner supplies and
 * verifies them; the UI hides anything that is null. Do not add unverified
 * social links or contact numbers (master plan 2.3).
 */
export const business = {
  name: 'Agoyin Sauce Special',
  /** WhatsApp number in international format without "+" (owner-supplied 2026-11-29). */
  whatsappNumber: '2349079517387' as string | null,
  supportEmail: 'agoyinsaucespecial@gmail.com' as string | null,
  /** Same number as WhatsApp (owner-supplied 2026-11-29). */
  supportPhone: '+234 907 951 7387' as string | null,
  /**
   * The social profiles linked from the business's own Selar storefront
   * (checked 2026-11-28, docs/SELAR_PRODUCT_RESEARCH.md) are NOT yet confirmed
   * by the owner, so they are not shown. Set socialConfirmed to true once the
   * owner confirms them (OWNER_DECISIONS_REQUIRED.md P6).
   */
  socialConfirmed: false as boolean,
  social: [
    { label: 'Instagram', url: 'https://instagram.com/ewa_agoyinspecialist' },
    { label: 'TikTok', url: 'https://tiktok.com/@ewa_agoyinspecialist' },
    { label: 'Facebook', url: 'https://www.facebook.com/ewaagoyinspecialist' },
    { label: 'YouTube', url: 'https://youtube.com/@ewa_agoyinspecialist' },
  ] as { label: string; url: string }[],
  /** The owner-supplied logo, unaltered, at public/brand/logo.png (transparent background). */
  logoPath: '/brand/logo.png',
} as const

/**
 * Owner-confirmed delivery policy, shown as general guidance on the FAQ and Delivery pages.
 * Checkout shows the fee and timing for the customer's actual destination,
 * from the delivery zones in the database.
 */
export const deliveryPolicy = [
  'Lagos, Mowe and Redemption Camp: doorstep delivery, usually within 24–48 hours.',
  'Other states: sent by waybill for pickup at your chosen terminal, usually within 3–5 working days.',
] as const

/** Social links to display: none until the owner confirms them. */
export function confirmedSocialLinks(): readonly { label: string; url: string }[] {
  return business.socialConfirmed ? business.social : []
}

export function whatsappLink(message?: string): string | null {
  if (!business.whatsappNumber) return null
  const text = message ? `?text=${encodeURIComponent(message)}` : ''
  return `https://wa.me/${business.whatsappNumber}${text}`
}
