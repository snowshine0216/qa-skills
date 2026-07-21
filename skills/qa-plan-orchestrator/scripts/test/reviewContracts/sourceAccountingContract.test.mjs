import { describe, it, expect } from 'vitest'
import { validateCoverageLedger, validatePreRequisitesPlan } from '../../lib/reviewContracts/sourceAccountingContract.mjs'

// Focused unit tests for the source-accounting contract extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('validateCoverageLedger', () => {
  it('requires scenario rows or an explicit none marker when no candidates are required', () => {
    const result = validateCoverageLedger('## Scenario Mapping Table\n')
    expect(result.ok).toBe(false)
  })

  it('accepts an explicit none marker when no candidates are required', () => {
    const result = validateCoverageLedger('## Scenario Mapping Table\nnone')
    expect(result.ok).toBe(true)
  })

  it('flags missing scenario mappings for a required candidate id', () => {
    const result = validateCoverageLedger('## Scenario Mapping Table\n| S1 | C2 | Cap | Section | P1 |', ['C1'])
    expect(result.missingCandidates).toEqual(['C1'])
  })
})

describe('validatePreRequisitesPlan', () => {
  it('never blocks — always returns ok:true regardless of warnings', () => {
    const result = validatePreRequisitesPlan('some markdown without any fixture references')
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })
})
