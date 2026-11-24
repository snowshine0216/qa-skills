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
    note: 'Resolves the environment, automation user and optional roles, then freezes the whole supplied plan and reader-materialized text. Arbitrary filenames and layouts are accepted; optional QPO metadata enriches scope. Halts as inputs-unconfirmed only for missing operator fields, unreadable text or source-integrity errors. Env does not halt. --qa-run retains its approved-passed case adapter.',
  },
  analyze: {
    label: 'A3',
    note: 'Repository-aware analysis normalizes all plan requirements with stable source references, then drafts and validates the capability-selected contract. May halt as analysis-unconfirmed for invalid drafts or an explicit planning gap when no cases are automatable; promotes no empty executable contract.',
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
    note: 'Prompted once when putting the suite on CI. Does not create the job. Halts as ci-job-unconfirmed until --ci-job names a matching leaf whose stored Tester is the automation user, unless the authored spec pins its users in a tests/wdio/constants/ module.',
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
