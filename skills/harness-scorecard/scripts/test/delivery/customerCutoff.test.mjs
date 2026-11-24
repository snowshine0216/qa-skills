// The customer-defect cutoff (SPEC-feature-delivery §5: created ≥ 2026-10-01). Pure.
import { describe, expect, it } from 'vitest'
import { CUSTOMER_CUTOFF, onOrAfterCutoff, sinceDay } from '../../lib/delivery/customerCutoff.mjs'

describe('customer cutoff (M2)', () => {
  it('is 2026-10-01', () => expect(CUSTOMER_CUTOFF).toBe('2026-10-01'))

  it('sinceDay: the later of the day and the cutoff; null stays null', () => {
    expect(sinceDay('2026-09-01')).toBe('2026-10-01')
    expect(sinceDay('2026-10-15')).toBe('2026-10-15')
    expect(sinceDay(null)).toBeNull()
  })

  it('onOrAfterCutoff: from UTC midnight of the cutoff day', () => {
    expect(onOrAfterCutoff('2026-10-01T00:00:00.000Z')).toBe(true)
    expect(onOrAfterCutoff('2026-09-30T23:59:59.000Z')).toBe(false)
    expect(onOrAfterCutoff('2026-10-01T03:00:00.000-0400')).toBe(true)
  })
})
