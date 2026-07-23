import { describe, it, expect } from 'vitest'
import { buildCheckId, buildAcceptanceCheckId } from '../../lib/coverage-contract/checkId.mjs'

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

const ACCEPTANCE_BASE = {
  contractVersion: 2,
  unitId: 'scenario-12--Library-Report--authoring',
  action: 'Open the prompted dossier with category filter',
  expected: 'The prompt panel appears',
}

describe('buildAcceptanceCheckId', () => {
  it('returns a 64-char hex string (SHA-256)', () => {
    expect(buildAcceptanceCheckId(ACCEPTANCE_BASE)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('is deterministic for the exact same tuple', () => {
    expect(buildAcceptanceCheckId(ACCEPTANCE_BASE)).toBe(buildAcceptanceCheckId({ ...ACCEPTANCE_BASE }))
  })

  it('differs when unitId changes (same action/expected on a different unit)', () => {
    const id1 = buildAcceptanceCheckId(ACCEPTANCE_BASE)
    const id2 = buildAcceptanceCheckId({ ...ACCEPTANCE_BASE, unitId: 'scenario-12--BIWeb-Dashboard--authoring' })
    expect(id1).not.toBe(id2)
  })

  it('differs when action changes', () => {
    const id1 = buildAcceptanceCheckId(ACCEPTANCE_BASE)
    const id2 = buildAcceptanceCheckId({ ...ACCEPTANCE_BASE, action: 'Open a different dossier' })
    expect(id1).not.toBe(id2)
  })

  it('differs when expected changes', () => {
    const id1 = buildAcceptanceCheckId(ACCEPTANCE_BASE)
    const id2 = buildAcceptanceCheckId({ ...ACCEPTANCE_BASE, expected: 'A different result' })
    expect(id1).not.toBe(id2)
  })

  it('differs when contractVersion changes', () => {
    const id1 = buildAcceptanceCheckId(ACCEPTANCE_BASE)
    const id2 = buildAcceptanceCheckId({ ...ACCEPTANCE_BASE, contractVersion: 3 })
    expect(id1).not.toBe(id2)
  })

  // Two identical steps on the SAME unit must collapse onto the SAME id — that is
  // exactly the signal acceptanceChecks.mjs's dedup relies on to detect and collapse a
  // duplicated step (see manifestBuilder.test.mjs's acceptance-generation suite).
  it('is the SAME id for two identical (unitId, action, expected) tuples — the dedup signal', () => {
    expect(buildAcceptanceCheckId(ACCEPTANCE_BASE)).toBe(buildAcceptanceCheckId({ ...ACCEPTANCE_BASE }))
  })

  // Never collides with an ordinary iteration check_id built from coincidentally
  // overlapping field values — the `check_kind: 'acceptance'` discriminator in the
  // hashed payload guarantees the two id spaces never intersect.
  it('never collides with buildCheckId for a same-shaped tuple (check_kind discriminator)', () => {
    const acceptanceId = buildAcceptanceCheckId({ contractVersion: 2, unitId: 'u1', action: 'a', expected: 'e' })
    const iterationId = buildCheckId({ contractVersion: 2, sourceId: 'u1', unitId: 'a', dimension: 'e', value: undefined })
    expect(acceptanceId).not.toBe(iterationId)
  })
})
