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
 * Page opening: a full-width colour field with a large display title. Pages
 * pick different grounds so the site has rhythm; `aside` takes an image or
 * panel beside the title on wide screens.
 */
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
  size?: 'lg' | 'md'
}) {
  const t = tones[tone]
  return (
    <header className={`${t.ground} ${t.dark ? 'on-dark' : ''} relative overflow-hidden`}>
      <div
        className={`container-page grid gap-8 py-12 sm:py-16 ${aside ? 'items-center lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16' : ''}`}
      >
        <div className="max-w-4xl">
          {eyebrow && (
            <p className={`flex items-center gap-3 eyebrow ${t.eyebrow}`}>
              <span aria-hidden="true" className="h-0.5 w-8 bg-current" />
              {eyebrow}
            </p>
          )}
          <h1
            className={`mt-4 ${size === 'lg' ? 'text-display' : 'text-headline'} ${t.dark ? 'text-cream' : 'text-ink'}`}
          >
            {title}
          </h1>
          {children && (
            <div className={`mt-5 max-w-2xl text-lg leading-relaxed ${t.body}`}>{children}</div>
          )}
        </div>
        {aside}
      </div>
    </header>
  )
}
