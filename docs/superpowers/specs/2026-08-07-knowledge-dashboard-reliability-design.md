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

1. `v1-full-packet`: SHA-256 over the entire packet after removing only
   `promotion_digest`, using the historical recursive serializer that sorts object
   keys lexically and preserves array order. `latest_replay` has exactly
   `run_id`, `passed`, `result_digest`, and `ended_at`.
2. `v1-semantic-compact`: SHA-256 using the benchmark `stableStringify` over exactly
   `draft_id`, `definition_digest`, the optional `base_case_id` plus
   `base_case_digest` pair, `target_suite`, `replay_ids`, and `definition_delta`.
   It excludes `latest_replay`; the stored replay snapshot is the same compact
   four-field shape. This is the profile observed in authoritative state.
3. `v1-semantic-expanded`: SHA-256 using `stableStringify` over the same semantic
   fields plus an exact expanded `latest_replay` containing `run_id`, `request_id`,
   `definition_origin`, `case_id`, `draft_id`, `suite`, `definition_digest`,
   `base_case_id`, `base_case_digest`, `retry_of`, `status`, `passed`,
   `result_digest`, `case_count`, `mutation_count`, `network_attempts`, and
   `ended_at`.

All v1 packets have exactly these top-level keys: `schema_version`, `promotion_id`,
`request_id`, `draft_id`, `case_id`, `definition_digest`, the optional base-case
pair, `target_suite`, `replay_ids`, `latest_replay`, `definition_delta`, `actor`,
`created_at`, and `promotion_digest`. `definition_delta` has exactly `kind`,
`current`, and `proposed`. Unknown keys, a half-present base-case pair, duplicate or
unsorted `replay_ids`, or a replay shape from another profile invalidates the
record before digest comparison.

Detection is not permissive fallback. Each profile has exact shape checks and its
own digest function. All structurally applicable profiles are evaluated without
short-circuiting. A record is valid only when exactly one profile matches its stored
digest, source filename, definition digest, replay identity constraints available
to that profile, and decision binding. Zero matches produces
`INVALID_PERSISTED_PROMOTION`; more than one produces
`AMBIGUOUS_PROMOTION_SCHEMA`. Neither condition is silently normalized.

New packets use `schema_version: 2` and the expanded replay snapshot. The v2 digest
uses `stableStringify` over the literal `schema_version: 2` plus the exact
v1-semantic-expanded projection. Including the version prevents a v2 packet from
sharing digest semantics with an ambiguous v1 profile. New decisions bind to that
exact v2 promotion digest.

### Normalized read result

The read model adds non-persisted compatibility metadata:

```json
{
  "evidence_schema": "v1-semantic-compact",
  "promotion": {},
  "decision": {},
  "compatibility": "legacy-valid",
  "replay_evidence": {
    "source": "replay-store",
    "limitation": null
  }
}
```

Legacy replay context may be enriched from the referenced durable replay job only
after the compact packet validates. Enrichment never changes the promotion digest
or persisted packet. `replay_evidence.source` is one of `packet`, `replay-store`, or
`unavailable`. When unavailable, `limitation` is the stable string
`Referenced replay evidence is unavailable; compact promotion evidence remains
valid.` Otherwise `limitation` is `null`. The Evaluations UI displays a limitation
without treating the promotion as corrupt.

### Partial diagnostics

`GET /api/evaluation-promotions` returns HTTP 200 when the store itself is readable:

```json
{
  "promotions": [],
  "diagnostics": [
    {
      "promotion_id": "record-id",
      "source_id": "record-id",
      "code": "INVALID_PERSISTED_PROMOTION",
      "message": "promotion digest does not match a known schema profile"
    }
  ]
}
```

Valid siblings remain available. Store-level failures still return the classified
evaluation error. The Evaluations surface displays record diagnostics; Inventory
does not consume them as count-confidence evidence. If a malformed record has no
valid `promotion_id`, diagnostics set `promotion_id` to `null` and identify it with
the confined filename stem in `source_id`.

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
path from the canonical `realpath(mainRoot)` to `realpath(knowledgeRoot)`, verifying
that the result is confined, normalizing platform separators to `/`, and adding a
trailing slash. Inventory normally renders `knowledge/`. Identical canonical roots
render `./`. A lexical or symlink escape fails startup with
`ROOT_OUTSIDE_REPOSITORY`; a missing root preserves the lexical confinement check
and surfaces the underlying missing-root diagnostic instead of resolving through a
different path. Help continues to render the resolved absolute `knowledge_root` for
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
  "items": [
    {
      "target_key": "cqt-feature-qa::26.06",
      "source_id": "cqt-feature-qa",
      "release": "26.06",
      "page_id": "1001",
      "title": "26.06 Feature QA Summary",
      "state": "changed"
    },
    {
      "target_key": "cqt-feature-qa::26.07",
      "source_id": "cqt-feature-qa",
      "release": "26.07",
      "page_id": "1002",
      "title": "26.07 Feature QA Summary",
      "state": "unchanged"
    },
    {
      "target_key": "cqt-feature-qa::26.08",
      "source_id": "cqt-feature-qa",
      "release": "26.08",
      "page_id": "1003",
      "title": "26.08 Feature QA Summary",
      "state": "changed"
    }
  ]
}
```

`target_count` always equals `items.length`. `source_id` and `release` must be
non-empty strings of at most 128 characters. `target_key` is the unique
`${encodeURIComponent(source_id)}::${encodeURIComponent(release)}` identity, so a
literal `::` inside either component cannot collide. Duplicate target keys fail discovery with
`DUPLICATE_SYNC_TARGET`; they are never silently collapsed. Items are sorted by
`source_id`, then release, then numeric/string `page_id`, then `title`.

Each release entry's `source_ids` is unique and sorted ascending by Unicode code
point. Release comparison tokenizes consecutive ASCII digits and non-digits. Numeric
tokens compare by integer value and then original width; non-digit tokens compare
by lowercase Unicode code point and then original code point. This makes `26.9`
sort before `26.10` without locale dependence. `state` is `changed` or `unchanged`
relative to the latest completed run for that exact target. A target with no prior
completed run is `changed`.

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

Each target also has one `target_result` with `target_key`, `source_id`, `release`,
`status`, `snapshot_id`, `counts`, `retry_eligible`, and `resume_eligible`.
Target-result statuses are `queued`, `running`, `awaiting-review`, `partial`,
`failed`, or `interrupted`. `completed_targets` counts every terminal target result
(`awaiting-review`, `partial`, `failed`, or `interrupted`) regardless of outcome;
successful results can be derived by counting `awaiting-review` target results.

Parent active state follows the latest attempt lifecycle rather than an ambiguous
mix of child states: while the latest attempt is `queued`, the parent is `queued`;
after that attempt starts and until it ends, the parent is `running`, regardless of
how many child targets remain queued or have completed. If the attempt stops before
every frozen target has a terminal result, the parent and attempt become
`interrupted`. Once every target is terminal, aggregation is total and deterministic:

- all `awaiting-review` -> `awaiting-review`;
- all `failed` -> `failed`;
- every other combination containing `partial`, `failed`, or `interrupted` ->
  `partial`.

Existing runs are never rewritten. A pure read classifier maps:

- legacy `scope: all-configured-sources` to a legacy all-release parent;
- records with a concrete `source_id` and `release` to release-scoped runs;
- new records directly from their discriminator.

The default history filter is `All scopes`. The API and client return/render the
complete local ledger; neither applies an implicit limit. Rows are ordered by
`created_at` descending and then `run_id` descending as a stable tie-breaker. Each row
shows human-readable scope, source/release target count, timestamp, compact status,
and write/download summary. Release rows never show `0/0 sources`. The selected
detail header and retry action use the same classified scope.

### Idempotence invariant

Synchronization is effect-idempotent, not history-deduplicated:

- every accepted **start** creates a new run directory and immutable `run_id`;
- targets are sorted deterministically by source ID and release;
- the same source snapshot and configuration produce identical knowledge and
  artifact digests;
- a repeated unchanged run reports zero content writes and zero downloads;
- an all-release run is the deterministic aggregation of the same release-scoped
  child operations;
- resume/retry is not a new start: it retains the logical `run_id`, freezes the
  original target set, and adds an attempt journal entry;
- one mutation lock prevents concurrent sync or evaluation effects.

A second unchanged run that rewrites content, changes resulting digests, downloads
unchanged bytes, or loses the first run from history violates the contract.

Run state uses the existing crash-recovery pattern: `run.json` is an atomically
replaced current snapshot, while `events.jsonl` and the `attempts` array are the
durable audit trail. “Append-only” describes journals and evidence events, not the
derived `run.json` snapshot.

### Resume and retry contract

Existing endpoints remain:

- `POST /api/sync-runs/:runId/resume` with exact body `{}`;
- `POST /api/sync-runs/:runId/retry-failed` with exact body `{}`.

Both return HTTP 202 with the updated run snapshot. They never perform fresh
release discovery and never add a target that was not frozen by the original start.
Each attempt has exactly `attempt_id`, `mode`, `status`, `started_at`, `ended_at`,
`error`, and `target_keys`. `mode` is `start`, `resume`, or `retry-failed`.
Attempt status is one of `queued`, `running`, `awaiting-review`, `partial`, `failed`,
or `interrupted` and equals the parent outcome when the attempt ends.

`resume` is allowed only when the run or at least one target is `interrupted` and
processes targets whose `resume_eligible` is true. `retry-failed` is allowed only
for target results in `partial`, `failed`, or `interrupted` with `retry_eligible`
true. Successful `awaiting-review` targets are carried forward without execution.
No eligible target returns HTTP 409 `NO_ELIGIBLE_SYNC_TARGETS`. An active run or
held mutation lock returns HTTP 409 `ACTIVE_SYNC_OPERATION`.

## Retrieval feedback ledger

### Persisted event

New retrieval feedback uses a versioned event with the selected result only:

```json
{
  "schema_version": 2,
  "request_id": "ecb2e777-58e7-4d9b-b4a2-93d69f627f3f",
  "event_id": "feedback:ecb2e777-58e7-4d9b-b4a2-93d69f627f3f",
  "created_at": "2026-08-07T00:00:00.000Z",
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

The exact write contract is:

```http
POST /api/retrieval-feedback
Content-Type: application/json
```

```json
{
  "request_id": "ecb2e777-58e7-4d9b-b4a2-93d69f627f3f",
  "query": "web history",
  "limit": 5,
  "rank": 1,
  "result_id": "live:domain/example.md",
  "result_digest": "sha256:...",
  "reviewer": "local-operator",
  "note": "Expected the release history guidance first."
}
```

No other keys are accepted. `request_id` is a UUID, `query` is 1–2,000 trimmed
characters, `limit` is one of 3, 5, 10, or 20, `rank` is an integer from 1 through
`limit`, `reviewer` is 1–128 characters, and `note` is 1–4,000 trimmed characters.

The server deterministically reruns `retrieveInventory` with the submitted query and
limit, selects `results[rank - 1]`, and verifies both artifact ID and digest. It never
accepts client-supplied title, score, path, excerpt, category, or matches. A mismatch
returns HTTP 409 `RETRIEVAL_RESULT_STALE`; the UI retains the note and prompts the
operator to rerun the query. The validated server result becomes the immutable
snapshot and is never replaced with live artifact data later.

HTTP 201 returns a normalized `{ disposition: "created", feedback,
activity_event }`; an idempotent replay returns HTTP 200 with `disposition:
"existing"` and the same identifiers.

### Exactly-once side effects and recovery

A retrieval-feedback request store uses the existing request-claim pattern. The
request record binds `request_id` to the canonical effect digest and stable
`feedback_event_id` plus `activity_event_id`. For a new request, the server validates
the rerun result before creating the claim. The claim then stores the canonical
client effect, complete server-derived selected-result snapshot, stable
`created_at`, and complete feedback and Activity event payloads. Under the request
mutex:

1. load an existing claim, or validate retrieval and persist a complete new claim;
2. append the feedback event idempotently by stable event ID;
3. append the Activity event idempotently by stable event ID;
4. mark the request effects complete.

A crash after either append is recovered by the same `request_id`; existing effects
are detected and only the missing effect is written from the claim. Recovery never
reruns retrieval and therefore cannot change the claimed snapshot or timestamp.
Reusing a request ID with a different canonical client effect returns HTTP 409
`REQUEST_ID_CONFLICT`. This makes `Activity exactly once` testable without pretending
two JSONL appends are atomic.

Existing events containing `query`, `result_id`, and digest remain visible as
legacy entries. Their UI explicitly states `Selected-result snapshot was not
recorded for this legacy feedback`. A valid legacy entry must contain non-empty
`event_id`, `created_at`, `query`, `reviewer`, and `note`, plus `result_id` (or the
equivalent `artifact_id`) and artifact digest. It normalizes to `schema_version: 1`,
`request_id: null`, the original reviewer/note/query/identity fields,
`selected_result: null`, `legacy: true`, and the stable limitation string. A legacy
record missing any required field is excluded from entries and emitted as a
record-level diagnostic; values are never invented.

### Read model and placement

`GET /api/retrieval-feedback` returns this exact envelope:

```json
{
  "entries": [
    {
      "schema_version": 2,
      "event_id": "feedback:ecb2e777-58e7-4d9b-b4a2-93d69f627f3f",
      "request_id": "ecb2e777-58e7-4d9b-b4a2-93d69f627f3f",
      "created_at": "2026-08-07T00:00:00.000Z",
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
      },
      "legacy": false,
      "limitation": null
    }
  ],
  "diagnostics": []
}
```

It returns the complete local ledger ordered by `created_at` descending and then
`event_id` descending. It applies no hidden limit; the client applies no slice. A legacy entry
uses its original `created_at`, `selected_result: null`, `legacy: true`, and the
stable limitation string defined above. Each diagnostic has exactly `source_id`,
nullable `event_id`, `code`, and `message`. Retrieval owns a `retrievalFeedback`
state collection.

For example, a valid normalized legacy entry is:

```json
{
  "schema_version": 1,
  "event_id": "feedback:legacy-id",
  "request_id": null,
  "created_at": "2026-08-06T21:57:11.366Z",
  "query": "web history",
  "reviewer": "local-operator",
  "note": "Expected a different result.",
  "selected_result": null,
  "legacy": true,
  "limitation": "Selected-result snapshot was not recorded for this legacy feedback"
}
```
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
- One or more child failures produce a `partial` parent while retaining successful
  target output; if every frozen target fails, the parent is `failed`.
- Retry processes only eligible `partial`, `failed`, or `interrupted` targets.
- Retrieval displays captured historical context even if the live artifact changes.
- A knowledge display path that escapes `mainRoot` fails closed.

The HTTP and UI outcomes for boundary failures are fixed:

| Condition | HTTP/code | Mutation | UI behavior |
|---|---|---|---|
| Sync/evaluation lock held | 409 `ACTIVE_SYNC_OPERATION` | None | Preserve selector/history; show retryable inline error |
| Release discovery fails | 502 `SYNC_DISCOVERY_FAILED` | No run reserved | Preserve previous scan/history; show source-scoped diagnostic |
| Discovery returns a duplicate target identity | 502 `DUPLICATE_SYNC_TARGET` | No run reserved | Preserve previous scan/history; identify the duplicate source/release target |
| Discovery returns zero targets | 409 `NO_SYNC_TARGETS` | No run reserved | Disable Sync action and explain that no releases were discovered |
| Selected release disappears | 409 `STALE_RELEASE_SCOPE` | No run reserved | Retain selection and request a rescan |
| Parent has at least one failed child but not all targets failed | Start remains 202; later GET is 200 with `partial` | Successful targets retained | Show failed targets and enable retry when eligible |
| Sync retry has no eligible target | 409 `NO_ELIGIBLE_SYNC_TARGETS` | None | Keep run detail open; explain why retry is unavailable |
| Feedback field/size is invalid | 400 `INVALID_RETRIEVAL_FEEDBACK` | None | Keep dialog note and focus the invalid field |
| Feedback result no longer matches | 409 `RETRIEVAL_RESULT_STALE` | None | Keep note; prompt operator to rerun query |
| Feedback request ID conflicts | 409 `REQUEST_ID_CONFLICT` | None | Keep note and report the conflict |
| One feedback ledger record is invalid | GET remains 200 with diagnostic | None | Valid entries render; diagnostic is scoped to Retrieval |

All query, note, title, path, excerpt, match, release, and diagnostic strings are
rendered through the existing HTML escaping boundary. The server stores at most 240
characters of normalized result excerpt and only server-derived match fields/tokens.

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
- Prove encoded target identities cannot collide, natural release ordering places
  `26.9` before `26.10`, and a first-seen target is `changed`.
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
- Prove request replay recovers each partial-write boundary without duplicate
  feedback or Activity events, and conflicting effects return 409.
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

## Goal traceability

| Goal | Owning unit | Public boundary | Acceptance evidence |
|---|---|---|---|
| Read valid historical promotions | Promotion profile validator and reader | `GET /api/evaluation-promotions` | Byte-faithful v1 profile tests; authoritative-style endpoint returns 200 |
| Reject tampered evidence without hiding siblings | Promotion reader diagnostics | Evaluation promotions response envelope | One-byte mutation fixture plus mixed valid/invalid list test |
| Keep Inventory counts truthful | Dashboard jobs availability reducer | Required artifacts load and optional job states | Independent optional-failure controller and browser tests |
| Remove user-specific Inventory path | Dashboard roots/display-path helper | Summary roots read model and Inventory copy | Arbitrary-root, symlink-confinement, and literal-scan tests |
| List and sync one or all releases | Discovery target normalizer and scope filter | `GET /api/sync-scan`, `POST /api/sync-runs` | Multi-source/release contract tests and selector browser flow |
| Preserve complete truthful history | Sync run classifier and renderer | `GET /api/sync-runs` | Five-record mixed legacy/new fixture with row-count and label assertions |
| Guarantee effect-idempotent sync | Sync executor and target result aggregation | Start, run detail, retry endpoints | Consecutive unchanged-run digest/write/download assertions |
| Retain selected retrieval result context | Retrieval feedback request store and normalizer | GET/POST `/api/retrieval-feedback` | Snapshot, stale-result, reload, and legacy-entry tests |
| Mirror feedback to Activity exactly once | Request recovery and journey journal | POST response plus `GET /api/journey` | Crash-boundary recovery matrix and duplicate-event assertions |
| Verify usable responsive UI | Sync/Retrieval renderers and scoped CSS | Browser routes and controls | Desktop/mobile screenshots plus interaction and accessibility checks |

## Delivery shape

Implementation should be staged so each milestone is independently reviewable:

1. promotion compatibility and diagnostic ownership;
2. root display and Inventory confidence;
3. release discovery, scope contracts, run classification, and idempotence;
4. integrated Retrieval feedback ledger;
5. browser verification, documentation, and regression closure.
