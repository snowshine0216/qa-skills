import { describe, expect, it } from 'vitest'
import { renderTestMatrix } from '../../../../static/test-evidence/matrix.mjs'
import { transitionTestMatrix } from '../../../../static/test-evidence/state.mjs'

const CONTEXT = Object.freeze({
  snapshotId: 'snap', reviewRevision: 1, lineageRevision: 'b'.repeat(64),
  featureRelease: '25.11', bundleVersion: 'bundle-a', caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})

describe('test matrix drawer render', () => {
  it('request-state HTML includes data-test-matrix', () => {
    const requested = transitionTestMatrix(undefined, {
      type: 'request', generation: 1, context: CONTEXT,
    })
    expect(requested.matrix).toBeNull()
    const html = renderTestMatrix(requested)
    expect(html).toMatch(/data-test-matrix/)
    expect(html).toMatch(/<aside[\s\S]*data-test-matrix/)
    expect(html).toMatch(/25\.11/)
  })

  it('empty cells still render the aside', () => {
    const loading = transitionTestMatrix(undefined, {
      type: 'request', generation: 1, context: CONTEXT,
    })
    const ready = transitionTestMatrix(loading, {
      type: 'ready', generation: 1, context: CONTEXT,
      matrix: { cells: [] },
    })
    const html = renderTestMatrix(ready)
    expect(html).toMatch(/data-test-matrix/)
    expect(html).toMatch(/<aside[\s\S]*data-test-matrix/)
    expect(html).not.toMatch(/data-matrix-cell/)
  })

  it('close removes the matrix root', () => {
    const requested = transitionTestMatrix(undefined, {
      type: 'request', generation: 1, context: CONTEXT,
    })
    const closed = transitionTestMatrix(requested, { type: 'close' })
    expect(renderTestMatrix(closed)).toBe('')
  })
})
