// T1 trace-replay harness — CI-deterministic eval of the C1/C2/C3 detection LOGIC.
// Replays recorded captures + state sequences through the REAL detection modules
// (no live browser). Gates: each High defect fires on its positive sequence; controls
// (including the lone-selector born-un-targeted case) fire nothing. (design §6.10 / §13 T1)
import { describe, it, expect } from 'vitest'
import {
  replayC3,
  replayC1,
  evaluateCase,
  runT1Corpus,
} from '../t1Replay.mjs'
import { t1Corpus } from '../fixtures/t1-corpus.mjs'
import { mintInvId } from '../../../qa-plan-orchestrator/scripts/lib/xfAudit/xfInvariants.mjs'

const HIGH_KEYS = ['BCED-5979', 'BCED-5982', 'BCED-5983', 'BCED-5986', 'BCED-5987', 'BCED-5989']

describe('replayC3 — error-channel detection', () => {
  it('keeps a console pageerror crash and drops the benign 200 + info log', () => {
    const r = replayC3({
      consoleEvents: [
        { kind: 'console', type: 'log', text: 'building member set', url: 'https://h/x' },
        { kind: 'pageerror', text: 'TypeError: AG.getFilterType is not a function' },
      ],
      networkEvents: [{ kind: 'requestfinished', url: 'https://h/api', status: 200, statusText: 'OK' }],
    })
    expect(r.kept).toHaveLength(1)
    expect(r.kept[0].channel).toBe('console')
    expect(r.kept[0].message).toMatch(/AG\.getFilterType/)
  })

  it('collapses a console resource-error echo into the authoritative network 400 (Amendment A)', () => {
    const r = replayC3({
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'Failed to load resource: the server responded with a status of 400 (Bad Request)' },
      ],
      networkEvents: [{ kind: 'requestfinished', url: 'https://h/api/copy', status: 400, statusText: 'You have included an invalid argument' }],
    })
    expect(r.kept).toHaveLength(1)
    expect(r.kept[0].channel).toBe('network')
    expect(r.kept[0].status).toBe(400)
  })

  it('suppresses an allowlisted telemetry beacon', () => {
    const r = replayC3(
      { consoleEvents: [], networkEvents: [{ kind: 'requestfinished', url: 'https://h/telemetry/collect', status: 503, statusText: 'Service Unavailable' }] },
      [{ id: 'telemetry', urlPattern: '/telemetry/', reason: 'analytics beacon' }],
    )
    expect(r.kept).toHaveLength(0)
    expect(r.suppressed).toHaveLength(1)
  })
})

describe('replayC1 — invariant oracle + runtime-gate firewall', () => {
  const scenario = { operation: 'Copy Group' }
  const invariant = {
    pattern_id: 'xf_element_filter_target_binding_parity',
    invariant_index: 0,
    operation_class: ['copy'],
    property: 'target_binding',
    check: 'unchanged',
  }

  it('flags a violated invariant when the runtime gate is OPEN (co_copied=true)', () => {
    const r = replayC1(scenario, [invariant], {
      runtimeFacts: { co_copied: true, group_vs_lone: 'group' },
      pre: { target_binding: 'viz_2' },
      post: { target_binding: null },
    })
    expect(r.violations).toHaveLength(1)
    expect(r.assertions[0].gated).toBe(true)
    expect(r.assertions[0].inv_id).toBe(mintInvId('xf_element_filter_target_binding_parity', 0))
  })

  it('does NOT flag when the runtime gate is CLOSED, even if pre≠post (lone-selector firewall)', () => {
    const r = replayC1(scenario, [invariant], {
      runtimeFacts: { co_copied: false, group_vs_lone: 'lone' },
      pre: { target_binding: 'viz_2' },
      post: { target_binding: null },
    })
    expect(r.violations).toHaveLength(0)
    expect(r.assertions[0].gated).toBe(false)
    expect(r.assertions[0].violated).toBe(false)
  })

  it('excludes invariants that do not bind to the scenario operation_class', () => {
    const moveOnly = { ...invariant, operation_class: ['move'] }
    const r = replayC1(scenario, [moveOnly], { runtimeFacts: { co_copied: true } })
    expect(r.bound).toHaveLength(0)
    expect(r.assertions).toHaveLength(0)
  })
})

describe('evaluateCase — per-case verdict against declarative expectation', () => {
  it('detects when a control is mutated to be defective (harness is not vacuously green)', () => {
    const control = t1Corpus.cases.find((c) => c.key === 'NEG-lone-selector-noisy')
    // Flip the runtime fact so the gate opens — the same diff must now fire.
    const mutated = {
      ...control,
      states: { ...control.states, runtimeFacts: { ...control.states.runtimeFacts, co_copied: true, group_vs_lone: 'group' } },
      expect: { fired: true, invMatch: control.invariants[0].pattern_id },
    }
    const res = evaluateCase(mutated)
    expect(res.fired).toBe(true)
    expect(res.ok).toBe(true)
  })
})

describe('runT1Corpus — full BCED-4819 T1 corpus', () => {
  const report = runT1Corpus(t1Corpus)

  it('passes every case (positives fire, controls clean)', () => {
    const failed = report.results.filter((r) => !r.ok)
    expect(failed, JSON.stringify(failed, null, 2)).toHaveLength(0)
    expect(report.pass).toBe(true)
  })

  it('fires all 6 open High defects on their positive sequences', () => {
    for (const key of HIGH_KEYS) {
      const r = report.results.find((x) => x.key === key)
      expect(r, `missing corpus case ${key}`).toBeTruthy()
      expect(r.fired, `${key} did not fire`).toBe(true)
    }
  })

  it('fires nothing on any negative control', () => {
    const controls = report.results.filter((r) => r.key.startsWith('NEG-'))
    expect(controls.length).toBeGreaterThanOrEqual(2)
    for (const c of controls) expect(c.fired, `${c.key} false-fired`).toBe(false)
  })

  it('retains an intermittent (2/3) defect as a non-stable candidate', () => {
    const im = report.results.find((r) => r.kind === 'intermittency')
    expect(im).toBeTruthy()
    expect(im.ok).toBe(true)
    expect(im.fired).toBe(true)
  })
})
