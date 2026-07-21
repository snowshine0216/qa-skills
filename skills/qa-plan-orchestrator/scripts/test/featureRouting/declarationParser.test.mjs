// Characterization test for the declaration-grammar leaf extracted out of
// featureTypeRouting.mjs (batch-1 decomposition): parseInvocationDeclaration
// is the strict T0 declaration parser (ADR 0025 §2) — pinned here directly
// against the new module's own export surface. featureTypeRouting.test.mjs
// already covers this behavior exhaustively through the featureTypeRouting.mjs
// facade re-export; this file gives the extraction its own independently-
// runnable RED-before-GREEN proof.
import { describe, it, expect } from 'vitest'
import { parseInvocationDeclaration } from '../../lib/featureRouting/declarationParser.mjs'

describe('parseInvocationDeclaration — strict declaration grammar (leaf module)', () => {
  it('parses a friendly form', () => {
    expect(parseInvocationDeclaration('net-new')).toEqual({ feature_type: 'net-new', legacy_reference: null, capability_applicability: null })
  })
  it('parses a canonical form with capability_applicability', () => {
    expect(parseInvocationDeclaration('feature_type=enhancement capability_applicability=not-applicable'))
      .toEqual({ feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'not-applicable' })
  })
  it('returns null for an empty/absent channel', () => {
    expect(parseInvocationDeclaration('')).toBeNull()
    expect(parseInvocationDeclaration(undefined)).toBeNull()
  })
  it('throws T0_DECLARATION_UNPARSEABLE for ordinary prose', () => {
    expect(() => parseInvocationDeclaration('this is not an enhancement')).toThrow(/T0_DECLARATION_UNPARSEABLE/)
  })
  it('capability_matrix is a strict prefix of capability_matrix_rejected and is never mis-tokenized', () => {
    const parsed = parseInvocationDeclaration(
      'feature_type=parity-port capability_applicability=required capability_matrix_rejected=capability-matrix-advanced-sort',
    )
    expect(parsed.capability_matrix_rejected).toBe('capability-matrix-advanced-sort')
    expect(parsed.capability_matrix).toBeUndefined()
  })
})
