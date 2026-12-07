import type { ReactNode } from 'react'

/** Four-point "spark" used as a separator: a nod to hand-painted shop signs. */
export function Spark({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 0c.7 6.3 5 10.9 12 12-7 1.1-11.3 5.7-12 12-.7-6.3-5-10.9-12-12C7 10.9 11.3 6.3 12 0Z" />
    </svg>
  )
}

/**
 * A round, slightly tilted label, like a market price sticker. Decorative text
 * only. Callers position it (absolute or relative) for the inner ring.
 */
/**
 * The name set in type, shared by header and footer: Agoyin prominent, Sauce in
 * the italic accent face, Special in tomato red. Size and wrapping come from the
 * caller. The logo artwork itself is never altered.
 */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-display font-bold tracking-[-0.03em] ${className}`}>
      Agoyin <span className="accent font-normal tracking-normal">Sauce</span>{' '}
      <span className="text-brand">Special</span>
    </span>
  )
}

/** One attribution style for every creator video. */
export function VideoCredit({ credit }: { credit: string }) {
  return <span className="block font-semibold text-cream">{credit}</span>
}

export function Sticker({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex aspect-square items-center justify-center rounded-full bg-gold p-4 text-center font-display text-sm leading-[1.05] font-extrabold tracking-tight text-ink uppercase shadow-[0_1px_1px_rgb(0_0_0/0.25),0_4px_6px_-1px_rgb(0_0_0/0.3),0_14px_22px_-8px_rgb(0_0_0/0.45)] ${className}`}
    >
      {/* Dashed inner ring, like a printed price sticker. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[7%] rounded-full border-[1.5px] border-dashed border-current opacity-40"
      />
      <span className="relative">{children}</span>
    </div>
  )
}

/** Section heading block: eyebrow, large title, optional intro. */
export function SectionHeading({
  eyebrow,
  title,
  children,
  dark = false,
  className = '',
}: {
  eyebrow?: string
  title: ReactNode
  children?: ReactNode
  dark?: boolean
  className?: string
}) {
  return (
    <div className={`max-w-3xl ${className}`}>
      {eyebrow && (
        <p className={`flex items-center gap-3 eyebrow ${dark ? 'text-gold' : 'text-brand-deep'}`}>
          <span aria-hidden="true" className="h-0.5 w-8 bg-current" />
          {eyebrow}
        </p>
      )}
      <h2 className={`mt-4 text-headline ${dark ? 'text-cream' : 'text-ink'}`}>{title}</h2>
      {children && (
        <div
          className={`mt-5 text-lg leading-relaxed ${dark ? 'text-cream/80' : 'text-ink-muted'}`}
        >
          {children}
        </div>
      )}
    </div>
  )
}
