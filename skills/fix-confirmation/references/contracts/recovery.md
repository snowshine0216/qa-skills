# Explicit recovery contract

Recovery operates on `q4-workflow/v1` requests and the existing
`q4-workflow-evidence/v1` record contract. It captures only explicit permitted
supplied input. No arbitrary conversation capture, live execution, entitlement
verification, human review, Jira mutation, stakeholder send or release is implied.

## Public operations

- `exportEvidence(request)` in `lib/q4-workflow/recovery/export.mjs` creates a
  reviewable pending export of one explicit append request. It performs no store
  I/O and reports `save.status=unsaved`, `verified=false`.
- `exportSuppliedInput(input, {clock, source})` in the skill's recovery domain
  captures validated supplied FC intake without executing checks. Skill/run links
  are optional. Historical time, effort, usage and missing facts stay unknown.
  The predecessor and revision remain explicitly unknown until reconciled.
- `reconcileEvidence(request, {store})` reads the exact identity and validates
  source/revision lineage. A ready disposition is still unsaved. Unknown lineage
  and duplicate candidates require an explicit source-bound decision.
- `importEvidence(request, {store, evidenceReader})` validates one immutable
  pending revision, reconciles current lineage, inspects retained evidence,
  appends through the existing atomic store, then independently reads back the
  exact revision/envelope/snapshot and byte digest. It acknowledges saved work
  only after that match.

The standalone CLI exposes these operations:

```sh
node skills/fix-confirmation/scripts/recovery.mjs export --input /absolute/request.json
node skills/fix-confirmation/scripts/recovery.mjs reconcile --input /absolute/request.json
node skills/fix-confirmation/scripts/recovery.mjs import --input /absolute/request.json
```

`--fixture-root` injects an isolated scratch root for store operations; its
`records/` subtree is the existing store boundary. `--evidence-root` binds file
references to their permitted owning root. Default persistence resolves the
primary checkout through existing output/run-trace helpers. Managed roots,
traversal and escaping links retain the store's refusal semantics. Export does
not create a store.

Requests always include `apiVersion: "q4-workflow/v1"` and `permitted: true`.
A generic export supplies `append` with `id`, `kind`, `expectedRevision`,
`sourceKey`, `actor`, `recordedAt` and `payload`. An FC supplied-input export
instead supplies the manual FC intake fields. Import/reconcile supplies `bundle`.
No permission boolean is proof of actual OS/connector entitlement.

## Pending bundle and original identities

A known-lineage pending bundle contains `schema`, `disposition: "pending-import"`,
`id`, `kind`, `expectedRevision`, `sourceKey`, `actor`, `recordedAt`, `revision`
and `snapshot`. This is the same bundle emitted by FC append failure. A single
revision is imported atomically; a missing predecessor returns
`MISSING_PREDECESSOR`. Recovery does not recreate or incrementally publish an
absent history chain as if it were an atomic complete-history import.

The intended revision must exactly match the existing append contract's
canonical snapshot, request and envelope digests, revision ID and predecessor.
Import retains original work/attempt/revision/source identities, original actor
and original recording instant. Replacing them with import-time metadata would
change the revision identity and is refused. Recording/extraction/import time
never substitutes for unknown historical event time.

Exact source/request replay is a no-op, including when a later head exists.
Changed source bytes, conflicting explicit identity, stale lineage or a busy
store returns a typed conflict without replacing prior history. Changed FC
target/environment/configuration, material scope, checks, symptom or expected
behavior requires related work; importing it cannot silently rewrite the same
explicit work identity.

An unknown-lineage supplied export uses explicit unknown values for
`expectedRevision` and `revision`. Import returns `LINEAGE_UNVERIFIED` until a
fresh exact store read and explicit reconciliation establish the boundary.
Existing/resumed work must be reread and recovered through its saved lineage;
unknown intake cannot overwrite it.

## Duplicate reconciliation

Optional `candidates` is an explicitly supplied independent candidate census;
items contain `id`, `source` and `reason`. Its completeness is not inferred.
An existing explicit work/source identity is checked first. A new identity with
uncertain candidates returns `AMBIGUOUS_DUPLICATE`, zero saved contribution and
`reconciliation.binding` for the exact bundle/candidate set.

An explicit decision supplies `resolution` with that `binding`, `actor`, actual
`recordedAt`, `source`, `reason` and action `keep-separate`. An unknown-lineage
bundle uses action `new-work` after an absent-identity read; the binding also
covers the unknown bundle/candidate set and absence. Changed inputs invalidate
that decision (`STALE_RECONCILIATION`). Decisions cannot override source/identity
collisions, stale revisions or changed-target rules. No heuristic merge by Jira
key or a new actor string establishes reconciliation authority.

Reconciliation decisions are returned as request-bound receipts; this operation
does not manufacture a human review or a separate durable decision event.
Retain the explicit request/receipt with the owning workflow evidence when the
operator needs the reconciliation audit. The original imported revision remains
byte-identical.

## Source integrity, safety and counts

Source receipts preserve complete, partial, denied, unavailable, failed,
not-read and not-applicable distinctly. Supplied snapshots support only their
contained facts. Unknown source history/version/as-of stays unknown. Denied and
unavailable store failures return distinct safe receipts; raw exceptions are
not copied into responses. Missing evidence retains an integrity limitation;
saved import never creates reviewed confirmation (`verifiedConfirmation=false`).

Credential-bearing/restricted content and unsanitized retained bytes are refused
before export or append. Sanitized content must match its retained hash unless
an explicit invalid-integrity limitation is already recorded. Evidence changes
cannot be sanitized or rehashed silently to upgrade an old claim. Unsafe owning
references are rejected; inaccessible/missing/mismatched references preserve
limitations and owning-root boundaries.

`capture.savedContribution=0` and `pendingImport=true` describe an unimported or
unacknowledged pending revision. Successful verified import contributes one
new imported capture; replay contributes zero. These are operation deltas, not
a complete-work count or eligible denominator. Aggregate consumers must dedupe
stable work identity and keep independent eligible omissions visible. The
presence of a completed verdict in an unsaved export is not durable saved work.

Exit 0 means the requested recovery operation completed under its disposition;
an export or ready reconciliation is still unsaved. Exit 1 denotes contract or
reconciliation/conflict input; 2 missing dependency; 3 execution/persistence or
readback failure. Offline fixture success makes no actual source/principal,
customer outcome, human-review or release claim.
