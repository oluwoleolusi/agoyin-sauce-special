import type { ReactNode } from 'react'

export type Tone = 'ink' | 'red' | 'cocoa' | 'gold' | 'stone' | 'cream'

/** Background, text and eyebrow colours per ground (each pair passes WCAG AA). */
const tones: Record<Tone, { ground: string; eyebrow: string; body: string; dark: boolean }> = {
  ink: { ground: 'bg-ink text-cream', eyebrow: 'text-gold', body: 'text-cream/80', dark: true },
  red: { ground: 'bg-brand text-cream', eyebrow: 'text-cream', body: 'text-cream', dark: true },
  cocoa: {
    ground: 'bg-cocoa text-cream',
    // Gold small text on cocoa is below AA (4.3:1), so cocoa eyebrows are cream.
    eyebrow: 'text-cream',
    body: 'text-cream/85',
    dark: true,
  },
  gold: { ground: 'bg-gold text-ink', eyebrow: 'text-ink', body: 'text-ink', dark: false },
  stone: {
    ground: 'bg-stone text-ink',
    eyebrow: 'text-brand-deep',
    body: 'text-ink-muted',
    dark: false,
  },
  cream: {
    ground: 'bg-cream text-ink',
    eyebrow: 'text-brand-deep',
    body: 'text-ink-muted',
    dark: false,
  },
}

/**
 * Page opening. Marketing pages use `lg` (a full colour field with a display
 * title); information pages `md`; functional pages (shop, cart, checkout,
 * account) `sm`, a slim band that gets out of the way of the content.
 * `aside` takes an image or panel beside the title on wide screens.
 */
const pad = { lg: 'py-12 sm:py-16', md: 'py-9 sm:py-12', sm: 'py-7 sm:py-9' }
const heading = {
  lg: 'text-display',
  md: 'text-headline',
  sm: 'text-[clamp(2rem,4vw,2.75rem)]',
}

export function PageHeader({
  eyebrow,
  title,
  children,
  tone = 'stone',
  aside,
  size = 'lg',
}: {
  eyebrow?: string
  title: ReactNode
  children?: ReactNode
  tone?: Tone
  aside?: ReactNode
  size?: 'lg' | 'md' | 'sm'
}) {
  const t = tones[tone]
  return (
    <header className={`${t.ground} ${t.dark ? 'on-dark' : ''} relative overflow-hidden`}>
      <div
        className={`container-page grid gap-8 ${pad[size]} ${aside ? 'items-center lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16' : ''}`}
      >
        <div className="max-w-4xl">
          {eyebrow && (
            <p className={`flex items-center gap-3 eyebrow ${t.eyebrow}`}>
              <span aria-hidden="true" className="h-0.5 w-8 bg-current" />
              {eyebrow}
            </p>
          )}
          <h1
            className={`${size === 'sm' ? 'mt-2' : 'mt-4'} ${heading[size]} ${t.dark ? 'text-cream' : 'text-ink'}`}
          >
            {title}
          </h1>
          {children && (
            <div
              className={`max-w-2xl leading-relaxed ${size === 'sm' ? 'mt-2 text-base' : 'mt-4 text-lg'} ${t.body}`}
            >
              {children}
            </div>
          )}
        </div>
        {aside}
      </div>
    </header>
  )
}
