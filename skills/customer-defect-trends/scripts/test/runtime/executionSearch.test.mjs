import { describe, expect, it } from 'vitest'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import {
  buildExecutionSearch,
  deriveExecutionSearchStatus,
  distinctContentDigests,
  opaqueRunIdentity,
  opaqueSourceRootId,
} from '../../lib/runtime/executionSearch.mjs'

describe('execution search helpers', () => {
  it('hashes canonical roots and run identities without retaining the original locator', () => {
    const sourceRootId = opaqueSourceRootId('/tmp/output/qa-browser-test')
    const runId = opaqueRunIdentity(sourceRootId, '20260817T050707Z-24a6b8f8')
    expect(sourceRootId).toBe(sha256Hex('/tmp/output/qa-browser-test'))
    expect(runId).toBe(sha256Hex(`${sourceRootId}20260817T050707Z-24a6b8f8`))
    expect(sourceRootId).not.toContain('/tmp')
    expect(runId).not.toContain('20260817')
  })

  it('derives truncated not-found and unresolved statuses without certifying inventory', () => {
    expect(deriveExecutionSearchStatus({ attempted: false })).toBe('not-attempted')
    expect(deriveExecutionSearchStatus({ attempted: true, truncated: true, itemCount: 3 }))
      .toBe('truncated')
    expect(deriveExecutionSearchStatus({ attempted: true, missingRoot: true, itemCount: 0 }))
      .toBe('identity-unresolved')
    expect(deriveExecutionSearchStatus({ attempted: true, itemCount: 0 })).toBe('not-found-in-scope')
    const empty = buildExecutionSearch({
      featureKey: 'BCIN-9122', status: 'not-found-in-scope', complete: true,
      io: { directoryList: 1, fileRead: 0, providerRequest: 0 },
    })
    expect(empty.inventoryComplete).toBe(false)
    expect(empty.itemCount).toBe(0)
    expect(distinctContentDigests([
      { relativePath: 'run.json', sha256: 'aa'.repeat(32), byteLength: 2 },
      { relativePath: 'run.json', sha256: 'aa'.repeat(32), byteLength: 2 },
    ])).toHaveLength(1)
  })
})
