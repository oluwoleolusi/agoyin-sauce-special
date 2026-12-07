import type { ReactNode } from 'react'

/** Quiet placeholder for lists with nothing to show yet. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-ink/15 px-5 py-8 text-center">
      <p className="font-bold text-ink">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-ink-muted">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}
