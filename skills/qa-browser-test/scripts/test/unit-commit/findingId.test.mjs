import { describe, it, expect } from 'vitest'
import { mintFindingId } from '../../lib/unit-commit/findingId.mjs'

describe('mintFindingId (pure)', () => {
  it('formats <unit_id>:<gen>:<seq>', () => {
    expect(mintFindingId({ unitId: 'scenario-01', generation: 2, seq: 3 })).toBe('scenario-01:2:3')
  })

  it('gives two findings with the same captured_at distinct ids via seq', () => {
    const a = mintFindingId({ unitId: 'scenario-01', generation: 1, seq: 0 })
    const b = mintFindingId({ unitId: 'scenario-01', generation: 1, seq: 1 })
    expect(a).not.toBe(b)
  })

  it('does not collide with the QPO AF-* namespace', () => {
    expect(mintFindingId({ unitId: 'scenario-01', generation: 1, seq: 0 }).startsWith('AF-')).toBe(false)
  })

  it('rejects an unsafe unit id (contains the separator)', () => {
    expect(() => mintFindingId({ unitId: 'a:b', generation: 1, seq: 0 })).toThrow(/unit/)
  })

  // F7: generation must be validated as a positive integer
  it('rejects generation:0 — F7', () => {
    expect(() => mintFindingId({ unitId: 's', generation: 0, seq: 0 })).toThrow(/generation/)
  })

  it('rejects generation:-1 — F7', () => {
    expect(() => mintFindingId({ unitId: 's', generation: -1, seq: 0 })).toThrow(/generation/)
  })

  it('rejects non-integer generation — F7', () => {
    expect(() => mintFindingId({ unitId: 's', generation: 1.5, seq: 0 })).toThrow(/generation/)
  })
})
