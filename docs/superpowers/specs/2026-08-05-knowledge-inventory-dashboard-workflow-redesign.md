# Knowledge Inventory Dashboard Workflow Redesign

**Date:** 2026-08-05

**Status:** Approved in interactive design review; implementation not started

**Selected direction:** Workflow-separated redesign

**Target:** `tools/knowledge-dashboard`

## Purpose

Make the Knowledge Ops dashboard stateful and explicit without weakening its governance boundaries. The redesign must:

1. rename the displayed `needs-update` state to `draft`;
2. let an operator propose append-only feedback for every artifact regardless of status;
3. show the exact content a `needs-review` proposal would publish;
4. remove the artifact modal's Summary tab;
5. explain and implement the difference between saving, replaying, promoting, approving, and applying an evaluation draft;
6. persist replay evidence for governed and draft cases;
7. move Golden Plans out of retrieval Evaluations into a dedicated destination;
8. describe Golden Plan origin and purpose, expand every exact JSON component by default, and show an honest result placeholder until a real comparator exists.

The dashboard remains a local control room. Review and feedback actions never silently publish knowledge or enable evaluation cases.

## Approved mockups

The interactive visual-companion artifacts are persisted in this worktree:

- `.superpowers/brainstorm/10242-1785896462/workflow-separated-dashboard-v1.html`
- `.superpowers/brainstorm/10242-1785896462/evaluation-draft-lifecycle-v1.html`
- `.superpowers/brainstorm/10242-1785896462/golden-plans-detail-v1.html`

Playwright inspection evidence is persisted under `output/playwright/`:

- `proposal-workflow-v1.png`
- `proposal-evaluation-lifecycle-v1.png`
- `proposal-evaluation-edit-draft-v1.png`
- `proposal-evaluation-replayed-draft-v1.png`
- `proposal-evaluation-promotion-v1.png`
- `proposal-golden-plans-detail-v1.png`

The companion HTML and screenshots are local design evidence, not production code.

## Current implementation

### Inventory and artifact details

- `tools/knowledge-dashboard/lib/knowledgeInventory.mjs:1-21` maps raw `draft` to displayed `needs-update` and falls back to `needs-update` when status is absent.
- `tools/knowledge-dashboard/lib/knowledgeInventory.mjs:41-49` publishes a dedicated `needsUpdate` count.
- `tools/knowledge-dashboard/static/renderModal.js:24-53` opens artifact details on Summary and removes Review entirely for system records.
- `tools/knowledge-dashboard/static/renderModal.js:28` displays the staging proposal JSON as exact source content. It does not distinguish the proposal envelope from the article body that publication will write.
- `tools/knowledge-dashboard/static/renderModal.js:32-47` exposes governance actions only for governable artifacts and claims immutable or processed artifacts can receive feedback, but renders no feedback control there.
- `tools/knowledge-dashboard/static/app.js:138-145` always opens an artifact on `tab: 'summary'`.
- `tools/knowledge-dashboard/static/app.js:347-350` already posts digest-bound artifact feedback, but only from the older selected-preview workflow.

### Publication truth

- `skills/strategy-knowledge/scripts/lib/corpus/publishProposal.mjs:21-25` defines the real publication-body rule: read the full `proposal.article.body_path` when it exists, otherwise use `proposal.article.body_preview`.
- `skills/strategy-knowledge/scripts/lib/corpus/publishProposal.mjs:37-53` serializes reviewed frontmatter plus that body, writes a temporary file, runs shadow cases, and atomically promotes only after they pass.
- `skills/strategy-knowledge/scripts/lib/corpus/proposalBuilder.mjs:29-39` stores the target type, slug, title, body path, bounded body preview, facets, and compatibility tags required to render the future publication.

The dashboard must consume this same resolution rule. It must not invent a second approximation of “what will be promoted.”

### Evaluations

- `tools/knowledge-dashboard/lib/evaluationCatalog.mjs:5-19` models Phase 0, Phase 4.5, and Golden Plans as peer evaluation suites.
- `tools/knowledge-dashboard/lib/evaluationCatalog.mjs:132-138` saves a draft separately with `application_state: 'not-enabled'` and `enabled: false`, but provides no list, replay, promotion, approval, or apply path.
- `tools/knowledge-dashboard/static/renderModal.js:62-71` presents a case dossier with one ambiguous `Edit as draft` action.
- `tools/knowledge-dashboard/static/renderModal.js:75-85` uses the labels `NON-ENABLED DRAFT` and `Save disabled draft`, then only says that the draft will not run automatically.
- `tools/knowledge-dashboard/static/renderEvaluation.js:3-35` includes Golden Plans in retrieval suite cards and the shared case catalog.
- `tools/knowledge-dashboard/lib/evalRunRegistry.mjs` and `evalRunAdapter.mjs` already persist offline suite-run state and evidence, but do not accept one governed case or an arbitrary draft definition as the run source.

### Golden Plans

- `tools/knowledge-dashboard/lib/artifactReader.mjs:23-40` knows the seven exact Golden Plan components: `case.json`, `source-manifest.json`, `source-hierarchy.json`, `coverage-obligations.json`, `reference-plan.md`, `glossary-expansions.json`, and `adjudication.json`.
- `tools/knowledge-dashboard/lib/artifactReader.mjs:28-40` reads the manifest-selected pilot cases but flattens each component into a generic artifact.
- No dedicated Golden Plan catalog, detail API, source-purpose summary, or comparison result exists.

## Confirmed product decisions

1. Use separate Inventory, Evaluations, and Golden Plans workflows.
2. Display `draft` instead of `needs-update` in every inventory count, filter, badge, sort value, and message.
3. Feedback is append-only and digest-bound. It never changes artifact content, status, or retrieval eligibility.
4. Every artifact returned by the inventory API can receive feedback, including processed, rejected, draft, needs-review, and current/read-only records. Governance actions remain status- and kind-specific.
5. Remove Summary from artifact details. Open Knowledge content by default.
6. For `needs-review` staging proposals, show the exact candidate publication: target path, reviewed frontmatter, and resolved body. Keep raw proposal JSON available as exact evidence rather than presenting it as the promoted article.
7. Saving an evaluation draft does not change a governed case.
8. Offer two explicit replay actions:
   - `Replay current case` runs the governed pinned definition.
   - `Save & replay draft` saves an inactive draft revision and runs that exact draft digest.
9. Persist both governed and draft replay results. A draft replay records its draft digest and base governed digest.
10. A draft becomes promotion-eligible after at least one completed replay for its current digest. Pass or fail is review evidence, not an automatic promotion verdict.
11. `Propose promotion` submits a tested draft for governed review. Approval records `pending-apply` and makes an explicit offline apply command available; it schedules nothing and is not activation.
12. Golden Plans are comparison references for backtest QA plans, not retrieval evaluations.
13. Do not fabricate a Golden Plan comparison score or pass/fail result. Show an explicit unavailable placeholder until a comparator is implemented.

## Information architecture

The top navigation becomes:

`Inventory | Sync | Evaluations | Golden Plans | Retrieval lab | Activity`

### Inventory

The list and summary expose these normalized states:

| Raw status | Displayed status | Retrieval eligible | Governance |
|---|---|---:|---|
| `draft`, `needs-update` | `draft` | No | Feedback |
| `candidate`, `staged` | `needs-review` | No | Approve, request changes, reject, feedback |
| `approved`, `published`, `reviewed` | `processed` | Yes | Feedback |
| `rejected` | `rejected` | No | Feedback |
| `current` | `current` | No | Feedback |

Unknown non-empty statuses remain visible verbatim, are not retrieval eligible, and receive feedback only. A missing status falls back to `draft`. Retrieval eligibility remains the exact predicate `category !== 'system' && displayed_status === 'processed'`; no other displayed state is searchable.

Artifact detail tabs are:

1. **Knowledge content** — selected by default;
2. **Lineage**;
3. **Review & feedback**.

The old Summary tab is deleted.

For a staging proposal, Knowledge content begins with:

- source: source artifact title, ID, and snapshot;
- target: exact future article path;
- body source: full `body_path` or bounded `body_preview` fallback;
- exact candidate publication: reviewed frontmatter plus body;
- a visible fallback warning when the full source path is unavailable;
- raw proposal JSON in a secondary exact-evidence disclosure.

Review & feedback always renders a feedback form. Governance controls render only when the existing review lifecycle allows them.

Artifact feedback is a feedback-only idempotent command. Its request includes a client UUID `request_id`; it cannot carry `approve`, `request-changes`, `reject`, or any other governance action. The server acquires an atomic request-level claim before consulting or writing the request journal, feedback log, and Activity reconciliation. The journal binds the request ID to the normalized artifact ID, digest, reviewer, and note. Concurrent identical requests converge on one feedback event and one stable Activity event; a loser reconciles or returns the existing durable result. If the feedback event is durable but the Activity append is interrupted, retry reconciles the same pair instead of appending duplicate feedback. Reusing the request ID with different content returns a conflict.

### Evaluations

Evaluations gains two internal catalogs:

- **Governed cases** — active Phase 0 and Phase 4.5 definitions;
- **Drafts** — inactive saved revisions, replay evidence, and promotion state.

Golden Plans disappear from:

- suite cards;
- the All retrieval aggregate;
- the shared case catalog;
- the evaluation draft suite selector.

The All aggregate becomes “All retrieval” and uses a new benchmark selector named `retrieval-all`, defined as Phase 0 plus Phase 4.5 only. The existing benchmark CLI selector `all` keeps its current Phase 0 + Phase 4.5 + Golden meaning for backward compatibility and non-dashboard callers.

Historical `all` runs that contain Golden results remain readable as **Legacy mixed runs**. They may appear in run history with that label, but they do not populate the current All retrieval summary, latest retrieval result, or replay source. New dashboard runs never submit `suite: 'all'`.

### Golden Plans

Golden Plans is a dedicated master-detail destination. Its main catalog includes every record in `golden-plans.json.cases`, regardless of candidate or approved status. Manifest `skips` appear in a separate non-selectable “Skipped sources” section with page ID and skip reason; they are not treated as Golden Plan cases and have no component modal. Selecting a case opens a detail modal with:

- status and source snapshot;
- where it comes from;
- what it is used for;
- what it is not used for;
- an explicit backtest-comparison placeholder;
- all six JSON components expanded by default;
- `reference-plan.md` expanded separately;
- a nested exact-component viewer.

Candidate and approved Golden Plans may both be inspected. Their existing governance state remains visible. This redesign does not admit, reject, or compare Golden Plans.

The origin summary is deterministic data derived from the selected manifest row plus `source-manifest.json`: manifest-relative case path, source kind, source snapshot, page ID, Jira keys, and attachments. “What it is used for” and “What it is not used for” are fixed, version-controlled product copy because those statements describe dashboard semantics rather than case-specific evidence. Missing origin fields are rendered as unavailable; they are never inferred from titles.

## Evaluation lifecycle

### Canonical digests

All new API and state-record digest fields use the literal form `sha256:<64 lowercase hex characters>`.

- `definition_digest` hashes the UTF-8 bytes of the existing knowledge-corpus `stableStringify()` output for the normalized complete case definition.
- `candidate_digest` hashes the exact UTF-8 bytes of the serialized candidate publication shown to the reviewer.
- `promotion_digest` hashes the `stableStringify()` output of the promotion's semantic fields: draft ID and digest, optional base case ID and digest, target suite, replay IDs, and definition delta. IDs used only for transport, request idempotency keys, timestamps, and decisions are excluded.
- Legacy evaluation `result-digest.txt` files remain byte-compatible bare hex. API responses normalize them by adding `sha256:` without rewriting historical files.

Although the definition digest intentionally covers only the raw executable case bytes, every lookup, replay-eligibility check, uniqueness key, request journal, promotion key, and apply assertion binds it as the tuple `(trusted_suite, definition_digest)`. Identical raw JSON in different suites cannot satisfy or collide with one another.

### Canonical case definition

The executable definition is the raw case object stored inside `phase0-retrieval.json` or `phase45-retrieval.json`, not the dashboard's current normalized dossier object. Add one shared `evaluationCaseDefinition.mjs` contract under the knowledge-corpus benchmark and use it in the governed loader, draft repository, single-case runner, promotion delta, and apply command.

Executable-definition schema v1 preserves these evaluator fields exactly:

- required common fields: `case_id`, `query`, `evidence_fixture`, `required_behavior`, `required_negatives`, `primary_assertion`, `as_of`, `source_snapshot_id`, `knowledge_snapshot_id`, `limit`, `positives`, `negatives`, `gates`, and `fixtures`;
- optional identity/context: `feature_id`;
- optional Phase 0 behavior: `required_facets`, `assert_selected_facets`, `excluded_keys`, `exact_rank1`, `expected_empty`, and `mutation_guard`;
- optional Phase 4.5 behavior: `min_overlap`, `expected_projection_errors`, `expected_empty`, and `mutation_guard`.

Unknown fields are rejected until the shared schema is deliberately versioned, preventing the dashboard, replay runner, and apply command from disagreeing about what was reviewed. Arrays retain order because fixture and expected-ranking order can be semantically relevant. Object keys are canonicalized only for digesting, never reordered in the stored definition.

The browser dossier is a derived read model only. UI labels map `required_behavior` to “Expected result,” `positives` to “Required positives,” `negatives` to “Hard negatives,” and `limit` to “Cutoff.” `dataset` is derived from the suite and is not stored inside the case definition.

The draft editor uses the full raw definition as its source of truth. Common fields have focused controls; an Advanced evaluator JSON section exposes and validates evaluator-specific fields including fixtures, facet assertions, mutation guards, and expected-empty/projection behavior. Saving merges common-field edits into that complete definition without dropping untouched fields. A new case starts from a suite-specific complete template and cannot save until every required evaluator field is valid.

New draft envelopes use `schema_version: 2` and contain `definition_schema_version: 1`. Existing schema-v1 dashboard draft envelopes that contain only the old simplified fields load as `legacy-incomplete`. They remain inspectable but cannot replay or promote. Editing a legacy draft based on a governed case rehydrates from the current full governed definition and records the legacy draft as provenance; a legacy new-case draft requires the operator to complete the full Advanced evaluator JSON before it can be saved as schema v2.

### Governed replay

`Replay current case` creates a single-case offline run whose immutable input records:

- `definition_origin: 'governed'`;
- case ID;
- suite;
- governed definition digest;
- knowledge and source snapshots;
- runner version.

The run writes the same core result and digest artifacts as a suite run under the authoritative evaluation root.

### Single-case runner contract

Add `runOfflineCase(corpusRoot, suite, definition)` beside `runOfflineSuite()`. `suite` is a separate trusted literal, exactly `phase0` or `phase45`; the raw benchmark case object intentionally does not carry suite. The adapter resolves suite from the authoritative governed catalog or immutable draft envelope, never from client input. The runner validates the definition against that suite's schema, uses the same retrieval evaluator, mutation checks, network guard, report builders, and `writeEvaluationArtifacts()`, and returns a normal schema-v1 evaluation result whose `suite` and sole `suites[0].suite` both equal the trusted literal and whose cases array contains exactly one case. Golden and unknown suites are rejected before execution.

Before the adapter invokes the runner, it atomically writes these immutable inputs inside the new run directory:

- `input/definition.json` — the exact normalized definition used by the runner;
- `input/manifest.json` — trusted suite, definition origin, definition digest, optional draft ID, optional base case ID and digest, source and knowledge snapshots, runner version, request ID, and optional `retry_of` run ID.

The runner receives suite from the adapter and reads the case object only from `input/definition.json`; it does not accept arbitrary external case paths. Before execution it asserts that the suite argument equals `input/manifest.json.suite` and that the definition digest matches. Output remains the existing `result.json`, `result-digest.txt`, reports, and traces, so current evaluation readers continue to work. New fields are additive at the top level: trusted `suite`, `definition_origin`, `definition_digest`, optional `draft_id`, optional `base_case_digest`, `request_id`, and optional `retry_of`.

### Draft save

Saving an evaluation draft creates an immutable revision. Editing a prior draft creates a successor rather than overwriting it.

Each revision records:

- `draft_id`;
- optional `supersedes_draft_id`;
- optional `base_case_id`;
- optional `base_case_digest`;
- target suite;
- complete case definition;
- canonical `definition_digest`;
- `enabled: false`;
- created time and actor.

When `base_case_id` exists, `case_id` and target suite are immutable and displayed read-only. Successor revisions inherit them. Apply replaces exactly `base_case_id` in that same suite; rename and cross-suite move are out of scope. When no base exists, the first revision chooses the new `case_id` and suite, and all successors keep both immutable. A new-case ID must be absent from both governed retrieval suites, preventing cross-suite duplicates.

`POST /api/evaluation-drafts` is the canonical write contract. Bodies are exact discriminated unions and unknown keys are rejected:

- existing-case edit: `{ kind: 'edit', base_case_id, expected_base_digest, supersedes_draft_id?, definition, actor }`;
- new case: `{ kind: 'new', target_suite, supersedes_draft_id?, definition, actor }`.

For an edit, the server resolves the authoritative governed base, derives and stores its suite and current digest, requires `definition.case_id === base_case_id`, and rejects an unexpected base digest. For a new case, `target_suite` must be Phase 0 or Phase 4.5 and the ID must be absent from both. For any successor, `supersedes_draft_id` must identify the latest revision in that draft series and its immutable case ID/suite must match. The existing `/api/evaluation-case-drafts` route is removed with its browser callers and tests in the same change; it is a local, unversioned endpoint and no compatibility alias is retained.

The UI groups revisions but identifies the exact revision used by every replay and promotion.

### Draft replay

`Save & replay draft` first persists the revision, then queues a single-case offline run with:

- `definition_origin: 'draft'`;
- draft ID;
- draft definition digest;
- optional base case ID and digest;
- snapshots and runner version.

Each replay appends evidence. It never overwrites an earlier result.

Every replay request carries a client-generated UUID `request_id`. Repeating the same request ID with the same normalized body returns the existing durable job (`200`, `disposition: 'existing'`); reusing it with different input returns `409 EVALUATION_REQUEST_ID_REUSED`. A new accepted replay returns `202`, `disposition: 'created'`, and the durable job.

A failed terminal run is retried through `POST /api/evaluation-replays/:runId/retry` with a new `request_id`. Retry creates a new run with `retry_of: <failed-run-id>` and the exact same persisted input definition and origin. It never mutates the failed run. “Replay again” after any terminal result uses the normal replay endpoint and the current selected definition rather than the retry endpoint.

On dashboard startup, replay registry reconciliation inspects every durable `queued` or `running` job together with the shared operation lock. Lock ownership records host, PID, process start identity, operation ID, and type. A dead or process-start-mismatched same-host owner is durably reclaimed; a verifiably live owner is never stolen and the new process reports the operation busy. Only after safe lock reconciliation does the registry atomically append an `interrupted` terminal event with restart diagnostics while preserving the input manifest and definition. Interrupted jobs are retryable through the existing retry endpoint; they never remain permanently running after process death or leave an orphan lock blocking later replay/sync work.

### Promotion

A draft can be proposed only when a completed replay exists for its current definition digest. “Completed” includes a persisted passing or failing evaluation result; infrastructure-failed or interrupted jobs do not qualify.

The promotion packet includes:

- promotion ID;
- draft ID and definition digest;
- base case ID and digest, when editing an existing case;
- target suite;
- replay IDs and latest outcome;
- current-versus-proposed definition delta;
- actor and timestamps.

One effective promotion may exist per draft definition digest. Repeating creation with the same request ID returns that promotion; another creation attempt returns `409 PROMOTION_ALREADY_EXISTS` with its ID. Draft successor saves and promotion creation each acquire an atomic series-level claim before reading the latest revision/effective promotion and writing the successor. The compare-and-write decision occurs inside that claim, so concurrent requests cannot fork one revision series or create two effective promotions.

The promotion state machine is:

`proposed -> changes-requested | rejected | approved -> applied-to-worktree -> active`

- `changes-requested`, `rejected`, and `approved` are terminal review decisions for that promotion ID. Decision handling acquires an atomic promotion-level claim and performs the proposed-state check plus terminal append within the claim, so concurrent approve/reject requests cannot both win. A second or losing decision returns `409 PROMOTION_DECISION_TERMINAL` or the idempotent existing response for the same request ID.
- After changes requested or rejection, re-proposal requires a successor draft revision and therefore a new definition digest and promotion ID.
- `approved` is displayed as `pending-apply`. Approval records the decision and exposes the offline apply command; it schedules no background job and edits no governed file.
- Apply failure leaves the promotion approved/pending-apply and appends a failed apply attempt. It can be retried after remediation.
- `applied-to-worktree` means the guarded command changed a non-protected feature worktree. `active` is derived only when the dashboard's authoritative governed catalog later contains the proposed definition digest.

If the current governed digest differs from `base_case_digest`, proposal and approval fail with a stale-base error. The operator must create a new draft revision against the current case.

For a new case, both base fields are absent. Proposal, approval, and apply each assert that no governed case with the proposed `case_id` exists. A collision returns `409 NEW_CASE_ID_COLLISION`; the operator must create a successor draft based on the now-existing governed case or choose a new ID.

### Separate apply

Activation remains outside the dashboard request path. Approval does not queue or schedule execution; it only makes the promotion eligible for this explicit command:

`node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs --state-root <absolute-authoritative-dashboard-state-root> --promotion <promotion-id> --repo-root <absolute-feature-worktree>`

The command is owned by the knowledge-corpus benchmark and:

1. reads an approved pending-apply promotion;
2. verifies the promotion, draft, replay, approval, target suite, and current base digest;
3. atomically inserts or replaces the case in the governed Phase 0 or Phase 4.5 JSON;
4. writes the resulting governed definition digest and applied audit record;
5. appends an Activity event;
6. refuses stale, rejected, untested, unknown-suite, or already-conflicting input.

`--state-root`, `--promotion`, and `--repo-root` are mandatory. `--promotion` is an opaque ID, not a caller-selected file path. The command resolves the promotion, draft, replay, decision, request journal, and attempt records beneath the explicitly supplied authoritative state root using confined server-owned paths and validates their digest and hash-chain relationships. It never trusts a state-root value embedded in a promotion packet. The dashboard emits the exact command using its configured authoritative state root.

The command resolves `--repo-root` as a Git worktree, requires a named non-protected branch, and refuses detached HEAD, `main`, `master`, or `m2021`. It confines the governed target to `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase0-retrieval.json` or `phase45-retrieval.json` under that exact root. It never defaults to the dashboard's `mainRoot` or the command's `codeRoot`.

The command verifies that the target worktree's governed base digest (or new-case absence) matches what the dashboard reviewed, atomically updates the selected JSON, and records the target worktree path, branch, resulting digest, and attempt outcome back in append-only dashboard state. Applying to a feature worktree does not make the main-root dashboard display “Active”; activation is reconciled only after that digest appears in the authoritative catalog, normally after review and merge.

Because the governed worktree and dashboard state cannot participate in one filesystem transaction, apply uses an idempotent write-ahead attempt protocol. Before creating an attempt, the command acquires an atomic exclusive claim keyed by the promotion digest, target root, and target file. The claim is stored under the authoritative dashboard state root, records the owner host/process, start time, promotion ID, target, and eventual `attempt_id`, and is acquired with exclusive file creation.

Only the claim owner may create or advance an attempt. A concurrent loser first reconciles any complete attempt or an already-matching target digest and returns `already-applied`; otherwise it returns retryable `APPLY_IN_PROGRESS` with the owning `attempt_id` when available and does not create a second attempt. Same-host stale-claim recovery requires a process-start identity check, not PID alone, plus proof that the target digest is still either the recorded before digest or intended after digest. Cross-host or otherwise unverifiable ownership is never broken by this command because the original process cannot be safely fenced from a local filesystem transition. It returns `APPLY_CLAIM_OWNER_UNVERIFIABLE` with the owner metadata and requires external administrator proof that the remote owner is terminated before the claim file is removed outside the command and the ordinary apply is retried. Any third digest returns `APPLY_WRITE_CONFLICT`. The claim is released only after the attempt reaches durable `complete` or a classified terminal conflict, including from a `finally` recovery path. This guarantees one effective attempt journal and one stable Activity event ID for a promotion-target pair.

After acquiring the claim, the command runs the write-ahead protocol:

1. create an immutable `attempt_id` and atomically persist a `prepared` attempt containing promotion digest, target root and branch, target file, before-file digest, and intended after-file digest; fsync the record and its parent directory before proceeding;
2. write the complete new governed JSON to a sibling temporary file, fsync/close it, atomically rename it over the target, and fsync the target parent directory so the rename is durable;
3. atomically append a `worktree-written` attempt event containing the observed after-file digest, then fsync the event file and state directory;
4. append one Activity event whose stable event ID is derived from `attempt_id`; extend the journey journal boundary to accept that stable ID, reject a different payload under the same ID, reconcile an identical existing event, and use recoverable stale-lock ownership;
5. append `complete`, fsync the journal and directory, then release and durably remove the claim with a parent-directory fsync.

Retry and crash recovery inspect both the latest attempt event and the target-file digest:

- target equals before digest: resume the file write;
- target equals intended after digest: treat the worktree write as already complete, append any missing idempotent audit/Activity events, and finish;
- target equals neither digest: return `APPLY_WRITE_CONFLICT` and perform no further write.

Thus a crash after the governed rename cannot make retry duplicate or overwrite work. Promotion UI derives `applied-to-worktree` only from a complete attempt, while an incomplete attempt remains visible with exact recovery guidance.

The command always emits one JSON object on stdout. Success is `{ ok: true, status: 'applied-to-worktree' | 'already-applied', attempt_id, target_file, resulting_digest }`; classified failure is `{ ok: false, error: { code, message, retryable, details } }`. Human diagnostics may also be written to stderr. Exit codes are stable:

| Exit | Meaning |
|---:|---|
| 0 | Applied or idempotently reconciled |
| 1 | Usage or invalid promotion input |
| 2 | Unsafe Git worktree/branch/path |
| 3 | Stale base, case collision, terminal state, or write conflict |
| 4 | Filesystem/state persistence failure; retry uses the attempt journal |

CLI-only error codes include `APPLY_TARGET_UNSAFE`, `APPLY_IN_PROGRESS`, `APPLY_CLAIM_OWNER_UNVERIFIABLE`, `APPLY_WRITE_CONFLICT`, and `APPLY_PERSISTENCE_FAILED`. `GOVERNED_BASE_STALE` and `NEW_CASE_ID_COLLISION` are shared domain codes emitted by both the HTTP API and CLI envelopes with the same meaning and detail fields.

After approval, the dashboard shows the exact apply command and “Awaiting apply.” It shows “Active” only after the governed catalog reflects the applied digest.

## Data and module boundaries

### Shared candidate-publication resolver

Extract the deterministic target/frontmatter/body-resolution logic from `publishProposal.mjs` into a small shared module under `skills/strategy-knowledge/scripts/lib/corpus/`.

Exports should separate pure transforms from I/O:

- build target relative path;
- build reviewed frontmatter;
- resolve and confine the optional full body path;
- fall back to `body_preview`;
- serialize the candidate article;
- return body-source metadata.

Target slug and `body_path` are untrusted proposal data. Absolute paths, traversal, symlink escape, and targets outside the supplied knowledge root fail closed. Only a genuine missing optional body file (`ENOENT`/`ENOTDIR`) may select the bounded `body_preview` fallback. Permission, corruption, unexpected file type, and other read failures propagate as classified errors and never masquerade as a fallback preview.

`publishProposal.mjs` and the dashboard must call the same resolver. Existing publisher behavior remains byte-compatible for valid proposals.

### Inventory preview

Extend the artifact preview view model for staging proposals with a `promotion_preview` object:

- `target_path`;
- `candidate_content`;
- `body_source: 'body-path' | 'body-preview'`;
- `body_source_path`;
- `fallback_reason`;
- `candidate_digest`.

Non-staging artifacts return no promotion preview.

### Draft and promotion stores

Add focused modules rather than expanding `evaluationCatalog.mjs`:

- evaluation draft repository;
- single-case definition normalization and digesting;
- evaluation replay request builder;
- promotion eligibility and stale-base checks;
- promotion decision repository.

Pure validation and transition functions must be isolated from filesystem writes.

Draft series and promotion-definition uniqueness use atomic claim repositories with stale-owner recovery. The latest-revision/effective-promotion check and the new immutable write occur within one claim. Replay registry startup reconciliation is a separate effect boundary that turns orphaned queued/running records into retryable interrupted records without changing their persisted inputs.

Draft definitions and promotion decisions remain under authoritative `output/knowledge-dashboard/`. Replay outputs remain under authoritative `output/knowledge-corpus/<run-id>/`.

### Golden Plan catalog

Extract Golden Plan manifest and component loading from the generic artifact reader into a dedicated catalog module. The generic artifact inventory may reuse it, but the Golden Plans API returns case-level records rather than flattened components.

Each component is a discriminated response union:

- **available:** `{ state: 'available', name, media_type, digest, total_bytes, content, truncated: false, parse, reference_id }`;
- **malformed JSON:** still `state: 'available'`, with full raw `content` and `parse: { status: 'invalid', error }`;
- **truncated:** `{ state: 'truncated', name, media_type, digest, total_bytes, content, truncated: true, parse: { status: 'unavailable', reason: 'truncated' }, reference_id }`, where `content` is the bounded prefix and `digest` covers the full file;
- **missing:** `{ state: 'missing', name, media_type, digest: null, total_bytes: null, content: null, truncated: false, parse: { status: 'unavailable', reason: 'missing' }, reference_id: null, error }`.

For non-JSON available components, `parse` is `{ status: 'not-applicable' }`. One missing, malformed, or oversized component does not discard other readable components. The nested exact viewer obeys the same byte limit; a `reference_id` proves a confined source exists, not that the UI may bypass preview limits.

## API changes

Add or extend these local endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/evaluation-cases` | Retrieval-only governed catalog |
| GET | `/api/evaluation-drafts` | List inactive draft revisions and replay/promotion state |
| GET | `/api/evaluation-drafts/:draftId` | Exact draft definition and evidence |
| POST | `/api/evaluation-drafts` | Create one immutable draft revision |
| POST | `/api/evaluation-replays` | Queue one governed or draft definition |
| POST | `/api/evaluation-replays/:runId/retry` | Create a new run from one failed run's persisted input |
| POST | `/api/evaluation-drafts/:draftId/promotions` | Create a tested digest-bound promotion packet |
| POST | `/api/evaluation-promotions/:promotionId/decisions` | Request changes, reject, or approve |
| GET | `/api/golden-plans` | Case-level Golden Plan catalog |
| GET | `/api/golden-plans/:caseId` | Purpose summary and exact components |

Reuse `POST /api/feedback` for artifact feedback. Its exact body is `{ request_id, artifact_id, artifact_digest, reviewer, note }`; it has no action field and cannot perform governance decisions. Do not introduce a second feedback store.

Every POST route rejects unknown fields, confines paths, validates current digests, and appends the appropriate Activity event after durable success. The body reader permits at most 1 MiB for evaluation-draft definitions and retains the existing 64 KiB limit for other mutations; excess input returns `413 REQUEST_BODY_TOO_LARGE` before JSON parsing or state writes.

Replay request bodies are discriminated unions:

- governed: `{ request_id, definition_origin: 'governed', case_id }`;
- draft: `{ request_id, definition_origin: 'draft', draft_id }`;
- retry: `{ request_id }`, with origin and definition copied from the referenced failed run.

The server resolves every definition from the authoritative catalog or draft repository. Clients cannot submit executable case JSON to a replay route. Created responses use `202 { disposition: 'created', job }`; idempotent repeats use `200 { disposition: 'existing', job }`.

Promotion creation accepts `{ request_id, actor }`. A decision accepts `{ request_id, decision, reviewer, reason, expected_promotion_digest }`; `reason` is required for request changes and rejection. Every decision request is idempotent by request ID and still obeys the terminal-state rules.

All API errors use `{ error: { code, message, retryable, details } }`. Required stable mappings are:

| HTTP | Code | Meaning |
|---:|---|---|
| 400 | `INVALID_EVALUATION_INPUT` | Unknown fields, invalid suite, malformed definition, or invalid UUID |
| 413 | `REQUEST_BODY_TOO_LARGE` | Mutation body exceeds its route-specific byte limit |
| 404 | `EVALUATION_CASE_NOT_FOUND` | Governed case, draft, replay, or promotion does not exist |
| 409 | `FEEDBACK_REQUEST_ID_REUSED` | Feedback request ID exists with different normalized content |
| 409 | `EVALUATION_REQUEST_ID_REUSED` | Request ID exists with a different normalized request |
| 409 | `EVALUATION_OPERATION_BUSY` | A different evaluation or sync operation owns the global lock |
| 409 | `DRAFT_SUPERSESSION_STALE` | Saved successor does not name the latest draft revision |
| 409 | `DRAFT_REPLAY_REQUIRED` | No completed replay matches the current draft digest |
| 409 | `PROMOTION_ALREADY_EXISTS` | The draft digest already has an effective promotion |
| 409 | `PROMOTION_DECISION_TERMINAL` | A second decision targets a terminal promotion |
| 409 | `GOVERNED_BASE_STALE` | Existing case digest differs from the reviewed base digest |
| 409 | `NEW_CASE_ID_COLLISION` | A supposedly new case ID now exists |
| 422 | `REPLAY_NOT_RETRYABLE` | Retry target is not terminal infrastructure-failed/interrupted |
| 500 | `FEEDBACK_PERSISTENCE_FAILED` | Feedback/Activity reconciliation could not reach one durable pair |
| 500 | `EVALUATION_PERSISTENCE_FAILED` | A durable write failed; no success Activity event was appended |

## Browser state and rendering

Keep browser flow explicit:

1. API calls load immutable data.
2. Pure view-state functions derive selected artifacts, retrieval-only suites, draft eligibility, and selected Golden Plans.
3. Focused renderers receive explicit state.
4. Event handlers invoke one API effect and replace state with its returned durable representation.
5. Modal activation and restoration continue through `focusManager.js`.

Proposed renderer boundaries:

- `renderInventory.js`: inventory list, status counts, and filters;
- `renderModal.js`: shared modal registry only;
- a focused artifact-detail renderer;
- `renderEvaluation.js`: governed case and draft catalogs;
- a focused evaluation lifecycle renderer;
- a focused Golden Plans renderer;
- `viewState.js`: pure filtering and selected-state logic;
- `app.js`: effects and event routing only.

No production HTML file embeds CSS or JavaScript.

## Error handling

- **Promotion body missing:** show the bounded preview with an explicit fallback warning and source path. Never label fallback content “exact full content.”
- **Feedback failure:** retain the typed note, focus the error, and do not append an optimistic Activity entry.
- **Feedback partial failure:** retry the same request ID to reconcile one durable feedback event and one stable Activity event; never append a duplicate.
- **Replay failure:** persist the failed job, diagnostics, definition origin, and digest; expose retry without mutating the definition.
- **Replay process restart:** startup reconciliation marks orphaned queued/running jobs interrupted and retryable while preserving their exact input.
- **Draft changed after replay:** disable promotion until a replay for the new digest completes.
- **Governed base changed:** reject proposal/approval/apply as stale.
- **Concurrent replay:** only the same persisted `request_id` can return `disposition: 'existing'`. A different request blocked by the global operation lock returns `409 EVALUATION_OPERATION_BUSY` with the active operation ID and type for diagnosis; it never claims the unrelated job represents the requested definition.
- **Golden component missing:** render an error in that component while keeping all other components inspectable.
- **Malformed Golden JSON:** show raw content and parse error; never silently normalize it.
- **Oversized component:** enforce the existing bounded/confined preview policy and expose total bytes plus truncation state.
- **Apply conflict:** preserve the approved promotion as pending and emit exact remediation; never overwrite an unexpected governed definition.

## Accessibility and responsive behavior

- Artifact detail opens on Knowledge content and retains one dialog landmark.
- Dialog tabs expose `role=tablist`, `role=tab`, `aria-selected`, and linked tab panels.
- Expanded Golden component disclosures use native `details open` and `summary`.
- Status, replay origin, result, and promotion state use visible text in addition to color.
- Disabled promotion names its unmet prerequisite in adjacent text and accessible description.
- Replay progress uses a live status region without stealing focus.
- Validation focuses the first invalid field and preserves all entered values.
- Modal close restores the trigger and scroll position.
- Desktop retains master-detail layouts. Tablet and phone widths stack details without horizontal overflow.
- Both themes retain equivalent hierarchy and contrast.
- Reduced-motion settings suppress nonessential transitions.

## Verification contract

### Automated checks

1. **Pure and repository tests**
   - `npx vitest run tools/knowledge-dashboard/test`
   - focused strategy-knowledge publisher/resolver tests
   - focused knowledge-corpus apply tests
2. **Dashboard browser suite**
   - `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs`
   - `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1`
3. **Accessibility**
   - `node tools/knowledge-dashboard/test/run-a11y.mjs --output output/playwright/knowledge-dashboard-workflow/a11y.json`
4. **Full repository gate**
   - `npm test`

Required automated assertions include:

- no rendered or API-normalized `needs-update` for raw draft records;
- draft count/filter/sort correctness;
- feedback-only acceptance, idempotent persistence, and partial-failure reconciliation for each known, unknown, and missing status; governance actions are rejected at this endpoint;
- exact candidate publication parity with the publisher;
- candidate target/body path confinement, symlink escape refusal, missing-only fallback, and propagation of permission/read errors;
- Summary tab absent and Knowledge content selected;
- governed replay input identity and persisted evidence;
- trusted suite identity persisted in the replay input manifest and bound to every replay result;
- complete evaluator definition preservation, including fixtures, facet assertions, mutation guards, and suite-specific optional fields;
- evaluator schema validation covers field types and nested structures as well as required and unknown field names;
- draft revision immutability;
- `legacy-incomplete` drafts remain inspectable, cannot replay or promote, and can be rehydrated from the governed case into a complete successor revision;
- replay evidence bound to the draft digest;
- replay request idempotency, request-ID conflict detection, and retry identity via `retry_of`;
- restart reconciliation changes orphaned queued/running replays to interrupted without altering their inputs;
- `retrieval-all` excludes Golden while historical `all` runs remain labeled Legacy mixed and excluded from current retrieval summaries;
- promotion blocked before replay and after draft/base staleness;
- terminal promotion decisions, atomic concurrent successor/promotion claims, successor-revision re-proposal, and new-case collision/stale-base checks at proposal and approval across both retrieval suites;
- approval does not alter governed case files;
- separate apply derives records from the trusted `--state-root`, refuses forged/unconfined state and protected/detached worktrees, durably fsyncs file and directory boundaries, recovers every prepared/write/audit crash boundary idempotently, and never overwrites a third digest;
- simultaneous apply invocations for the same promotion and target converge on one durable attempt journal and one Activity event;
- Golden Plans absent from retrieval suites;
- Golden case components complete, ordered, and expanded;
- Golden manifest skips remain separate from cases, and missing, malformed, and truncated component unions render deterministically;
- placeholder result shown without fabricated status or runnable comparison;
- Activity entries written only after durable success.

### Playwright CLI visual and interaction evidence

Capture under `output/playwright/knowledge-dashboard-workflow/` at representative desktop and mobile viewports in both themes:

1. Inventory with `draft`, `needs-review`, `processed`, `rejected`, and `current`.
2. Needs-review artifact showing exact candidate publication.
3. Processed and rejected artifact feedback flows.
4. Artifact modal without Summary.
5. Governed-case replay queued, completed, and persisted.
6. Draft editor before save.
7. Saved inactive draft.
8. Draft replay result and digest evidence.
9. Promotion disabled before replay, enabled after replay, and stale after edit.
10. Promotion review and approved pending-apply state.
11. Golden Plans catalog and detail modal with every JSON disclosure open.
12. Golden placeholder result and disabled comparator.
13. Narrow-layout modal scrolling, focus restoration, keyboard navigation, and zero horizontal overflow.

Each interaction must use fresh snapshot refs. Every captured screenshot must be opened and inspected for hierarchy, clipping, overflow, focus, status copy, and state transitions.

Generated working evidence remains under `output/playwright/knowledge-dashboard-workflow/`. At each stage, copy the curated screenshots and a machine-readable manifest into tracked `docs/stage-evidence/knowledge-dashboard-workflow-s<N>/`. Before merge, the manifest records SHA-256 checksums, source output paths, stage-head commit, PR URL, server/build identity, exact capture commands, viewport/theme, and inspection verdict; the stage PR cannot merge until those tracked files are committed. After merge, the exact merge SHA and post-merge smoke output are attached to the already-merged PR as a durable comment and added to the tracked handoff by the next stage. Stage 5's merge metadata remains in its durable PR comment and retained local handoff because no fabricated pre-merge merge SHA can be committed in its own PR. Thus a fresh checkout retains the curated pre-merge proof, while GitHub retains the exact post-merge proof even if the worktree or ignored output tree is lost.

## Out of scope

- Implementing the actual Golden Plan backtest comparator.
- Fabricating or importing historical Golden Plan comparison results.
- Automatically applying artifact feedback or knowledge proposals from the dashboard.
- Automatically activating an evaluation draft on save, replay, promotion, or approval.
- Changing Phase 0 or Phase 4.5 retrieval semantics.
- Changing Golden Plan admission policy.
- Refactoring unrelated dashboard views.

## Decisions likely to change

| Decision | Chosen | Alternative rejected | Reversal cost |
|---|---|---|---|
| Workflow boundary | Dedicated Golden Plans destination | Keep Golden as an evaluation suite | Medium: navigation, APIs, tests, and copy |
| Promotion preview | Share the publisher's exact resolver | Parse `body_preview` only in the browser | High: inconsistent review and publication truth |
| Draft storage | Immutable revisions linked by supersession | Mutate one draft file in place | Medium: API and UI history model |
| Replay storage | Same evaluation evidence root with explicit definition origin | Store a lightweight result only under dashboard state | High: readers, audit, and result compatibility |
| Promotion gate | Completed replay for current draft digest; pass/fail both reviewable | Require passing replay | Low to medium: one eligibility predicate and copy |
| Approval boundary | Approval creates pending-apply; offline command activates | Dashboard approval rewrites governed JSON | High: safety model, source mutation, and audit |
| Golden result | Explicit unavailable placeholder | Synthetic or inferred score | Low now; high trust cost if changed after release |
| Feedback reach | Every inventory artifact status | Governable artifacts only | Low: rendering and server validation |
