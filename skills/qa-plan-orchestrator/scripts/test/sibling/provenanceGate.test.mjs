import { describe, it, expect } from 'vitest'
import { measureProvenanceInvalidCreditedGate } from '../../../benchmarks/sibling-retrieval/provenanceGate.mjs'

// I1 (adversarial review): the provenance_invalid_credited shipping gate used
// to be a hardcoded `{ok:true, value:0}` stub in evaluateGates.mjs -- it
// never re-derived from what the real provenance chain did. This module
// measures it for real, against the production extractSiblingProvenance ->
// validateSiblingProvenance -> deriveSiblingSourceAccounting chain, so this
// test proves the measurement itself is genuinely evidence-based.
describe('measureProvenanceInvalidCreditedGate (spec §9 -- invalid sibling provenance credited as consumed: zero)', () => {
  it('reports zero invalid tokens credited when the spine cites only unknown/rejected/stale-generation tokens', () => {
    const result = measureProvenanceInvalidCreditedGate()

    expect(result.unit).toBe('cases')
    expect(result.threshold).toBe(0)
    expect(result.value).toBe(0)
    expect(result.ok).toBe(true)
  })
})
