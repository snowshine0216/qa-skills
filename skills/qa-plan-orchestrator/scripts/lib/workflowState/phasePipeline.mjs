// The phase-id <-> gate-id join, and the ordered pipeline the run-trace
// completeness gate takes its RESERVED row set from.
//
// Two vocabularies name the same stages, and everything downstream
// depends on keeping them straight:
//
//   PHASE_ORDER      gate ids     phase_4a_subcategory_draft   task.current_phase
//   phase dispatch   phase ids    phase4a                      trace.jsonl, cost_events.jsonl
//
// The map itself is not new — it was a private const in phaseLifecycle.mjs,
// where the only direction anyone needed was phase -> gate. S6 needs the
// REVERSE: expectations come from PHASE_ORDER, evidence arrives keyed by phase
// id, and joining the two in the wrong vocabulary produces fourteen "untraced
// stage" violations on a run where nothing went wrong. Extracted here so both
// directions are derived from ONE table and pinned by one test, rather than
// hand-written twice and drifting.
import { PHASE_ORDER, phaseOrderFor } from './phaseOrder.mjs'

export const PHASE_TO_GATE = Object.freeze({
  phase0: 'phase_0_runtime_setup',
  phase0_5: 'phase_0_5_ux_preflight',
  phase1: 'phase_1_evidence_gathering',
  phase2: 'phase_2_artifact_index',
  phase2_5: 'phase_2_5_coverage_spine',
  phase_clarification: 'phase_clarification',
  phase3: 'phase_3_coverage_mapping',
  phase4a: 'phase_4a_subcategory_draft',
  phase4c: 'phase_4c_compress',
  phase4b: 'phase_4b_top_category_draft',
  phase4_5: 'phase_4_5_xf_audit',
  phase5a: 'phase_5a_review_refactor',
  phase5b: 'phase_5b_checkpoint_refactor',
  phase6: 'phase_6_quality_refactor',
  phase7: 'phase_7_finalization',
  phase_v5_analyze: 'phase_v5_analyze',
  phase_v5_outline: 'phase_v5_outline',
  phase_v5_draft: 'phase_v5_draft',
  phase_v5_review: 'phase_v5_review',
  phase_v5_refactor: 'phase_v5_refactor',
})

// Derived, never hand-written: a reverse map typed out by hand is a second
// source of truth, and the failure it produces (one gate silently unjoinable)
// looks exactly like a stage that never ran.
export const GATE_TO_PHASE = Object.freeze(
  Object.fromEntries(Object.entries(PHASE_TO_GATE).map(([phase, gate]) => [gate, phase])),
)

function pipelineForOrder(order) {
  return Object.freeze(
    order.map((gate, index) => Object.freeze({ gate, stage: GATE_TO_PHASE[gate] ?? null, index })),
  )
}

/**
 * The gate's reserved row set: every phase in pipeline order, whether or not it
 * ran. `index` is carried so a consumer can order rows without re-deriving it
 * from PHASE_ORDER and without inheriting an accidental sort.
 *
 * TRACE_PIPELINE stays the comprehensive reserved set (length 15) so the
 * production dashboard default does not silently grow. Use tracePipelineFor
 * when the generator stamp is known.
 */
export const TRACE_PIPELINE = pipelineForOrder(PHASE_ORDER)

export function tracePipelineFor(generator) {
  return pipelineForOrder(phaseOrderFor(generator))
}

/** The gate id for a phase id, or null. Never undefined — an absent join must be explicit. */
export function gateForPhase(phaseId) {
  return PHASE_TO_GATE[phaseId] ?? null
}

/** The phase id for a gate id, or null. */
export function phaseForGate(gateId) {
  return GATE_TO_PHASE[gateId] ?? null
}
