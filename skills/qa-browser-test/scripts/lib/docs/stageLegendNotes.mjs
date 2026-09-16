// The hand-authored half of qa-browser-test's stage legend — the counterpart to
// qa-plan-orchestrator's lib/docs/phaseLegendNotes.mjs.
//
// Prose lives here; SEQUENCE and COMPLETENESS come from TRACE_PIPELINE, enforced
// by stageLegend.mjs. That split is the whole point: a new pipeline stage cannot
// silently go undocumented, because buildStageLegendRows throws until someone
// writes it a note — and a note cannot outlive its stage either.
//
// WHY THESE EXIST AT ALL. The run-trace dashboard labels a phase row by its
// stage id when a skill registers no notes (viewModel.mjs's
// `label: note?.label || stage.stage`). That is honest but mute: `repro_report`
// rendered not_run with nothing to say why, while qa-plan-orchestrator's
// phase4c rendered "conditional, exhaustive mode only". The note is what the
// dashboard puts beside a row, so every post-completion note states its own
// not-run reason rather than leaving the reader to infer one.
//
// PLAIN TEXT, NOT HTML. qa-plan-orchestrator's notes are HTML fragments because
// they are spliced into an HTML card, and skillRegistry.mjs strips that markup
// back out before the dashboard renders it through textContent. There is no such
// card here — the generated doc is markdown — so these are written as the text a
// reader actually sees, and no stripping step stands between the two.
//
// Labels are SHORT (S1-S11, PC1-PC3) for the same reason qa-plan-orchestrator's
// are P0/P4a: the label shares a phase-ledger row with the stage id, and a label
// that merely repeats a 24-character stage id costs a column and says nothing.
// Frozen entry-deep, not just at the top level: the dashboard's skill registry
// hands this object straight to the view model, and a shallow freeze would still
// let a reducer rewrite one stage's note in place.
const frozen = (notes) => Object.freeze(Object.fromEntries(
  Object.entries(notes).map(([stage, entry]) => [stage, Object.freeze(entry)]),
))

export const STAGE_LEGEND_NOTES = frozen({
  init: {
    label: 'S1',
    note: 'mints the run identity and writes the run\'s own state — task.json, run.json, context/environment.json — and captures the operator\'s verbatim request into run.json when one was passed. Every later stage resolves the run through what this stage wrote.',
  },
  dependency_classification: {
    label: 'S2',
    note: 'reads the QA plan and spawns qa-dep-classifier to name every file and object that must exist before execution can start. Its output is staged under .staging/objects-to-create/, not the run root.',
  },
  profile_collection: {
    label: 'S3',
    note: 'collects the browser/user profiles the run will drive. Declares no run-dir artifacts on purpose: it writes into the profile REGISTRY, which lives outside the run directory.',
  },
  test_objects_manifest: {
    label: 'S4',
    note: 'builds one human-reviewable row per fixture alias (bound scenarios, access mode, inventory candidates, decision) before any browser work. Optional outputs: a skip writes nothing when objects_to_create is absent or a downstream stage has already started.',
  },
  test_plan: {
    label: 'S5',
    note: 'uses v1/v2 agent dispatch to turn the QA plan into browser-executable steps; v3 deterministic projection instead validates and freezes the execution contract, then projects scenario counts with 0 LLM calls expected.',
  },
  review: {
    label: 'S6',
    note: 'uses v1/v2 agent dispatch for qualitative plan review; v3 deterministic integrity review instead runs rollout and frozen-manifest gates with 0 LLM calls expected.',
  },
  user_plan_approval: {
    label: 'S7',
    note: 'pauses for a human to approve the plan, or records operator_gate_skipped with the accepted snapshot hash when --skip-confirm is active. A pause here is a normal state, not a stall.',
  },
  object_creation: {
    label: 'S8',
    note: 'uses agent_dispatch with creator-call records for inventory gaps; when inventory satisfies every object, records inventory_reuse_skipped instead. Created objects live in the environment rather than the run directory.',
  },
  execution: {
    label: 'S9',
    note: 'the run\'s expensive stage: dispatches one subagent per scenario unit into scenarios/<unit-id>/. Traced at unit grain, so a stage row here summarises dozens of calls and the per-unit rows carry the detail.',
  },
  knowledge_save: {
    label: 'S10',
    note: 'persists durable findings into the strategy-test tree that run.json\'s strategy_test_run_dir points at. A SKIPPED knowledge_save means the run captured nothing reusable, and the final report says so at the top.',
  },
  final_report: {
    label: 'S11',
    note: 'spawns qa-run-summarizer to write final_report.md — the one output whose absence this stage itself treats as failure — plus the run\'s cost report. Reaching this stage is what makes the run complete.',
  },
  repro_report: {
    label: 'PC1',
    note: 'post-completion: dispatched after final_report, and only when the run has failed or blocked scenarios to re-verify. not_run here means nobody asked for a re-verification dossier — never that the run is incomplete.',
  },
  suggestion_generation: {
    label: 'PC2',
    note: 'post-completion: dispatched after final_report to write improvement_suggestions.md from the run\'s own cost report and lessons. not_run means the run ended without asking for suggestions.',
  },
  github_issues: {
    label: 'PC3',
    note: 'post-completion: dispatched after final_report to file the run\'s triaged product defects. It brackets no lifecycle events, so it contributes no attempt rows in either channel even when it does run.',
  },
})
