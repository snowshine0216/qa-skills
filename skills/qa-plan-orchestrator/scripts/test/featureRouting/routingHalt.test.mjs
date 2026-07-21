// Item 1 (plan v5, ADR 0025): routingHalt shrinks to a pure decision-halt
// renderer + task self-heal. The parity-signal predicate machinery
// (hasParitySignal / matchedParitySignals / shouldHaltRouting / PARITY_SIGNAL_RE)
// is DELETED — with no inference, the halt no longer depends on "parity signals
// present"; an un-mapped feature simply halts.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderDecisionHalt, selfHealFromTask } from '../../lib/featureRouting/routingHalt.mjs'
import * as routingHalt from '../../lib/featureRouting/routingHalt.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/featureTypeRouting.mjs'

afterEach(() => vi.restoreAllMocks())

describe('the superseded parity-signal machinery is gone', () => {
  it.each(['hasParitySignal', 'matchedParitySignals', 'shouldHaltRouting', 'PARITY_SIGNAL_RE', 'preserveConfirmedRouting'])(
    'no longer exports %s', (name) => expect(routingHalt[name]).toBeUndefined())
})

describe('renderDecisionHalt', () => {
  const halt = renderDecisionHalt({ featureId: 'BCIN-9999', diagnostics: [{ code: 'DECISION_UNDECIDED', message: 'no answer on disk' }] })

  it('renders the HALT_ROUTING_UNCONFIRMED block with PHASE/FEATURE/REASON/NEXT_ACTION', () => {
    expect(halt).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(halt).toMatch(/^PHASE: phase2_5$/m)
    expect(halt).toMatch(/^FEATURE: BCIN-9999$/m)
    expect(halt).toMatch(/^REASON:/m)
    expect(halt).toMatch(/^NEXT_ACTION:/m)
  })
  it('names the diagnostics so the operator knows what is missing', () => {
    expect(halt).toContain('DECISION_UNDECIDED')
    expect(halt).toContain('no answer on disk')
  })
  it('asks for type + applicability + reference/disproof together (one halt, not three)', () => {
    expect(halt).toContain('--feature-type')
    expect(halt).toContain('feature_type=')
    expect(halt).toContain('legacy_reference=')
    expect(halt).toContain('capability_applicability=')
    expect(halt).toContain('--resume')
  })
  it('states that only a complete answer is persisted, once ever', () => {
    expect(halt).toMatch(/complete/i)
    expect(halt).toMatch(/once/i)
  })
  it('points at the SHARD path, never the deleted monolith', () => {
    expect(halt).toContain('references/parity-map/')
    expect(halt).not.toMatch(/references\/parity-map\.json/)
  })
  it('is pure — renders without logging', () => {
    const spies = ['log', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    renderDecisionHalt({ featureId: 'BCIN-1', diagnostics: [] })
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
  it('renders with no diagnostics at all', () => {
    expect(renderDecisionHalt({ featureId: 'BCIN-1' })).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
  })
})

describe('selfHealFromTask — only a COMPLETE valid task answer decides', () => {
  it('heals from a complete valid task answer, sourced task-preserved', () => {
    const r = selfHealFromTask({ feature_type: 'parity-port', legacy_reference: 'Dev Sorting', capability_applicability: 'required' })
    expect(r).toMatchObject({ decided: true, source: 'task-preserved', feature_type: 'parity-port', legacy_reference: 'Dev Sorting', capability_applicability: 'required' })
  })
  it('applies the historical type default only when applicability is absent', () => {
    expect(selfHealFromTask({ feature_type: 'parity-port', legacy_reference: 'x' }).capability_applicability).toBe('required')
    expect(selfHealFromTask({ feature_type: 'net-new' })).toMatchObject({ decided: true, capability_applicability: 'not-applicable' })
  })
  it.each([
    ['no task at all', null],
    ['no feature_type', { legacy_reference: 'x' }],
    ['corrupt feature_type', { feature_type: 'parity-map' }],
    ['corrupt applicability', { feature_type: 'enhancement', capability_applicability: 'maybe' }],
    ['explicit unconfirmed', { feature_type: 'enhancement', capability_applicability: 'unconfirmed' }],
    ['legacy type_unconfirmed guess', { feature_type: 'enhancement', type_unconfirmed: true }],
  ])('does NOT heal from %s', (_label, task) => {
    expect(selfHealFromTask(task).decided).toBe(false)
  })
  it('does not heal a required answer that carries no reference and no association', () => {
    expect(selfHealFromTask({ feature_type: 'parity-port', legacy_reference: null }).decided).toBe(false)
  })
  it('heals a required answer completed by a reference-matching mapped article', () => {
    const mapEntry = { capability_matrix: 'capability-matrix-a', capability_reference_hash: hashCapabilityReference('A') }
    expect(selfHealFromTask({ feature_type: 'parity-port', legacy_reference: 'A' }, mapEntry).decided).toBe(true)
  })
  it('returns diagnostics instead of logging', () => {
    const spies = ['log', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const r = selfHealFromTask({ feature_type: 'parity-map' })
    expect(r.diagnostics.length).toBeGreaterThan(0)
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
})
