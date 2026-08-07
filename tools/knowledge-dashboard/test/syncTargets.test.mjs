import { describe, expect, it } from 'vitest'
import { compareRelease, normalizeDiscoveredTargets, selectSyncTargets, targetKey } from '../lib/syncTargets.mjs'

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

  it('rejects duplicate identities and every non-exact start request', () => {
    expect(() => normalizeDiscoveredTargets([
      { source_id: 'source', release: '26.08' },
      { source_id: ' source ', release: '26.08' },
    ])).toThrow(expect.objectContaining({ code: 'DUPLICATE_SYNC_TARGET' }))
    const rows = normalizeDiscoveredTargets([{ source_id: 'source', release: '26.08' }])
    for (const request of [null, {}, { scope: 'all-releases', extra: true }, { scope: 'release' }, { scope: 'release', release: '26.08', extra: true }]) {
      expect(() => selectSyncTargets(rows, request)).toThrow(expect.objectContaining({ code: 'INVALID_SYNC_SCOPE' }))
    }
  })

  it('validates trimmed source and release components at the target boundary', () => {
    expect(targetKey({ source_id: 'x'.repeat(128), release: '26.08' })).toContain('::26.08')
    for (const target of [
      { source_id: '', release: '26.08' },
      { source_id: 'source', release: ' ' },
      { source_id: 'x'.repeat(129), release: '26.08' },
      { source_id: 'source', release: 'x'.repeat(129) },
    ]) expect(() => targetKey(target)).toThrow(expect.objectContaining({ code: 'INVALID_SYNC_TARGET' }))
  })

  it('normalizes selected releases and freezes sorted discovery values', () => {
    const rows = normalizeDiscoveredTargets([
      { source_id: 'source-z', release: '26.10' },
      { source_id: 'source-a', release: '26.9' },
      { source_id: 'Z', release: '1' },
      { source_id: 'a', release: '1' },
    ])
    expect(rows.map(row => row.source_id)).toEqual(['Z', 'a', 'source-a', 'source-z'])
    expect(Object.isFrozen(rows)).toBe(true)
    expect(Object.isFrozen(rows[0])).toBe(true)
    expect(compareRelease('26.9', '26.10')).toBeLessThan(0)
    expect(selectSyncTargets(rows, { scope: 'release', release: ' 26.9 ' })).toEqual([rows[2]])
  })
})
