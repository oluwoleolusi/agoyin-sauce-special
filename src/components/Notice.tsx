import type { ReactNode } from 'react'

type Tone = 'info' | 'warning' | 'error' | 'success'

const tones: Record<Tone, string> = {
  info: 'border-sand bg-cream text-ink-soft',
  warning: 'border-amber-300 bg-amber-50 text-warning',
  error: 'border-brand/40 bg-brand-tint text-brand-deep',
  success: 'border-green-300 bg-green-50 text-success',
}

export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone
  title?: string
  children?: ReactNode
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-2xl border px-4 py-3 text-sm ${tones[tone]}`}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  )
}
