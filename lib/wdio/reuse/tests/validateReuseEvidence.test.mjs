import { describe, expect, it } from 'vitest'
import {
  canonicalStepRefs,
  validateReuseEvidence,
} from '../validateReuseEvidence.mjs'
import {
  contract, evidence, inventory, OWNER, sources, SPEC,
} from './fixtures/reuseEvidenceFixture.mjs'

describe('validateReuseEvidence', () => {
  it('accepts a minimal extension whose proposed method is absent from historical source', () => {
    const result = validateReuseEvidence({
      evidence: evidence(), contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result).toEqual({ ok: true, errors: [] })
  })

  it('requires every canonical procedure step to be mapped', () => {
    const input = evidence()
    input.operations = input.operations.slice(0, 1)
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('operations must cover CASE_01#2')
    expect(canonicalStepRefs(contract())).toEqual(['CASE_01#1', 'CASE_01#2'])
  })

  it('returns validation errors for a malformed operation instead of throwing', () => {
    const input = evidence()
    input.operations = [null]
    expect(() => validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })).not.toThrow()
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('operations[0] has invalid keys')
  })

  it('rejects reuse when the claimed existing method does not resolve', () => {
    const input = evidence()
    input.operations[0] = {
      ...input.operations[0],
      decision: 'reuse_existing',
      method: 'missingMethod',
      minimalChange: '',
    }
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/missingMethod.*historical source/)
  })

  it('does not accept a comment, string, or call site as a method definition', () => {
    const input = evidence()
    input.operations[0] = {
      ...input.operations[0],
      decision: 'reuse_existing',
      method: 'missingMethod',
      minimalChange: '',
    }
    const sourceFiles = sources()
    sourceFiles[OWNER] = {
      ...sourceFiles[OWNER],
      text: '// missingMethod()\nconst text = "missingMethod()"\nowner.missingMethod()\n',
      definitions: [],
    }
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles,
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/missingMethod.*historical source/)
  })

  it('rejects a new owner without genuine-new-surface evidence', () => {
    const input = evidence()
    const newOwner = 'tests/wdio/pageObjects/report/NewFilter.js'
    input.newPageObjectFiles = [newOwner]
    input.operations[0] = {
      ...input.operations[0],
      decision: 'new_surface',
      ownerPath: newOwner,
      method: 'openFilter',
      newSurfaceReason: '',
    }
    const changedContract = contract()
    changedContract.declared_changes.push({ path: newOwner, action: 'create' })
    const result = validateReuseEvidence({
      evidence: input, contract: changedContract, inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/newSurfaceReason/)
  })

  it('rejects a candidate whose captured hash is not the historical source hash', () => {
    const input = evidence()
    input.operations[0].candidates[0].sourceSha256 = 'c'.repeat(64)
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/sourceSha256/)
  })

  it('rejects a declared POM change that has no approved extension operation', () => {
    const input = evidence()
    input.operations[0] = { ...input.operations[0], ownerPath: SPEC }
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/declared page-object modify.*extend_existing/)
  })

  it('requires an extension owner to be an inspected historical candidate', () => {
    const input = evidence()
    input.operations[0].ownerPath = 'tests/wdio/pageObjects/report/OtherFilter.js'
    const changedContract = contract()
    changedContract.declared_changes = [{
      path: input.operations[0].ownerPath,
      action: 'modify',
    }]
    const sourceFiles = sources()
    sourceFiles[input.operations[0].ownerPath] = sourceFiles[OWNER]
    const result = validateReuseEvidence({
      evidence: input, contract: changedContract, inventory, sourceFiles,
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/one of the inspected existing candidates/)
  })

  it('rejects a modify declaration when the owner did not exist at sourceRevision', () => {
    const sourceFiles = sources()
    delete sourceFiles[OWNER]
    const result = validateReuseEvidence({
      evidence: evidence(), contract: contract(), inventory, sourceFiles,
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/declared page-object modify.*absent at sourceRevision/)
  })

  it('requires similar-spec evidence to point to an actual spec', () => {
    const input = evidence()
    input.operations[0].similarSpecs[0].path = OWNER
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/must identify a WDIO spec/)
  })

  it('requires exact pageObjects roots for candidates and owners', () => {
    const input = evidence()
    const nested = 'tests/wdio/specs/pageObjects/FakeOwner.js'
    input.operations[0].ownerPath = nested
    input.operations[0].candidates[0].path = nested
    const changedContract = contract()
    changedContract.declared_changes = [{ path: nested, action: 'modify' }]
    const sourceFiles = sources()
    sourceFiles[nested] = sourceFiles[OWNER]
    const result = validateReuseEvidence({
      evidence: input, contract: changedContract, inventory, sourceFiles,
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/pageObjects/)
  })

  it.each([[[]], [['   ']], [[7]]])('rejects missing or invalid searches: %j', (searches) => {
    const input = evidence()
    input.operations[0].searches = searches
    const result = validateReuseEvidence({
      evidence: input, contract: contract(), inventory, sourceFiles: sources(),
    })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/searches/)
  })
})
