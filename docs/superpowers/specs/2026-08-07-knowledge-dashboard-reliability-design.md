# Knowledge Dashboard Reliability and Scoped Sync Design

**Date:** 2026-08-07  
**Status:** Approved design; implementation not started  
**Surface:** `tools/knowledge-dashboard`

## Context

The Knowledge Ops console currently exposes four related failures:

1. The authoritative `GET /api/evaluation-promotions` request returns
   `EVALUATION_PERSISTENCE_FAILED` with `Persisted evaluation promotion is
   invalid: promotion digest does not match packet`.
2. That optional evaluation failure is promoted into the Inventory message
   `displayed inventory count is degraded/incomplete`, even though the required
   artifact inventory loaded successfully.
3. Sync history contains release-scoped `26.08` runs, but the UI renders every
   row as an all-source parent with the copy `releases are metadata only` and a
   source counter. The authoritative store contained five runs during diagnosis:
   one all-configured-sources run and four `cqt-feature-qa/26.08` runs.
4. Retrieval feedback is appended to Activity, but Retrieval has no durable
   feedback section and the persisted event does not retain enough selected-result
   context for a useful later review.

The promotion failure is a persisted-schema compatibility defect. The digest
projection was changed to include `latest_replay`, and the replay snapshot was
expanded, while writers continued emitting `schema_version: 1`. Existing valid
records therefore fail the current validator. The relevant current boundaries
are:

- promotion digest projection and writer:
  `tools/knowledge-dashboard/lib/evaluationPromotionModel.mjs:72`
- single-profile promotion validation:
  `tools/knowledge-dashboard/lib/evaluationPromotionValidation.mjs:38`
- global optional-diagnostic confidence calculation:
  `tools/knowledge-dashboard/static/dashboardJobsController.js:78`
- scope-blind Sync row and detail rendering:
  `tools/knowledge-dashboard/static/renderSync.js:7`
- Retrieval results without a feedback ledger:
  `tools/knowledge-dashboard/static/renderRetrieval.js:10`

The absolute path shown in Inventory is resolved dynamically today, not written
as a string literal. This design changes the display contract so the ordinary
Inventory page shows a repository-relative path such as `knowledge/`, while Help
continues to show dynamically resolved absolute provenance.

## Goals

- Load every known valid historical evaluation promotion without rewriting it.
- Reject unknown or tampered promotion evidence without hiding valid siblings.
- Keep Inventory counts complete whenever the required artifact inventory loads.
- Never embed a user-specific repository path in production UI code or fixtures.
- List every discovered release and allow synchronizing one release or all releases.
- Preserve complete release-scoped and all-release run history with truthful labels.
- Make synchronization effect-idempotent while retaining a new audit run per invocation.
- Show retrieval feedback inside Retrieval with its query and selected-result snapshot.
- Preserve Activity as the append-only cross-console event stream.

## Non-goals

- Feedback does not alter retrieval ranking or artifact content.
- Sync does not approve or publish knowledge.
- Historical promotion, decision, feedback, or Activity files are not rewritten.
- Mutating sync operations do not run concurrently.
- The dashboard theme, navigation, and overall visual language do not change.
- The design does not add a new external database or service.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Promotion compatibility | Validate known historical profiles in place; write schema v2 | Rewrite all v1 evidence | High: rewriting changes audit bytes and digest bindings |
| Promotion list failure | Return valid rows plus per-record diagnostics | Fail the whole endpoint | Medium: consumers must understand diagnostics |
| Sync selection | One release selector with `All releases` plus every discovered release | Separate action per source/release tile | Low: primarily presentation and request construction |
| Sync idempotence | New run every time; unchanged effects produce zero writes/downloads and identical digests | Reuse or suppress duplicate runs | High: changes audit-history semantics |
| Feedback context | Persist only the selected result snapshot | Persist the complete ranked result set | Medium: event size and privacy/storage characteristics change |
| Retrieval placement | Integrated ledger beneath results | Separate Feedback subview | Low: read model is shared; presentation can move |
| Knowledge path | Relative in Inventory, absolute in Help | Absolute everywhere | Low: display-only if root confinement remains intact |

## Architecture

The implementation keeps I/O at existing store and HTTP boundaries and adds pure
normalizers for versioned evidence, sync scopes, run presentation, and retrieval
feedback. Existing stores remain append-only. API read models isolate invalid
optional records so one optional domain cannot corrupt Inventory confidence.

```text
Persisted state
  promotion packets/decisions ──> profile validator ──> promotion read model
  sync run directories         ──> run classifier    ──> scoped history model
  feedback JSONL               ──> feedback normalizer ──> Retrieval ledger

Resolved roots ──> confined relative display path ──> Inventory
Release discovery ──> deterministic targets ──> one-release/all-release executor
```

### Module boundaries

- Promotion compatibility owns historical-profile detection, validation, and
  normalized projections. Persistence continues to own bytes only.
- Sync discovery owns available source/release targets. Scope selection filters
  those targets through a pure function before execution.
- Sync execution owns effect-idempotence and durable run attempts. Rendering
  consumes a scope-aware read model rather than inferring layout ad hoc.
- Retrieval feedback persistence owns immutable event context. Rendering consumes
  a dedicated normalized ledger, including legacy entries.
- Root presentation owns the safe relative label. Filesystem consumers continue
  using absolute roots.

## Evaluation promotion compatibility

### Historical profiles

`schema_version: 1` is ambiguous because multiple incompatible writers existed.
The reader recognizes only exact, known profiles from repository history:

1. `v1-full-packet`: the original stable digest over the packet payload with the
   compact four-field `latest_replay` snapshot.
2. `v1-semantic-compact`: the semantic digest excluding `latest_replay`, with the
   compact snapshot. This is the profile observed in authoritative state.
3. `v1-semantic-expanded`: the current semantic digest including the exact expanded
   replay snapshot.

Detection is not permissive fallback. Each profile has exact shape checks and its
own digest function. A record is valid only when one known profile matches its
stored bytes, source filename, definition digest, replay identity constraints
available to that profile, and decision binding.

New packets use `schema_version: 2` and the expanded replay snapshot. The v2 digest
includes the selected replay evidence and definition delta. New decisions bind to
that exact v2 promotion digest.

### Normalized read result

The read model adds non-persisted compatibility metadata:

```json
{
  "evidence_schema": "v1-semantic-compact",
  "promotion": {},
  "decision": {},
  "compatibility": "legacy-valid"
}
```

Legacy replay context may be enriched from the referenced durable replay job only
after the compact packet validates. Enrichment never changes the promotion digest
or persisted packet. A missing enrichment source leaves the legacy projection
readable with an explicit evidence limitation.

### Partial diagnostics

`GET /api/evaluation-promotions` returns HTTP 200 when the store itself is readable:

```json
{
  "promotions": [],
  "diagnostics": [
    {
      "promotion_id": "record-id",
      "code": "INVALID_PERSISTED_PROMOTION",
      "message": "promotion digest does not match a known schema profile"
    }
  ]
}
```

Valid siblings remain available. Store-level failures still return the classified
evaluation error. The Evaluations surface displays record diagnostics; Inventory
does not consume them as count-confidence evidence.

## Inventory confidence and root display

Artifact inventory is a required startup request. Once it succeeds, operator and
status counts are complete for that returned inventory. Optional jobs maintain
independent availability state:

```js
{
  summary: 'available',
  releases: 'available',
  evaluationPromotions: 'degraded',
  glossary: 'available'
}
```

There is no single `countConfidence` derived from unrelated diagnostics. An
optional failure is rendered only in the owning destination or a neutral global
availability notice that makes no claim about artifact counts.

`createDashboardRoots` produces a safe display label by computing the relative
path from `mainRoot` to `knowledgeRoot`, verifying that the result is confined,
normalizing separators, and adding a trailing slash. Inventory normally renders
`knowledge/`. Help continues to render the resolved absolute `knowledge_root` for
operator provenance. Tests use arbitrary roots; no `/Users/<name>/...` literal is
allowed in production UI or browser fixtures.

## Release-scoped and all-release synchronization

### Discovery read model

The non-mutating scan returns every discovered source/release target plus a unique,
deterministically sorted release catalog:

```json
{
  "scanned_at": "2026-08-07T00:00:00.000Z",
  "configured_count": 1,
  "target_count": 3,
  "releases": [
    { "release": "26.06", "target_count": 1, "source_ids": ["cqt-feature-qa"] },
    { "release": "26.07", "target_count": 1, "source_ids": ["cqt-feature-qa"] },
    { "release": "26.08", "target_count": 1, "source_ids": ["cqt-feature-qa"] }
  ],
  "items": []
}
```

The UI selector always begins with `All releases`, followed by every discovered
release. Selecting a release synchronizes that release for every configured source
that exposed it. `All releases` synchronizes every discovered source/release pair.

### Mutation contract

Requests use an exact discriminated shape:

```json
{ "scope": "all-releases" }
```

or:

```json
{ "scope": "release", "release": "26.08" }
```

The server performs fresh discovery under the mutation lock and rejects an unknown
or stale release before reserving a run. Unknown fields remain invalid.

### Run model and legacy classification

New parent runs use a new schema and persist:

- `scope`: `all-releases` or `release`
- `selected_release`: `null` or the requested release
- `targets`: the frozen, sorted source/release target set
- `completed_targets` and `total_targets`
- aggregate writes, downloads, snapshots, blockers, and items

Existing runs are never rewritten. A pure read classifier maps:

- legacy `scope: all-configured-sources` to a legacy all-release parent;
- records with a concrete `source_id` and `release` to release-scoped runs;
- new records directly from their discriminator.

The default history filter is `All scopes`. No client slice hides records. Each row
shows human-readable scope, source/release target count, timestamp, compact status,
and write/download summary. Release rows never show `0/0 sources`. The selected
detail header and retry action use the same classified scope.

### Idempotence invariant

Synchronization is effect-idempotent, not history-deduplicated:

- every accepted invocation creates a new immutable audit run;
- targets are sorted deterministically by source ID and release;
- the same source snapshot and configuration produce identical knowledge and
  artifact digests;
- a repeated unchanged run reports zero content writes and zero downloads;
- an all-release run is the deterministic aggregation of the same release-scoped
  child operations;
- retries retain the logical run ID and add an attempt, processing only eligible
  failed/interrupted targets;
- one mutation lock prevents concurrent sync or evaluation effects.

A second unchanged run that rewrites content, changes resulting digests, downloads
unchanged bytes, or loses the first run from history violates the contract.

## Retrieval feedback ledger

### Persisted event

New retrieval feedback uses a versioned event with the selected result only:

```json
{
  "schema_version": 2,
  "action": "feedback",
  "query": "web history",
  "reviewer": "local-operator",
  "note": "Expected the release history guidance first.",
  "selected_result": {
    "rank": 1,
    "score": 12,
    "artifact_id": "live:domain/example.md",
    "artifact_digest": "sha256:...",
    "title": "MicroStrategy Web history list",
    "path": "domain/example.md",
    "category": "domain",
    "excerpt": "...",
    "matches": [
      { "field": "title", "tokens": ["web", "history"] }
    ]
  }
}
```

The server derives the snapshot from the current owned Retrieval result rather than
trusting arbitrary client fields. The request identifies the query, selected result,
rank, and digest; the server reruns or validates the owned result context before
persisting the normalized snapshot. The snapshot is historical evidence and is not
replaced with live artifact data later.

Existing events containing `query`, `result_id`, and digest remain visible as
legacy entries. Their UI explicitly states `Selected-result snapshot was not
recorded for this legacy feedback`.

### Read model and placement

`GET /api/retrieval-feedback` returns newest-first normalized entries and any
record-level diagnostics. Retrieval owns a `retrievalFeedback` state collection.
After submission, the saved normalized event is inserted immediately and Activity
is refreshed without navigating away.

The approved layout is the integrated ledger beneath Retrieval results:

- default filter: `Current query` when a query is present;
- alternate filter: `All feedback`;
- collapsed row: note, query, reviewer, and timestamp;
- expanded detail: rank, score, title, path, artifact ID, digest, excerpt, and match
  explanation;
- empty and legacy states are explicit;
- Activity continues showing the corresponding append-only event.

## Error behavior

- Unknown/tampered promotion profiles are never silently accepted.
- One invalid promotion is isolated to a record diagnostic.
- Store-level promotion failures remain classified evaluation failures.
- Optional-domain diagnostics do not affect Inventory count claims.
- A stale release selection is rejected before a run directory is reserved.
- A child failure produces a partial parent while retaining successful target output.
- Retry processes only failed/interrupted eligible targets.
- Retrieval displays captured historical context even if the live artifact changes.
- A knowledge display path that escapes `mainRoot` fails closed.

## UX details

- The Sync action label reflects the selector: `Sync all releases` or `Sync 26.08`.
- The history count equals the rendered complete ledger under the active explicit
  filter.
- `awaiting-review` uses a compact, single-line status pill scoped to Sync rows; it
  must not stretch to dominate the row at desktop or mobile widths.
- Scope and status are separate pills.
- Desktop keeps history and detail in the existing split layout. Mobile stacks the
  selector, action, history, and detail without horizontal overflow.
- Retrieval uses the current dashboard typography, colors, surfaces, and interaction
  patterns. This is an information-hierarchy correction, not a visual redesign.

## Testing strategy

TDD is mandatory for each behavior change.

### Promotion compatibility

- Add byte-faithful fixtures for every known historical profile.
- Prove valid v1 packets and their decisions load without byte changes.
- Prove a one-byte semantic modification fails the original digest profile.
- Prove v2 is the only newly written profile.
- Prove one invalid sibling yields a diagnostic while valid rows remain available.

### Inventory and paths

- Prove required artifact counts remain complete when promotion, summary, release,
  or glossary optional reads fail independently.
- Prove owning destinations receive the correct diagnostics.
- Prove arbitrary main roots render a confined `knowledge/` label.
- Scan production UI and browser fixtures for user-specific absolute path literals.

### Sync

- Prove discovery returns all unique releases and deterministic targets.
- Prove one-release scope filters across sources and all-release scope keeps all
  targets.
- Prove exact request validation and stale-release rejection.
- Prove legacy and new history records classify and render truthfully with no slice.
- Run the same fixture snapshot twice and assert two history rows, identical resulting
  digests, and zero writes/downloads on the second run.
- Prove partial aggregation and retry eligibility at target scope.

### Retrieval feedback

- Prove the server persists the agreed selected-result snapshot and rejects a stale
  digest or unowned rank.
- Prove the normalized ledger reads both v2 and legacy events.
- Prove submission updates Retrieval immediately and Activity exactly once.
- Prove reload preserves the ledger and historical snapshot.

### Browser verification

Use Playwright against the real application for desktop and mobile evidence under
`output/playwright/`:

- all release options and both mutation scopes;
- five existing-style history rows visible under `All scopes`;
- truthful legacy and new row labels;
- compact `awaiting-review` status;
- integrated Retrieval feedback ledger, expanded detail, empty state, and legacy state;
- keyboard focus, screen-reader labels, loading/error states, and no overflow.

The final gate runs the focused dashboard unit tests, full `npm test`, and the
changed browser suites. A passing unit suite does not replace visual inspection of
the captured desktop and mobile screenshots.

## Delivery shape

Implementation should be staged so each milestone is independently reviewable:

1. promotion compatibility and diagnostic ownership;
2. root display and Inventory confidence;
3. release discovery, scope contracts, run classification, and idempotence;
4. integrated Retrieval feedback ledger;
5. browser verification, documentation, and regression closure.

