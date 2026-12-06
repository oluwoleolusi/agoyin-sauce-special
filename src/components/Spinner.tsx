export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 py-12 text-sm font-semibold text-ink-muted"
    >
      <span className="size-5 animate-spin rounded-full border-[3px] border-sand border-t-brand" />
      {label}…
    </div>
  )
}
