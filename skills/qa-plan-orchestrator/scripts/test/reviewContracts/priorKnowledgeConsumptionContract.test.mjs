import { describe, it, expect } from 'vitest'
import { validatePriorKnowledgeApplied } from '../../lib/reviewContracts/priorKnowledgeConsumptionContract.mjs'

// Focused unit tests for the capability-provenance/consumption contract
// extracted from qaPlanValidators.mjs in Batch 3B. Imported from physical
// home, not the facade.

describe('validatePriorKnowledgeApplied', () => {
  it('is inert when no wiki articles were retrieved', () => {
    expect(validatePriorKnowledgeApplied('anything', [])).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('fails when the disposition section is missing but articles were retrieved', () => {
    const result = validatePriorKnowledgeApplied('no section here', ['some-wiki-slug'])
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('## Prior Knowledge Applied section is missing')
  })

  it('fails when a retrieved slug has no disposition row', () => {
    const content = '## Prior Knowledge Applied\n| other-slug | applied | ref |'
    const result = validatePriorKnowledgeApplied(content, ['missing-slug'])
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('missing-slug')
  })

  it('passes when every retrieved slug has a disposition row', () => {
    const content = '## Prior Knowledge Applied\n| my-slug | applied | ref |'
    expect(validatePriorKnowledgeApplied(content, ['my-slug']).ok).toBe(true)
  })
})
