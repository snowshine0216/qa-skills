import { describe, it, expect } from 'vitest'
import { validateFinalLayering } from '../lib/finalLayeringContract.mjs'

// Focused unit tests for the final-layering contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 54-line validateFinalLayering).
// Imported from physical home, not the facade.

describe('validateFinalLayering', () => {
  it('rejects compressed arrow-chain steps', () => {
    const result = validateFinalLayering('- EndToEnd\n    * Sub\n        - <P1> step -> next step')
    expect(result.failures).toContain('Final draft must not contain compressed arrow-chain steps.')
  })

  it('requires both subcategory and scenario layers under a canonical top layer', () => {
    const content = '- EndToEnd\n    * Sub\n'
    const result = validateFinalLayering(content)
    expect(result.failures.some((f) => f.includes('must preserve the subcategory layer and scenario layer'))).toBe(true)
  })

  it('flags a non-canonical top layer with no exception comment', () => {
    const content = '- Custom Non-Canonical\n    * Sub\n        - <P1> Scenario'
    const result = validateFinalLayering(content)
    expect(result.failures.some((f) => f.includes('non-canonical top-layer label without exception comment'))).toBe(true)
  })

  it('enforces a minimum scenario count per canonical layer', () => {
    const content = '- EndToEnd\n    * Sub\n        - <P1> Only one scenario'
    const result = validateFinalLayering(content, { minScenariosPerCanonical: 2 })
    expect(result.failures.some((f) => f.includes('requires at least 2'))).toBe(true)
  })
})
