import type { ReactNode } from 'react'

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-stone text-ink-soft',
  success: 'bg-green-50 text-success ring-1 ring-success/25',
  warning: 'bg-gold/20 text-warning ring-1 ring-gold/50',
  danger: 'bg-brand-tint text-brand-deep ring-1 ring-brand/25',
  info: 'bg-ink/5 text-ink ring-1 ring-ink/15',
}

/** Small status pill used by account and admin screens. */
export function StatusBadge({
  tone = 'neutral',
  children,
}: {
  tone?: BadgeTone
  children: ReactNode
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  )
}
