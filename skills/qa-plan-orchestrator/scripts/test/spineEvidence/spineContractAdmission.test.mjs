import * as admission from '../../lib/spineEvidence/spineContractAdmission.mjs'
import { describe, expect, it } from 'vitest'
import { resolveSpineCoverageContractVersion } from '../../lib/spineEvidence/spineContractAdmission.mjs'

describe('strict spine contract admission', () => {
  it.each([undefined, null, 0])('stamps fresh version %s to v1', (version) => {
    expect(resolveSpineCoverageContractVersion({ wasFinalized: false, version })).toBe(1)
  })

  it('rejects unsupported fresh versions', () => {
    expect(() => resolveSpineCoverageContractVersion({ wasFinalized: false, version: 2 })).toThrow(/unsupported.*2/i)
  })

  it('grandfathers only already-finalized unstamped legacy runs', () => {
    expect(resolveSpineCoverageContractVersion({ wasFinalized: true, version: undefined })).toBe(null)
    expect(() => resolveSpineCoverageContractVersion({ wasFinalized: true, version: 0 })).toThrow(/unsupported/i)
    expect(resolveSpineCoverageContractVersion({ wasFinalized: true, version: 1 })).toBe(1)
  })
})


describe('source-family precedence for strict spine admission', () => {
  it.each([
    ['explicit run array', { run: { spine_coverage_source_families: ['github'] },
      persistedTask: { requested_source_families: ['jira'] }, task: { requested_source_families: ['figma'] } }, ['github']],
    ['explicit empty run array', { run: { spine_coverage_source_families: [] },
      persistedTask: { requested_source_families: ['jira'] }, task: { requested_source_families: ['figma'] } }, []],
    ['persisted array', { run: {}, persistedTask: { requested_source_families: ['confluence'] },
      task: { requested_source_families: ['jira'] } }, ['confluence']],
    ['persisted empty array', { run: {}, persistedTask: { requested_source_families: [] },
      task: { requested_source_families: ['jira'] } }, []],
    ['task fallback', { run: { spine_coverage_source_families: 'invalid' },
      persistedTask: { requested_source_families: null }, task: { requested_source_families: ['figma'] } }, ['figma']],
    ['missing-family default', { run: {}, task: {} }, []],
  ])('uses %s before lower-priority sources', (_label, state, expected) => {
    expect(admission.requestedSpineSourceFamilies(state)).toEqual(expected)
  })
})

describe('immutable source-family selection', () => {
  it.each(['run', 'persistedTask', 'task'])('retains the %s array without mutating inputs', (owner) => {
    const families = Object.freeze(['jira'])
    const state = Object.freeze({
      run: Object.freeze(owner === 'run' ? { spine_coverage_source_families: families } : {}),
      persistedTask: Object.freeze(owner === 'persistedTask' ? { requested_source_families: families } : {}),
      task: Object.freeze(owner === 'task' ? { requested_source_families: families } : {}),
    })
    const before = JSON.stringify(state)

    expect(admission.requestedSpineSourceFamilies(state)).toBe(families)
    expect(JSON.stringify(state)).toBe(before)
  })
})
