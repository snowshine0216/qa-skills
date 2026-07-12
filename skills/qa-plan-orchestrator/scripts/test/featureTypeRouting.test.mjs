import { describe, it, expect } from 'vitest'
import { classifyFeatureType, parseInvocationDeclaration } from '../lib/featureTypeRouting.mjs'

describe('parseInvocationDeclaration', () => {
  it('captures "parity of <surface>" with the named surface as legacy_reference', () => {
    expect(parseInvocationDeclaration('parity of Workstation')).toEqual({ feature_type: 'parity-port', legacy_reference: 'Workstation' })
  })
  it('maps enhancement and new feature', () => {
    expect(parseInvocationDeclaration('this is an enhancement').feature_type).toBe('enhancement')
    expect(parseInvocationDeclaration('a new feature').feature_type).toBe('net-new')
  })
  it('returns null when no shape matches', () => {
    expect(parseInvocationDeclaration('sort the column axis')).toBeNull()
  })
})

describe('classifyFeatureType tiers', () => {
  it('T0 operator declaration auto-decides and suppresses the prompt', () => {
    const r = classifyFeatureType({ invocationDeclaration: 'parity of BI Web' })
    expect(r).toMatchObject({ feature_type: 'parity-port', tier: 'T0', decided: true, needs_prompt: false })
    expect(r.legacy_reference).toBe('BI Web')
    expect(r).not.toHaveProperty('legal_reference')
  })
  it('T1 parity-map hit auto-decides', () => {
    const r = classifyFeatureType({ parityMapEntry: { feature_type: 'parity-port', legacy_reference: 'Developer' } })
    expect(r).toMatchObject({ tier: 'T1', decided: true, needs_prompt: false, feature_type: 'parity-port' })
  })
  it('T2 typed parity link auto-decides parity-port', () => {
    const r = classifyFeatureType({ typedJiraLinks: [{ type: 'replaces', key: 'BCIN-7389' }] })
    expect(r).toMatchObject({ tier: 'T2', decided: true, feature_type: 'parity-port' })
  })
  it('T3 keyword NEVER auto-decides — prompts (interactive) / unconfirmed (headless)', () => {
    const interactive = classifyFeatureType({ keywordSignal: { feature_type: 'enhancement' }, interactive: true })
    expect(interactive).toMatchObject({ tier: 'T3', decided: false, needs_prompt: true })
    const headless = classifyFeatureType({ keywordSignal: { feature_type: 'enhancement' }, interactive: false })
    expect(headless).toMatchObject({ tier: 'T3', decided: false, needs_prompt: false, type_unconfirmed: true })
  })
  it('has no silent net-new default when there is no signal at all', () => {
    const r = classifyFeatureType({ interactive: false })
    expect(r.type_unconfirmed).toBe(true)
    expect(r.decided).toBe(false)
  })
})

// ADR 0014: "Every resolution ... is persisted at finalize ... (feature_type,
// legacy_reference, source, quoted evidence)." Evidence must carry the actual
// matched material per tier — not echo `source` and not a generic template.
describe('classifyFeatureType evidence quotes the matched signal (ADR 0014)', () => {
  it('T0 evidence quotes the matched invocation substring', () => {
    const r = classifyFeatureType({ invocationDeclaration: 'please deliver parity of Workstation ASAP' })
    expect(r.evidence).toContain('parity of Workstation')
    expect(r.evidence).not.toBe(r.source)
  })

  it('T1 evidence quotes the parity-map feature_key and stored feature_type', () => {
    const r = classifyFeatureType({
      parityMapEntry: { feature_key: 'BCIN-8337', feature_type: 'parity-port', legacy_reference: 'Developer' },
    })
    expect(r.evidence).toContain('BCIN-8337')
    expect(r.evidence).toContain('parity-port')
    expect(r.evidence).not.toBe(r.source)
  })

  it('T2 evidence quotes the jira link type and issue key', () => {
    const r = classifyFeatureType({ typedJiraLinks: [{ type: 'replaces', key: 'BCIN-7389' }] })
    expect(r.evidence).toContain('replaces')
    expect(r.evidence).toContain('BCIN-7389')
    expect(r.evidence).not.toBe(r.source)
  })

  it('T3 evidence quotes the keyword token(s) that seeded the default', () => {
    const r = classifyFeatureType({
      keywordSignal: { feature_type: 'enhancement', tokens: ['enhance', 'improve'] },
      interactive: false,
    })
    expect(r.evidence).toContain('enhance')
    expect(r.evidence).toContain('improve')
    expect(r.evidence).not.toBe(r.source)
    expect(r.evidence).not.toBe(`keyword suggests ${r.feature_type}`)
  })
})

// Finding 3 — pin tests. ADR 0014: "a fresh declaration always overrides and
// rewrites a stale map entry"; tier order is T0 > T1 > T2 > T3 regardless of
// which lower tiers are also present in the same call. These already pass
// structurally against the current tier-order implementation (see report:
// disclosed as pins, not RED tests).
describe('classifyFeatureType tier precedence under conflicting multi-tier signals (ADR 0014)', () => {
  it('T0 wins over a co-present, conflicting T1 parity-map entry', () => {
    const r = classifyFeatureType({
      invocationDeclaration: 'parity of Workstation',
      parityMapEntry: { feature_key: 'BCIN-8337', feature_type: 'enhancement', legacy_reference: 'stale-entry' },
    })
    expect(r.tier).toBe('T0')
    expect(r.feature_type).toBe('parity-port')
    expect(r.legacy_reference).toBe('Workstation')
  })

  it('T1 wins over a co-present T2 typed Jira link', () => {
    const r = classifyFeatureType({
      parityMapEntry: { feature_key: 'BCIN-8337', feature_type: 'enhancement', legacy_reference: 'Developer' },
      typedJiraLinks: [{ type: 'replaces', key: 'BCIN-7389' }],
    })
    expect(r.tier).toBe('T1')
    expect(r.feature_type).toBe('enhancement')
  })
})
