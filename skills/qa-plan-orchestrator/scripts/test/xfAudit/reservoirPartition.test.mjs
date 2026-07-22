import { describe, it, expect } from 'vitest'
import { partitionReservoirProjection } from '../../lib/xfAudit/reservoirPartition.mjs'

describe('partitionReservoirProjection', () => {
  it('keeps valid entries and warns per bad article when some project cleanly', () => {
    const out = partitionReservoirProjection({
      entries: [{ pattern_id: 'ok-1' }],
      errors: ['xf_bad: unknown target_category Frobnicate'],
    })
    expect(out.status).toBe('ok')
    expect(out.entries.map(e => e.pattern_id)).toEqual(['ok-1'])
    expect(out.skippedWarnings).toEqual(['xf_bad: unknown target_category Frobnicate'])
  })
  it('fails only when every article errored (nothing usable)', () => {
    const out = partitionReservoirProjection({ entries: [], errors: ['a: bad', 'b: bad'] })
    expect(out.status).toBe('failed')
    expect(out.skippedWarnings).toEqual(['a: bad', 'b: bad'])
  })
  it('is clean when there are no errors', () => {
    const out = partitionReservoirProjection({ entries: [{ pattern_id: 'x' }], errors: [] })
    expect(out).toEqual({ entries: [{ pattern_id: 'x' }], skippedWarnings: [], status: 'ok' })
  })
})
