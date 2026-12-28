import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react'
import { Button } from './Button'

/** Fields where Enter means "submit" (as in a form); not textareas or buttons. */
function entersSubmit(target: EventTarget | null): boolean {
  if (target instanceof HTMLSelectElement) return true
  if (!(target instanceof HTMLInputElement)) return false
  return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image'].includes(target.type)
}

/**
 * Modal confirmation for consequential changes. Escape or the backdrop
 * cancels; focus starts on the first field (or Cancel when there is none),
 * Tab stays inside, and focus returns to the opener afterwards.
 *
 * Enter in a text field or select confirms, running the caller's own
 * validation in onConfirm; Enter in a textarea adds a new line. Destructive
 * dialogs never confirm on Enter: the confirm button must be pressed. While
 * an async onConfirm is running, further confirms are ignored.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel?: string
  /** Irreversible or hard-to-undo action: Enter never confirms it. */
  destructive?: boolean
  /** May return a promise: confirms are ignored until it settles. */
  onConfirm: () => unknown
  onCancel: () => void
}) {
  const id = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  // Callers pass inline handlers; reading the latest one here keeps the effect
  // below tied to `open` only, so re-renders (e.g. typing a note) never re-run it.
  const cancel = useEffectEvent(() => {
    onCancel()
  })
  const runConfirm = () => {
    if (busyRef.current) return
    const result = onConfirm()
    if (result instanceof Promise) {
      busyRef.current = true
      setBusy(true)
      void result.finally(() => {
        busyRef.current = false
        setBusy(false)
      })
    }
  }
  const enterConfirms = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.isComposing || !entersSubmit(e.target)) return
    e.preventDefault()
    if (!destructive) runConfirm()
  })
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const dialog = dialogRef.current
    ;(dialog?.querySelector<HTMLElement>('input, textarea, select') ?? cancelRef.current)?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel()
      if (dialog?.contains(e.target as Node)) enterConfirms(e)
      if (e.key !== 'Tab' || !dialog) return
      const items = dialog.querySelectorAll<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first)?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div aria-hidden="true" className="absolute inset-0 bg-ink/50" onClick={onCancel} />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        className="relative max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl"
      >
        <h2 id={`${id}-t`} className="text-lg font-bold text-ink">
          {title}
        </h2>
        <div id={`${id}-d`} className="mt-2 space-y-2 text-sm text-ink-soft">
          {children}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button ref={cancelRef} variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" disabled={busy} aria-busy={busy || undefined} onClick={runConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
