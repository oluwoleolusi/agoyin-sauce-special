import type { ReactNode } from 'react'

export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string
  title: string
  children?: ReactNode
}) {
  return (
    <header className="border-b border-stone bg-cream">
      <div className="container-page py-10 sm:py-14">
        {eyebrow && (
          <p className="text-xs font-semibold tracking-[0.18em] text-brand uppercase">{eyebrow}</p>
        )}
        <h1 className="mt-2 text-3xl font-semibold sm:text-5xl">{title}</h1>
        {children && <div className="mt-4 max-w-2xl text-ink-muted">{children}</div>}
      </div>
    </header>
  )
}
