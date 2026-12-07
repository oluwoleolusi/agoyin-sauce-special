/**
 * Marketing email consent wording and versions. The version label is stored
 * with each subscription and in its history, so change it whenever the
 * wording below changes (DECISIONS.md D59).
 */
export const NEWSLETTER_CONSENT_VERSION = 'news-offers-2026-12-07'
export const NEWSLETTER_CONSENT_TEXT =
  'By subscribing you agree to receive news and offers from Agoyin Sauce Special by email. Unsubscribe at any time.'

export const REGISTRATION_CONSENT_VERSION = 'registration-2026-12-08'
export const REGISTRATION_CONSENT_LABEL =
  'Email me news and offers. You can unsubscribe at any time.'

/**
 * The account-creation box starts unticked: customers must actively opt in
 * (owner decision 2026-12-08, D60). Each subscription still records whether
 * the box was pre-ticked, so older records stay accurate.
 */
export const REGISTRATION_MARKETING_PRECHECKED = false

/** This browser's newsletter sign-up, so the form can show "subscribed". */
export const NEWSLETTER_STORAGE_KEY = 'agoyin.newsletter.v1'
