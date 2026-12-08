import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

afterEach(cleanup)

/** Mirrors AdminOrders/AdminDelivery: a required note and an inline onCancel. */
function NoteHarness({ onSubmit }: { onSubmit: (note: string) => void }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <button
        onClick={() => {
          setOpen(true)
        }}
      >
        Start preparing
      </button>
      <ConfirmDialog
        open={open}
        title="Start preparing?"
        confirmLabel="Start preparing"
        onCancel={() => {
          setOpen(false)
        }}
        onConfirm={() => {
          if (!note.trim()) {
            setError('A note is required.')
            return
          }
          setOpen(false)
          onSubmit(note.trim())
        }}
      >
        <label>
          Note
          <input
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
              setError(null)
            }}
          />
        </label>
        {error && <p>{error}</p>}
      </ConfirmDialog>
    </>
  )
}

function open() {
  const opener = screen.getByRole('button', { name: 'Start preparing' })
  opener.focus()
  fireEvent.click(opener)
  return opener
}

function typeInto(el: HTMLInputElement, text: string) {
  for (let i = 1; i <= text.length; i++) {
    fireEvent.change(el, { target: { value: text.slice(0, i) } })
    expect(document.activeElement).toBe(el)
  }
}

function tab(shift = false) {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey: shift })
}

describe('ConfirmDialog', () => {
  it('starts focus in the note field and keeps it there while typing', () => {
    render(<NoteHarness onSubmit={vi.fn()} />)
    open()
    const input = screen.getByRole('textbox', { name: 'Note' })
    expect(document.activeElement).toBe(input)
    typeInto(input as HTMLInputElement, 'Packed and labelled')
    expect((input as HTMLInputElement).value).toBe('Packed and labelled')
  })

  it('keeps the required-note validation and submits the note', () => {
    const onSubmit = vi.fn()
    render(<NoteHarness onSubmit={onSubmit} />)
    const opener = open()
    const dialog = screen.getByRole('alertdialog')
    fireEvent.click(within(dialog, 'Start preparing'))
    expect(screen.getByText('A note is required.')).toBeDefined()
    expect(onSubmit).not.toHaveBeenCalled()
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Note' })
    typeInto(input, 'ok to go')
    fireEvent.click(within(dialog, 'Start preparing'))
    expect(onSubmit).toHaveBeenCalledWith('ok to go')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('Cancel and Escape close without submitting and return focus to the opener', () => {
    const onSubmit = vi.fn()
    render(<NoteHarness onSubmit={onSubmit} />)
    let opener = open()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
    opener = open()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('keeps Tab and Shift+Tab inside the dialog', () => {
    render(<NoteHarness onSubmit={vi.fn()} />)
    open()
    const dialog = screen.getByRole('alertdialog')
    const input = screen.getByRole('textbox', { name: 'Note' })
    const confirm = within(dialog, 'Start preparing')
    // jsdom has no native Tab: the trap only moves focus at the edges.
    confirm.focus()
    tab()
    expect(document.activeElement).toBe(input)
    tab(true)
    expect(document.activeElement).toBe(confirm)
  })

  it('focuses Cancel when the dialog has no field, and re-renders do not move focus', () => {
    function Plain() {
      const [n, setN] = useState(0)
      return (
        <ConfirmDialog
          open
          title="Delete?"
          onCancel={() => {
            setN(n + 1)
          }}
          onConfirm={() => {
            setN(n + 1)
          }}
        >
          <p>Clicks: {n}</p>
        </ConfirmDialog>
      )
    }
    render(<Plain />)
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    expect(document.activeElement).toBe(cancel)
    const confirm = screen.getByRole('button', { name: 'Confirm' })
    confirm.focus()
    fireEvent.click(confirm) // re-renders the parent with a new onCancel
    expect(document.activeElement).toBe(confirm)
  })
})

function within(root: HTMLElement, name: string) {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent === name)
  if (!b) throw new Error(`no button ${name}`)
  return b
}

describe('Enter key', () => {
  function Harness({
    destructive = false,
    onConfirm,
  }: {
    destructive?: boolean
    onConfirm: () => unknown
  }) {
    return (
      <ConfirmDialog
        open
        title="Save?"
        confirmLabel="Save"
        destructive={destructive}
        onCancel={() => undefined}
        onConfirm={onConfirm}
      >
        <input aria-label="Amount" />
        <textarea aria-label="Note" />
      </ConfirmDialog>
    )
  }

  it('confirms from a text field (the caller still validates)', () => {
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)
    fireEvent.keyDown(screen.getByLabelText('Amount'), { key: 'Enter' })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('leaves Enter in a textarea for new lines', () => {
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)
    const note = screen.getByLabelText('Note')
    const event = fireEvent.keyDown(note, { key: 'Enter' })
    expect(event).toBe(true) // default (new line) not prevented
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('never confirms a destructive dialog on Enter', () => {
    const onConfirm = vi.fn()
    render(<Harness destructive onConfirm={onConfirm} />)
    fireEvent.keyDown(screen.getByLabelText('Amount'), { key: 'Enter' })
    expect(onConfirm).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('ignores repeated confirms while an async confirm is running', async () => {
    let finish: () => void = () => undefined
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    render(<Harness onConfirm={onConfirm} />)
    const amount = screen.getByLabelText('Amount')
    fireEvent.keyDown(amount, { key: 'Enter' })
    fireEvent.keyDown(amount, { key: 'Enter' })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish()
      await Promise.resolve()
    })
    fireEvent.keyDown(amount, { key: 'Enter' })
    expect(onConfirm).toHaveBeenCalledTimes(2)
  })
})
