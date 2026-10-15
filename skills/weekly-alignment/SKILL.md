---
name: weekly-alignment
disable-model-invocation: true
description: Prepare source-bound weekly alignment and shared evidence Markdown drafts for exact review.
version: 0.1.0
command: bash skills/weekly-alignment/scripts/run.sh
---

# Weekly alignment

Run this skill only when explicitly invoked. It consumes selected saved sources
and an independent six-goal inventory; source records remain the results store.
Read [the manual contract](references/contracts/manual.md) for request examples,
exact binding, error handling and review.

Invoke `bin/qa-skills run weekly-alignment start --input /absolute/request.json`.
The public workflow saves an awaiting-authoring checkpoint, retains the source
projection and prints `SPAWN_MANIFEST: <path>`. Present its gaps, partial-period
status and saved revision. This checkpoint does not mean a report was generated.

Read the manifest's canonical `requests[].dispatch.args.task`. Author the final
weekly and Outcome and Evidence Record Markdown yourself, or dispatch through
the calling orchestrator's applicable authorized role. Preserve its visible fact
rows, source links, mandatory sections and claim limits. Choose up to three
decision-relevant reviewed results; retain the whole adverse and missing census.
Do not substitute generic stub materialization. Product code never launches a
model or selects a runtime.

Supply both complete documents, actual byte digests, the exact authoring binding
and honest origin/provenance/time in a resume bundle. Explicit supplied documents
are accepted without claiming a model dispatch. Invoke `resume --input <bundle>`;
the command rereads saved sources and adopts the pair verbatim into an immutable
draft. Missing/stale output stays pending or requires reconciliation. Re-enter
from saved identity/revision and retained artifacts after interruption.

Show the exact report/source/document binding and one material-change review
batch. Reuse unchanged reviewed source facts. Offer accept/correct/reject/defer
through `review --input <review-bundle>`; a bare deferral is valid, supplied
reasons must be meaningful, and correction/rejection require reasons. Use
`correct` for explicitly authored wording revisions; source facts are corrected
at their owning source before preparing a new pending report.

Asia/Shanghai week is Monday 00:00 through excluding next Monday 00:00. Friday
16:00 is week-to-date/partial. Preserve actual event, extraction, preparation,
adoption and review times; later weekend/prior-period evidence gets a labeled
addendum. Unknown timing and membership cannot establish all-clear or coverage.

Keep all six goals, negative/pending/rejected/stale/interrupted/no-output/
uncaptured/unknown populations, zero/unknown/not-applicable/no-qualifying values,
conditional measures, and owning resource deduplication visible in both drafts.
Source declarations remain declarations; incomplete costs are partial, rated
costs calculated or estimated, and unknown bills/effort/benefit remain unknown.
Preserve inherited customer, quality, reference/access, training, CI, feedback
and prevention gates. The ten-minute weekly review target never waives proof.

Draft review is separate from human send, acknowledgment, usefulness/action,
FC success, customer recovery and attainment. No source acquisition, scheduling,
Jira mutation, sending, operational activation or release is performed.

Durable artifacts resolve the primary checkout's
`output/q4-workflow-evidence/2026-q4/`; managed clones are scratch. Tests may inject
an isolated `--fixture-root`. Failed persistence returns an unsaved same-contract
export; explicitly `import` it after reconciliation, never call it saved before
verified readback. Exit 0 means workflow success under its actual phase, 1 input
error/reconciliation, 2 missing dependency, and 3 execution/persistence failure.
