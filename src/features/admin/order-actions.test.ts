import { describe, expect, it } from 'vitest'
import { orderActions } from './order-actions'

const labels = (s: Parameters<typeof orderActions>[0], paid: boolean) =>
  orderActions(s, paid).map((a) => `${a.kind}:${a.label}`)

describe('order actions', () => {
  it('offers the next step first, corrections and cancellation separately', () => {
    expect(labels('ready_for_dispatch', false)).toEqual([
      'primary:Mark as dispatched',
      'secondary:Move back to “Processing”',
      'danger:Cancel order',
    ])
  })
  it('offers refund only for paid orders and cancel only for unpaid ones', () => {
    expect(labels('processing', true)).toEqual([
      'primary:Mark ready for dispatch',
      'danger:Record refund',
    ])
    expect(labels('pending_payment', false)).toEqual(['danger:Cancel order'])
    expect(labels('cancelled', false)).toEqual([])
  })
})
