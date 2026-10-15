# Monthly public contract

`lib/q4-workflow/reporting/monthly/workflow.mjs` exposes run/continue/read/review/
correct/importMonthlyScorecard. These adapters explicitly select the closed
monthly contract; default shared/weekly callers reject monthly records.

Start input: `apiVersion: q4-workflow/v1`, `permitted: true`, kind-scoped opaque
`id` starting `monthly-`, `expectedRevision` (null initially), `sourceKey`,
`actor`, actual `preparedAt`, `asOf`, Shanghai day-one midnight `monthStart`,
exact `inventoryRef` and `sourceRefs` (`id`, `revisionId`, `digest`). The sources
are saved/imported evidence and independent six-goal inventory. Later preparation
uses current expected revision; `changeKind: addendum` labels prior-period updates.

The returned manifest has exact `authoringBinding`, retained projection and source
facts. Resume input names the report/expected revision, unique source key/actor,
actual `adoptedAt`, and `authored` with that exact binding, `monthly` and `detail`
complete Markdown plus SHA-256 (or relative safe artifact path plus digest),
`selectedResults`, `claims`, and `origin` (`kind: supplied|agent-authored`, actor,
actualAt, provenance). Every source selection requires exact reviewed result
identity/digest and decision relevance with explicit known/unknown/NA value.

Monthly semantic rows preserve accepted targets, source-declared baseline/current,
population/numerator/denominator/sample/review/as-of/detail and gaps. Optional
imported `record.metadata.scorecard` facts supply baseline/current/trends/milestones
under the owning inventory review/cutoff/source gates; this opaque metadata adds no
external v1 schema. Importing them independently evaluates no formula/comparability
or attainment. Multiple conflicting declarations stay unknown. Retain all owning
metrics/protocols alongside primary row values, not a synthesized combined score.

Review input binds `id`, `expectedRevision`, result `revisionId`/`digest`, unique
sourceKey, reviewer/actual reviewedAt, action accept|correct|reject|defer, and exact
`sourceSetDigest`, `documentSetDigest`, `requestDigest` binding. Optional owning
`q4-resources/v1` reviewResources retain actual effort and declared allocation.
Monthly effort uses category report-review with no invented weekly burden; sourced
weekly burden keeps its original weekly target. Bare defer supplies no reason or
deadline; supplied reasons are meaningful, correct/reject require them.

Wording correction adds permitted true, actor, recordedAt, original actualAt,
source/reason and complete revised authored documents. It cannot mutate source
facts. A source correction is performed at the owning source, then a new pending
report projection is prepared. Old revisions are read via `read --id ... --revision`.

Import takes API/permission and returned pending export as bundle. Replay is
idempotent; changed payload/source identity, cross-kind/marker mismatches, stale
sources and expected revisions fail or require reconciliation. No save is claimed
without exact readback. Fixture operations use `--fixture-root /absolute/temp`.

CLI modes start/resume/read/review/correct/import wrap the same public operations.
Actual bin invocation works outside cwd; no background model/runtime selector,
source acquisition, sending, Jira mutation, installation or release occurs.
