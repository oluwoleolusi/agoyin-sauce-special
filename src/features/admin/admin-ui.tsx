import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'

export const adminInput =
  'w-full min-w-0 rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm text-ink focus:border-ink focus:ring-2 focus:ring-ink/25 focus:outline-none'

export function AdminField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-semibold text-ink-muted uppercase">{label}</span>
      {children}
    </label>
  )
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${adminInput} ${props.className ?? ''}`} />
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={`${adminInput} ${props.className ?? ''}`} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${adminInput} ${props.className ?? ''}`} />
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        className="size-4 accent-brand"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.checked)
        }}
      />
      {label}
    </label>
  )
}

/** Page heading for every admin screen: title, one-line purpose, actions. */
export function AdminTitle({
  children,
  action,
  description,
}: {
  children: ReactNode
  action?: ReactNode
  description?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">
          {children}
        </h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-ink-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

/** A titled block within an admin page (no card chrome by default). */
export function AdminSection({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-ink">{title}</h2>
          {description && <p className="text-sm text-ink-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/**
 * A group of form fields shown as an admin card: the legend renders as the
 * card heading, matching the section cards on other admin forms.
 */
export function AdminFieldset({
  title,
  description,
  className = '',
  children,
}: {
  title: string
  description?: ReactNode
  /** Layout for the fields (e.g. a grid). */
  className?: string
  children: ReactNode
}) {
  return (
    <fieldset className="rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:p-6">
      <legend className="float-left mb-4 w-full">
        <span className="block text-lg font-bold text-ink">{title}</span>
        {description && (
          <span className="mt-0.5 block text-sm font-normal text-ink-muted">{description}</span>
        )}
      </legend>
      <div className={`clear-both ${className}`}>{children}</div>
    </fieldset>
  )
}

export interface Column<T> {
  header: string
  cell: (row: T) => ReactNode
  align?: 'right'
  /** Shown as the heading line of each row on small screens. */
  primary?: boolean
}

/**
 * Data table that stays readable on phones: a real table from the md
 * breakpoint, a stacked list of labelled rows below it.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  empty,
}: {
  label: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  empty?: ReactNode
}) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl bg-surface p-4 text-sm text-ink-muted ring-1 ring-ink/10">
        {empty ?? 'Nothing to show.'}
      </p>
    )
  }
  const primary = columns.find((c) => c.primary) ?? columns[0]
  return (
    <>
      <div
        className="hidden overflow-x-auto rounded-xl bg-surface ring-1 ring-ink/10 md:block"
        tabIndex={0}
        role="region"
        aria-label={label}
      >
        <table className="w-full text-left text-sm">
          <thead className="border-b border-ink/10 bg-stone/50 text-xs font-semibold tracking-wide text-ink-muted uppercase">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.header}
                  scope="col"
                  className={`px-3 py-2.5 ${c.align === 'right' ? 'text-right' : ''}`}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/10">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="align-top hover:bg-cream/70">
                {columns.map((c) => (
                  <td
                    key={c.header}
                    className={`px-3 py-2.5 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul
        aria-label={label}
        className="divide-y divide-ink/10 rounded-xl bg-surface ring-1 ring-ink/10 md:hidden"
      >
        {rows.map((row) => (
          <li key={rowKey(row)} className="space-y-1.5 p-3 text-sm">
            <div className="font-semibold text-ink">{primary?.cell(row)}</div>
            <dl className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-3 gap-y-1">
              {columns
                .filter((c) => c !== primary)
                .map((c) => (
                  <div key={c.header} className="contents">
                    <dt className="text-xs font-semibold text-ink-muted uppercase">{c.header}</dt>
                    <dd className="min-w-0 break-words">{c.cell(row)}</dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}
