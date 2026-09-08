import { describe, expect, it } from 'vitest'
import {
  buildSearchRecord,
  collectExactKeys,
  exhaustedSearch,
  expandSearchKeys,
} from '../../lib/evidence/search.mjs'

const LIMITS = { maxKeys: 20, maxRuns: 50, maxFolders: 48 }

describe('evidence search', () => {
  it('collects exact feature and portal-link keys', () => {
    expect(collectExactKeys({
      featureKey: 'BCIN-1',
      planLinks: ['http://127.0.0.1:4173/view?key=BCIN-1'],
      qaKeys: ['BCIN-1'],
    })).toEqual(['BCIN-1'])
  })

  it('records predecessor/shared-suite expansion when exact keys are absent', () => {
    const predecessor = expandSearchKeys({
      exactKeys: [],
      predecessors: ['BCIN-0'],
      sharedSuites: ['REGRESSION-LIBRARY'],
      limits: LIMITS,
    })
    expect(predecessor.scope).toBe('predecessor')
    expect(predecessor.keys).toEqual(['BCIN-0'])

    const shared = expandSearchKeys({
      exactKeys: [],
      predecessors: [],
      sharedSuites: ['REGRESSION-LIBRARY'],
      limits: LIMITS,
    })
    expect(shared.scope).toBe('shared-suite')
    expect(shared.keys).toEqual(['REGRESSION-LIBRARY'])
  })

  it('keeps exact-key scope when direct keys exist', () => {
    const result = expandSearchKeys({
      exactKeys: ['BCIN-1'],
      predecessors: ['BCIN-0'],
      sharedSuites: ['REGRESSION-LIBRARY'],
      limits: LIMITS,
    })
    expect(result.scope).toBe('exact-key')
    expect(result.keys).toEqual(['BCIN-1'])
  })

  it('exhausted search remains unknown with nextLookup', () => {
    const search = exhaustedSearch({
      limits: LIMITS,
      nextLookup: 'confluence-folder:23.04',
      reason: 'maxFolders',
    })
    expect(search.scope).toBe('exhausted')
    expect(search.complete).toBe(false)
    expect(search.nextLookup).toBe('confluence-folder:23.04')
    expect(buildSearchRecord(search).nextLookup).toBe('confluence-folder:23.04')
  })
})
