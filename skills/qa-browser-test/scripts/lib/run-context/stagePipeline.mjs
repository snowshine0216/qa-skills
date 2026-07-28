// qa-browser-test's TRACE_PIPELINE — the RESERVED row set the shared
// completeness gate and stage rollup take their expectations from.
//
// lib/run-trace/completeness.mjs says why this lives in the skill rather than in
// lib/: "The pipeline is a PARAMETER because lib/run-trace/ is shared
// infrastructure: qa-plan-orchestrator owns PHASE_ORDER, qa-browser-test will
// own a different one." This is that different one.
//
// TWO DIFFERENCES FROM qa-plan-orchestrator's, both deliberate:
//
//   ONE VOCABULARY, NOT TWO. qpo needs phasePipeline.mjs's PHASE_TO_GATE join
//   because its dispatch ids (`phase4a`) and its gate ids
//   (`phase_4a_subcategory_draft`) are different strings for one thing. qbt has
//   a single name per stage, so `gate` repeats `stage` rather than being null —
//   a null gate renders every violation and every workbook row with a blank
//   stage column.
//
//   POST-COMPLETION STAGES ARE LISTED, AND FLAGGED (plan decision 6). Omitting
//   them would hide three stages run.sh really dispatches; treating them as
//   ordinary would mark every run that stopped at final_report as incomplete.
//   The flag is not a suppression switch — a stage that never ran has no
//   attempts and so produces no violations either way. It is the label that
//   tells a reader an absent repro_report is a stage nobody asked for.
import { STAGE_ORDER } from './workflowState.mjs'

/**
 * The stages that run AFTER the run is already complete.
 *
 * `github_issues` is here alongside the two the plan named. It is the same
 * class — dispatched by run.sh after final_report, driven by
 * run-reporting/postCompletionStages.mjs beside the other two, and it calls
 * neither beginStageWithEvent nor finishStageWithEvent, so it contributes no
 * lifecycle rows at all. Leaving it out would hide a real stage, which is the
 * exact failure decision 6 rejects the "omit them" alternative for.
 */
export const POST_COMPLETION_STAGES = Object.freeze(['repro_report', 'suggestion_generation', 'github_issues'])

const entry = (stage, index, postCompletion) => Object.freeze({
  gate: stage,
  stage,
  index,
  post_completion: postCompletion,
})

export const TRACE_PIPELINE = Object.freeze([
  ...STAGE_ORDER.map((stage, index) => entry(stage, index, false)),
  ...POST_COMPLETION_STAGES.map((stage, offset) => entry(stage, STAGE_ORDER.length + offset, true)),
])
