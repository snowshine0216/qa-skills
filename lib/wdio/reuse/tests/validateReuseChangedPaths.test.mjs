import { describe, expect, it } from 'vitest'
import { validateReuseChangedPaths } from '../validateReuseEvidence.mjs'
import { contract, evidence, OWNER } from './fixtures/reuseEvidenceFixture.mjs'

describe('validateReuseChangedPaths', () => {
  it('allows intended owner edits without comparing live bytes to historical hashes', () => {
    expect(validateReuseChangedPaths({
      evidence: evidence(), contract: contract(), changedPaths: [OWNER],
    })).toEqual({ ok: true, errors: [] })
  })

  it('rejects an owner path that the approved contract did not declare', () => {
    const changedContract = contract()
    changedContract.declared_changes = []
    const result = validateReuseChangedPaths({
      evidence: evidence(), contract: changedContract, changedPaths: [OWNER],
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/not approved/)
  })

  it('rejects a declared POM edit without a matching reuse decision', () => {
    const input = evidence()
    input.operations[0] = {
      ...input.operations[0], decision: 'reuse_existing', minimalChange: '',
    }
    const result = validateReuseChangedPaths({
      evidence: input, contract: contract(), changedPaths: [OWNER],
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/not approved/)
  })
})
