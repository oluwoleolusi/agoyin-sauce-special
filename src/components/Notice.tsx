import type { ReactNode } from 'react'

type Tone = 'info' | 'warning' | 'error' | 'success'

const tones: Record<Tone, string> = {
  info: 'border-ink/15 bg-stone/60 text-ink-soft',
  warning: 'border-gold bg-gold/15 text-ink',
  error: 'border-brand bg-brand-tint text-brand-deep',
  success: 'border-success bg-green-50 text-success',
}

const marks: Record<Tone, string> = {
  info: 'bg-ink-muted',
  warning: 'bg-gold',
  error: 'bg-brand',
  success: 'bg-success',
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
      className={`flex gap-3 rounded-2xl border-l-4 px-4 py-3.5 text-[0.95rem] ${tones[tone]}`}
    >
      <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${marks[tone]}`} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
      </div>
    </div>
  )
}
