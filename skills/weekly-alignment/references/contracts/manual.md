# Manual request and exact review

The public JavaScript seam is `lib/q4-workflow/reporting/weekly/workflow.mjs`:
`runWeeklyAlignment`, `continueWeeklyAlignment`, `readWeeklyAlignment`,
`reviewWeeklyAlignment`, `correctWeeklyAlignment`, `importWeeklyAlignment`.
Dependencies inject the generic evidence store and optional evidence reader.
The CLI wraps these operations; it never acquires sources or dispatches a model.

`start --input <JSON>` takes `apiVersion: q4-workflow/v1`, `permitted: true`,
opaque `id`, `expectedRevision` (null initially), `sourceKey`, `actor`,
`preparedAt`, `asOf`, Monday-midnight `weekStart`, `inventoryRef` and
`sourceRefs`. Each exact reference has `id`, `revisionId`, `digest`. The
inventory must be a valid independently sourced six-goal inventory. Optional
`proposalContext` distinguishes proposals from agreed priorities; later
`changeKind: addendum` labels weekend/prior-period contributions.

The returned checkpoint contains `authoringBinding`, `projection`, `requestDigest`
and canonical manifest. All proposal/review/result/source facts remain bounded
by the saved source snapshots. A successful source read with no qualifying
events differs from partial/denied/unavailable/failed/not-read/not-applicable.

`resume --input <JSON>` takes API version/permission, report `id`, exact
`expectedRevision`, unique `sourceKey`, `actor`, `adoptedAt` and `authored`:

```json
{
  "binding": "copy the complete returned authoringBinding object",
  "weekly": { "markdown": "complete authored Markdown", "sha256": "actual byte digest" },
  "detail": { "markdown": "complete authored Markdown", "sha256": "actual byte digest" },
  "selectedResults": [],
  "claims": [],
  "origin": {
    "kind": "supplied",
    "actor": "actual author reference",
    "provenance": "actual supplied-document source",
    "actualAt": "actual offset-bearing instant"
  }
}
```

`binding` above represents an object, not that explanatory string. Documents
can instead provide `path` relative to the retained authoring artifact root,
with actual `sha256`; traversal/symlinks are rejected. The document pair,
origin and all binding bytes are retained. Replayed source keys are idempotent;
different content under an existing source key conflicts.

Selected results name exact reviewed `id`, result `revisionId`, `digest`,
meaningful `decisionRelevance`, and explicit known/unknown/not-applicable `value`.
At most three; confirmed FC needs owning exact-target proof. Supported metric
claims are only `source-declared-measure` with exact goal/metric/value binding;
import/review does not establish attainment or independently verify formulas.

`read --id <ID> [--revision <saved-head>]` retains current/historical distinction.
`review --input <JSON>` takes `id`, `expectedRevision` (current head), result
`revisionId`, result `digest`, `sourceKey`, `reviewer`, actual `reviewedAt`,
`action: accept|correct|reject|defer`, and the returned exact `binding`
(`sourceSetDigest`, `documentSetDigest`, `requestDigest`). Reason is optional
for accept/defer; supplied values must be meaningful, and correct/reject require
it. Optional `revisitAt` must follow review time. Deferral is not acceptance.

Optional `reviewResources` is an owning `q4-resources/v1` envelope for actual
report-review effort/usage and declared allocation. Its source/unit identities
remain unchanged across the paired views. Omission becomes explicit unknown,
never zero; the public read retains the ledger and projects it with the existing
resource API. An over-target measured review remains over target with no waiver.

`correct --input <JSON>` takes those report bindings plus `permitted: true`,
`actor`, `recordedAt`, original `actualAt`, correction `source` and `reason`,
and an explicitly revised `authored` pair. It cannot edit source facts or accept
a changed source implicitly. New wording is pending, older acceptance historical.

`import --input <JSON>` takes API version/permission and the returned pending
export as `bundle`. The generic recovery boundary validates identity, lineage,
sanitization and readback. Missing/stale sources/evidence still limit review.

Fixtures use `--fixture-root /absolute/temp-root`; no fixture output is an
operational result, live access proof or model-dispatch receipt. Actual bills,
customer recovery, send/ack/usefulness, capacity/calendar and deferred campaigns
remain unknown without their independent sources.
