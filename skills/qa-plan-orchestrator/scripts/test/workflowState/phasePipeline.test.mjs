// The join that makes the S6 completeness gate non-circular, and the single
// easiest thing in this plan to get backwards.
//
// PHASE_ORDER's entries are GATE ids (`phase_4a_subcategory_draft`). Trace
// records and cost_events.jsonl carry PHASE ids (`phase4a`). Joining the two
// directly yields fourteen "untraced stage" violations on a perfect run — every
// expectation missing its evidence because the keys were never in the same
// vocabulary.
import { describe, it, expect } from 'vitest'
import {
  PHASE_ORDER,
  PHASE_ORDER_SIMPLIFIED,
} from '../../lib/workflowState/phaseOrder.mjs'
import {
  GATE_TO_PHASE,
  PHASE_TO_GATE,
  TRACE_PIPELINE,
  gateForPhase,
  phaseForGate,
  tracePipelineFor,
} from '../../lib/workflowState/phasePipeline.mjs'

const UNION_GATES = [...new Set([...PHASE_ORDER, ...PHASE_ORDER_SIMPLIFIED])]

describe('PHASE_TO_GATE / GATE_TO_PHASE', () => {
  it('covers every entry in PHASE_ORDER — a gate with no phase id is an unjoinable expectation', () => {
    const unmapped = PHASE_ORDER.filter((gate) => !GATE_TO_PHASE[gate])

    expect(unmapped, `gates with no phase id: ${unmapped.join(', ')}`).toEqual([])
  })

  it('covers every simplified gate so a v5 stage is joinable', () => {
    const unmapped = PHASE_ORDER_SIMPLIFIED.filter((gate) => !GATE_TO_PHASE[gate])

    expect(unmapped, `simplified gates with no phase id: ${unmapped.join(', ')}`).toEqual([])
  })

  it('maps every phase id to a gate that is in the comprehensive or simplified order', () => {
    const strays = Object.entries(PHASE_TO_GATE).filter(([, gate]) => !UNION_GATES.includes(gate))

    expect(strays.map(([phase]) => phase)).toEqual([])
  })

  it('is a bijection — two phases sharing a gate would silently merge two stages into one row', () => {
    const gates = Object.values(PHASE_TO_GATE)
    const phases = Object.values(GATE_TO_PHASE)

    expect(new Set(gates).size).toBe(gates.length)
    expect(new Set(phases).size).toBe(phases.length)
    expect(gates.length).toBe(UNION_GATES.length)
  })

  it('round-trips both ways', () => {
    for (const gate of PHASE_ORDER) expect(gateForPhase(phaseForGate(gate))).toBe(gate)
    for (const phase of Object.keys(PHASE_TO_GATE)) expect(phaseForGate(gateForPhase(phase))).toBe(phase)
  })

  it('returns null rather than undefined for an unknown id', () => {
    expect(gateForPhase('phase99')).toBeNull()
    expect(phaseForGate('phase_99_invented')).toBeNull()
    expect(gateForPhase(undefined)).toBeNull()
  })
})

describe('TRACE_PIPELINE', () => {
  it('has one entry per PHASE_ORDER gate, in PHASE_ORDER sequence', () => {
    expect(TRACE_PIPELINE.map((entry) => entry.gate)).toEqual([...PHASE_ORDER])
    expect(TRACE_PIPELINE).toHaveLength(15)
  })

  it('carries the phase id the trace and cost_events actually use', () => {
    expect(TRACE_PIPELINE[0]).toEqual({ gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0 })
    const spine = TRACE_PIPELINE.find((entry) => entry.stage === 'phase2_5')

    expect(spine).toEqual({ gate: 'phase_2_5_coverage_spine', stage: 'phase2_5', index: 4 })
    const clarification = TRACE_PIPELINE.find((entry) => entry.stage === 'phase_clarification')
    expect(clarification).toEqual({ gate: 'phase_clarification', stage: 'phase_clarification', index: 5 })
    expect(TRACE_PIPELINE[5].gate).toBe('phase_clarification')
    expect(TRACE_PIPELINE[4].gate).toBe('phase_2_5_coverage_spine')
  })

  // The pipeline is the gate's RESERVED row set: every phase renders whether or
  // not it ran, so phase4c showing up as `not_run` is data, not an omission.
  it('includes phase4c, which is skipped on every legacy-drafting-mode run', () => {
    expect(TRACE_PIPELINE.map((entry) => entry.stage)).toContain('phase4c')
  })

  it('is frozen, so a consumer cannot mutate the shared registry', () => {
    expect(Object.isFrozen(TRACE_PIPELINE)).toBe(true)
    expect(TRACE_PIPELINE.every((entry) => Object.isFrozen(entry))).toBe(true)
  })
})

describe('tracePipelineFor', () => {
  it('returns the comprehensive reserved set for the default dashboard export', () => {
    expect(tracePipelineFor('comprehensive')).toHaveLength(15)
    expect(tracePipelineFor('comprehensive').map((entry) => entry.gate)).toEqual([...PHASE_ORDER])
    expect(tracePipelineFor(undefined).map((entry) => entry.gate)).toEqual([...PHASE_ORDER])
  })

  it('simplified omits 3/4a/4c/4b/5a/6 and includes the four v5 stages', () => {
    const stages = tracePipelineFor('simplified').map((entry) => entry.stage)
    expect(stages).toEqual([
      'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
      'phase_v5_analyze', 'phase_v5_outline', 'phase_v5_draft', 'phase_v5_review', 'phase_v5_refactor',
      'phase4_5', 'phase5b', 'phase7',
    ])
    for (const omitted of ['phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase6']) {
      expect(stages).not.toContain(omitted)
    }
  })
})
