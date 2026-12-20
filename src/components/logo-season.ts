/**
 * Festive season: the owner-supplied Santa-hat logo (public/brand/logo-christmas.webp)
 * replaces the original everywhere until 11 January 2027, 00:00 Lagos time (WAT, +01),
 * then the original returns by itself. Neither asset is touched by the switch.
 */
export const CHRISTMAS_LOGO_ENDS_AT = '2027-01-11T00:00:00+01:00'

export function christmasLogoActive(now: number = Date.now()): boolean {
  return now < Date.parse(CHRISTMAS_LOGO_ENDS_AT)
}
