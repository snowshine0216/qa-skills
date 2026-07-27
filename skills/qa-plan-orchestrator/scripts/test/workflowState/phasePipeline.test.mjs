// The join that makes the S6 completeness gate non-circular, and the single
// easiest thing in this plan to get backwards.
//
// PHASE_ORDER's entries are GATE ids (`phase_4a_subcategory_draft`). Trace
// records and cost_events.jsonl carry PHASE ids (`phase4a`). Joining the two
// directly yields fourteen "untraced stage" violations on a perfect run — every
// expectation missing its evidence because the keys were never in the same
// vocabulary.
import { describe, it, expect } from 'vitest'
import { PHASE_ORDER } from '../../lib/workflowState/phaseOrder.mjs'
import {
  GATE_TO_PHASE,
  PHASE_TO_GATE,
  TRACE_PIPELINE,
  gateForPhase,
  phaseForGate,
} from '../../lib/workflowState/phasePipeline.mjs'

describe('PHASE_TO_GATE / GATE_TO_PHASE', () => {
  it('covers every entry in PHASE_ORDER — a gate with no phase id is an unjoinable expectation', () => {
    const unmapped = PHASE_ORDER.filter((gate) => !GATE_TO_PHASE[gate])

    expect(unmapped, `gates with no phase id: ${unmapped.join(', ')}`).toEqual([])
  })

  it('maps every phase id to a gate that is actually in PHASE_ORDER', () => {
    const strays = Object.entries(PHASE_TO_GATE).filter(([, gate]) => !PHASE_ORDER.includes(gate))

    expect(strays.map(([phase]) => phase)).toEqual([])
  })

  it('is a bijection — two phases sharing a gate would silently merge two stages into one row', () => {
    const gates = Object.values(PHASE_TO_GATE)
    const phases = Object.values(GATE_TO_PHASE)

    expect(new Set(gates).size).toBe(gates.length)
    expect(new Set(phases).size).toBe(phases.length)
    expect(gates.length).toBe(PHASE_ORDER.length)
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
    expect(TRACE_PIPELINE).toHaveLength(14)
  })

  it('carries the phase id the trace and cost_events actually use', () => {
    expect(TRACE_PIPELINE[0]).toEqual({ gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0 })
    const spine = TRACE_PIPELINE.find((entry) => entry.stage === 'phase2_5')

    expect(spine).toEqual({ gate: 'phase_2_5_coverage_spine', stage: 'phase2_5', index: 4 })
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
