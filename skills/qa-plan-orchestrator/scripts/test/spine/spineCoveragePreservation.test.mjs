import { describe, it, expect } from 'vitest'
import { carryForwardOrchestratorOwnedFields } from '../../lib/spine/spineCoveragePreservation.mjs'

// Focused pin of the physical-home import surface (spineCompletenessContract.test.mjs
// already exercises the full carry-forward semantics via the facade re-export).
describe('spineCoveragePreservation (leaf module)', () => {
  it('carries spine_contract_version forward but strips stale source_accounting', () => {
    const stale = { spine_contract_version: 2, source_accounting: [{ source: 'taxonomy_backstop', outcome: 'used', evidence: 't' }] }
    const fresh = { feature_key: 'X', dimensions: [] }
    const out = carryForwardOrchestratorOwnedFields(fresh, stale)
    expect(out.spine_contract_version).toBe(2)
    expect(out.source_accounting).toBeUndefined()
  })

  it('a pre-002 stale spine stays grandfathered', () => {
    const out = carryForwardOrchestratorOwnedFields({ feature_key: 'X' }, { feature_key: 'X' })
    expect(out.spine_contract_version).toBeUndefined()
  })
})
