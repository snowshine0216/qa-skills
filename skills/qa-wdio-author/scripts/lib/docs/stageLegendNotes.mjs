// The hand-authored half of qa-wdio-author's stage legend.
//
// Prose lives here; SEQUENCE and COMPLETENESS come from TRACE_PIPELINE, enforced
// by stageLegend.mjs. Plain text (QBT style), not QPO HTML — the dashboard
// registers these notes without flattenNotes/stripMarkup.
//
// Labels are A1–A10, never the stage id. Halt sites are named only on inputs,
// bind, plan, and ci_job.
const frozen = (notes) => Object.freeze(Object.fromEntries(
  Object.entries(notes).map(([stage, entry]) => [stage, Object.freeze(entry)]),
))

export const STAGE_LEGEND_NOTES = frozen({
  init: {
    label: 'A1',
    note: 'Mints output/qa-wdio-author/<FEATURE>/runs/, writes run.json and task.json, and captures operator_request. The feature key is already a CLI argument.',
  },
  inputs: {
    label: 'A2',
    note: 'Resolves Automation environment (printed default u6btx, listed alternate pq2sm), Automation user (no default), and required qa_plan_final.md. Halts as inputs-unconfirmed until those flags are confirmed. Env does not halt. test_progress.md is optional and never a halt.',
  },
  bind: {
    label: 'A3',
    note: 'Binds objects on the Automation environment from a valid --bind-map. Never creates objects. Halts as bind-unconfirmed until a valid map is transcribed.',
  },
  plan: {
    label: 'A4',
    note: 'Writes automation_plan.md in the standing schema. Halts as plan-unconfirmed until --approve-plan matches the digest of those bytes.',
  },
  author: {
    label: 'A5',
    note: 'Writes spec, page-object getters, suite-local objects.js/users.js, and config XML into a skill-managed web-dossier worktree as one stage.',
  },
  local_run: {
    label: 'A6',
    note: 'Runs WDIO locally. Pass/fail is a gate event on this stage. Local-red fails the stage and leaves later rows not_run.',
  },
  pr: {
    label: 'A7',
    note: 'Opens the web-dossier PR against m2021. jenkins-config only if Groovy changed.',
  },
  ci_job: {
    label: 'A8',
    note: 'Prompted once when putting the suite on CI. Does not create the job. Halts as ci-job-unconfirmed until --ci-job names a matching leaf.',
  },
  ci_run: {
    label: 'A9',
    note: 'Triggers web_dossier_ci. Pass/fail is a gate event on this stage. CI-red fails the stage and does not finalize.',
  },
  finalize: {
    label: 'A10',
    note: 'Writes run_report.json plus the durable twin, stamps finalized_at, and points latest. Required for completeness — not post-completion.',
  },
})
