export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-10 text-sm text-ink-muted">
      <span className="size-5 animate-spin rounded-full border-2 border-sand border-t-brand" />
      {label}…
    </div>
  )
}
