// Plan-D live-dispatch wiring — pure decision helpers (design §6.7/§6.8 + TODOS Plan-D).
import { describe, it, expect } from 'vitest'
import * as phase2Wiring from '../../lib/scenario-execution/phase2Wiring.mjs'
import {
  derivePhase2PromptOpts,
  resolveCommitParallel,
} from '../../lib/scenario-execution/phase2Wiring.mjs'
import { mintInvId } from '../../../../qa-plan-orchestrator/scripts/lib/xfAudit/xfInvariants.mjs'

const STR = '/tmp/strategy-run'

describe('derivePhase2PromptOpts', () => {
  it('defaults every Phase-2 feature OFF and explains a missing C2 signal', () => {
    const opts = derivePhase2PromptOpts({ scenario: { operation: 'Copy Group' }, strategyTestRunDir: STR })
    expect(opts).toEqual({
      strategyTestRunDir: STR,
      c3Enabled: false,
      c2Probes: {
        undoRedo: false,
        residualSweep: false,
        configDialog: false,
        disabledReason: expect.stringMatching(/persisted run\.probes\.c2Enabled/),
      },
      boundInvariants: [],
    })
  })

  it('turns c3Enabled on only when the capture signal says so', () => {
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, capture: { c3Enabled: true } }).c3Enabled).toBe(true)
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, capture: { c3Enabled: false } }).c3Enabled).toBe(false)
    expect(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR, capture: {} }).c3Enabled).toBe(false)
  })

  // THE SPLIT. C3 asks "can the CLI observe the error channels?" — a property of the tool.
  // C2 asks "should the executor drive adversarial follow-up interactions?" — a policy about
  // scenario budget and product mutation. A `--version` probe is not evidence for the second,
  // and while the two shared one flag, feeding the capture channel would have turned
  // browser-driving probes on across every scenario as a side effect.
  it('keeps every C2 probe off when only the capture capability is enabled', () => {
    const opts = derivePhase2PromptOpts({
      scenario: { mode: 'authoring', operation: 'Copy Group' },
      strategyTestRunDir: STR,
      capture: { c3Enabled: true },
    })
    expect(opts.c2Probes).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
      disabledReason: expect.stringMatching(/persisted run\.probes\.c2Enabled/),
    })
  })

  it('selects P1 only for an opted-in authoring mutation, with no capture capability', () => {
    const opts = derivePhase2PromptOpts({
      scenario: { mode: 'authoring', operation: 'Copy Group' },
      strategyTestRunDir: STR,
      capture: { c3Enabled: false },
      probes: { c2Enabled: true },
    })
    expect(opts).toMatchObject({
      c3Enabled: false,
      c2Probes: { undoRedo: true, residualSweep: false, configDialog: false },
    })
    expect('c2Enabled' in opts).toBe(false)
  })

  it('selects P2 and P3 independently from P1 for an opted-in scenario', () => {
    const residual = derivePhase2PromptOpts({
      scenario: {
        mode: 'consumption',
        steps: [{ action: 'Move the widget from the source panel to the destination chapter' }],
      },
      strategyTestRunDir: STR,
      probes: { c2Enabled: true },
    })
    const config = derivePhase2PromptOpts({
      scenario: {
        mode: 'consumption',
        steps: [{ action: 'Open the widget Properties dialog' }],
      },
      strategyTestRunDir: STR,
      probes: { c2Enabled: true },
    })
    expect(residual.c2Probes).toEqual({
      undoRedo: false,
      residualSweep: true,
      configDialog: false,
    })
    expect(config.c2Probes).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: true,
    })
  })

  it('hydrates v2 check semantics from the frozen manifest before selecting C2 probes', () => {
    const unitId = 'scenario-01--Library-Dashboard--authoring'
    const opts = derivePhase2PromptOpts({
      scenario: {
        id: unitId,
        setup_steps: [{ action: 'Open the dashboard in report editor' }],
        checks: [{ check_id: 'check-move', status: 'pending', done: false }],
      },
      coverageManifest: {
        checks: [{
          check_id: 'check-move',
          unit_id: unitId,
          action: 'Choose Move to New Page for the group',
          expected: 'It is removed from the source and present at the destination',
        }],
      },
      strategyTestRunDir: STR,
      probes: { c2Enabled: true },
    })
    expect(opts.c2Probes).toEqual({
      undoRedo: true,
      residualSweep: true,
      configDialog: false,
    })
  })

  // The retired `preflight` input must not quietly come back as an accepted-and-ignored key:
  // a caller still passing it gets the same opts as one that does not, and NO probe flag.
  it('ignores a legacy `preflight` argument entirely — no persistenceProbeEnabled key is derived', () => {
    const withLegacy = derivePhase2PromptOpts({
      scenario: {}, strategyTestRunDir: STR, preflight: { persistenceProbeEnabled: true },
    })
    expect(withLegacy).toEqual(derivePhase2PromptOpts({ scenario: {}, strategyTestRunDir: STR }))
    expect('persistenceProbeEnabled' in withLegacy).toBe(false)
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

// `planEndOfRunScratchGc` swept up the persistence probe's scratch dashboards. It is retired
// with the probe: it emitted only when `preflight.persistenceProbeEnabled` was true, nothing
// ever wrote that, and with the probe gone nothing creates a scratch object to collect.
describe('retired end-of-run scratch GC', () => {
  it('is no longer exported — nothing creates a scratch object to collect', () => {
    expect(phase2Wiring.planEndOfRunScratchGc).toBeUndefined()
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
