import { describe, it, expect } from 'vitest'
import { findDuplicateCandidates } from '../../lib/scenarioOps/duplicateGate.mjs'

describe('findDuplicateCandidates', () => {
  it('flags same-behavior-different-title pairs above threshold', () => {
    const scen = [
      { title: 'Sort metric ascending on column axis', block: 'sort metric ascending column axis apply' },
      { title: 'Ascending metric sort on the column axis', block: 'ascending metric sort column axis apply' },
      { title: 'Delete a saved view', block: 'delete saved view confirm' },
    ]
    const pairs = findDuplicateCandidates(scen, 0.6)
    expect(pairs).toHaveLength(1)
    expect(pairs[0].a).toBe('Sort metric ascending on column axis')
    expect(pairs[0].b).toBe('Ascending metric sort on the column axis')
    expect(pairs[0].ratio).toBeGreaterThan(0.6)
  })
})
