import { describe, expect, it } from 'vitest'
import { normalizeDiscoveredTargets, selectSyncTargets, targetKey } from '../lib/syncTargets.mjs'

describe('sync targets', () => {
  it('uses an encoded collision-safe identity and deterministic natural ordering', () => {
    expect(targetKey({ source_id: 'a::b', release: '26.08' })).not.toBe(targetKey({ source_id: 'a', release: 'b::26.08' }))
    const rows = normalizeDiscoveredTargets([
      { source_id: 'b', release: '26.10', page_id: '2', title: 'B' },
      { source_id: 'a', release: '26.9', page_id: '1', title: 'A' },
    ])
    expect(rows.map(row => [row.source_id, row.release, row.state])).toEqual([['a', '26.9', 'changed'], ['b', '26.10', 'changed']])
  })

  it('filters exact release or all releases', () => {
    const rows = normalizeDiscoveredTargets([{ source_id: 'a', release: '26.08' }, { source_id: 'b', release: '26.07' }])
    expect(selectSyncTargets(rows, { scope: 'release', release: '26.08' })).toHaveLength(1)
    expect(selectSyncTargets(rows, { scope: 'all-releases' })).toHaveLength(2)
  })
})
