// The hand-authored half of qa-wdio-author's stage legend.
//
// Prose lives here; SEQUENCE and COMPLETENESS come from the generic-v2
// pipeline, enforced by stageLegend.mjs. Plain text (QBT style), not QPO HTML —
// the dashboard registers these notes without flattenNotes/stripMarkup.
//
// Labels are A1–A11, never the stage id. Halt sites are named only on inputs,
// analyze, plan, bind, and ci_job.
const frozen = (notes) => Object.freeze(Object.fromEntries(
  Object.entries(notes).map(([stage, entry]) => [stage, Object.freeze(entry)]),
))

export const STAGE_LEGEND_NOTES = frozen({
  init: {
    label: 'A1',
    note: 'Mints a run directory under output/qa-wdio-author/<FEATURE>/runs/, writes run.json and task.json with the minted run id, and captures operator_request. The feature key is already a CLI argument.',
  },
  inputs: {
    label: 'A2',
    note: 'Resolves a Library environment (alias or validated --env-url), the primary automation user, optional role users, and required qa_plan_final.md. Prefers the QPO sidecar qa_automation_requirements.json next to the plan and falls back to ### E2e-coverage suggestions when the sidecar is absent. Halts as inputs-unconfirmed until those flags are confirmed, and when the sidecar is unparseable or the E2E-table fallback is missing, unparseable, or has zero Library skip: — rows. Env does not halt. test_progress.md is optional and never a halt.',
  },
  analyze: {
    label: 'A3',
    note: 'Repository-aware analysis that drafts the automation contract. May halt as analysis-unconfirmed when the draft cannot be validated.',
  },
  plan: {
    label: 'A4',
    note: 'Promotes a validated contract and writes the human automation plan. Halts as plan-unconfirmed until --approve-plan matches the digest of the canonical contract. --plan-feedback revises the plan and re-enters analyze; it never approves.',
  },
  bind: {
    label: 'A5',
    note: 'Closes only the bindings the approved contract declares. Never creates objects. Halts as bind-unconfirmed until a valid map is transcribed when bindings are required; otherwise closes as not-applicable.',
  },
  author: {
    label: 'A6',
    note: 'Writes the contract-declared WDIO outputs into a skill-managed worktree as one stage.',
  },
  local_run: {
    label: 'A7',
    note: 'Runs WDIO locally. Pass/fail is a gate event on this stage. Local-red fails the stage and leaves later rows not_run.',
  },
  pr: {
    label: 'A8',
    note: 'Opens the authored-repository pull request against the configured base. jenkins-config only if Groovy changed.',
  },
  ci_job: {
    label: 'A9',
    note: 'Prompted once when putting the suite on CI. Does not create the job. Halts as ci-job-unconfirmed until --ci-job names a matching leaf.',
  },
  ci_run: {
    label: 'A10',
    note: 'Triggers the configured CI job. Pass/fail is a gate event on this stage. CI-red fails the stage and does not finalize.',
  },
  finalize: {
    label: 'A11',
    note: 'Writes run_report.json plus the durable twin, stamps finalized_at, and points latest. Required for completeness — not post-completion.',
  },
})
