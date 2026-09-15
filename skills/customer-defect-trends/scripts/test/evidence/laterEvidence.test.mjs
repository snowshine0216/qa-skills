import { describe, expect, it } from 'vitest'
import { extractSourceTextReleaseLabel, laterPlannerEvidence } from '../../lib/evidence/laterEvidence.mjs'

describe('later evidence', () => {
  it('extracts 26.09 from Target Release source text and not from mtime', () => {
    expect(extractSourceTextReleaseLabel({ notes: 'Target Release | 26.09' })).toBe('26.09')
    expect(extractSourceTextReleaseLabel({ finalized_at: '2026-08-17T14:16:24.294Z' })).toBeNull()
    const later = laterPlannerEvidence({
      cutoffAt: '2026-01-15T00:00:00.000Z',
      candidates: [{
        sourceRoot: 'BCIN-9122',
        text: '| Target Release | 26.09 |',
        identity: {
          kind: 'planner', origin: 'local:feature:BCIN-9122',
          id: '20260812T000000Z-later', availableAt: '2026-08-12T00:00:00.000Z',
        },
      }],
    })
    expect(later[0]).toMatchObject({
      id: '20260812T000000Z-later', reason: 'postdates-cutoff',
      product: { version: '26.09' }, sourceId: 'BCIN-9122',
    })
  })
})
