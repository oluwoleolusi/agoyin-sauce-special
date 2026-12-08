/** Promotion platforms an affiliate applicant can name (same list as the database check). */
export const PLATFORMS = [
  { value: 'youtube', label: 'YouTube', url: 'Channel link' },
  { value: 'instagram', label: 'Instagram', url: 'Profile link' },
  { value: 'tiktok', label: 'TikTok', url: 'Profile link' },
  { value: 'facebook', label: 'Facebook', url: 'Page or profile link' },
  { value: 'website', label: 'Website or blog', url: 'Website address' },
  { value: 'whatsapp', label: 'WhatsApp', url: null },
  { value: 'email_list', label: 'Email list', url: null },
  { value: 'other', label: 'Other', url: null },
] as const

/** Platforms with a public page must give its link; the rest may. */
export const needsUrl = (platform: string) =>
  PLATFORMS.find((p) => p.value === platform)?.url !== null && platform !== ''
