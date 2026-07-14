import { describe, it, expect } from 'vitest'
import { hasParitySignal, matchedParitySignals, shouldHaltRouting, renderRoutingHalt, preserveConfirmedRouting } from '../lib/routingHalt.mjs'

describe('hasParitySignal (pure, case-insensitive)', () => {
  it('detects each parity keyword', () => {
    for (const t of ['parity of X', 'a port', 'replicated', 'Developer editor', 'Workstation', 'old web', 'old-web', 'legacy path']) {
      expect(hasParitySignal(t)).toBe(true)
    }
  })
  it('is false for non-parity text', () => {
    expect(hasParitySignal('a brand new sortable list feature')).toBe(false)
    expect(hasParitySignal('')).toBe(false)
  })

  // Fix round 1, Finding 1: bare "port" (and "parity") matched as a substring
  // inside unrelated words, tripping the gate on ordinary Report-Editor QA
  // prose. Word-bound the tokens instead.
  it('does NOT match "port" as a substring of "report"/"export"/"support" prose', () => {
    expect(hasParitySignal('Open the Report Editor and export the grid')).toBe(false)
    expect(hasParitySignal('This surface does not support multi-column sort')).toBe(false)
    expect(hasParitySignal('The Report Editor supports exporting to Excel')).toBe(false)
  })
  it('does NOT match "parity" as a substring of "disparity"', () => {
    expect(hasParitySignal('there is a disparity in row counts after sorting')).toBe(false)
  })
  it('still matches genuine parity/port prose', () => {
    expect(hasParitySignal('this feature is parity with Developer')).toBe(true)
    expect(hasParitySignal('a legacy Web port of the sort dialog')).toBe(true)
    expect(hasParitySignal('replicating Workstation behavior')).toBe(true)
  })
})

describe('matchedParitySignals', () => {
  it('returns deduped lower-cased matches', () => {
    expect(matchedParitySignals('Developer parity, Developer port').sort()).toEqual(['developer', 'parity', 'port'])
  })
})

describe('shouldHaltRouting', () => {
  it('halts on type_unconfirmed T3 with parity signals', () => {
    expect(shouldHaltRouting({ tier: 'T3', type_unconfirmed: true }, 'this is parity of Developer')).toBe(true)
  })
  it('does not halt when routing is confirmed (T0/T1)', () => {
    expect(shouldHaltRouting({ tier: 'T1', type_unconfirmed: false }, 'parity of Developer')).toBe(false)
  })
  it('does not halt a T3 with no parity signals', () => {
    expect(shouldHaltRouting({ tier: 'T3', type_unconfirmed: true }, 'a new sortable list')).toBe(false)
  })
})

describe('renderRoutingHalt', () => {
  it('renders the HALT_ROUTING_UNCONFIRMED block with PHASE/FEATURE/REASON/NEXT_ACTION', () => {
    const out = renderRoutingHalt({ featureId: 'BCIN-8337', evidence: 'parity, developer' })
    const lines = out.split('\n')
    expect(lines[0]).toBe('HALT_ROUTING_UNCONFIRMED')
    expect(out).toContain('PHASE: phase2_5')
    expect(out).toContain('FEATURE: BCIN-8337')
    expect(out).toContain('REASON:')
    expect(out).toContain('parity, developer')
    expect(out).toContain('NEXT_ACTION:')
    expect(out).toContain('--feature-type')
    expect(out).toContain('parity-map.json')
  })
})

// Fix round 2, Finding 1 (pure): a refine re-entry's strictly-worse
// re-resolution must never overwrite a previously-confirmed routing —
// never confirmed -> unconfirmed, never non-null legacy_reference -> null.
// Returns the SAME reference when nothing needs preserving, so the caller can
// detect (and warn about) an actual discard by identity.
describe('preserveConfirmedRouting', () => {
  const t3Null = { feature_type: null, legacy_reference: null, source: 'keyword-heuristic', tier: 'T3', decided: false, needs_prompt: false, type_unconfirmed: true, evidence: 'no signal' }

  it('preserves the previously-confirmed feature_type/legacy_reference over a T3/null re-resolution', () => {
    const task = { feature_type: 'parity-port', legacy_reference: 'Workstation', type_unconfirmed: false }
    const out = preserveConfirmedRouting(task, t3Null)
    expect(out.feature_type).toBe('parity-port')
    expect(out.legacy_reference).toBe('Workstation')
    expect(out.type_unconfirmed).toBe(false)
    expect(out).not.toBe(t3Null)
  })

  it('returns the SAME routing reference when the task has no confirmed routing to protect', () => {
    expect(preserveConfirmedRouting({ feature_type: null, type_unconfirmed: true }, t3Null)).toBe(t3Null)
    expect(preserveConfirmedRouting({}, t3Null)).toBe(t3Null)
  })

  it('returns the SAME routing reference when the re-resolution is not strictly worse (already confirmed)', () => {
    const confirmed = { feature_type: 'parity-port', legacy_reference: 'Developer', type_unconfirmed: false }
    const task = { feature_type: 'enhancement', legacy_reference: null, type_unconfirmed: false }
    expect(preserveConfirmedRouting(task, confirmed)).toBe(confirmed)
  })

  it('does not mutate its inputs', () => {
    const task = { feature_type: 'parity-port', legacy_reference: 'Workstation', type_unconfirmed: false }
    const routing = { ...t3Null }
    preserveConfirmedRouting(task, routing)
    expect(routing).toEqual(t3Null)
    expect(task).toEqual({ feature_type: 'parity-port', legacy_reference: 'Workstation', type_unconfirmed: false })
  })
})
