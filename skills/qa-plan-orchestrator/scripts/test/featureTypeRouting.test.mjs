// Item 1 (plan 2026-07-16 v5, ADR 0025): the two-field ask-once decision model.
// There is NO inference — decisions come only from the operator declaration
// channel or the persisted parity-map shard. This suite replaces the superseded
// ADR 0014 tier suite (T0-T3), which encoded a model that no longer exists.
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  VALID_FEATURE_TYPES,
  VALID_APPLICABILITY,
  defaultApplicability,
  parseInvocationDeclaration,
  resolveFeatureDecision,
  validateDecisionCompleteness,
  capabilityAssociationMatchesDecision,
  hashCapabilityReference,
  mergeParityEntry,
} from '../lib/featureTypeRouting.mjs'

afterEach(() => vi.restoreAllMocks())

describe('enums', () => {
  it('pins the exact three-value feature_type enum (never collapsed to a boolean — ADR 0025 §2)', () => {
    expect(VALID_FEATURE_TYPES).toEqual(['parity-port', 'enhancement', 'net-new'])
  })
  it('pins the applicability enum', () => {
    expect(VALID_APPLICABILITY).toEqual(['required', 'not-applicable', 'unconfirmed'])
  })
  it('defaults: parity-port/enhancement -> required; net-new -> not-applicable', () => {
    expect(defaultApplicability('parity-port')).toBe('required')
    expect(defaultApplicability('enhancement')).toBe('required')
    expect(defaultApplicability('net-new')).toBe('not-applicable')
  })
})

describe('parseInvocationDeclaration — strict declaration grammar', () => {
  it.each([
    ['parity of Developer Report Editor sorting', { feature_type: 'parity-port', legacy_reference: 'Developer Report Editor sorting', capability_applicability: null }],
    ['parity-port: Developer > Data > Sorting', { feature_type: 'parity-port', legacy_reference: 'Developer > Data > Sorting', capability_applicability: null }],
    ['parity-port', { feature_type: 'parity-port', legacy_reference: null, capability_applicability: null }],
    ['enhancement', { feature_type: 'enhancement', legacy_reference: null, capability_applicability: null }],
    ['net-new', { feature_type: 'net-new', legacy_reference: null, capability_applicability: null }],
    ['new feature', { feature_type: 'net-new', legacy_reference: null, capability_applicability: null }],
    ['feature_type=parity-port', { feature_type: 'parity-port', legacy_reference: null, capability_applicability: null }],
    ['feature_type=parity-port legacy_reference=Developer Sorting dialog',
      { feature_type: 'parity-port', legacy_reference: 'Developer Sorting dialog', capability_applicability: null }],
    ['feature_type=enhancement capability_applicability=not-applicable',
      { feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'not-applicable' }],
    ['feature_type=parity-port legacy_reference=Developer > Data > Sorting capability_applicability=required',
      { feature_type: 'parity-port', legacy_reference: 'Developer > Data > Sorting', capability_applicability: 'required' }],
  ])('parses %s', (text, expected) => expect(parseInvocationDeclaration(text)).toEqual(expected))

  it('returns null for an empty/absent channel', () => {
    expect(parseInvocationDeclaration('')).toBeNull()
    expect(parseInvocationDeclaration(undefined)).toBeNull()
    expect(parseInvocationDeclaration('   ')).toBeNull()
  })

  it.each([
    // Gap 1's verified false positives — ordinary prose must NEVER decide.
    'this is not an enhancement',
    'please review enhancement, parity-map, invocation handling',
    'qa BCIN-9999 with the usual flow',
    // Corrupt / malformed canonical forms.
    'feature_type=parity-map',
    'feature_type=enhancement capability_applicability=maybe',
    'feature_type=enhancement capability_applicability=unconfirmed',
    'feature_type=parity-port legacy_reference=foo capability_applicability=required trailing',
    'feature_type=enhancement capability_applicability=not-applicable legacy_reference=x',
    'feature_type=parity-port feature_type=net-new',
    'feature_type=',
  ])('throws T0_DECLARATION_UNPARSEABLE for %s', (text) => {
    expect(() => parseInvocationDeclaration(text)).toThrow(/T0_DECLARATION_UNPARSEABLE/)
  })

  it('the legacy_reference span ends immediately before the next reserved field', () => {
    expect(parseInvocationDeclaration('feature_type=parity-port legacy_reference=a b c capability_applicability=required'))
      .toEqual({ feature_type: 'parity-port', legacy_reference: 'a b c', capability_applicability: 'required' })
  })
})

describe('resolveFeatureDecision — declaration or disk, never inference', () => {
  it('decides from a declaration and applies applicability defaults', () => {
    expect(resolveFeatureDecision({ declaration: 'net-new', mapEntry: null })).toMatchObject(
      { feature_type: 'net-new', capability_applicability: 'not-applicable', decided: true, source: 'operator-declaration' })
    expect(resolveFeatureDecision({ declaration: 'enhancement', mapEntry: null }).capability_applicability).toBe('required')
  })
  it('an explicit disproof overrides the enhancement default', () => {
    expect(resolveFeatureDecision({ declaration: 'feature_type=enhancement capability_applicability=not-applicable', mapEntry: null })
      .capability_applicability).toBe('not-applicable')
  })
  it('decides from a valid map entry, honoring stored applicability', () => {
    const r = resolveFeatureDecision({ declaration: '', mapEntry: { feature_type: 'parity-port', legacy_reference: 'x', capability_applicability: 'required' } })
    expect(r).toMatchObject({ decided: true, source: 'parity-map', capability_applicability: 'required', legacy_reference: 'x' })
  })
  it('a map entry without applicability gets the type default (back-compat with existing shards)', () => {
    expect(resolveFeatureDecision({ declaration: '', mapEntry: { feature_type: 'parity-port', legacy_reference: 'x' } })
      .capability_applicability).toBe('required')
  })
  it('a declaration beats a conflicting map entry', () => {
    const r = resolveFeatureDecision({ declaration: 'feature_type=net-new', mapEntry: { feature_type: 'parity-port', legacy_reference: 'x' } })
    expect(r).toMatchObject({ feature_type: 'net-new', capability_applicability: 'not-applicable', source: 'operator-declaration' })
  })
  it.each([
    [{ feature_type: 'parity-map' }],
    [{ feature_type: 'enhancement', capability_applicability: 'maybe' }],
    [{ feature_type: 'enhancement', capability_applicability: 'unconfirmed' }],
  ])('a corrupt/ambiguous map entry is undecided (halt), never adopted: %o', (mapEntry) => {
    expect(resolveFeatureDecision({ declaration: '', mapEntry }).decided).toBe(false)
  })
  it('no declaration + no entry -> undecided (the ~100% first-run halt, ADR 0025 §1)', () => {
    expect(resolveFeatureDecision({ declaration: '', mapEntry: null }).decided).toBe(false)
  })
  it('an unparseable declaration throws rather than degrading to the map entry', () => {
    expect(() => resolveFeatureDecision({ declaration: 'this is not an enhancement', mapEntry: { feature_type: 'net-new' } }))
      .toThrow(/T0_DECLARATION_UNPARSEABLE/)
  })
  it('returns diagnostics without logging for corrupt map entries', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const r = resolveFeatureDecision({ declaration: '', mapEntry: { feature_type: 'parity-map' } })
    expect(r).toMatchObject({ decided: false, diagnostics: [expect.objectContaining({ code: 'PARITY_MAP_INVALID_FEATURE_TYPE' })] })
    expect(warn).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
  })
  it('never logs across valid, invalid, and undecided cases (pure module)', () => {
    const spies = ['log', 'warn', 'error', 'info', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    resolveFeatureDecision({ declaration: 'enhancement', mapEntry: null })
    resolveFeatureDecision({ declaration: '', mapEntry: { feature_type: 'bogus' } })
    resolveFeatureDecision({ declaration: '', mapEntry: null })
    validateDecisionCompleteness({ decision: { decided: true, capability_applicability: 'required', legacy_reference: null }, mapEntry: null })
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
})

describe('hashCapabilityReference', () => {
  it('is a lowercase 64-hex sha256, stable and normalization-insensitive', () => {
    const h = hashCapabilityReference('Developer  Report Editor ')
    expect(h).toMatch(/^[a-f0-9]{64}$/)
    expect(h).toBe(hashCapabilityReference('developer report editor'))
  })
  it('distinguishes different references', () => {
    expect(hashCapabilityReference('A')).not.toBe(hashCapabilityReference('B'))
  })
})

describe('capabilityAssociationMatchesDecision', () => {
  const slug = 'capability-matrix-a'
  it('matches a hash-bound association against the decided reference', () => {
    expect(capabilityAssociationMatchesDecision(
      { capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A') },
      { capability_applicability: 'required', legacy_reference: 'A' },
    )).toBe(true)
  })
  it('rejects a hash bound to a different reference (A->B correction makes the slug inert)', () => {
    expect(capabilityAssociationMatchesDecision(
      { capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A') },
      { capability_applicability: 'required', legacy_reference: 'B' },
    )).toBe(false)
  })
  it.each([
    ['malformed hash', { capability_matrix: slug, capability_reference_hash: 'nope' }],
    ['uppercase hash', { capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A').toUpperCase() }],
    ['truncated hash', { capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A').slice(0, 32) }],
    ['non-string hash', { capability_matrix: slug, capability_reference_hash: 123 }],
    ['no slug', { capability_reference_hash: hashCapabilityReference('A') }],
  ])('fails closed on %s', (_label, mapEntry) => {
    expect(capabilityAssociationMatchesDecision(mapEntry, { capability_applicability: 'required', legacy_reference: 'A' })).toBe(false)
  })
  it('a legacy hashless entry is usable only when its stored reference matches the decided one', () => {
    expect(capabilityAssociationMatchesDecision({ capability_matrix: slug, legacy_reference: 'A' },
      { capability_applicability: 'required', legacy_reference: 'A' })).toBe(true)
    expect(capabilityAssociationMatchesDecision({ capability_matrix: slug, legacy_reference: 'A' },
      { capability_applicability: 'required', legacy_reference: 'B' })).toBe(false)
  })
  it('never matches when applicability is not required', () => {
    expect(capabilityAssociationMatchesDecision(
      { capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A') },
      { capability_applicability: 'not-applicable', legacy_reference: 'A' },
    )).toBe(false)
  })
  it('never matches an empty decided reference', () => {
    expect(capabilityAssociationMatchesDecision(
      { capability_matrix: slug, capability_reference_hash: hashCapabilityReference('') },
      { capability_applicability: 'required', legacy_reference: null },
    )).toBe(false)
  })
})

describe('validateDecisionCompleteness — stale associations never satisfy required', () => {
  it('rejects a required correction with null reference when only slug/hash(A) remains', () => {
    const decision = { decided: true, feature_type: 'enhancement', capability_applicability: 'required', legacy_reference: null }
    const mapEntry = { legacy_reference: 'A', capability_matrix: 'capability-matrix-a', capability_reference_hash: hashCapabilityReference('A') }
    const result = validateDecisionCompleteness({ decision, mapEntry })
    expect(result.ok).toBe(false)
    expect(result.errors[0].code).toBe('DECISION_REQUIRED_WITHOUT_REFERENCE')
  })
  it('accepts a required decision through a matching association', () => {
    const decision = { decided: true, feature_type: 'parity-port', capability_applicability: 'required', legacy_reference: 'A' }
    const mapEntry = { legacy_reference: 'A', capability_matrix: 'capability-matrix-a', capability_reference_hash: hashCapabilityReference('A') }
    expect(validateDecisionCompleteness({ decision, mapEntry })).toEqual({ ok: true, errors: [] })
  })
  it('accepts a required decision through a non-empty new reference with no association at all', () => {
    const decision = { decided: true, feature_type: 'parity-port', capability_applicability: 'required', legacy_reference: 'Brand New Surface' }
    expect(validateDecisionCompleteness({ decision, mapEntry: null })).toEqual({ ok: true, errors: [] })
  })
  it('treats not-applicable as complete regardless of reference', () => {
    expect(validateDecisionCompleteness({ decision: { decided: true, feature_type: 'net-new', capability_applicability: 'not-applicable', legacy_reference: null }, mapEntry: null }))
      .toEqual({ ok: true, errors: [] })
  })
  it('rejects an undecided decision', () => {
    expect(validateDecisionCompleteness({ decision: { decided: false, capability_applicability: 'unconfirmed' }, mapEntry: null }).ok).toBe(false)
  })
})

describe('mergeParityEntry — ADR 0019 additive merge, per shard', () => {
  it('never drops additive fields on a decision re-persist', () => {
    const existing = { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: 'cap-a', sources: ['KB1'] }
    expect(mergeParityEntry(existing, { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' }))
      .toEqual({ feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required', capability_matrix: 'cap-a', sources: ['KB1'] })
  })
  it('does not mutate its inputs', () => {
    const frozen = Object.freeze({ feature_type: 'parity-port' })
    mergeParityEntry(frozen, { legacy_reference: 'B' })
    expect(frozen).toEqual({ feature_type: 'parity-port' })
  })
  it('handles an absent existing entry', () => {
    expect(mergeParityEntry(null, { feature_type: 'net-new' })).toEqual({ feature_type: 'net-new' })
  })
})
