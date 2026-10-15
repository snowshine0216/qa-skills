# Manual offline contract

Public API: `lib/q4-workflow/readiness/workflow/api.mjs`. Logical versions remain
`q4-workflow/v1` and `q4-workflow-evidence/v1`; register payloads use
`q4-readiness/v1` or `q4-observation/v1`, `mode: offline`, `hypothetical: true`.
Inputs are explicit permitted sanitized JSON. Shared store/output safety owns primary
root resolution; temporary roots require the explicit fixture option.

Prerequisites carry owner role, scope, required receipt, status, source/asOf, gaps,
dependencies and forecast. Receipt verification binds source kind/field authority,
coverage, exact evidence digest and explicit review. Staffing/capacity/actual effort,
access lead time and release-owner freeze/RV/GA remain unknown without receipts.
The planning estimate supplies no actual forecast. Oct 16/23/30 are conditional
checkpoints containing completed gates, blockers, displaced work and revised forecast.
Historical comparison readiness is separate from prospective FC readiness.

Observation creation selects `inventoryRef: {id,revisionId,digest}` from the existing
exactly reviewed T12 customer inventory. `declaration` names eligibilityRule,
ruleVersion, identityRule (`underlyingWorkId`), orderRule, orderedUnitIds, declaredAt
and stopRule `{maxWorks:5,elapsedCalendarWeeks:2}`. All inventory units are retained.
The reviewed start event binds the declaration/inventory digests, scope, source,
actual event instant and retained sanitized evidence; `separatelyAuthorized:true`
without matching exact review proof supplies no start anchor. Supplied proof remains
hypothetical, with actual operational authority unverified.

The first five consecutive unique eligible works consume slots regardless of saved
outcome. Attempts/PRs/replays and ineligible units add no slot. Unknown eligibility,
identity or source completeness blocks admission and stays visible. Cutoff is fifth
admission or two elapsed calendar weeks, whichever first. Calendar cutoff recording
requires an explicit injected `--now` instant and retains actual boundary separately
from later recording time. Fewer/zero works are valid feasibility evidence. Preserve
all outstanding states and immutable initial cutoff; later-result events retain sourced
result references and append new snapshots without inventing FC verdicts.

Review accepts an exact result revision/digest with expected current head, reviewer,
actual review time and source key. Correct adds actual time/source/reason and allowed
changes; observation cohort/rules/identity/start/cutoff cannot be retuned. Changed
sources or missing/mismatched retained bytes prevent current promotion; reconcile
explicitly. Exact source replay is a no-op; stale revision/content conflicts fail.

Exports are unsaved/pending-import until verified import readback. Exit codes are
0 successful workflow recording, 1 invalid input/conflict, 2 dependency missing and
3 execution/persistence failure. A zero exit establishes no operational readiness,
actual activation, formal twenty-case/thirty-query evaluation, benefits, enforcement,
prevention, monitoring, sending, Jira mutation or release authority.
