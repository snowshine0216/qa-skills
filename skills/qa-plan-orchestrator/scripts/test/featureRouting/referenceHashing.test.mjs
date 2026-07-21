// Characterization test for the reference/slug primitives leaf extracted out
// of featureTypeRouting.mjs (batch-1 decomposition): normalizeReference /
// hashCapabilityReference / isReferenceHash / isSafeCapabilitySlug /
// defaultApplicability, plus the VALID_FEATURE_TYPES / VALID_APPLICABILITY /
// DECLARABLE_APPLICABILITY enums, are the shared vocabulary both
// declarationParser.mjs (grammar) and featureTypeRouting.mjs (decision
// resolution) depend on — pulled into their own dependency-free module so
// neither of those two depends on the other. Pinned here directly against
// the new module's own export surface; featureTypeRouting.test.mjs already
// covers hashCapabilityReference/defaultApplicability through the facade.
import { describe, it, expect } from 'vitest'
import {
  VALID_FEATURE_TYPES,
  VALID_APPLICABILITY,
  defaultApplicability,
  normalizeReference,
  hashCapabilityReference,
  isReferenceHash,
  isSafeCapabilitySlug,
} from '../../lib/featureRouting/referenceHashing.mjs'

describe('enums (leaf module)', () => {
  it('pins the exact three-value feature_type enum', () => {
    expect(VALID_FEATURE_TYPES).toEqual(['parity-port', 'enhancement', 'net-new'])
  })
  it('pins the applicability enum', () => {
    expect(VALID_APPLICABILITY).toEqual(['required', 'not-applicable', 'unconfirmed'])
  })
})

describe('defaultApplicability (leaf module)', () => {
  it('net-new defaults to not-applicable, everything else to required', () => {
    expect(defaultApplicability('net-new')).toBe('not-applicable')
    expect(defaultApplicability('parity-port')).toBe('required')
  })
})

describe('normalizeReference / hashCapabilityReference (leaf module)', () => {
  it('is case/whitespace-insensitive and stable', () => {
    expect(normalizeReference('Developer  Report Editor ')).toBe('developer report editor')
    expect(hashCapabilityReference('A')).toBe(hashCapabilityReference('a'))
    expect(hashCapabilityReference('A')).toMatch(/^[a-f0-9]{64}$/)
  })
})

describe('isReferenceHash / isSafeCapabilitySlug (leaf module)', () => {
  it('validate their respective shapes', () => {
    expect(isReferenceHash(hashCapabilityReference('x'))).toBe(true)
    expect(isReferenceHash('beef')).toBe(false)
    expect(isSafeCapabilitySlug('capability-matrix-a-1234')).toBe(true)
    expect(isSafeCapabilitySlug('../evil')).toBe(false)
  })
})
