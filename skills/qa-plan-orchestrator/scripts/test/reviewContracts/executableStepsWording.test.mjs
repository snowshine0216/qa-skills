import { describe, it, expect } from 'vitest'
import { BANNED_VAGUE_PHRASES, GENERIC_EXPECTED_RESULT_PHRASES } from '../../lib/reviewContracts/executableStepsWordingLists.mjs'
import { hasCamelCaseImplementationToken, hasAllCapsAcronymToken } from '../../lib/reviewContracts/executableStepsWordingLint.mjs'

// Focused unit tests for the wording-lint leaves extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('executableStepsWordingLists', () => {
  it('lists the banned vague phrases used by validateExecutableSteps', () => {
    expect(BANNED_VAGUE_PHRASES).toContain('verify correct behavior')
  })

  it('lists the generic expected-result phrases', () => {
    expect(GENERIC_EXPECTED_RESULT_PHRASES).toContain('works correctly')
  })
})

describe('executableStepsWordingLint', () => {
  it('does not flag an allow-listed product name like iPhone', () => {
    expect(hasCamelCaseImplementationToken('- Sign in on iPhone')).toBe(false)
  })

  it('flags a genuine camelCase implementation identifier', () => {
    expect(hasCamelCaseImplementationToken('- Call saveStateToLocalStorage')).toBe(true)
  })

  it('flags an all-caps acronym token with no design vocabulary supplied', () => {
    expect(hasAllCapsAcronymToken('- Inspect the DOM node')).toBe(true)
  })
})
