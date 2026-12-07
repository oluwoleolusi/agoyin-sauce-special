import { describe, expect, it } from 'vitest'
import { formatNaira } from '../../lib/money'
import { changedFields, describeEvent, formatAuditValue, type AuditEvent } from './audit-format'

const base: AuditEvent = {
  id: 1,
  created_at: '2026-12-09T10:00:00Z',
  action: 'update',
  entity_type: 'products',
  entity_id: 'x',
  reason: null,
  before: { name: 'Sauce', unit_price_kobo: 1253000, updated_at: 'a' },
  after: { name: 'Sauce', unit_price_kobo: 1300000, updated_at: 'b' },
  actor_id: null,
  actor_email: null,
}

describe('audit formatting', () => {
  it('describes events in words', () => {
    expect(describeEvent(base)).toBe('Product updated: Sauce')
    expect(
      describeEvent({
        ...base,
        action: 'commission_adjustment',
        entity_type: 'commission_ledger',
        before: null,
        after: { amount_kobo: 500 },
      }),
    ).toBe('Commission adjustment recorded')
    expect(
      describeEvent({
        ...base,
        entity_type: 'app_settings',
        before: { key: 'attribution_window_days' },
        after: { key: 'attribution_window_days' },
      }),
    ).toBe('Setting updated: Referral duration')
  })

  it('lists only real changes, with money in naira', () => {
    const changes = changedFields(base)
    expect(changes).toEqual([{ field: 'unit_price_kobo', before: 1253000, after: 1300000 }])
    expect(formatAuditValue('unit_price_kobo', 1300000, formatNaira)).toBe('₦13,000')
    expect(formatAuditValue('is_available', false, formatNaira)).toBe('No')
    expect(formatAuditValue('note', null, formatNaira)).toBe('—')
  })
})
