# Knowledge Inventory Dashboard Workflow Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the approved workflow-separated Knowledge Ops dashboard with universal artifact feedback, replayable immutable evaluation drafts, a dedicated Golden Plans destination, and guarded offline promotion apply.

**Architecture:** Keep repository files authoritative and put mutable dashboard workflow state under the configured dashboard state root. Pure modules own normalization, validation, digests, and state transitions; filesystem, process, and HTTP effects remain in focused repositories and adapters. Browser renderers consume explicit view models and never submit executable evaluation JSON to replay endpoints.

**Tech Stack:** Node.js 22+ ES modules, native HTTP and filesystem APIs, Vitest, existing Playwright browser tests, Playwright CLI, HTML/CSS/vanilla JavaScript.

## Global Constraints

- Use TDD for every behavior: add one failing test, observe the expected failure, add the smallest implementation, and rerun the focused test.
- Keep `all` backward compatible as Phase 0 + Phase 4.5 + Golden; new dashboard aggregate is `retrieval-all` and excludes Golden.
- All new digest strings use `sha256:<64 lowercase hex>`; historical bare result digests remain readable.
- Draft revisions, replay inputs, promotion packets, decisions, apply attempts, and Activity events are immutable or append-only.
- Saving or replaying a draft never changes a governed evaluation file.
- Dashboard approval never writes governed evaluation JSON; only the explicit offline apply command may change a non-protected feature worktree.
- Golden Plans are never presented as retrieval evaluations and have no fabricated comparison result.
- Preserve working verification artifacts under `output/playwright/knowledge-dashboard-workflow/stage-<N>/`; copy curated screenshots and a checksum/build/command manifest into tracked `docs/stage-evidence/knowledge-dashboard-workflow-s<N>/` in the same stage PR.
- Per the user's explicit delivery instruction, every stage branch starts from the latest `origin/main`, opens a PR directly to `main`, and merges only after that stage's blocking verification passes. This direct-to-main topology overrides the default integration-branch topology in the generic stage template.
- Keep the Codex-managed worktree at `/Users/xuyin/.codex/worktrees/9e4c/qa-skills` throughout all stages.
- The specification and this implementation plan land through a baseline documentation PR before Stage 1 branches from the resulting `origin/main`; no stage is allowed to lose its governing documents.

## Context

- `tools/knowledge-dashboard/lib/knowledgeInventory.mjs` currently maps raw `draft` to displayed `needs-update` and counts `needsUpdate`.
- `tools/knowledge-dashboard/static/renderModal.js` currently opens artifact details on a Summary tab and limits review controls by governance state.
- `skills/strategy-knowledge/scripts/lib/corpus/publishProposal.mjs` privately resolves publication target, reviewed frontmatter, and `body_path` versus `body_preview`; the dashboard cannot yet show the exact candidate publication.
- `tools/knowledge-dashboard/lib/evaluationCatalog.mjs` currently normalizes and loses evaluator-specific case fields, includes Golden in the evaluation catalog, and stores simplified mutable-workflow drafts as schema v1.
- `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs` currently accepts `all`, which intentionally includes Golden for existing callers.
- `tools/knowledge-dashboard/static/renderEvaluation.js` currently displays Golden beside retrieval suites and offers a disabled-draft save without replay or promotion lifecycle.
- `tools/knowledge-dashboard/lib/artifactReader.mjs` currently exposes Golden components through generic artifact/reference handling rather than a case-level Golden catalog.
- The approved contract is `docs/superpowers/specs/2026-08-05-knowledge-inventory-dashboard-workflow-redesign.md`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Delivery topology | Five sequential PRs directly to `main` | One long-lived integration PR | Medium: branch ancestry, handoff, and release history |
| Candidate publication | Shared resolver used by publisher and dashboard | Duplicate preview serializer | High: review and publish bytes can diverge |
| Evaluation definition | Raw schema-v1 benchmark case object | Existing simplified dossier object | High: replay and apply would silently lose evaluator behavior |
| Draft model | Immutable schema-v2 revisions | Overwrite one draft file | Medium: replay/promotion provenance and recovery |
| Replay execution | Trusted single-case runner with persisted immutable input | Client-submitted JSON or full-suite replay | High: command injection and audit mismatch |
| Golden placement | Dedicated destination and API | Evaluation suite card | Medium: product semantics, navigation, tests |
| Apply boundary | Explicit guarded CLI with claim and write-ahead journal | Dashboard request writes governed files | High: source-control safety and crash recovery |

## Assumptions & open questions

- The user approved the complete design specification and explicitly authorized staged PR creation and merge to `main`; no product decision remains open.
- GitHub authentication and the `origin` remote are available. A transient CI or merge conflict is remediated in the active stage branch and verification is rerun.
- Existing dashboard visual language, fonts, themes, and focus manager remain the design foundation; this is a workflow redesign, not a brand replacement.
- Golden comparison execution remains unavailable and is rendered as an honest placeholder.

## Out of scope

- Implementing a Golden Plan versus backtest-QA-plan comparator.
- Automatically applying knowledge feedback or proposal feedback.
- Renaming or moving an existing evaluation case between suites.
- Publishing evaluation drafts from the dashboard request path.
- Changing retrieval scoring, Golden admission policy, or unrelated dashboard destinations.

## Stages

**Integration branch:** `main` by explicit user instruction. Stage branches are based sequentially on the latest `origin/main` and PR directly to `main`.

### Stage 1 — Inventory draft and feedback workflow

**Milestone:** Inventory displays `draft`, every artifact can persist digest-bound feedback, artifact details open on Knowledge content without Summary, and needs-review proposals show the exact candidate publication bytes resolved by the publisher.

**Branch:** `codex/knowledge-dashboard-inventory-s1`

**Files touched:**

- Create `skills/strategy-knowledge/scripts/lib/corpus/proposalPublication.mjs`.
- Modify `skills/strategy-knowledge/scripts/lib/corpus/publishProposal.mjs`.
- Modify `tools/knowledge-dashboard/lib/knowledgeInventory.mjs`.
- Create `tools/knowledge-dashboard/lib/feedbackRequestStore.mjs`.
- Modify `tools/knowledge-dashboard/lib/journeyJournal.mjs` and its tests for stable event IDs plus process-start-aware stale-lock recovery.
- Modify `tools/knowledge-dashboard/lib/artifactReader.mjs`.
- Modify `tools/knowledge-dashboard/server.mjs`.
- Create `tools/knowledge-dashboard/static/renderArtifactDetail.js`.
- Modify `tools/knowledge-dashboard/static/renderInventory.js`, `renderModal.js`, `viewState.js`, `app.js`, `api.js`, `modal.css`, and `responsive.css`.
- Add or modify focused tests under `skills/strategy-knowledge/scripts/test/corpus/` and `tools/knowledge-dashboard/test/`.
- Modify browser fixture/oracle/contract files under `tools/knowledge-dashboard/test/browser/`.

**Interfaces:**

```js
export async function resolveCandidatePublication({ knowledgeRoot, proposal })
// => Object.freeze({
//   target_path, candidate_content, candidate_digest,
//   body_source: 'body-path' | 'body-preview',
//   body_source_path, fallback_reason
// })

export function normalizeInventory(records)
// draft -> { status: 'draft', searchable: false, feedback_allowed: true }

// GET /api/artifacts/:artifactId/preview adds promotion_preview only for staging-proposal.
// POST /api/feedback accepts only
// { request_id, artifact_id, artifact_digest, reviewer, note }
// for every inventory status after digest validation; governance actions are impossible here.
```

- [ ] **Task 0: Initialize the durable handoff**

Before the first red test, create `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` from the repository handoff template. Record the Stage 1 base SHA, branch, plan/spec paths, state/evidence roots, and an empty command ledger that is filled after each red/green/verification command.

- [ ] **Task 1: Share the publication resolver with byte-parity tests**

Add failing cases to `publishProposal.test.mjs` proving that a full `body_path`, a missing-path preview fallback, reviewed frontmatter, target path, and `candidate_digest` are identical between preview and publication. Add absolute-path, `..` traversal, symlink escape, slug traversal, permission/read error, and unexpected-file-type cases; only `ENOENT`/`ENOTDIR` may use preview fallback. Run:

```bash
npx vitest run skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs
```

The new tests must fail because `resolveCandidatePublication` does not exist. Implement `proposalPublication.mjs` as pure target/frontmatter transforms plus confined body I/O, then make `publishProposal.mjs` consume its serialized bytes. Rerun until the focused test passes.

- [ ] **Task 2: Rename displayed status and make feedback eligibility explicit**

Add failing `knowledgeInventory.test.mjs` assertions for `draft`, `counts.draft`, draft filtering/sorting, processed-only retrieval, and `feedback_allowed: true` on processed, rejected, needs-review, draft, current, system, unknown-status, and missing-status records. Implement the immutable mappings and update browser view-state count names and inventory copy. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs
```

- [ ] **Task 3: Expose exact proposal preview and universal feedback through the API**

Add failing reader/server tests that obtain a staging proposal preview and assert:

```js
expect(preview.promotion_preview).toMatchObject({
  target_path: expect.stringMatching(/\.md$/),
  candidate_content: expect.any(String),
  candidate_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
  body_source: expect.stringMatching(/^body-(path|preview)$/),
})
```

Add table-driven feedback POST coverage for every inventory status, including current system, unknown, and missing-status files, and prove artifact bytes, status, retrieval result, and review decision remain unchanged. The request has a UUID `request_id` and no `action`; prove `approve`, `request-changes`, and `reject` fields are rejected. Inject failure after feedback persistence but before Activity, then retry the same request and prove one feedback event plus one stable Activity event. Race two identical requests and prove the request-level claim yields one pair; reuse the ID with a different note and prove conflict. Kill the prior journal lock owner and prove process-start-aware stale-lock recovery before reconciliation. Update `artifactReader.mjs` to call the shared resolver for staging proposals and make `/api/feedback` validate with `inventoryPreview`. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs
```

- [ ] **Task 4: Replace the artifact modal workflow**

Add failing browser/oracle tests proving the modal tabs are exactly Knowledge content, Lineage, and Review & feedback; Knowledge content is selected initially; Summary is absent; all statuses expose the feedback form; and only governable artifacts expose approve/request-changes/reject. Implement the focused artifact renderer and keep `renderModal.js` as a registry. Needs-review content renders candidate publication first, bounded source proposal JSON second, and an explicit fallback warning when applicable. Run the static fixture/contract tests with Vitest and real browser specs with Playwright:

```bash
npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1
```

- [ ] **Task 5: Capture and inspect Stage 1 evidence**

Start the real dashboard on port 4319, use Playwright CLI with fresh snapshots, and save desktop/mobile dark/light screenshots plus interaction notes under `output/playwright/knowledge-dashboard-workflow/stage-1/`. Inspect every image for clipping, focus, correct tabs, candidate content hierarchy, feedback success copy, and zero horizontal overflow. Copy curated images plus their SHA-256/build/command manifest into `docs/stage-evidence/knowledge-dashboard-workflow-s1/` and record the red/green commands in the handoff.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Publisher and candidate preview byte parity | `npx vitest run skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs` | Exit 0, zero failed tests |
| A2 | Inventory normalization and feedback API | `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0, zero failed tests |
| A3 | Artifact static and browser interaction contracts | `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | Exit 0, zero failed tests |
| A4 | Repository formatting guard | `git diff --check` | Exit 0 |
| A5 | Full repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Inventory status and filters | `http://127.0.0.1:4319/` → Inventory | Draft replaces Needs update everywhere; all rows remain aligned | `output/playwright/knowledge-dashboard-workflow/stage-1/inventory-desktop-dark.png` |
| E2 | Needs-review publication preview | Open a needs-review artifact | Candidate publication is primary, fallback/source truth is explicit, Summary absent | `output/playwright/knowledge-dashboard-workflow/stage-1/needs-review-content.png` |
| E3 | Feedback across statuses | Open processed, rejected, current, and draft artifacts | Same append-only feedback affordance and success semantics; no optimistic status change | `output/playwright/knowledge-dashboard-workflow/stage-1/feedback-statuses.png` |
| E4 | Responsive artifact modal | Repeat E2 at 390×844 | No horizontal overflow; tabs, content, controls, and close affordance remain reachable | `output/playwright/knowledge-dashboard-workflow/stage-1/artifact-mobile-light.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `draft` replaces `needs-update` | A2, E1 |
| Every status persists feedback without side effects | A2, A3, E3 |
| Summary is removed and content is default | A3, E2 |
| Needs-review exact candidate matches publisher | A1, A2, E2 |

### Stage 2 — Retrieval evaluation definitions and immutable drafts

**Milestone:** Evaluation APIs expose only complete Phase 0/4.5 raw definitions, `retrieval-all` excludes Golden, and schema-v2 draft revisions preserve every evaluator field without activating governed cases.

**Branch:** `codex/knowledge-dashboard-evaluation-domain-s2`

**Files touched:**

- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs` and its test.
- Modify `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suiteRunner.mjs` and `scripts/run-suite.mjs` plus tests.
- Create `tools/knowledge-dashboard/lib/evaluationDraftStore.mjs` and `evaluationErrors.mjs` plus tests.
- Refactor `tools/knowledge-dashboard/lib/evaluationCatalog.mjs` and tests.
- Modify `tools/knowledge-dashboard/lib/evalReader.mjs`, `server.mjs`, and server tests.

**Interfaces:**

```js
export const RETRIEVAL_SUITES = Object.freeze(['phase0', 'phase45'])
export function normalizeEvaluationCaseDefinition(suite, value)
export function definitionDigest(definition) // `sha256:${stableDigest(definition)}`
export function runOfflineCase(corpusRoot, suite, definition)

export function createEvaluationDraftStore({ stateRoot, catalog, now, identity })
// list(), get(draftId), save({ kind, ... })
```

- [ ] **Task 1: Define the canonical executable case contract**

Create failing tests with a complete Phase 0 case, complete Phase 4.5 case, unknown key, wrong nested type, missing fixture field, and array-order preservation. Implement suite-specific schema-v1 normalization and canonical digesting in `evaluationCaseDefinition.mjs`. Run:

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationCaseDefinition.test.mjs
```

- [ ] **Task 2: Add `retrieval-all` without changing legacy `all`**

Add failing suite-runner and CLI tests proving `retrieval-all` produces Phase 0 + Phase 4.5 only while `all` still produces Phase 0 + Phase 4.5 + Golden. Implement the selector and label historical `all` inventories `legacy-mixed: true` in the dashboard reader. Run:

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/suite.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs tools/knowledge-dashboard/test/evalImportedRuns.test.mjs
```

- [ ] **Task 3: Return raw retrieval cases and derived dossiers**

Replace the lossy normalized definition source with raw case objects plus derived labels. Add API tests for `GET /api/evaluation-cases` and `GET /api/evaluation-cases/:caseId`, proving Golden is absent and fields such as fixtures, facet assertions, mutation guards, expected-empty, and projection-error expectations survive. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs
```

- [ ] **Task 4: Persist immutable schema-v2 draft revisions**

Write failing tests for edit/new discriminated unions, exact keys, stale base, cross-suite case collisions, latest-revision supersession, immutable case/suite identity, legacy-incomplete inspection, replay refusal metadata, governed-case rehydration, and two simultaneous successors. Implement an atomic series claim so latest-revision compare-and-write cannot fork. Add route-specific 1 MiB evaluation-body parsing and `413 REQUEST_BODY_TOO_LARGE` while retaining 64 KiB on other mutations. Replace `/api/evaluation-case-drafts` with list/get/post `/api/evaluation-drafts` routes and stable error envelopes. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/evaluationDraftStore.test.mjs tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs
```

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Canonical definition schema and digest | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationCaseDefinition.test.mjs` | Exit 0 |
| A2 | Retrieval-only selector compatibility | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/suite.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs` | Exit 0 |
| A3 | Draft/API persistence contract | `npx vitest run tools/knowledge-dashboard/test/evaluationDraftStore.test.mjs tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0 |
| A4 | Repository formatting guard | `git diff --check` | Exit 0 |
| A5 | Full repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — this stage is an internal data/API boundary; browser workflow and screenshots land in Stage 3. Commit a machine-readable command/result/checksum manifest at `docs/stage-evidence/knowledge-dashboard-workflow-s2/verification.json` so its nonvisual evidence remains durable.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Complete raw definitions survive API and draft save | A1, A3 |
| `retrieval-all` excludes Golden while `all` remains compatible | A2 |
| Draft revisions are immutable and inactive | A3 |

### Stage 3 — Evaluation replay and promotion workflow

**Milestone:** Operators can replay the current governed case, save/replay an inactive draft with separately persisted evidence, and move a replayed draft through proposal and terminal review without changing governed JSON.

**Branch:** `codex/knowledge-dashboard-evaluation-lifecycle-s3`

**Files touched:**

- Modify `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suiteRunner.mjs` and add single-case tests.
- Create `tools/knowledge-dashboard/lib/evaluationReplayStore.mjs`, `evaluationReplayAdapter.mjs`, `evaluationPromotionStore.mjs`, and focused tests.
- Modify `tools/knowledge-dashboard/lib/evalRunRegistry.mjs`, `evaluationCatalog.mjs`, `server.mjs`, and API tests.
- Modify `tools/knowledge-dashboard/lib/syncOperationLock.mjs` and tests for host/PID/process-start identity plus safe startup reconciliation.
- Create `tools/knowledge-dashboard/static/renderEvaluationLifecycle.js`.
- Refactor `renderEvaluation.js`, `renderModal.js`, `viewState.js`, `api.js`, `app.js`, `components.css`, `modal.css`, and `responsive.css`.
- Modify browser fixture/oracle/contract files.

**Interfaces:**

```js
export async function runOfflineCase(corpusRoot, suite, definition)
// result.suite === suite and result.suites[0].cases.length === 1

// POST /api/evaluation-replays
// { request_id, definition_origin: 'governed', case_id }
// { request_id, definition_origin: 'draft', draft_id }

// POST /api/evaluation-drafts/:draftId/promotions { request_id, actor }
// POST /api/evaluation-promotions/:promotionId/decisions
// { request_id, decision, reviewer, reason, expected_promotion_digest }
```

- [x] **Task 1: Implement the trusted single-case runner**

Add failing tests proving suite is a separate trusted literal, unknown/Golden suites are rejected, the definition digest is checked, mutation/network guards still run, and the result has exactly one case. Implement `runOfflineCase()` beside `runOfflineSuite()`, reusing retrieval evaluation, reports, traces, and result writer. Run:

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/suite.test.mjs
```

- [x] **Task 2: Persist immutable replay inputs and idempotent jobs**

Add failing tests for governed/draft origins, trusted suite manifest, `(suite, definition_digest)` binding, request UUID validation, same-request existing disposition, different-body request-ID conflict, global-operation busy, failed-run retry with `retry_of`, and Activity-after-durable-success ordering. Kill/recreate the registry around durable queued/running fixtures and prove startup reconciliation reclaims a dead/process-start-mismatched operation lock, marks the job interrupted and retryable, and never changes input; prove a verifiably live other owner is not stolen. The adapter must atomically write `input/definition.json` and `input/manifest.json` before execution. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/evaluationReplayStore.test.mjs tools/knowledge-dashboard/test/evalRunRegistry.test.mjs tools/knowledge-dashboard/test/server.test.mjs
```

- [x] **Task 3: Persist promotion packets and terminal decisions**

Add failing tests for replay-required eligibility keyed by `(suite, definition_digest)`, pass/fail replay acceptance, stale draft digest, stale governed base at proposal and approval, new-case collision at proposal and approval, one effective promotion per suite/digest, simultaneous promotion creation, simultaneous approve-versus-reject with one terminal winner, idempotent request IDs, reason requirements, and zero governed-file mutation. Implement atomic definition-level creation and promotion-level decision claims, with pure transitions separately from append-only repository effects. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs tools/knowledge-dashboard/test/server.test.mjs
```

- [x] **Task 4: Redesign the evaluation browser workflow**

Add failing browser tests proving Golden cards/cases are absent, All retrieval uses `retrieval-all`, existing case identity fields are read-only, save copy explicitly says inactive, governed and draft replay buttons are distinct, results persist with origin/digest, promotion stays disabled until matching replay, and approval displays pending apply rather than active. Stage 3 must not render a command for the not-yet-landed Stage 5 script; it shows pending-apply and states that guarded apply tooling is unavailable until installed. Stage 5 replaces that temporary release-safe copy with the exact working command. Implement governed/draft catalogs and lifecycle modal with full common controls plus Advanced evaluator JSON. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1
```

- [x] **Task 5: Capture and inspect Stage 3 evidence**

Use Playwright CLI against the real dashboard to capture governed detail, draft editor, saved inactive draft, draft replay result, promotion gate, terminal review, desktop/mobile, and both themes under `output/playwright/knowledge-dashboard-workflow/stage-3/`. Copy curated images and a checksum/build/command manifest into `docs/stage-evidence/knowledge-dashboard-workflow-s3/`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Single-case runner | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationSuite.test.mjs` | Exit 0 |
| A2 | Replay/promotion persistence and API | `npx vitest run tools/knowledge-dashboard/test/evaluationReplayStore.test.mjs tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0 |
| A3 | Evaluation static and browser lifecycle | `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | Exit 0 |
| A4 | Repository formatting guard | `git diff --check` | Exit 0 |
| A5 | Full repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Governed and draft replay separation | Evaluations → open governed case → Edit as draft | Current and draft definitions/results are visibly separate; save is explicitly inactive | `output/playwright/knowledge-dashboard-workflow/stage-3/evaluation-lifecycle-desktop.png` |
| E2 | Draft replay evidence | Save & replay draft | Result shows origin, definition digest, suite, persisted run ID, and pass/fail | `output/playwright/knowledge-dashboard-workflow/stage-3/draft-replay-result.png` |
| E3 | Promotion gate and terminal review | Propose replayed draft, then review | Gate names prerequisites; approval says pending apply and never active | `output/playwright/knowledge-dashboard-workflow/stage-3/promotion-review.png` |
| E4 | Mobile evaluation editor | Repeat draft flow at 390×844 | Read-only identity, Advanced JSON, validation, and actions remain legible without overflow | `output/playwright/knowledge-dashboard-workflow/stage-3/evaluation-mobile-light.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Governed case replays from authoritative definition | A1, A2, E1 |
| Draft replay persists separate immutable evidence | A2, A3, E2 |
| Promotion requires matching completed replay | A2, A3, E3 |
| Approval does not change governed JSON | A2, E3 |

### Stage 4 — Dedicated Golden Plans destination

**Milestone:** Golden Plans has its own catalog and detail modal with deterministic origin/purpose copy, manifest skips separated from cases, every component expanded by default, and an honest unavailable-comparison placeholder.

**Branch:** `codex/knowledge-dashboard-golden-plans-s4`

**Files touched:**

- Create `tools/knowledge-dashboard/lib/goldenPlanCatalog.mjs` and tests.
- Refactor Golden component handling in `artifactReader.mjs` and `referenceReader.mjs`.
- Modify `server.mjs` and tests for Golden APIs.
- Create `tools/knowledge-dashboard/static/renderGoldenPlans.js` and `renderGoldenPlanDetail.js`.
- Modify `render.js`, `renderModal.js`, `renderShared.js`, `viewState.js`, `api.js`, `app.js`, `components.css`, `modal.css`, and `responsive.css`.
- Modify browser fixture/oracle/contract files.

**Interfaces:**

```js
export function createGoldenPlanCatalog({ manifestPath, repoRoot, previewLimit })
// list() => { cases, skips, comparison: { state: 'unavailable' } }
// get(caseId) => { case, origin, purpose, components }

// GET /api/golden-plans
// GET /api/golden-plans/:caseId
```

- [x] **Task 1: Build a resilient case-level Golden catalog**

Add failing tests for all manifest cases regardless of status, separate skips, deterministic origin fields from row + source manifest, ordered six JSON components plus reference plan, missing files, malformed JSON raw content, bounded truncation, full-file digest, and unaffected sibling components. Implement the available/missing/truncated response union. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/goldenPlanCatalog.test.mjs
```

- [x] **Task 2: Add confined Golden APIs and references**

Add failing server tests for list/detail, unknown case, component provenance, and no runnable-comparison fields. Register only existing confined references, preserving preview limits. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/goldenPlanCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/referenceReader.test.mjs
```

- [x] **Task 3: Implement the dedicated destination and expanded detail**

Add failing browser tests for the Golden Plans nav tab, master catalog, separate skipped-source section, status/source snapshot, fixed use/not-use copy, unavailable comparator, native `details open` for all JSON, separate expanded reference-plan disclosure, and nested exact viewer. Extend `run-a11y.mjs` destinations and modal states to cover Golden Plans and the changed artifact/evaluation details. Implement the focused renderers and state/actions. Run:

```bash
npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1
```

- [x] **Task 4: Capture and inspect Stage 4 evidence**

Use Playwright CLI to capture catalog, full detail at the top and scrolled component area, malformed/missing fixture states, mobile, and both themes under `output/playwright/knowledge-dashboard-workflow/stage-4/`. Copy curated images and a checksum/build/command manifest into `docs/stage-evidence/knowledge-dashboard-workflow-s4/`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Golden catalog/component union | `npx vitest run tools/knowledge-dashboard/test/goldenPlanCatalog.test.mjs` | Exit 0 |
| A2 | Golden API confinement | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/referenceReader.test.mjs` | Exit 0 |
| A3 | Golden static and browser contract | `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | Exit 0 |
| A4 | Repository formatting guard | `git diff --check` | Exit 0 |
| A5 | Full repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Golden catalog and skips | `http://127.0.0.1:4319/` → Golden Plans | Cases and skipped sources are clearly separate; no retrieval/run controls | `output/playwright/knowledge-dashboard-workflow/stage-4/golden-catalog.png` |
| E2 | Origin, purpose, and placeholder | Open a Golden case | Origin is factual; use/not-use semantics are explicit; result says comparison unavailable | `output/playwright/knowledge-dashboard-workflow/stage-4/golden-detail-top.png` |
| E3 | Expanded components | Scroll detail modal | Every JSON and reference plan is open, readable, independently fault-tolerant | `output/playwright/knowledge-dashboard-workflow/stage-4/golden-components.png` and `golden-components-lower.png` |
| E4 | Mobile Golden detail | Repeat E2 at 390×844 | Modal scrolls vertically with no horizontal overflow or clipped summaries | `output/playwright/knowledge-dashboard-workflow/stage-4/golden-mobile-light.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Golden is a dedicated non-retrieval destination | A3, E1 |
| Origin and purpose semantics are deterministic | A1, A2, E2 |
| Components default expanded and survive partial faults | A1, A3, E3 |
| Comparison result remains an honest placeholder | A2, A3, E2 |

### Stage 5 — Guarded apply, accessibility, and release verification

**Milestone:** Approved promotions can be applied only by a crash-safe, concurrency-safe command in a non-protected feature worktree, the dashboard reconciles pending/applied/active states truthfully, and the full application passes repository, browser, accessibility, responsive, and evidence gates.

**Branch:** `codex/knowledge-dashboard-apply-and-verification-s5`

**Files touched:**

- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationPromotionApply.mjs` and tests.
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs` and CLI tests.
- Reuse the Stage 1 stable-ID and stale-lock-safe `tools/knowledge-dashboard/lib/journeyJournal.mjs` boundary for apply Activity reconciliation.
- Modify promotion store/catalog reconciliation and dashboard UI copy/actions.
- Modify `tools/knowledge-dashboard/README.md` and root release documentation as required by ship workflow.
- Add/update accessibility, verification, and browser evidence helpers.
- Create or refresh `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md`.

**Interfaces:**

```bash
node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs \
  --state-root /absolute/authoritative-dashboard-state \
  --promotion <promotion-id> \
  --repo-root /absolute/non-protected-feature-worktree
```

```js
// stdout success
{ ok: true, status: 'applied-to-worktree' | 'already-applied', attempt_id, target_file, resulting_digest }

// stdout classified failure
{ ok: false, error: { code, message, retryable, details } }
```

- [ ] **Task 1: Implement pure apply preparation and safety validation**

Add failing tests for approved/replayed input, trusted `--state-root` record resolution/hash relationships, forged embedded roots, unknown/unconfined promotion IDs, suite target mapping, base digest, new-case collision, deterministic replacement/insert, protected branch, detached head, escaped path, and unexpected third digest. Implement pure preparation separately from Git/filesystem effects. Run:

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationPromotionApply.test.mjs
```

- [ ] **Task 2: Implement the claim and write-ahead attempt protocol**

Add failure-injection tests for prepared, renamed, target-directory-fsynced, worktree-written, Activity-appended, complete, and claim-removal boundaries; retries must converge without duplicate events. Add simultaneous-process tests proving one exclusive promotion-target claim, one attempt journal, one stable Activity ID, `APPLY_IN_PROGRESS` for a live loser, process-start-aware same-host recovery, `APPLY_CLAIM_OWNER_UNVERIFIABLE` without mutation for cross-host ownership, and `APPLY_WRITE_CONFLICT` for a third digest. Implement sibling-temp write, file and parent-directory fsync, durable append-only attempt events, stable-ID journey reconciliation, and idempotent claim removal. Run:

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationPromotionApply.test.mjs
```

- [ ] **Task 3: Implement stable CLI output and dashboard reconciliation**

Add CLI tests for exit codes 0–4 and one JSON stdout object. Add dashboard tests proving approved means pending-apply, complete worktree attempt means applied-to-worktree, and Active is derived only when the authoritative governed digest appears. Render the exact apply command and recovery copy after approval. Run:

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/applyEvaluationPromotionCli.test.mjs tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs tools/knowledge-dashboard/test/server.test.mjs
```

- [ ] **Task 4: Run complete automated regression and accessibility gates**

Run all focused tests, the dashboard browser suite, accessibility evidence generator, and full repository gate. Fix product defects with a new red-green cycle; do not weaken assertions.

```bash
npx vitest run tools/knowledge-dashboard/test skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs
npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1
node tools/knowledge-dashboard/test/run-a11y.mjs --output output/playwright/knowledge-dashboard-workflow/stage-5/a11y.json
npm test
```

- [ ] **Task 5: Capture the final visual and interaction evidence matrix**

Use Playwright CLI, fresh snapshot refs, headed rendering, desktop 1440×1000 and mobile 390×844, dark/light themes, and reduced motion. Capture every changed primary state under `output/playwright/knowledge-dashboard-workflow/stage-5/`, open each screenshot, and record inspection outcomes in `verification-manifest.md`. Copy the curated final matrix and manifest into tracked `docs/stage-evidence/knowledge-dashboard-workflow-s5/`.

- [ ] **Task 6: Refresh the durable handoff and stage record**

Update `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` with merged PR URLs, commits, exact commands/results, evidence paths, state roots, and remaining out-of-scope comparator work. Preserve the worktree and the entire `output/playwright/knowledge-dashboard-workflow/` tree.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Apply safety, concurrency, and crash recovery | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationPromotionApply.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/applyEvaluationPromotionCli.test.mjs` | Exit 0 |
| A2 | Complete focused regression | `npx vitest run tools/knowledge-dashboard/test skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs` | Exit 0 |
| A3 | Complete dashboard static/browser regression | `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | Exit 0 |
| A4 | Accessibility | `node tools/knowledge-dashboard/test/run-a11y.mjs --output output/playwright/knowledge-dashboard-workflow/stage-5/a11y.json` | Exit 0 and zero serious/critical violations |
| A5 | Full repository gate | `npm test` | Exit 0 |
| A6 | Repository formatting guard | `git diff --check` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Complete workflow matrix | Open `verification-manifest.md` links | Every approved mockup state has matching real-app evidence and inspection result | `output/playwright/knowledge-dashboard-workflow/stage-5/verification-manifest.md` |
| E2 | Pending apply and reconciliation | Approve a replayed draft, then inspect command/result states | Copy distinguishes pending, worktree-applied, and authoritative Active | `output/playwright/knowledge-dashboard-workflow/stage-5/apply-lifecycle.png` |
| E3 | Desktop theme parity | Inventory, Evaluations, Golden Plans in both themes | Equivalent hierarchy, contrast, focus, and no clipped controls | `output/playwright/knowledge-dashboard-workflow/stage-5/desktop-theme-matrix.png` |
| E4 | Mobile/reduced-motion behavior | Repeat primary flows at 390×844 with reduced motion | No horizontal overflow; dialogs scroll; focus restores; no required motion | `output/playwright/knowledge-dashboard-workflow/stage-5/mobile-reduced-motion.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Apply is restricted to safe feature worktrees | A1 |
| Apply is crash/concurrency safe and idempotent | A1 |
| Dashboard state labels remain truthful through activation | A1, A2, E2 |
| Full application passes regression/accessibility gates | A2, A3, A4, A5 |
| Visual and interaction evidence is preserved | E1, E3, E4 |

## Stage delivery loop

For each stage:

1. Fetch `origin/main` and create the named stage branch from that exact commit.
2. Execute every task using red-green-refactor and record the observed failing and passing commands in the handoff.
3. Run the stage's blocking checks fresh.
4. Capture and inspect every listed evidence artifact; internal-only Stage 2 records API/test evidence and has no visual assertion.
5. Commit only stage-scoped source, tests, tracked `docs/stage-evidence/knowledge-dashboard-workflow-s<N>/` artifacts, plan/handoff updates, version, and changelog changes.
6. Push the branch, create a PR targeting `main`, verify the base and head, wait for required checks, and merge the PR.
7. Fetch the merged `origin/main`, check out the merge commit in the retained worktree, rerun the stage's cheapest API/browser smoke against that exact commit, and record PR URL, merge commit, smoke output, and tracked evidence checksums in the handoff.
8. Never remove the Codex-managed worktree or the retained evidence tree.

Before merge, each tracked evidence manifest records the stage head commit and PR URL. The merge SHA and post-merge smoke output are appended to the durable merged-PR comment immediately after merge and to the tracked handoff in the next stage PR. Stage 5's merge SHA remains in its merged-PR comment and retained local handoff; no fabricated pre-merge merge SHA is written into the Stage 5 manifest.

The exact post-merge smoke matrix is:

| Stage | Command on fetched merge commit | Pass criterion | Durable record |
|---|---|---|---|
| 1 | `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0, zero failed tests | Tee full output plus merge SHA to `output/playwright/knowledge-dashboard-workflow/stage-1/post-merge-smoke.txt`, then attach that file as a comment to the merged Stage 1 PR |
| 2 | `npx vitest run tools/knowledge-dashboard/test/evaluationDraftStore.test.mjs tools/knowledge-dashboard/test/evaluationCatalog.test.mjs` | Exit 0, zero failed tests | Same pattern at `stage-2/post-merge-smoke.txt` and merged Stage 2 PR comment |
| 3 | `npx vitest run tools/knowledge-dashboard/test/evaluationReplayStore.test.mjs tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0, zero failed tests | Same pattern at `stage-3/post-merge-smoke.txt` and merged Stage 3 PR comment |
| 4 | `npx vitest run tools/knowledge-dashboard/test/goldenPlanCatalog.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0, zero failed tests | Same pattern at `stage-4/post-merge-smoke.txt` and merged Stage 4 PR comment |
| 5 | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationPromotionApply.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0, zero failed tests | Same pattern at `stage-5/post-merge-smoke.txt` and merged Stage 5 PR comment |
