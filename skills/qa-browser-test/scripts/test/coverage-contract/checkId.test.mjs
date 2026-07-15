import { describe, it, expect } from 'vitest'
import { buildCheckId } from '../../lib/coverage-contract/checkId.mjs'

const BASE = { contractVersion: 2, sourceId: 'scenario-01', unitId: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date' }

describe('buildCheckId', () => {
  it('returns a 64-char hex string (SHA-256)', () => {
    const id = buildCheckId(BASE)
    expect(id).toMatch(/^[0-9a-f]{64}$/)
  })

  it('is stable regardless of computation order relative to unrelated members', () => {
    const stringValue = { ...BASE, dimension: 'metric-data-type', value: 'String' }
    const charValue = { ...BASE, dimension: 'metric-data-type', value: 'Char' }

    // Computing in one order...
    const dateA = buildCheckId(BASE)
    const stringA = buildCheckId(stringValue)
    const charA = buildCheckId(charValue)

    // ...or the reverse order never changes any individual member's own id.
    const charB = buildCheckId(charValue)
    const stringB = buildCheckId(stringValue)
    const dateB = buildCheckId(BASE)

    expect(dateA).toBe(dateB)
    expect(stringA).toBe(stringB)
    expect(charA).toBe(charB)
  })

  it('is deterministic for the exact same tuple', () => {
    expect(buildCheckId(BASE)).toBe(buildCheckId({ ...BASE }))
  })

  it('differs when value changes', () => {
    const dateId = buildCheckId(BASE)
    const stringId = buildCheckId({ ...BASE, value: 'String' })
    expect(dateId).not.toBe(stringId)
  })

  it('differs when dimension changes', () => {
    const id1 = buildCheckId(BASE)
    const id2 = buildCheckId({ ...BASE, dimension: 'other-dimension' })
    expect(id1).not.toBe(id2)
  })

  it('differs when unitId changes (same value on a different surface/mode)', () => {
    const id1 = buildCheckId(BASE)
    const id2 = buildCheckId({ ...BASE, unitId: 'scenario-01--Library-Report--consumption' })
    expect(id1).not.toBe(id2)
  })

  it('differs when contractVersion changes', () => {
    const id1 = buildCheckId(BASE)
    const id2 = buildCheckId({ ...BASE, contractVersion: 3 })
    expect(id1).not.toBe(id2)
  })
})
