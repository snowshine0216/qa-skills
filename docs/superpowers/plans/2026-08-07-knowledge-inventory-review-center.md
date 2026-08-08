# Knowledge Inventory Review Center Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a durable Review Center that governs Draft and immutable synced evidence with mandatory comments, exact-digest concurrency, explicit Published versus Processed semantics, and a separately invoked consolidation workflow.

**Architecture:** Keep `knowledge/staging/*.json`, the feedback log, and the hash-chained journal as authoritative evidence. Add a versioned, digest-bound review-state projection and crash-recoverable promotion/processing manifests as rebuildable coordination state. Expose server-side queue, feedback, and decision-history projections through the existing dashboard API, then add a first-class Review Center and shared confirmation dialogs to the existing static dashboard.

**Tech Stack:** Node.js ESM, native `node:http`, `node:fs/promises`, SHA-256 hash chains, Vitest, Playwright, axe-core, Bash CLI wrapper, existing `articleFrontmatter` and durable JSONL helpers.

## Global Constraints

- Visible statuses are exactly `Draft`, `Needs review`, `Needs process`, `Changes requested`, `Published`, `Processed`, and `Rejected`; `Reviewed` is never rendered.
- Retrieval eligibility is exactly Published plus Draft.
- Synced staging JSON is byte-immutable during review and processing.
- Every Promote, Approve, Request changes, Reject, and feedback action requires a trimmed non-empty comment in both client and server layers.
- Human review transitions require comments; machine `processing.completed` events require complete run/output evidence and never invent a human comment.
- Feedback content remains authoritative in `feedback/feedback-events.jsonl`; review transitions and global order remain authoritative in `journal/events.jsonl`.
- `review-state/current.json` is a versioned, deterministic projection and may be deleted and rebuilt from a valid journal.
- All ordinary transitions use expected digest, projected status, and latest transition version compare-and-append semantics.
- Draft promotion records exact pre-write `reviewed_digest` and post-write `resulting_digest` and recovers before/after the file write and event append.
- The separately invoked processor allows one global worker, freezes sorted input and output manifests, and marks sources Processed only after Published outputs and completion events are durable.
- Pure transforms have no I/O or logging side effects; filesystem, network, and process locks stay at module boundaries.
- No module exceeds 200 lines and no function exceeds 50 lines without a documented reason; use existing shared environment/output helpers.
- Production work stays on `codex/` branches; never write directly on `main`, `master`, or `m2021`.

## Context

The current inventory normalizes `published`, `reviewed`, and `approved` to `processed` and only counts three operator statuses (`tools/knowledge-dashboard/lib/knowledgeInventory.mjs:1-53`). Retrieval separately admits `processed`/`approved` (`tools/knowledge-dashboard/lib/retrievalLab.mjs:5-9`). Review state is currently an in-memory reduction over review-prefixed journal events and only requires a reason for Request changes (`tools/knowledge-dashboard/lib/reviewLifecycle.mjs:8-38`). Draft promotion is not dashboard-owned, while `reviewDecisionService.mjs:34-46` appends transitions without compare-and-append protection or a durable reservation. Feedback already has a hash-chained canonical log and request outbox (`tools/knowledge-dashboard/lib/feedbackStore.mjs:29-68` and `feedbackRequestStore.mjs`), and Activity is a complete journal (`tools/knowledge-dashboard/lib/journeyJournal.mjs:21-86`) but is currently the only discovery surface. The static app has Inventory, Sync, Evaluations, Golden Plans, Retrieval, Glossary, and Activity routes (`tools/knowledge-dashboard/static/viewState.js:1-3`, `render.js:1-19`) and an artifact modal with a non-modal Request changes field (`artifactModalController.js:151-166`).

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Review-state authority | Rebuildable `review-state/current.json` derived from validated journal plus current repository metadata | Mutate staging JSON or treat the index as source of truth | High: changing authority would require migration, replay, and audit reconciliation |
| Transition concurrency | Per-artifact serialized compare-and-append with expected digest/status/version | Last-write-wins or UI-only stale checks | High: races could already have emitted conflicting audit decisions |
| Draft publication | Reservation record plus atomic frontmatter compare-and-replace, then journal reconciliation | Append decision first and rewrite Markdown later | High: reversing would leave file and audit log mismatched after crashes |
| Feedback model | Existing feedback JSONL remains canonical; one stable journal reference per feedback event | Copy feedback into Review Center-specific storage | Medium-high: duplicate stores would need deduplication and historical repair |
| Processing boundary | One global, operator-invoked workflow with frozen input/output manifests | Dashboard-triggered or continuously running LLM worker | High: changes authorization, lock ownership, and recovery semantics |
| Review Center data shape | Server-side Queue, Feedback, and Decision history projections over shared artifacts/events | Client-only joins over Activity | Medium: filters, stale markers, and evidence paths would move across every client view |
| Status compatibility | Normalize legacy `published` and `reviewed` live articles to Published while retaining accepted input values | Rename files/frontmatter in place | High: would change committed corpus bytes and historical digests |

## Assumptions & open questions

- The user’s “go with implement plan” confirms the committed design specification and authorizes plan creation; production-code edits still wait for plan approval.
- The existing `tools/knowledge-dashboard/test/browser` Playwright harness and `output/playwright/knowledge-ops/v1/` evidence convention remain the browser verification boundary.
- Existing corpus publication helpers remain available for target-path confinement and atomic output writes; the new processor adapts them rather than replacing unrelated corpus commands.
- The external LLM adapter is an injected function/bridge at the workflow boundary; tests use deterministic proposed-output fixtures and never require network credentials.
- Existing legacy review-bundle governance remains supported while artifact review is migrated to the seven-status contract; bundle events remain visible in Activity but are excluded from human Decision history when they are not artifact transitions.
- No product decision is open for implementation; any change to these assumptions requires a new design review.

## Out of scope

- Running an LLM from the dashboard or adding a dashboard-side scheduler.
- Bulk approve, bulk reject, accept-all, or automatic approval after sync.
- Rewriting or deleting existing staging evidence, rejected evidence, old-digest decisions, or feedback history.
- Replacing the complete Activity journal or changing unrelated evaluation, glossary, sync, or Golden Plan workflows except where they consume the shared status/event contract.
- Introducing a second browser automation driver or a new persistence database.

## Stages

**Integration branch:** `codex/knowledge-inventory-review-design` — the design commit already lives here. Stage branches are `codex/knowledge-inventory-review-design-s1` through `-s6`; each stage must be independently tested and merged with `/stage-done` before the next begins.

#### Task 1: Status Contract and Journal Projection

### Stage 1 — Status Contract and Journal Projection

**Milestone:** Inventory and retrieval expose the seven visible statuses, and a valid journal deterministically rebuilds a digest-bound `review-state/current.json` without changing staging bytes.

**Branch:** `codex/knowledge-inventory-review-design-s1`

**Files touched:**
- Create: `tools/knowledge-dashboard/lib/reviewEventSchema.mjs`
- Create: `tools/knowledge-dashboard/lib/reviewStateProjection.mjs`
- Create: `tools/knowledge-dashboard/lib/reviewJournalRepair.mjs`
- Modify: `tools/knowledge-dashboard/lib/knowledgeInventory.mjs`
- Modify: `tools/knowledge-dashboard/lib/reviewLifecycle.mjs`
- Modify: `tools/knowledge-dashboard/lib/journeyJournal.mjs`
- Modify: `tools/knowledge-dashboard/lib/dashboardRoots.mjs`
- Modify: `tools/knowledge-dashboard/lib/governanceContext.mjs`
- Modify: `tools/knowledge-dashboard/lib/retrievalLab.mjs`
- Test: `tools/knowledge-dashboard/test/knowledgeInventory.test.mjs`
- Test: `tools/knowledge-dashboard/test/reviewLifecycle.test.mjs`
- Test: `tools/knowledge-dashboard/test/reviewStateProjection.test.mjs`
- Test: `tools/knowledge-dashboard/test/reviewJournalRepair.test.mjs`
- Test: `tools/knowledge-dashboard/test/journeyJournal.test.mjs`
- Test: `tools/knowledge-dashboard/test/retrievalLab.test.mjs`

**Interfaces:**

```js
normalizeInventory(records) -> ReadonlyArray<InventoryRecord>
visibleStatus(record) -> 'draft' | 'needs-review' | 'needs-process' | 'changes-requested' | 'published' | 'processed' | 'rejected'
isRetrievalEligible(record) -> boolean
reduceReviewState({ artifact, events }) -> ReviewState
rebuildReviewState({ inventory, journal, outputPath }) -> Promise<{ projection, digest, diagnostics }>
repairJournal({ journalPath, quarantineRoot }) -> Promise<{ mode, restoredPath, quarantinePath, diagnostics }>
```

`ReviewState` is keyed by `{ artifact_id, artifact_digest }` and carries `base_status`, `projected_status`, `latest_event_id`, `latest_action`, `comment`, `actor`, `updated_at`, and evidence references. Reducers consume only transition events; feedback and preview events remain status-neutral.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Status normalization and seven-status counts | `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/retrievalLab.test.mjs` | Exit 0; all tests pass, including legacy `published`/`reviewed` mapping and Published/Draft-only retrieval |
| A2 | Pure digest-bound reduction | `npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewStateProjection.test.mjs` | Exit 0; feedback events preserve status, old digests are stale, and projection JSON is byte-deterministic |
| A3 | Journal validation and repair | `npx vitest run tools/knowledge-dashboard/test/journeyJournal.test.mjs tools/knowledge-dashboard/test/reviewJournalRepair.test.mjs` | Exit 0; torn tails quarantine suffixes and mid-log corruption fails closed |
| A4 | Stage-wide focused suite | `npx vitest run tools/knowledge-dashboard/test` | Exit 0; no existing dashboard tests regress |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Status contract fixture | Open `tools/knowledge-dashboard/test/fixtures/review-center/status-contract.json` after the fixture is added | Every visible status has a label, retrieval flag, and actionability value; Reviewed never appears as a visible value | `output/verification/knowledge-review-center/stage-1/status-contract.json` |
| E2 | Rebuild diagnostics | Run `node tools/knowledge-dashboard/test/verifyReviewStateProjection.mjs --fixture tools/knowledge-dashboard/test/fixtures/review-center` | The report names the first invalid journal record, preserves quarantine paths, and shows identical before/after projection digests | `output/verification/knowledge-review-center/stage-1/rebuild-report.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Seven visible statuses and legacy normalization are deterministic | A1, E1 |
| Retrieval admits exactly Published and Draft | A1 |
| Feedback does not change projected status and old digests are stale | A2 |
| Projection can be deleted and rebuilt byte-deterministically | A2, E2 |
| Corrupt journals fail closed and torn tails are quarantined | A3, E2 |
| Existing dashboard behavior remains intact | A4 |

**Tasks**

1. Add failing table tests for all seven statuses, legacy mapping, counts, and retrieval eligibility; run the focused command and record the expected failures.
2. Implement pure status constants, normalization, actionability, retrieval eligibility, and count helpers without mutating input records.
3. Add failing tests for versioned human/machine event schemas, transition-only reduction, stale-digest handling, and deterministic projection serialization; run them and capture failure output.
4. Implement `reviewEventSchema.mjs` and `reviewStateProjection.mjs`, including unsupported-version rejection and exact digest keys.
5. Add failing tests for valid chain reads, truncated tails, mid-log breaks, quarantine copies, and request replay; run them and confirm the repair tests fail for the missing behavior.
6. Implement `reviewJournalRepair.mjs` and extend `journeyJournal.mjs` preflight/read paths to surface typed diagnostics without silently skipping later events.
7. Wire the projection root into `dashboardRoots.mjs` and `governanceContext.mjs`, then run A1-A4.
8. Commit the stage as `feat: add digest-bound review state projection`.

#### Task 2: Durable Review Transitions and Draft Promotion

### Stage 2 — Durable Review Transitions and Draft Promotion

**Milestone:** Draft and synced artifacts can be promoted, approved, changed, rejected, and given feedback through idempotent, comment-required, stale-safe server mutations; draft promotion survives interruption with exact reviewed/resulting digests.

**Branch:** `codex/knowledge-inventory-review-design-s2`

**Files touched:**
- Create: `tools/knowledge-dashboard/lib/reviewTransitionService.mjs`
- Create: `tools/knowledge-dashboard/lib/reviewReservationStore.mjs`
- Create: `tools/knowledge-dashboard/lib/draftPromotion.mjs`
- Create: `tools/knowledge-dashboard/test/reviewTransitionService.test.mjs`
- Create: `tools/knowledge-dashboard/test/reviewReservationStore.test.mjs`
- Create: `tools/knowledge-dashboard/test/draftPromotion.test.mjs`
- Modify: `tools/knowledge-dashboard/lib/reviewDecisionService.mjs`
- Modify: `tools/knowledge-dashboard/lib/reviewLifecycle.mjs`
- Modify: `tools/knowledge-dashboard/lib/governanceRoutes.mjs`
- Modify: `tools/knowledge-dashboard/lib/governanceContext.mjs`
- Modify: `tools/knowledge-dashboard/lib/artifactReader.mjs`
- Modify: `tools/knowledge-dashboard/lib/feedbackStore.mjs`
- Modify: `tools/knowledge-dashboard/lib/feedbackRequestStore.mjs`
- Modify: `tools/knowledge-dashboard/lib/journeyJournal.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Test: `tools/knowledge-dashboard/test/reviewDecisions.test.mjs`
- Test: `tools/knowledge-dashboard/test/feedbackStore.test.mjs`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**

```js
createReviewTransitionService({ artifactReader, journal, projection, reservations, now }) -> {
  artifactState(artifactId), transition(artifactId, input), listDecisions()
}
createDraftPromotion({ artifactReader, journal, reservations, roots, now }) -> {
  promote(artifactId, { request_id, comment, expected_digest, expected_version })
}
```

`transition` accepts `{ action: 'approve' | 'request-changes' | 'reject' | 'feedback', comment, actor, expected_digest, expected_status, expected_version, request_id }`; `promote` returns `{ event, reviewed_digest, resulting_digest, status: 'published' }` or a typed stale/conflict/recovery error. Feedback continues to return one canonical feedback event plus one stable journal reference.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Comment and transition validation | `npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs` | Exit 0; whitespace comments are rejected before claim/event writes and all five actions have typed resulting statuses |
| A2 | Compare-and-append races and idempotence | `npx vitest run tools/knowledge-dashboard/test/reviewDecisions.test.mjs tools/knowledge-dashboard/test/reviewReservationStore.test.mjs` | Exit 0; one concurrent winner is recorded, the loser receives a stale/conflict result, and request replay deduplicates |
| A3 | Promotion crash matrix | `npx vitest run tools/knowledge-dashboard/test/draftPromotion.test.mjs` | Exit 0; pre-write, post-write, pre-event, and post-event interruption cases reconcile exactly once with reviewed/resulting digests |
| A4 | Feedback boundary reconciliation | `npx vitest run tools/knowledge-dashboard/test/feedbackStore.test.mjs tools/knowledge-dashboard/test/syncFeedback.test.mjs` | Exit 0; one canonical feedback event and one stable journal reference survive every injected failure and status remains unchanged |
| A5 | HTTP contract | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs` | Exit 0; all mutation endpoints reject missing comments/unknown fields, return typed stale/conflict errors, and expose evidence paths |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Promotion reservation report | Run `node tools/knowledge-dashboard/test/verifyDraftPromotionRecovery.mjs --fixture tools/knowledge-dashboard/test/fixtures/review-center` | The final file has only the intended frontmatter status change; the event lists exact reviewed and resulting digests; retries do not duplicate events | `output/verification/knowledge-review-center/stage-2/promotion-recovery.json` |
| E2 | Immutable staging evidence | Compare fixture bytes before and after the transition matrix with `cmp` | Approve, Request changes, Reject, and feedback leave every staging JSON byte-identical | `output/verification/knowledge-review-center/stage-2/staging-digests.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All governance and feedback actions require comments | A1, A5 |
| Conflicting transitions produce one winner and one typed conflict | A2 |
| Draft promotion is crash-recoverable and records both digests | A3, E1 |
| Feedback reconciles without changing status | A4 |
| Synced evidence remains byte-immutable | E2 |
| HTTP consumers receive durable results and diagnostics | A5 |

**Tasks**

1. Add failing service tests for Draft and Needs review action matrices, expected digest/status/version checks, request-ID conflicts, and status-preserving feedback.
2. Implement `reviewTransitionService.mjs` as the serialized append boundary; use `reviewEventSchema.mjs` and the projection reducer inside the lock.
3. Add failing reservation tests for duplicate requests, conflicting payloads, active reservations, and stale recovery.
4. Implement `reviewReservationStore.mjs` with atomic JSON records and per-artifact locks.
5. Add failing promotion tests for byte-preserving frontmatter replacement and each interruption boundary.
6. Implement `draftPromotion.mjs` with exact pre-write/post-write SHA-256 digests, compare-and-replace, and reservation reconciliation.
7. Extend routes/context/server error mapping and feedback request validation; keep the existing feedback JSONL and journal as separate authorities.
8. Run A1-A5 and E1-E2; commit as `feat: make review transitions durable and digest-safe`.

#### Task 3: Separately Invoked Consolidation Workflow

### Stage 3 — Separately Invoked Consolidation Workflow

**Milestone:** An operator-invoked CLI processes only a frozen Needs process snapshot, writes Published knowledge atomically, and marks each source Processed only after durable output and completion evidence; partial runs resume idempotently.

**Branch:** `codex/knowledge-inventory-review-design-s3`

**Files touched:**
- Create: `skills/strategy-knowledge/scripts/lib/process/processingManifest.mjs`
- Create: `skills/strategy-knowledge/scripts/lib/process/processingWorkflow.mjs`
- Create: `skills/strategy-knowledge/scripts/lib/process/processingJournal.mjs`
- Create: `skills/strategy-knowledge/scripts/lib/process/cmd-process-approved.mjs`
- Create: `skills/strategy-knowledge/scripts/test/process/processingManifest.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/process/cmd-process-approved.test.mjs`
- Modify: `skills/strategy-knowledge/scripts/run.sh`
- Modify: `skills/strategy-knowledge/SKILL.md`
- Modify: `skills/strategy-knowledge/references/review-and-promotion.md`
- Modify: `tools/knowledge-dashboard/lib/governanceContext.mjs`
- Modify: `tools/knowledge-dashboard/lib/reviewEventSchema.mjs`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**

```js
createProcessingWorkflow({ stateRoot, knowledgeRoot, readReviewState, llm, now }) -> {
  run({ repoRoot, processorId, runId })
}
createProcessingManifest({ reviewState, journalDigest, workflowId }) -> {
  inputs, batch_key, manifest_digest
}
```

`run` writes `processing-runs/<run-id>/input-manifest.json` before calling `llm`, freezes `proposed-output-manifest.json` before the first output write, and appends `processing.completed` only after every output digest is verified. A resumed run accepts the same run ID and never selects arrivals outside the frozen input set.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Deterministic input/output manifests | `npx vitest run skills/strategy-knowledge/scripts/test/process/processingManifest.test.mjs` | Exit 0; sorted `(artifact_id,digest,path)` inputs and proposed outputs have stable batch keys and attribution |
| A2 | Processing success and status gate | `npx vitest run skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs` | Exit 0; only Needs process entries are selected, Published output is durable before Processed events, and staging bytes are unchanged |
| A3 | Processing lock and recovery matrix | `npx vitest run skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs -t "resume|lock|interruption"` | Exit 0; concurrent workers are blocked and every pre/post-output and pre/post-completion interruption resumes idempotently |
| A4 | CLI contract | `npx vitest run skills/strategy-knowledge/scripts/test/process/cmd-process-approved.test.mjs` | Exit 0; `run.sh process-approved --help` and fixture execution return documented exit codes and machine-readable manifests |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Frozen processing run | Run `bash skills/strategy-knowledge/scripts/run.sh process-approved --state-root <fixture-state> --repo-root <fixture-repo> --processor-fixture <fixture>` | Manifest lists only approved exact digests; output articles are Published; source rows are Processed only after completion events | `output/verification/knowledge-review-center/stage-3/processing-run.json` |
| E2 | Partial failure resume | Inspect the same fixture after an injected output failure and retry | Existing matching outputs are verified, unexpected target changes are refused, and no duplicate completion events appear | `output/verification/knowledge-review-center/stage-3/recovery-report.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Selection is deterministic and limited to Needs process | A1, A2, E1 |
| Outputs are Published before sources become Processed | A2, E1 |
| One global processor and crash recovery work | A3, E2 |
| CLI invocation is explicit and machine-readable | A4 |

**Tasks**

1. Add failing manifest tests for sorted inputs, logical batch keys, unique run IDs, output digests, and input attribution.
2. Implement `processingManifest.mjs` with versioned schemas and exact staging digest verification.
3. Add failing workflow tests for injected LLM output, target create/replace conflicts, completion ordering, and staging immutability.
4. Implement `processingWorkflow.mjs` and `processingJournal.mjs` with one global lock, durable manifests, output compare-and-replace, and machine completion events.
5. Add failing CLI tests for help, missing arguments, retry, and classified failure exit codes.
6. Implement `cmd-process-approved.mjs`, wire `process-approved` into `run.sh`, and document the operator boundary without adding a dashboard trigger.
7. Run A1-A4 and E1-E2; commit as `feat: add resumable approved-knowledge processor`.

#### Task 4: Review Center API and Server Projections

### Stage 4 — Review Center API and Server Projections

**Milestone:** The dashboard API exposes Queue, newest-first Feedback, human Decision history, seven-status counts, evidence paths, stale/current markers, and a Review Center attention badge from one shared projection.

**Branch:** `codex/knowledge-inventory-review-design-s4`

**Files touched:**
- Create: `tools/knowledge-dashboard/lib/reviewCenterReader.mjs`
- Create: `tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
- Modify: `tools/knowledge-dashboard/lib/viewModels.mjs`
- Modify: `tools/knowledge-dashboard/lib/governanceRoutes.mjs`
- Modify: `tools/knowledge-dashboard/lib/governanceContext.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Modify: `tools/knowledge-dashboard/lib/knowledgeInventory.mjs`
- Modify: `tools/knowledge-dashboard/lib/retrievalLab.mjs`
- Modify: `tools/knowledge-dashboard/static/api.js`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`
- Test: `tools/knowledge-dashboard/test/viewState.test.mjs`

**Interfaces:**

```js
createReviewCenterReader({ artifacts, reviewState, feedback, journal, roots }) -> {
  readQueue(filters), readFeedback(filters), readDecisions(filters), summary()
}
```

Each reader returns serializable rows with stable artifact ID, exact digest, visible status, latest comment/reason, actor/time, current-vs-stale state, and local evidence paths. `summary()` returns seven-status counts plus `attention_count = needs_review + needs_process + changes_requested`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Review Center projections | `npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs` | Exit 0; Queue ordering, filters, current/stale classification, evidence paths, and human-only history match the contract |
| A2 | API responses and counts | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs` | Exit 0; Review Center endpoints, artifact counts, status filters, and attention badge data are present and deterministic |
| A3 | Retrieval regression | `npx vitest run tools/knowledge-dashboard/test/retrievalLab.test.mjs skills/strategy-knowledge/scripts/test/retrieval/catalogEligibility.test.mjs` | Exit 0; only Published and Draft records are returned and legacy Published articles remain eligible |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | API snapshot | Start the fixture server and save `curl -s http://127.0.0.1:<port>/api/review-center` | Queue, Feedback, Decision history, counts, badge count, and roots are all present; feedback is newest-first | `output/verification/knowledge-review-center/stage-4/api-snapshot.json` |
| E2 | Stale/current evidence | Open the API snapshot after changing one fixture digest | Old decisions/feedback remain visible as stale while the new digest returns to Draft or Needs review | `output/verification/knowledge-review-center/stage-4/stale-projection.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Queue has required fields, filters, and ordering | A1, E1 |
| Feedback is newest-first and linked to canonical evidence | A1, E1 |
| Decision history excludes machine/sync/evaluation noise | A1 |
| Counts and attention badge reflect Needs review/Needs process/Changes requested | A2, E1 |
| Retrieval and legacy status behavior remain correct | A3 |
| Digest changes preserve history while resetting current overlay | E2 |

**Tasks**

1. Add failing projection tests for queue grouping, all filters, feedback joins, human decision selection, and stale/current markers.
2. Implement `reviewCenterReader.mjs` as a pure projection over inventory, review state, feedback, and journal inputs; sort feedback newest-first.
3. Add failing route tests for `/api/review-center`, `/api/review-center/feedback`, `/api/review-center/decisions`, and expanded `/api/summary` counts.
4. Wire routes, view models, and client API methods; return local evidence paths without exposing secrets or content bodies unnecessarily.
5. Run A1-A3 and capture E1-E2; commit as `feat: expose review center projections`.

#### Task 5: Review Center UI and Mandatory Confirmation Dialogs

### Stage 5 — Review Center UI and Mandatory Confirmation Dialogs

**Milestone:** Operators can navigate Review Center Queue, Feedback, and Decision history on desktop/tablet/mobile, open shared artifact details, and complete every governance/feedback action through a keyboard-trapped, comment-required confirmation dialog with immediate durable-result updates.

**Branch:** `codex/knowledge-inventory-review-design-s5`

**Files touched:**
- Create: `tools/knowledge-dashboard/static/renderReviewCenter.js`
- Create: `tools/knowledge-dashboard/static/reviewCenterController.js`
- Create: `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`
- Create: `tools/knowledge-dashboard/test/reviewCenterController.test.mjs`
- Modify: `tools/knowledge-dashboard/static/viewState.js`
- Modify: `tools/knowledge-dashboard/static/api.js`
- Modify: `tools/knowledge-dashboard/static/app.js`
- Modify: `tools/knowledge-dashboard/static/render.js`
- Modify: `tools/knowledge-dashboard/static/renderShared.js`
- Modify: `tools/knowledge-dashboard/static/renderInventory.js`
- Modify: `tools/knowledge-dashboard/static/renderArtifactDetail.js`
- Modify: `tools/knowledge-dashboard/static/renderModal.js`
- Modify: `tools/knowledge-dashboard/static/artifactModalController.js`
- Modify: `tools/knowledge-dashboard/static/focusManager.js`
- Modify: `tools/knowledge-dashboard/static/styles.css`
- Modify: `tools/knowledge-dashboard/static/modal.css`
- Modify: `tools/knowledge-dashboard/static/responsive.css`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Test: `tools/knowledge-dashboard/test/artifactModalController.test.mjs`
- Test: `tools/knowledge-dashboard/test/appStartup.test.mjs`

**Interfaces:**

```js
reviewCenter(state) -> string
createReviewCenterController({ api, getState, setState, draw, activateModal, document }) -> {
  selectTab, updateFilters, openArtifact, openActionDialog, updateComment, confirmAction, closeDialog
}
```

The action dialog state includes `{ action, artifact, resulting_status, comment, error, submitting, triggerId }`; `confirmAction` cannot call the API until `comment.trim()` is non-empty. Successful responses replace inventory, Review Center, feedback, journal, and summary slices from fresh API reads.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Pure Review Center rendering | `npx vitest run tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs` | Exit 0; tabs, filters, statuses, reasons, evidence paths, badge, and mobile card markup are rendered with escaped content |
| A2 | Controller and dialog behavior | `npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/artifactModalController.test.mjs` | Exit 0; confirm stays disabled for blank comments, stale/conflict responses keep the dialog open, success refreshes all projections, and focus returns to the trigger |
| A3 | Startup and route compatibility | `npx vitest run tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0; existing routes load and Review Center is reachable by hash navigation and API refresh |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Review Center desktop | Start the branch server with `bash skills/strategy-knowledge/scripts/run.sh dashboard --port 4323`, open `http://127.0.0.1:4323/#/review-center`, capture Queue/Feedback/Decision history in dark and light themes at 1440px and 1024px | Queue actions, reasons, status labels, evidence paths, filters, and attention badge are readable with no overlap or clipped text | `output/playwright/knowledge-review-center/stage-5/desktop/` |
| E2 | Action dialogs | From a Draft and Needs review row, activate Promote, Approve, Request changes, Reject, and feedback; capture blank, filled, success, stale, and error states | Each dialog names the artifact/digest and resulting status, traps focus, disables confirm for blank comments, exposes Cancel/Close, and shows one live-region result | `output/playwright/knowledge-review-center/stage-5/dialogs/` |
| E3 | Mobile Review Center | Capture Queue, Feedback, Decision history, and one action dialog at 390px in dark and light themes | Stacked cards retain status, reason/comment, action, source path, and 44-by-44 touch targets without horizontal clipping | `output/playwright/knowledge-review-center/stage-5/mobile/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Review Center has all three tabs and required queue/feedback/history data | A1, E1 |
| Every action uses mandatory-comment confirmation | A2, E2 |
| Durable success/error/stale states update without losing context | A2, E2 |
| Keyboard focus entry/trap/return works | A2, E2 |
| Desktop/tablet/mobile layouts preserve all required information | E1, E3 |
| Existing dashboard routes remain usable | A3 |

**Tasks**

1. Add failing render tests for navigation, tab semantics, queue grouping, feedback/history rows, status filters, and mobile card structure.
2. Implement `renderReviewCenter.js` and extend `viewState.js` with immutable Review Center filters, selected artifact, and attention counts.
3. Add failing controller tests for opening confirmation dialogs, comment validation, action-specific impact copy, stale/conflict handling, refresh, live-region messages, and focus restoration.
4. Implement `reviewCenterController.js` and update `artifactModalController.js` so all five actions share the same confirmation boundary.
5. Add route/API refresh wiring in `app.js`, `api.js`, and `render.js`; add accessible banner Close controls and live-region ownership in `renderShared.js`/`renderModal.js`.
6. Update responsive/modal styles and artifact detail action surfaces; keep status meaning visible without color alone.
7. Run A1-A3 and capture E1-E3; commit as `feat: add Review Center dashboard workflow`.

#### Task 6: Browser, Accessibility, Documentation, and Release Gate

### Stage 6 — Browser, Accessibility, Documentation, and Release Gate

**Milestone:** The complete Review Center workflow is verified against the acceptance criteria in real Chromium/Firefox/WebKit flows and repository quality gates, with durable evidence and operator documentation.

**Branch:** `codex/knowledge-inventory-review-design-s6`

**Files touched:**
- Create: `tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs`
- Create: `tools/knowledge-dashboard/test/browser/reviewCenterFixtures.mjs`
- Create: `tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs`
- Modify: `tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.mjs`
- Modify: `tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs`
- Modify: `tools/knowledge-dashboard/test/run-a11y.mjs`
- Modify: `playwright.config.mjs`
- Modify: `tools/knowledge-dashboard/README.md`
- Modify: `skills/strategy-knowledge/SKILL.md`
- Modify: `skills/strategy-knowledge/references/review-and-promotion.md`
- Modify: `docs/handoffs/2026-08-07-knowledge-inventory-review-center.md`

**Interfaces:**

```js
runBrowserMatrix({ baseURL, evidenceRoot }) -> Promise<{ passed, screenshots, snapshots, a11y, diagnostics }>
verifyReviewCenterEvidence(root) -> { ok: true, acceptanceIds: Array<number> }
```

The browser fixture exposes one artifact for each visible status, one stale prior digest, and one immutable staging file. Evidence manifests must map acceptance IDs 1-32 to a passing test or a named screenshot/report; missing mappings fail the verifier.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Review Center browser flows | `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1` | Exit 0; Queue filters, every action dialog, validation, success/error/stale behavior, feedback discovery, and banner dismissal pass |
| A2 | Responsive/theme matrix | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1` | Exit 0; all configured desktop/tablet/mobile dark/light/browser projects pass with no new contract failures |
| A3 | Accessibility assertions | `node tools/knowledge-dashboard/test/run-a11y.mjs --main-evidence output/playwright/knowledge-review-center/stage-6/a11y.json` | Exit 0; axe violations are zero and focus/live-region/target-size assertions pass |
| A4 | Evidence verifier | `node tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs --root output/playwright/knowledge-review-center/stage-6` | Exit 0; manifest lists screenshots, snapshots, console/request diagnostics, and all acceptance-flow IDs |
| A5 | Focused and repository gates | `npx vitest run tools/knowledge-dashboard/test skills/strategy-knowledge/scripts/test && git diff --check && npm test` | Exit 0 for every command; all Vitest, isolation, bats, cleanup, and diff checks pass |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Acceptance-flow evidence index | Open `output/playwright/knowledge-review-center/stage-6/review-summary.md` | Every acceptance criterion 1-32 links to a passing test or a falsifiable screenshot/report; no criterion is silently unproven | `output/playwright/knowledge-review-center/stage-6/review-summary.md` |
| E2 | Final visual matrix | Open the generated desktop/tablet/mobile dark/light screenshot contact sheets | No overlap, clipped controls, color-only status meaning, missing reasons, or inaccessible touch targets; feedback appears newest-first | `output/playwright/knowledge-review-center/stage-6/contact-sheets/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Primary Review Center workflows work in a real browser | A1, E1 |
| Responsive and theme matrix remains stable | A2, E2 |
| Focus, live regions, Close controls, and target sizes meet accessibility requirements | A3, E2 |
| Evidence is complete and auditable | A4, E1 |
| Repository quality gates pass | A5 |

**Tasks**

1. Add fixture records for Draft, Needs review, Needs process, Changes requested, Published, Processed, and Rejected, including stale history and immutable staging bytes.
2. Add browser tests for navigation, all filters, every action dialog, blank-comment validation, focus trap/return, stale/conflict refresh, success banners, feedback newest-first, and banner Close persistence.
3. Extend the existing matrix/a11y harness and evidence verifier to record screenshots, snapshots, console errors, failed requests, live-region announcements, and target-size checks under `output/playwright/knowledge-review-center/stage-6/`.
4. Update README/SKILL/reference docs with the Review Center destinations, lifecycle, canonical paths, processor command, recovery rules, and no-LLM-dashboard boundary.
5. Refresh this handoff with completed stages, verification commands, evidence paths, and the final branch/commit state.
6. Run A1-A5, inspect E1-E2, and commit as `test: verify knowledge review center end to end`.

## Final release checklist

- [x] Every stage is merged into `codex/knowledge-inventory-review-design` with its automated and eyeball evidence reviewed.
- [x] `npx vitest run tools/knowledge-dashboard/test skills/strategy-knowledge/scripts/test` passes.
- [x] `npm test` passes all four gates and `git diff --check` is clean.
- [x] Playwright Review Center flows and the full design matrix pass with no retry-only success.
- [x] axe/a11y evidence reports zero violations and proves focus, live regions, banner Close controls, and 44-by-44 targets.
- [x] `knowledge/staging/*.json` byte comparison proves review and processing did not mutate immutable evidence.
- [x] Processing manifests and promotion reservations are retained under the canonical state root and are recoverable after interruption.
- [x] README, SKILL, review reference, and the handoff describe the final operator workflow and authoritative paths.
- [x] No secrets, webhook URLs, or unrelated generated output are committed.
