import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type Permission } from '../auth/auth-context'
import { fakeAuth } from '../auth/fake-auth'

const COST = {
  id: 'cost-1',
  product_id: 'sauce',
  option_value: '',
  unit_cost_kobo: 400_000,
  effective_from: '2026-01-01',
  is_estimate: false,
  note: 'January batch',
}
const TABLES: Record<string, unknown[]> = {
  products: [{ id: 'sauce', name: 'Sauce 800g', unit_label: 'jar', kind: 'simple' }],
  product_option_values: [],
  product_costs: [COST],
  expense_categories: [{ code: 'rent', name: 'Rent' }],
  expenses: [
    {
      id: 'exp-1',
      category_code: 'rent',
      description: 'Shop rent',
      amount_kobo: 100,
      spent_on: '2026-12-01',
      payment_method: 'cash',
      notes: null,
      receipt_path: 'a/r.pdf',
      archived_at: null,
      archive_reason: null,
    },
  ],
}
const callRpc = vi.fn((fn: string, args?: Record<string, unknown>) =>
  fn === 'admin_finance_report' && args ? new Promise(() => undefined) : Promise.resolve('id'),
)
vi.mock('../../lib/supabase', () => ({
  callRpc: (fn: string, args?: Record<string, unknown>) => callRpc(fn, args),
  requireSupabase: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = { table }
      for (const m of ['select', 'order', 'gte', 'lte', 'is']) q[m] = () => q
      return q
    },
  }),
  rowsOf: (q: { table: string }) => Promise.resolve(TABLES[q.table]),
}))
const { AdminFinance } = await import('./AdminFinance')

const VIEW: Permission[] = [
  'finance_reports.view',
  'product_costs.view',
  'expenses.view',
  'expenses.view_receipts',
]
const show = (hasPermission: (p: Permission) => boolean) =>
  render(
    <AuthContext value={fakeAuth({ hasPermission })}>
      <AdminFinance />
    </AuthContext>,
  )
const open = (tab: string) => {
  fireEvent.click(screen.getByRole('tab', { name: tab }))
}

beforeEach(() => callRpc.mockClear())
afterEach(cleanup)

describe('AdminFinance', () => {
  it('shows a viewer the records without any form or change action', async () => {
    show((p) => VIEW.includes(p))
    expect(screen.getByText(/view-only access/)).toBeTruthy()
    open('Product costs')
    expect((await screen.findAllByText('Sauce 800g')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Record a cost')).toBeNull()
    expect(screen.queryByRole('button', { name: /edit|save|fill older/i })).toBeNull()
    open('Expenses')
    expect((await screen.findAllByRole('button', { name: 'Receipt' })).length).toBeGreaterThan(0)
    expect(screen.queryByText('Record an expense')).toBeNull()
    expect(screen.queryByRole('button', { name: /edit|archive$|record/i })).toBeNull()
  })

  it('edits a cost record in a prefilled dialog', async () => {
    show(() => true)
    expect(screen.queryByText(/view-only access/)).toBeNull()
    open('Product costs')
    const [button] = await screen.findAllByRole('button', { name: /^Edit/ })
    if (!button) throw new Error('no Edit button')
    fireEvent.click(button)
    const dialog = within(screen.getByRole('alertdialog', { name: /Sauce 800g, from 2026-01-01/ }))
    const amount = dialog.getByLabelText<HTMLInputElement>('Cost (₦)')
    expect(amount.value).toBe('4000')
    expect(dialog.getByLabelText<HTMLInputElement>('Note (optional)').value).toBe('January batch')

    fireEvent.change(amount, { target: { value: '' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Save changes' }))
    expect((await dialog.findByRole('alert')).textContent).toMatch(/enter the cost/)
    expect(callRpc).not.toHaveBeenCalledWith('admin_save_product_cost', expect.anything())

    fireEvent.change(amount, { target: { value: '4500' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })
    expect(callRpc).toHaveBeenCalledWith('admin_save_product_cost', {
      p_product_id: 'sauce',
      p_option_value: '',
      p_unit_cost_kobo: 450_000,
      p_effective_from: '2026-01-01',
      p_is_estimate: false,
      p_note: 'January batch',
      p_id: 'cost-1',
      p_reason: null,
    })
    expect(screen.getByText(/Cost updated/)).toBeTruthy()
  })
})
