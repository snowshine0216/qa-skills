import { describe, it, expect } from 'vitest'
import { validateFinalLayering } from '../../lib/layeringContracts/finalLayeringContract.mjs'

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
    expect(result.failures).toContain('Final draft top layer "EndToEnd" must preserve the subcategory layer and scenario layer.')
  })

  it('flags a non-canonical top layer', () => {
    const content = '- Custom Non-Canonical\n    * Sub\n        - <P1> Scenario'
    const result = validateFinalLayering(content)
    expect(result.failures).toContain('Final draft uses non-canonical top-layer label: Custom Non-Canonical')
  })

  it('no longer lets a top_layer_exception comment excuse a non-canonical top layer (ADR 0037)', () => {
    const content = '<!-- top_layer_exception: legacy -->\n- Custom Non-Canonical\n    * Sub\n        - <P1> Scenario'
    const result = validateFinalLayering(content)
    expect(result.failures).toContain('Final draft uses non-canonical top-layer label: Custom Non-Canonical')
  })

  it('enforces a minimum scenario count per canonical layer', () => {
    const content = '- EndToEnd\n    * Sub\n        - <P1> Only one scenario'
    const result = validateFinalLayering(content, { minScenariosPerCanonical: 2 })
    expect(result.failures).toContain('Final draft top layer "EndToEnd" has 1 scenario line(s) but requires at least 2.')
  })

  // This message (the coverage-ledger join) had ZERO test coverage before this
  // change — proven by mutation: changing "is not referenced" to "is NOT
  // referenced" at finalLayeringContract.mjs:68 left the whole QPO suite green.
  it('requires every coverage-ledger required analog row to be referenced in a scenario-layer bullet', () => {
    const content = '- EndToEnd\n    * Sub\n        - <P1> Scenario with no row id\n'
    const coverageLedger = { candidates: [{ knowledge_pack_row_id: 'BCIN-7', row_type: 'analog_gate', required_gate: true }] }
    const result = validateFinalLayering(content, { coverageLedger })
    expect(result.failures).toContain('Required analog gate row "BCIN-7" is not referenced in any scenario-layer (indent-8) bullet.')
  })

  it('does NOT flag a required analog row that IS referenced in a scenario-layer bullet', () => {
    const content = '- EndToEnd\n    * Sub\n        - <P1> Scenario referencing BCIN-7\n'
    const coverageLedger = { candidates: [{ knowledge_pack_row_id: 'BCIN-7', row_type: 'analog_gate', required_gate: true }] }
    const result = validateFinalLayering(content, { coverageLedger })
    expect(result.failures.some((f) => f.includes('BCIN-7'))).toBe(false)
  })
})

describe('validateFinalLayering — empty canonical layer with a written reason (ADR 0037)', () => {
  it('accepts it even with a minimum scenario count', () => {
    const content = '- EndToEnd\n    * Sub\n        - <P1> Scenario\n- X-Func\n    - Not applicable: no cross-function interaction\n'
    const result = validateFinalLayering(content, { minScenariosPerCanonical: 1 })
    expect(result.failures).toEqual([])
  })
})
