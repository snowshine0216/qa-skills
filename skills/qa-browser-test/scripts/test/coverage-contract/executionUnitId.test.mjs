import { describe, it, expect } from 'vitest'
import { buildExecutionUnitId, parseExecutionUnitId, isV2UnitId } from '../../lib/coverage-contract/executionUnitId.mjs'

describe('buildExecutionUnitId', () => {
  it('joins sourceId, surface, and mode with "--"', () => {
    expect(buildExecutionUnitId('scenario-04', 'Library-Report', 'authoring'))
      .toBe('scenario-04--Library-Report--authoring')
  })

  it('is filesystem-safe: surfaces never contain "/" so the joined id has no path separators', () => {
    const id = buildExecutionUnitId('scenario-12', 'BIWeb-Dashboard-GridViz', 'consumption')
    expect(id).toBe('scenario-12--BIWeb-Dashboard-GridViz--consumption')
    expect(id).not.toMatch(/\//)
  })

  it('remains stable regardless of unrelated plan insertions (pure function of its own inputs)', () => {
    const first = buildExecutionUnitId('scenario-01', 'Library-Report', 'authoring')
    const second = buildExecutionUnitId('scenario-01', 'Library-Report', 'authoring')
    expect(first).toBe(second)
  })
})

// ── Task 3 (fix A2, part 1) — v2 unit-id grammar ────────────────────────────
//
// `isV2UnitId`/`parseExecutionUnitId` must round-trip buildExecutionUnitId
// exactly, and must reject every id shape that is NOT a v2 execution unit —
// a plain v1 `scenario-NN` id most of all, since that's the true-v1
// regression pin (a v1 id must never be mistaken for v2-shaped).

describe('isV2UnitId / parseExecutionUnitId — grammar round-trip', () => {
  it('round-trips every id buildExecutionUnitId produces', () => {
    const id = buildExecutionUnitId('scenario-04', 'Library-Report', 'authoring')
    expect(isV2UnitId(id)).toBe(true)
    expect(parseExecutionUnitId(id)).toEqual({
      sourceId: 'scenario-04', surface: 'Library-Report', mode: 'authoring',
    })
  })

  it('round-trips an id with a numerically-padded sourceId and a hyphenated surface', () => {
    const id = buildExecutionUnitId('scenario-123', 'BIWeb-Dashboard-GridViz', 'consumption')
    expect(isV2UnitId(id)).toBe(true)
    expect(parseExecutionUnitId(id)).toEqual({
      sourceId: 'scenario-123', surface: 'BIWeb-Dashboard-GridViz', mode: 'consumption',
    })
  })

  it('rejects a bare v1 scenario id — "scenario-3" is not v2-shaped', () => {
    expect(isV2UnitId('scenario-3')).toBe(false)
    expect(parseExecutionUnitId('scenario-3')).toBeNull()
  })

  it('rejects a v1 id zero-padded like a v2 sourceId — "scenario-03" alone is still not v2-shaped', () => {
    expect(isV2UnitId('scenario-03')).toBe(false)
    expect(parseExecutionUnitId('scenario-03')).toBeNull()
  })

  it('rejects a partial id missing the mode segment — "scenario-03--Library"', () => {
    expect(isV2UnitId('scenario-03--Library')).toBe(false)
    expect(parseExecutionUnitId('scenario-03--Library')).toBeNull()
  })

  it('rejects an arbitrary token with no relation to the grammar', () => {
    expect(isV2UnitId('not-a-unit-id')).toBe(false)
    expect(parseExecutionUnitId('not-a-unit-id')).toBeNull()
  })

  it('rejects an empty string, null, undefined, and non-string values without throwing', () => {
    for (const value of ['', null, undefined, 42, {}, []]) {
      expect(isV2UnitId(value)).toBe(false)
      expect(parseExecutionUnitId(value)).toBeNull()
    }
  })

  it('rejects a sourceId that is not scenario-NN even when the rest of the shape matches', () => {
    expect(isV2UnitId('object-04--Library-Report--authoring')).toBe(false)
    expect(parseExecutionUnitId('object-04--Library-Report--authoring')).toBeNull()
  })

  // ── Review follow-up (fix A2, Task 3 review) — grammar edge case: a surface ──
  // token that itself contains "--" (e.g. a compound surface coordinate) must
  // split on the RIGHTMOST "--" — greedy-then-backtrack regex semantics mean
  // the surface group absorbs every "--" except the last one, which becomes the
  // surface/mode boundary. Pin this explicitly so a future grammar change can't
  // silently flip which "--" is chosen.
  it('splits a surface containing "--" on the RIGHTMOST "--" as the mode boundary', () => {
    expect(isV2UnitId('scenario-04--Library--Report--authoring')).toBe(true)
    expect(parseExecutionUnitId('scenario-04--Library--Report--authoring')).toEqual({
      sourceId: 'scenario-04', surface: 'Library--Report', mode: 'authoring',
    })
  })

  it('round-trips buildExecutionUnitId for a surface containing "--"', () => {
    const id = buildExecutionUnitId('scenario-04', 'Library--Report', 'authoring')
    expect(id).toBe('scenario-04--Library--Report--authoring')
    expect(isV2UnitId(id)).toBe(true)
    expect(parseExecutionUnitId(id)).toEqual({
      sourceId: 'scenario-04', surface: 'Library--Report', mode: 'authoring',
    })
  })
})
