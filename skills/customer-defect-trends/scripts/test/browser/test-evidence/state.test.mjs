import { describe, expect, it } from 'vitest'
import { transitionTestMatrix } from '../../../../static/test-evidence/state.mjs'

const CONTEXT_A = Object.freeze({
  snapshotId: 'snap', reviewRevision: 1, lineageRevision: 'b'.repeat(64),
  featureRelease: '25.11', bundleVersion: 'bundle-a', caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})
const CONTEXT_B = Object.freeze({ ...CONTEXT_A, featureRelease: '25.12', bundleVersion: 'bundle-b' })

describe('test matrix UI state', () => {
  it('matrix stale response cannot replace selected release', () => {
    const loading = transitionTestMatrix({ generation: 0, matrix: null, context: null }, {
      type: 'request', generation: 1, context: CONTEXT_A,
    })
    expect(loading.generation).toBe(1)
    expect(loading.requestedContext.featureRelease).toBe('25.11')
    const superseded = transitionTestMatrix(loading, {
      type: 'request', generation: 2, context: CONTEXT_A,
    })
    const stale = transitionTestMatrix(superseded, {
      type: 'ready', generation: 1, context: CONTEXT_B,
      matrix: { cells: [{ cellId: 'cell-b' }] },
    })
    expect(stale.matrix).toBeNull()
    expect(stale.context).not.toEqual(CONTEXT_B)
    const ready = transitionTestMatrix(superseded, {
      type: 'ready', generation: 2, context: CONTEXT_A,
      matrix: { cells: [{ cellId: 'cell-a' }] },
    })
    expect(ready.matrix.cells.map((row) => row.cellId)).toEqual(['cell-a'])
    expect(ready.context.bundleVersion).toBe('bundle-a')
    expect(ready.context.featureRelease).toBe('25.11')
  })
})
