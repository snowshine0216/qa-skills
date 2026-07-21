// Plan-D live-dispatch wiring — pure decision helpers (design §6.7/§6.8 + TODOS Plan-D).
import { describe, it, expect } from 'vitest'
import {
  derivePhase2PromptOpts,
  planEndOfRunScratchGc,
  resolveCommitParallel,
} from '../../lib/scenario-execution/phase2Wiring.mjs'
import { mintInvId } from '../../../../qa-plan-orchestrator/scripts/lib/xfAudit/xfInvariants.mjs'

const STR = '/tmp/strategy-run'

describe('derivePhase2PromptOpts', () => {
  it('defaults every Phase-2 feature OFF when no live signals are present (byte-identical to pre-Plan-D)', () => {
    const opts = derivePhase2PromptOpts({ scenario: { operation: 'Copy Group' }, strategyTestRunDir: STR })
    expect(opts).toEqual({
      strategyTestRunDir: STR,
      c3Enabled: false,
      persistenceProbeEnabled: false,
      boundInvariants: [],
    })
  })

  it('turns c3Enabled on only when the capture signal says so', () => {
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, capture: { c3Enabled: true } }).c3Enabled).toBe(true)
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, capture: { c3Enabled: false } }).c3Enabled).toBe(false)
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, capture: {} }).c3Enabled).toBe(false)
  })

  it('turns persistenceProbeEnabled on only when the preflight signal says so', () => {
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, preflight: { persistenceProbeEnabled: true } }).persistenceProbeEnabled).toBe(true)
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, preflight: { persistenceProbeEnabled: false } }).persistenceProbeEnabled).toBe(false)
  })

  it('binds invariants to the scenario operation_class (accepts the invariants array)', () => {
    const invariants = [{ pattern_id: 'xf_target_parity', invariant_index: 0, operation_class: ['copy'] }]
    const opts = derivePhase2PromptOpts({ scenario: { operation: 'Copy Group' }, strategyTestRunDir: STR, invariants })
    expect(opts.boundInvariants).toHaveLength(1)
    expect(opts.boundInvariants[0].runtime_predicate).toBe('co_copied')
  })

  it('accepts the full invariants.json document shape ({ invariants: [...] })', () => {
    const doc = { schema_version: 1, feature_key: 'BCED-4819', invariants: [{ pattern_id: 'xf_x', invariant_index: 0, operation_class: ['move'] }] }
    const opts = derivePhase2PromptOpts({ scenario: { operation: 'Move To' }, strategyTestRunDir: STR, invariants: doc })
    expect(opts.boundInvariants).toHaveLength(1)
  })

  it('excludes invariants that do not bind to the scenario', () => {
    const invariants = [{ pattern_id: 'xf_x', invariant_index: 0, operation_class: ['move'] }]
    const opts = derivePhase2PromptOpts({ scenario: { operation: 'Copy Group' }, strategyTestRunDir: STR, invariants })
    expect(opts.boundInvariants).toEqual([])
  })

  it('is total on a malformed invariants payload (non-array → [], never a cryptic .filter throw)', () => {
    expect(derivePhase2PromptOpts({ scenario: { operation: 'Copy Group' }, strategyTestRunDir: STR, invariants: { invariants: 'oops' } }).boundInvariants).toEqual([])
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, invariants: 42 }).boundInvariants).toEqual([])
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, invariants: {} }).boundInvariants).toEqual([])
  })

  it('throws when strategyTestRunDir is missing (parity with buildScenarioPrompt)', () => {
    expect(() => derivePhase2PromptOpts({ scenario: {} })).toThrow(/strategyTestRunDir is required/)
  })
})

describe('planEndOfRunScratchGc', () => {
  it('emits nothing when the persistence probe never ran', () => {
    expect(planEndOfRunScratchGc({ runDir: '/r' })).toEqual({ emit: false, commands: [] })
    expect(planEndOfRunScratchGc({ runDir: '/r', preflight: { persistenceProbeEnabled: false } })).toEqual({ emit: false, commands: [] })
  })

  it('emits prefix-scoped GC commands when the probe ran', () => {
    const r = planEndOfRunScratchGc({ runDir: '/runs/my-run', preflight: { persistenceProbeEnabled: true } })
    expect(r.emit).toBe(true)
    expect(r.commands.length).toBeGreaterThan(0)
    expect(JSON.stringify(r.commands)).toMatch(/scratch-/)
  })

  it('throws when runDir is missing', () => {
    expect(() => planEndOfRunScratchGc({ preflight: { persistenceProbeEnabled: true } })).toThrow(/runDir is required/)
  })
})

describe('resolveCommitParallel', () => {
  it('is parallel only when more than one lane is active', () => {
    expect(resolveCommitParallel(2)).toBe(true)
    expect(resolveCommitParallel(5)).toBe(true)
    expect(resolveCommitParallel(1)).toBe(false)
    expect(resolveCommitParallel(0)).toBe(false)
    expect(resolveCommitParallel(undefined)).toBe(false)
    expect(resolveCommitParallel(NaN)).toBe(false)
  })
})

// Guard the byte-identical claim: mintInvId is the shared identity (sanity that the cross-skill
// import path resolves the same way the harness/oracle use it).
describe('inv_id identity is shared', () => {
  it('mintInvId is importable and stable', () => {
    expect(mintInvId('p', 0)).toBe(mintInvId('p', 0))
  })
})
