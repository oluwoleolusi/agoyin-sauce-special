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
 * A moving band of short facts. Screen readers get the list once; the moving
 * copy is hidden from them, and it stops under prefers-reduced-motion.
 */
export function Ticker({
  items,
  className = 'bg-brand text-cream',
}: {
  items: readonly string[]
  className?: string
}) {
  const run = [...items, ...items, ...items]
  return (
    <div className={`relative overflow-hidden py-3.5 ${className}`}>
      <ul className="sr-only">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <div aria-hidden="true" className="flex w-max animate-ticker motion-reduce:animate-none">
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0 items-center">
            {run.map((item, i) => (
              <span
                key={`${item}-${String(i)}`}
                className="flex items-center gap-6 pr-6 text-sm font-extrabold tracking-[0.08em] whitespace-nowrap uppercase sm:text-base"
              >
                {item}
                <Spark className="size-3.5 text-gold" />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** A round, slightly tilted label, like a market price sticker. Decorative text only. */
export function Sticker({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex aspect-square items-center justify-center rounded-full bg-gold p-4 text-center font-display text-sm leading-[1.05] font-extrabold tracking-tight text-ink uppercase shadow-[0_18px_40px_-18px_rgb(26_23_20/0.6)] ${className}`}
    >
      <span>{children}</span>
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
