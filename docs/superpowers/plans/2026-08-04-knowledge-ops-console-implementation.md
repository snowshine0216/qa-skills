# Knowledge Ops Console Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended when delegation is permitted) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Close every stage with the `stage-done` skill before starting the next stage.

**Goal:** Replace the current release-oriented knowledge dashboard with the accepted five-destination Knowledge Ops Console, using the committed interactive HTML as the visual and interaction oracle and proving production parity through all 72 mandatory Playwright test points.

**Architecture:** Keep the production application modular: pure view derivation and render functions in `static/`, DOM and focus effects at the `app.js` boundary, confined readers and services in `lib/`, and HTTP validation in `server.mjs`. The accepted HTML remains a test oracle, never copied into production; deterministic tracked fixtures drive the same operator journeys against the oracle and an isolated production server.

**Tech Stack:** Node.js ESM, native HTTP and `fetch`, plain HTML/CSS/JavaScript, Vitest 4.1.10, Playwright Test 1.62.1, Chromium/Firefox/WebKit, `playwright-cli`, JSON/JSONL persisted state.

## Global Constraints

- Normative design: `docs/superpowers/plans/assets/2026-08-04-knowledge-ops-console-source-of-truth.html`.
- Semantic contract: `docs/superpowers/specs/2026-08-04-knowledge-ops-console-source-of-truth-design.md`.
- Design identity: `data-design-contract="knowledge-ops-console"` and `data-design-version="2026-08-04-v1"`.
- Top-level navigation contains exactly Inventory, Sync, Evaluations, Retrieval lab, and Activity.
- Dark is the default; the theme control is icon-only and has an accessible name.
- Production reads the repository-wide `knowledge/` corpus, not only one release or the latest sync.
- Every visible source, artifact, digest, snapshot, run, proposal, and JSON reference opens exact confined content; no reference is toast-only.
- System files are hidden by default, pinned when included, excluded from retrieval, read-only, and never governed.
- Request changes requires non-whitespace text and is retractable without deleting Activity history.
- Synchronization covers all configured sources in one parent operation; release values are metadata, not browser selectors.
- Domain knowledge never embeds or reproduces the original QA plan.
- Evaluation positives and negatives render only the actual source knowledge content, including `knowledge/cross-functional/upload-security-recovery.md`; no synthetic explanation or expandable wrapper is inserted.
- Feedback and evaluation-case drafts create reviewable state only; neither silently changes the corpus or starts evaluation.
- Mutable test state always uses an isolated temporary `stateRoot`; tests never mutate operator output.
- All filesystem access remains confined, rejects symlinks and traversal, and never exposes stack traces or unrestricted absolute paths.
- Production remains framework-native and multi-file; the self-contained oracle is not pasted into `static/index.html`.
- TDD is mandatory: every behavior starts with a failing unit, API, or Playwright assertion, then the minimum implementation, then refactoring under green tests.
- Browser evidence is written beneath `output/playwright/knowledge-ops/v1/`; tracked source code never writes evidence into the linked worktree.
- Every stage uses a `codex/` stage branch, is integrated into `codex/knowledge-ops-design-source`, and is closed with `stage-done` before the next stage begins.

---

## Context

- The current shell exposes eleven destinations and a release-specific sync action in `tools/knowledge-dashboard/static/renderShared.js:13`; the accepted design requires five destinations and all-source sync.
- The current startup state and controller are centralized in `tools/knowledge-dashboard/static/app.js:1`; it redraws `innerHTML` and has no modal stack, focus restoration, arbitrary-query retrieval, or request-change lifecycle.
- `tools/knowledge-dashboard/static/viewState.js:37` currently filters artifacts only by ID, kind, and status, slices results to 80, and derives release-page selection. Repository-wide status/type/sort/system-file rules need explicit pure selectors.
- `tools/knowledge-dashboard/static/renderInventory.js:56` and `tools/knowledge-dashboard/static/renderEvidence.js:3` duplicate artifact lists and render selected details in the page. The accepted interaction opens one focused modal from a consolidated Inventory.
- `tools/knowledge-dashboard/static/renderEvidence.js:105` uses a vague suite dropdown and `tools/knowledge-dashboard/static/renderEvidence.js:123` replays a selected evaluation case. They must become explicit suite/case dossiers and free-text retrieval.
- `tools/knowledge-dashboard/lib/artifactReader.mjs:41` reads the committed artifact index plus golden components and already uses confined previews, but it does not classify system files, expose all reference content through stable IDs, or provide the accepted inventory view model.
- `tools/knowledge-dashboard/server.mjs:99` exposes artifact previews, `server.mjs:133` starts one configured source/release, and `server.mjs:142` accepts only `run_id` plus `case_id` retrieval replay. These API contracts must change without weakening origin, content-type, body-size, or confinement checks.
- `tools/knowledge-dashboard/lib/reviewDecisionService.mjs:3` records bundle decisions but has no required change request or retraction state machine.
- `tools/knowledge-dashboard/lib/retrievalLab.mjs:5` reads an evaluation trace instead of ranking the current approved inventory.
- The existing browser suite in `tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs` copies ignored real-output evaluation files. The new design suite needs tracked, deterministic fixtures and isolated state so it runs on a clean clone.
- The current full test baseline has one reproducible race: the server test that starts evaluation immediately after terminal sync can receive `409` because the shared operation lease is released after the terminal run is observable. Stage 0 makes terminal visibility and lease release atomic from the next operation's perspective.
- The design contract names 72 distinct mandatory Playwright IDs: 68 IDs with alphabetic groups plus `PW-A11Y-001` through `PW-A11Y-004`.

## Normative artifact precedence

1. Path confinement, immutable source evidence, append-only Activity, and mutation-origin safety.
2. The committed HTML oracle for layout, labels, hierarchy, responsive behavior, and visible interaction state.
3. The design specification for data meaning, consequences, lifecycle, and verification.
4. Existing dashboard behavior only where it does not conflict with the first three sources.

## File and responsibility map

| Area | File | Responsibility after implementation |
|---|---|---|
| Shell | `tools/knowledge-dashboard/static/index.html` | Minimal document shell, design contract attributes, stylesheet/module loading, skip link. |
| Controller | `tools/knowledge-dashboard/static/app.js` | API effects, event delegation, polling, modal open/close effects, and transition dispatch. |
| State | `tools/knowledge-dashboard/static/viewState.js` | Immutable initial state, pure reducers, inventory filtering/sorting, eligibility, and derived counts. |
| Focus | `tools/knowledge-dashboard/static/focusManager.js` | Modal initial focus, nested focus trap, trigger restoration, scroll restoration, and `Ctrl/Cmd+K`. |
| Shared rendering | `tools/knowledge-dashboard/static/renderShared.js` | Five-destination header/navigation, Help trigger, reusable status/reference/loading/error markup. |
| Modal rendering | `tools/knowledge-dashboard/static/renderModal.js` | Artifact, sync-item, evaluation-case, reference, Help, feedback, and case-draft dialog shells. |
| Inventory | `tools/knowledge-dashboard/static/renderInventory.js` | Repository-wide summary, search/sort/filter controls, system toggle, governed rows, and modal panes. |
| Sync | `tools/knowledge-dashboard/static/renderSync.js` | Scan, all-source run, durable progress/history, every configured item, detail and remediation state. |
| Evaluation | `tools/knowledge-dashboard/static/renderEvaluation.js` | Explicit suite cards/table, exact case dossiers, actual knowledge bodies, and case-draft form. |
| Retrieval | `tools/knowledge-dashboard/static/renderRetrieval.js` | Arbitrary query, ranked approved results, result details, and feedback entry. |
| Activity | `tools/knowledge-dashboard/static/renderActivity.js` | One chronological append-only audit stream with consequence and reference links. |
| CSS | `tools/knowledge-dashboard/static/theme.css` | Accepted dark/light tokens, local font faces, and reduced-motion token behavior. |
| CSS | `tools/knowledge-dashboard/static/styles.css` | Reset, shell, typography, navigation, common controls, and shared surfaces. |
| CSS | `tools/knowledge-dashboard/static/components.css` | Inventory, sync, evaluation, retrieval, Activity, badges, and form components. |
| CSS | `tools/knowledge-dashboard/static/modal.css` | Overlay, stacked dialog, tabs, exact-content viewer, focus, and internal scrolling. |
| CSS | `tools/knowledge-dashboard/static/responsive.css` | Accepted tablet/mobile layout, touch targets, sheet geometry, and overflow prevention. |
| API client | `tools/knowledge-dashboard/static/api.js` | Exact typed-by-convention GET/POST calls; no DOM or state mutation. |
| Inventory reader | `tools/knowledge-dashboard/lib/artifactReader.mjs` | Operator/system inventory, artifact content, eligibility metadata, and digest-bound records. |
| References | `tools/knowledge-dashboard/lib/referenceReader.mjs` | Stable reference registry and exact confined text/JSON/chunk reads. |
| Reviews | `tools/knowledge-dashboard/lib/reviewLifecycle.mjs` | Pure transition validation and effective review state from append-only events. |
| Reviews | `tools/knowledge-dashboard/lib/reviewDecisionService.mjs` | Persist approve/reject/request/retract events and enforce governability/digest checks. |
| Sync | `tools/knowledge-dashboard/lib/syncRunRegistry.mjs` | One durable all-configured-sources parent run, scan result, retry/resume, and child item aggregation. |
| Sync | `tools/knowledge-dashboard/lib/syncRunAdapter.mjs` | Execute configured child source syncs and emit normalized item evidence. |
| Evaluation | `tools/knowledge-dashboard/lib/evaluationCatalog.mjs` | Normalize suites/cases, resolve JSON and knowledge references, validate draft schemas. |
| Retrieval | `tools/knowledge-dashboard/lib/retrievalLab.mjs` | Pure tokenize/rank/explain pipeline over approved searchable inventory. |
| HTTP | `tools/knowledge-dashboard/server.mjs` | Routing, exact-key input schemas, origin/content-type checks, error status mapping, static assets. |
| Fixtures | `tools/knowledge-dashboard/test/fixtures/knowledge-ops/` | Frozen inventory, system, sync, evaluation, knowledge, reference, and event data shared by tests. |
| Harness | `tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.mjs` | Per-test temporary roots and production fixture server lifecycle. |
| Harness | `tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.mjs` | Localhost oracle server, local font assets, design identity, and deterministic reset. |
| Contract | `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs` | All 72 stable `PW-*` journeys and matching oracle/production states. |
| Reporting | `tools/knowledge-dashboard/test/browser/knowledgeOpsReporter.mjs` | Fail flakes/missing evidence; write result manifest, diagnostics, and Markdown summary. |
| Playwright | `playwright.config.mjs` | MX-01 through MX-09 projects, retries/traces, isolated output, and CI safeguards. |

## Stable interfaces

The implementation may add fields, but later stages rely on these names and meanings:

```js
// referenceReader.mjs
createReferenceReader({ roots, maxInlineBytes = 16 * 1024 * 1024 })
  .register({ kind, rootKey, path, label }) // -> { reference_id, label, media_type }
  .read(referenceId, { offset = 0, length = 512 * 1024 })
// -> { reference_id, label, path, media_type, digest, byte_count,
//      offset, content, next_offset, complete }

// reviewLifecycle.mjs
deriveReviewState({ artifact, events })
// -> { status, governable, active_change_request, available_actions }
validateReviewTransition({ artifact, current, action, reason, expected_digest })
// action: 'approve' | 'reject' | 'request-changes' | 'retract-change-request'

// syncRunRegistry.mjs
registry.scanAll()                         // -> immutable ScanResult
registry.startAll({ scope: 'all-configured-sources' }) // -> durable ParentRun
registry.resume(runId)
registry.retryFailed(runId)

// evaluationCatalog.mjs
catalog.listSuites()                       // -> { suites: SuiteSummary[] }
catalog.getCase(caseId)                    // -> exact CaseDossier
catalog.saveDraft(input)                   // -> { draft, application_state: 'not-enabled' }

// retrievalLab.mjs
retrieveKnowledge({ query, limit, artifacts })
// -> { query, snapshot_id, results: [{ artifact_id, digest, score, type,
//      title, source, explanation }] }
```

The reference endpoint is `GET /api/references/:reference_id?offset=<integer>&length=<integer>`. `reference_id` is server-issued from an indexed root/path pair; the browser never submits an unrestricted filesystem path. Representative files load fully. Files above 16 MiB use confined chunks, display byte progress, and are considered exact only after the final chunk digest matches.

Review mutations use `POST /api/artifacts/:artifact_id/reviews` with exact keys:

```json
{
  "action": "request-changes",
  "reviewer": "local-operator",
  "reason": "State the reusable acceptance invariant and remove copied QA-plan steps.",
  "expected_digest": "sha256:fixture-domain-proposal"
}
```

The all-source start mutation uses `POST /api/sync-runs` with only:

```json
{ "scope": "all-configured-sources" }
```

Free-text retrieval uses `POST /api/retrieval-lab` with only:

```json
{ "query": "How should an interrupted secure upload recover?", "limit": 10 }
```

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Activity structure | One stream with an in-page event-type filter that includes Feedback | Separate Feedback destination | Low: renderer/filter and navigation only; event schema stays unified. |
| Rejected inventory | Visible under All and searchable; excluded from retrieval | Hidden until a rejected filter is selected | Low: one selector and count expectation. |
| Large exact references | Full inline content through 16 MiB, then confined digest-verified chunks | Reject, stream continuously, or download only | Medium: endpoint response and viewer state change, confinement stays reusable. |
| Approve/reject notes | Optional; Request changes is the only action requiring text | Require a note for every decision | Medium: API validation, modal flow, fixtures, and nine governance tests change. |
| Mobile detail model | Near-full-width stacked overlay matching the oracle | Full-screen route | High: history, state restoration, focus, screenshots, and test journeys change. |
| Visual thresholds | `0.5%` full-view, `0.1%` modal/reference, pixel threshold `0.15` | Looser or component-specific thresholds | Low mechanically, high review risk because it changes the acceptance bar. |
| All-source execution | One durable parent run with bounded child-source execution and one global lease | Independent browser-started runs per source | High: run identity, recovery, scan counts, Activity, and API contract change. |
| Font delivery | Repository-pinned Bricolage Grotesque and Source Code Pro WOFF2 files served locally to oracle and production | Network fonts or system fallbacks | Medium: screenshots and CSP change; local assets remove network and rasterization drift. |
| Existing review bundles | Preserve backend compatibility while Inventory becomes the only review UI | Delete bundle APIs during the redesign | Medium: removal would disrupt existing automation and historical review evidence. |

## Assumptions & open questions

- The operator's prior “good” approvals accept design version `2026-08-04-v1`; implementation changes the oracle only through its drift policy.
- The current branch `codex/knowledge-ops-design-source` is the integration branch and will eventually target the repository's base branch.
- “All configured sources” means every entry in `knowledge/config/confluence-sources.json`; each entry's release remains source metadata used by its existing adapter.
- The production server continues to bind only to `127.0.0.1`.
- Actual content means byte-for-byte text/JSON from a confined indexed file; Markdown may have a readable rendering only when raw exact content remains available in the same viewer.
- Fixture mutations persist for the life of one Playwright test context only and reset between tests.
- There are no blocking open questions. A reviewer who disagrees with a row in “Decisions likely to change” should revise it before approving Stage 0.

## Out of scope

- Publishing or applying approved knowledge from the browser.
- Automatically applying feedback or enabling evaluation drafts.
- Governing immutable source evidence, system files, or raw snapshots.
- Arbitrary local path browsing.
- Replacing existing sync/evaluation CLIs; the dashboard orchestrates and displays them.
- Rewriting domain knowledge files as part of the UI implementation; the UI enforces and displays the established concise format.
- Removing historical bundle, glossary, or journey evidence.
- Adding a frontend framework or a new server framework.

---

## Stages

**Integration branch:** `codex/knowledge-ops-design-source` — contains the approved specification and HTML oracle. Stage branches are `codex/knowledge-ops-design-source-s0` through `codex/knowledge-ops-design-source-s7`; each is reviewed into the integration branch and closed with `stage-done`. The integration branch targets the base branch only after Stage 7.

### Stage 0 — Deterministic contract harness and baseline stabilization

**Milestone:** A clean clone can start isolated oracle and production fixtures, identify design version `2026-08-04-v1`, run the contract smoke test without operator output, and start evaluation immediately after a terminal sync without a spurious `409`.

**Branch:** `codex/knowledge-ops-design-source-s0`

**Files touched:**

- Create `tools/knowledge-dashboard/test/fixtures/knowledge-ops/fixture.json`.
- Create `tools/knowledge-dashboard/test/fixtures/knowledge-ops/knowledge/inventory/artifacts.json`.
- Create `tools/knowledge-dashboard/test/fixtures/knowledge-ops/knowledge/cross-functional/upload-security-recovery.md`.
- Create `tools/knowledge-dashboard/test/fixtures/knowledge-ops/knowledge/runs/sync-all-a193/manifest.json`.
- Create `tools/knowledge-dashboard/test/fixtures/knowledge-ops/evaluation/phase0.json`, `phase45.json`, and `golden.json`.
- Create `tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.mjs`.
- Create `tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.mjs`.
- Create `tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs`.
- Create `tools/knowledge-dashboard/static/assets/fonts/` with the pinned WOFF2 files and license text.
- Modify `docs/superpowers/plans/assets/2026-08-04-knowledge-ops-console-source-of-truth.html` only to use the local oracle font route; do not change visible design or `data-design-version`.
- Modify `tools/knowledge-dashboard/lib/syncOperationLock.mjs`.
- Modify `tools/knowledge-dashboard/lib/syncRunRegistry.mjs` and `tools/knowledge-dashboard/lib/evalRunRegistry.mjs` only where terminal publication and lease release meet.
- Modify `tools/knowledge-dashboard/test/server.test.mjs` and the existing dashboard browser setup to remove ignored-output fixture dependencies.

**Interfaces:**

- Produces `createKnowledgeOpsFixture()` returning `{ roots, reset, dispose }` with a fresh `stateRoot` and tracked read-only inputs.
- Produces `startKnowledgeOpsOracle()` returning `{ url, close }`, served on `127.0.0.1` with local fonts.
- Guarantees a terminal operation is not observable as startable until the shared lease is released.

**Execution tasks:**

- [x] Write `knowledgeOpsContract.test.mjs` assertions for the design attributes, seven representative operator records, two system files, four sync item states, three evaluation suites, the exact manifest fields, and exact upload-security source body.
- [x] Run `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs` and confirm failure because the tracked fixture/harness does not exist.
- [x] Add the frozen fixture tree and pure fixture loader; rerun until the contract test passes without reading `<mainRoot>/output`.
- [x] Write a server regression that awaits terminal sync JSON and immediately starts evaluation, repeating the sequence 20 times; assert every evaluation start returns `202`.
- [x] Run `npx vitest run tools/knowledge-dashboard/test/server.test.mjs -t "releases the operation lease before publishing terminal state"` and confirm the current implementation fails with at least one `409`.
- [x] Move terminal state publication to the lease-finalization boundary and keep the operation lock effect isolated; rerun the regression until all 20 iterations return `202`.
- [x] Add the localhost oracle server and pinned local font route; assert it never requests a non-local network resource.
- [x] Refactor existing browser setup to copy tracked evaluation fixtures rather than ignored operator output.
- [x] Commit with `git commit -m "test: establish knowledge ops design harness"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Fixture and oracle identity | `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs` | Exit 0; exact fixture counts/content and `2026-08-04-v1` pass. |
| A2 | Operation lease race | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs -t "releases the operation lease before publishing terminal state"` | Exit 0; 20/20 immediate evaluation starts return 202. |
| A3 | Dashboard unit baseline | `npx vitest run tools/knowledge-dashboard/test --exclude tools/knowledge-dashboard/test/browser` | Exit 0 with zero failed tests. |
| A4 | Clean-tree input boundary | `node tools/knowledge-dashboard/test/assertNoProductionWorktreeOutputAccess.mjs` | Exit 0; fixture/browser code has no production worktree-output dependency. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Oracle desktop default | Start `node tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.mjs`, open its printed URL at `1440 × 900` | Accepted dark Inventory mockup loads with Bricolage Grotesque, no fallback flash, and no missing font/icon. | `output/playwright/knowledge-ops/v1/oracle/stage-0-inventory-desktop.png` |
| E2 | Oracle mobile default | Open the same URL at `390 × 844` | Shell, navigation, inventory controls, and first rows fit without body horizontal overflow. | `output/playwright/knowledge-ops/v1/oracle/stage-0-inventory-mobile.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Oracle and fixture are deterministic and clean-clone runnable | A1, A4, E1, E2 |
| Design identity is `2026-08-04-v1` | A1 |
| Terminal sync does not cause a false 409 for evaluation | A2 |
| Existing dashboard unit baseline remains green | A3 |

**Owned Playwright IDs:** none — Stage 0 creates the precondition harness; user-visible IDs begin in Stage 1.

### Stage 1 — Accepted shell, navigation, theme, Help, and modal foundation

**Milestone:** Production opens in dark mode with exactly five destinations, an icon-only persistent theme toggle, global search shortcut, and a focused Help modal whose content and layout match the oracle on desktop and mobile.

**Branch:** `codex/knowledge-ops-design-source-s1`

**Files touched:**

- Create `tools/knowledge-dashboard/static/focusManager.js`.
- Create `tools/knowledge-dashboard/static/renderModal.js`.
- Create `tools/knowledge-dashboard/static/components.css`, `modal.css`, and `responsive.css`.
- Modify `tools/knowledge-dashboard/static/index.html`, `app.js`, `render.js`, `renderShared.js`, `viewState.js`, `theme.js`, `theme-bootstrap.js`, `theme.css`, and `styles.css`.
- Modify `tools/knowledge-dashboard/server.mjs` static asset allowlist and MIME handling for WOFF2.
- Create `playwright.config.mjs` with projects MX-01 through MX-09.
- Create `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs` and `knowledgeOpsReporter.mjs` with the Stage 1 IDs.
- Modify `tools/knowledge-dashboard/test/theme.test.mjs` and `viewState.test.mjs`.

**Interfaces:**

- `openModal(state, modal)` returns a new state with `modalStack`; `closeTopModal(state)` removes only the top entry.
- `activateModal({ dialog, initialFocus, trigger, scrollY })` and `deactivateModal()` own DOM focus/scroll effects; render functions remain pure.
- The production root renders the same design contract/version attributes as the oracle.

**Execution tasks:**

- [ ] Add failing state tests for exactly five navigation IDs, default `inventory`, Help stack state, theme persistence, and `Ctrl/Cmd+K` targeting Inventory search.
- [ ] Run `npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/theme.test.mjs` and confirm the old eleven-view/default-copy assertions fail.
- [ ] Implement the immutable shell/modal reducer and focused effect module; split modal and responsive CSS without moving behavior into inline markup.
- [ ] Add failing Playwright tests titled with `PW-SHELL-001..003`, `PW-THEME-001..002`, and `PW-HELP-001..002`; drive both oracle and production through visible controls.
- [ ] Implement the accepted header, five-item navigation, icon-only accessible theme control, Help introduction, background inertness, Escape/Close behavior, and focus restoration.
- [ ] Add screenshot assertions for dark/light desktop and dark mobile shell/Help states using the exact thresholds in the design contract.
- [ ] Refactor existing browser tests to select only their compatibility project so the new project matrix does not multiply legacy mutable tests.
- [ ] Commit with `git commit -m "feat: establish knowledge ops console shell"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Pure shell/theme state | `npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/theme.test.mjs` | Exit 0 with zero failures. |
| A2 | Desktop shell contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-01 --grep "PW-(SHELL|THEME|HELP)"` | Seven Stage 1 IDs pass with no retry. |
| A3 | Mobile shell contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-04 --grep "PW-(SHELL|THEME|HELP)"` | Applicable Stage 1 IDs pass; no body overflow. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Dark and light shell parity | Compare MX-01/MX-02 oracle and production Inventory screenshots | Typography, five-nav hierarchy, search, icon toggle, spacing, and status treatment match; no layout shift between themes. | `output/playwright/knowledge-ops/v1/diff/stage-1-shell.md` |
| E2 | Help modal desktop/mobile | Review headed Help screenshots at `1440 × 900` and `390 × 844` | Introduction clearly identifies outputs and consequences; Close is focused; no clipped footer or background focus. | `output/playwright/knowledge-ops/v1/production/stage-1-help-{desktop,mobile}.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Exactly five usable destinations and global search shortcut | A1, A2, E1 |
| Dark default and icon-only persistent theme | A1, A2, A3, E1 |
| Help is focused, complete, and dismissible with restoration | A2, A3, E2 |
| Desktop/mobile shell matches the oracle | A2, A3, E1, E2 |

**Owned Playwright IDs:** `PW-SHELL-001..003`, `PW-THEME-001..002`, `PW-HELP-001..002` (7 IDs).

### Stage 2 — Repository inventory, system policy, focused details, and exact references

**Milestone:** Inventory shows all operator knowledge under `knowledge/`, preserves selection and scroll through search/filter/sort operations, optionally pins read-only system files, and opens artifact plus nested exact-reference modals with correct focus restoration.

**Branch:** `codex/knowledge-ops-design-source-s2`

**Files touched:**

- Create `tools/knowledge-dashboard/lib/referenceReader.mjs`.
- Create `tools/knowledge-dashboard/test/referenceReader.test.mjs` and `knowledgeInventory.test.mjs`.
- Modify `tools/knowledge-dashboard/lib/artifactReader.mjs`, `pathPolicy.mjs`, and `viewModels.mjs`.
- Modify `tools/knowledge-dashboard/server.mjs` and `static/api.js`.
- Modify `static/app.js`, `viewState.js`, `renderInventory.js`, `renderModal.js`, `focusManager.js`, `components.css`, `modal.css`, and `responsive.css`.
- Extend `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs` and tracked fixtures.

**Interfaces:**

- `artifactReader.list()` returns operator and system metadata without reading body content; each record includes `category`, `status`, `searchable`, `governable`, `updated_at`, and server-issued `references`.
- `referenceReader.read()` returns exact confined chunks and rejects unknown IDs before path resolution.
- Inventory state uses `{ query, status, type, sort, includeSystem, selectedArtifactId }` and never selects a filtered-out replacement automatically.

**Execution tasks:**

- [ ] Write failing unit tests for repository-wide enumeration, operator/system classification, deterministic search/status/type/sort, system pinning, selection preservation, and rejected visibility under All.
- [ ] Run `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs` and confirm the release-oriented/slice-to-80 implementation fails.
- [ ] Implement pure inventory normalization/selectors and extend `artifactReader` without mutating indexed source records.
- [ ] Write failing confinement tests for a valid exact manifest, a valid Markdown source, encoded traversal, symlink, unindexed absolute path, 404, 500, and chunk digest completion.
- [ ] Implement the server-issued reference registry and `GET /api/references/:reference_id` route with explicit 400/404/500-safe responses.
- [ ] Add failing Playwright journeys for all `PW-INV`, `PW-SYSTEM`, `PW-DETAIL`, `PW-REF`, and `PW-MODAL` IDs.
- [ ] Implement the accepted Inventory controls, adjacent system explanation/count, row buttons, Summary/Knowledge content/Lineage/Review panes, stacked reference viewer, and scroll/focus restoration.
- [ ] Assert the domain proposal fixture contains concise reusable knowledge and no copied QA-plan headings or step structure.
- [ ] Capture default, system-included, system detail, exact manifest, domain knowledge, and mobile stacked-modal states.
- [ ] Commit with `git commit -m "feat: add governed knowledge inventory details"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Inventory and reference unit contracts | `npx vitest run tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/referenceReader.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs` | Exit 0; deterministic counts/order and all confinement cases pass. |
| A2 | Desktop inventory/detail contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-01 --grep "PW-(INV|SYSTEM|DETAIL|REF|MODAL)"` | All 18 owned IDs pass without retry. |
| A3 | Mobile/light detail contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-05 --grep "PW-(INV|SYSTEM|DETAIL|REF|MODAL)"` | Applicable states pass; JSON scroll is internal and focus returns correctly. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Inventory density and filters | Review oracle/production MX-01 default and system-included pairs | Counts, filter hierarchy, row density, system pinning/note, and selected styling match with no jump to page top. | `output/playwright/knowledge-ops/v1/diff/stage-2-inventory.md` |
| E2 | Artifact/reference modal hierarchy | Review domain, system manifest, exact JSON, and mobile nested viewer screenshots | Detail reads as a focused window; nested viewer is visually topmost; raw content is legible; actions are absent for system files. | `output/playwright/knowledge-ops/v1/diff/stage-2-modals.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All operator knowledge is searchable/filterable/sortable without scroll regression | A1, A2, A3, E1 |
| System files are optional, pinned, read-only, and excluded | A1, A2, A3, E1, E2 |
| Artifact details open in a focused modal | A2, A3, E2 |
| Every representative reference shows exact confined content | A1, A2, A3, E2 |
| Nested close restores focus and scroll | A2, A3 |

**Owned Playwright IDs:** `PW-INV-001..007`, `PW-SYSTEM-001..003`, `PW-DETAIL-001..003`, `PW-REF-001..003`, `PW-MODAL-001..002` (18 IDs).

### Stage 3 — Consolidated governance and reversible change requests

**Milestone:** Governable artifacts are reviewed directly inside Inventory; approve, reject, required-text request changes, and retraction update list/modal state consistently and append immutable consequence-rich Activity events, while system/immutable records are rejected by both UI and API.

**Branch:** `codex/knowledge-ops-design-source-s3`

**Files touched:**

- Create `tools/knowledge-dashboard/lib/reviewLifecycle.mjs` and `tools/knowledge-dashboard/test/reviewLifecycle.test.mjs`.
- Modify `tools/knowledge-dashboard/lib/reviewDecisionService.mjs`, `reviewBundleReader.mjs`, `governanceRoutes.mjs`, and `journeyJournal.mjs`.
- Modify `tools/knowledge-dashboard/server.mjs`, `static/api.js`, `app.js`, `viewState.js`, `renderInventory.js`, `renderModal.js`, and `renderActivity.js`.
- Modify `tools/knowledge-dashboard/test/reviewDecisions.test.mjs`, `server.test.mjs`, and `browser/designParity.browser.test.mjs`.

**Interfaces:**

- Effective review state is derived from the current artifact plus append-only events; no artifact index is rewritten for a browser decision.
- A retraction appends `review.change-request.retracted` referencing the active request event; it never removes or edits the original event.
- `available_actions` is empty for processed, rejected, immutable, and system records.

**Execution tasks:**

- [ ] Write the pure state-table test covering fresh proposal, empty request rejection, valid request, reload derivation, retraction, approval, rejection, stale digest, and forbidden system/immutable transitions.
- [ ] Run `npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs` and confirm failure because the lifecycle module is absent.
- [ ] Implement transition validation and event-to-effective-state derivation with immutable inputs.
- [ ] Add API tests for exact request keys, whitespace rejection, digest mismatch, system/immutable `400`, append-only retraction, and unchanged source bytes.
- [ ] Extend the decision service and governance route; keep historical bundle endpoints compatible but remove Reviews as a navigation destination.
- [ ] Add failing `PW-REV-001..009` Playwright flows, including input focus, `aria-invalid`, immediate error clearing, reload persistence, action replacement, and Activity consequences.
- [ ] Implement the Review pane and action bar in the artifact modal; focus the required field on Request changes and the Retract button after success.
- [ ] Capture request validation, active request, retraction, approved, and rejected visual states.
- [ ] Commit with `git commit -m "feat: consolidate artifact review lifecycle"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Review state machine and persistence | `npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewDecisions.test.mjs tools/knowledge-dashboard/test/server.test.mjs -t "review|system|immutable"` | Exit 0; all transition, digest, and non-mutation assertions pass. |
| A2 | Governance browser lifecycle | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-01 --grep "PW-REV"` | Nine owned IDs pass with no retry. |
| A3 | Direct API denial | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs -t "rejects governance actions on system and immutable artifacts"` | Exit 0; API returns 400 and Activity/corpus digests are unchanged. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Change-request lifecycle | Review validation, active-request, and retracted screenshots in sequence | Required field/error is unmistakable; list and modal status agree; active actions change from Request to Retract without losing context. | `output/playwright/knowledge-ops/v1/production/stage-3-change-request-journey.md` |
| E2 | Approval/rejection consequences | Review approved/rejected artifact and Activity screenshots | Outcome and exclusion consequence are explicit; no wording implies live publication or deletion. | `output/playwright/knowledge-ops/v1/diff/stage-3-governance.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Review occurs directly inside Inventory | A2, E1 |
| Change request requires text and is retractable | A1, A2, E1 |
| List/modal state and Activity are consistent and append-only | A1, A2, E1, E2 |
| System and immutable records cannot be governed | A1, A3 |
| Approval does not publish and rejection does not delete | A1, A2, E2 |

**Owned Playwright IDs:** `PW-REV-001..009` (9 IDs).

### Stage 4 — Combined all-source Sync and item-level diagnosis

**Milestone:** Sync presents scan, one all-configured-sources run, durable progress/history, and every unchanged/changed/conflict/blocked item on one page; every row opens evidence-rich details and eligible retry/resume controls rather than a toast.

**Branch:** `codex/knowledge-ops-design-source-s4`

**Files touched:**

- Modify `tools/knowledge-dashboard/lib/syncRunRegistry.mjs`, `syncRunAdapter.mjs`, `syncRunStore.mjs`, and `syncOperationLock.mjs`.
- Create `tools/knowledge-dashboard/test/syncAllSources.test.mjs`.
- Modify `tools/knowledge-dashboard/test/syncRunRegistry.test.mjs`, `server.test.mjs`, and `verifyConfiguredReleaseSync.mjs`.
- Modify `tools/knowledge-dashboard/server.mjs`, `static/api.js`, `app.js`, `viewState.js`, `renderSync.js`, `renderModal.js`, and component/responsive CSS.
- Extend `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs` and sync fixtures.

**Interfaces:**

- `scanAll()` calculates changes from every configured source without writing knowledge.
- `startAll()` creates one parent ID and immutable child scope; progress is aggregated monotonically by completed work units.
- Parent items retain `source_id`, release metadata, state, evidence references, produced artifacts, diagnosis, and retry/resume eligibility.

**Execution tasks:**

- [ ] Write registry tests for frozen all-source scope, no release selector, scan non-mutation, monotonic aggregate progress, duplicate-start conflict, durable reconnect, and exact item state preservation.
- [ ] Run `npx vitest run tools/knowledge-dashboard/test/syncAllSources.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs` and confirm the current source/release start contract fails.
- [ ] Implement a parent-run adapter over the configured entries, reusing existing child CLI behavior and global lease; never let a failed child erase completed sibling evidence.
- [ ] Change the start API to the exact `{scope}` body and add the scan endpoint; retain resume/retry exact-empty-body validation.
- [ ] Add failing `PW-SYNC-001..008` Playwright journeys for scan, start, reconnect, item completeness, modal details, references, partial/failed/interrupted recovery, and completed-item exclusion.
- [ ] Implement the combined Sync page, run history, progress, every-item table, diagnosis/remediation modal, and reference links.
- [ ] Ensure system include/exclude affects only Inventory presentation and never changes sync result completeness.
- [ ] Capture overview, scan, active progress, unchanged detail, blocked detail, and recovery states.
- [ ] Commit with `git commit -m "feat: synchronize all configured knowledge sources"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | All-source registry/API | `npx vitest run tools/knowledge-dashboard/test/syncAllSources.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs tools/knowledge-dashboard/test/server.test.mjs -t "all configured sources|sync"` | Exit 0; scan/start/reconnect/recovery assertions pass. |
| A2 | Sync browser contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-01 --grep "PW-SYNC"` | Eight owned IDs pass with no retry. |
| A3 | Mobile sync details | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-04 --grep "PW-SYNC-(005|006|007|008)"` | Item list/modal/recovery states pass with no body overflow. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Combined Sync workflow | Compare oracle/production scan, progress, and completed overview | Scope copy is unambiguously all-source; releases appear only as metadata; progress/history/items form one understandable workflow. | `output/playwright/knowledge-ops/v1/diff/stage-4-sync-overview.md` |
| E2 | Unchanged and blocked details | Review desktop/mobile item detail screenshots | Both states have full source/run/digest/evidence context; blocker diagnosis and recovery controls are visible; neither uses a toast. | `output/playwright/knowledge-ops/v1/diff/stage-4-sync-details.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One scan and run cover all configured sources | A1, A2, E1 |
| Progress/history reconnect durably | A1, A2, E1 |
| Every item state remains visible with evidence | A1, A2, A3, E2 |
| Details and exact references replace toast behavior | A2, A3, E2 |
| Retry/resume are state-correct and do not repeat completed work | A1, A2, A3 |

**Owned Playwright IDs:** `PW-SYNC-001..008` (8 IDs).

### Stage 5 — Explicit evaluation suites, exact dossiers, and governed drafts

**Milestone:** Evaluations explains each suite and case at a glance, opens a focused dossier with exact query/result/dataset/gates/JSON/snapshots, renders only actual positive/negative knowledge bodies, and saves validated case edits as non-enabled drafts.

**Branch:** `codex/knowledge-ops-design-source-s5`

**Files touched:**

- Create `tools/knowledge-dashboard/lib/evaluationCatalog.mjs` and `tools/knowledge-dashboard/test/evaluationCatalog.test.mjs`.
- Create `tools/knowledge-dashboard/static/renderEvaluation.js`.
- Modify `tools/knowledge-dashboard/lib/evalReader.mjs`, `evaluationImporter.mjs`, and `evalRunRegistry.mjs`.
- Modify `tools/knowledge-dashboard/server.mjs`, `static/api.js`, `app.js`, `viewState.js`, `render.js`, `renderModal.js`, and CSS modules.
- Reduce `tools/knowledge-dashboard/static/renderEvidence.js` to compatibility exports or remove it after imports migrate.
- Modify `tools/knowledge-dashboard/test/evalOptional.test.mjs`, `evalImportedRuns.test.mjs`, `server.test.mjs`, and `browser/designParity.browser.test.mjs`.

**Interfaces:**

- Suite summaries expose stable name, dataset reference, case count, purpose, and objective gates without requiring a dropdown.
- `CaseDossier` exposes exact `query`, `expected_result`, `dataset`, `cutoff`, `json_reference`, `required_positive_references`, `hard_negative_references`, `gates`, `snapshots`, and `latest_result`.
- Drafts write below isolated/production dashboard state with `application_state: 'not-enabled'`; committed evaluation JSON is unchanged.

**Execution tasks:**

- [ ] Write catalog tests for the four accepted suite labels, exact case row fields, phase 0, `XF-BCIN-8211-error-dismiss`, upload-security source, every listed JSON, golden dossier, and draft validation/non-mutation.
- [ ] Run `npx vitest run tools/knowledge-dashboard/test/evaluationCatalog.test.mjs` and confirm the vague run/result reader does not satisfy the dossier.
- [ ] Implement pure catalog normalization over existing evaluation JSON and reference IDs; reuse `referenceReader` for JSON and knowledge bodies.
- [ ] Add exact-key draft API tests requiring ID, suite, query/dataset, expected result, positives, negatives, and gates; assert committed fixture digests do not change.
- [ ] Add failing `PW-EVAL-001..010` Playwright journeys, including actual source bodies without `details`/expanders, labels, evaluation-role prose, or “Why here”.
- [ ] Implement suite cards/table, dossier modal, actual knowledge sections, exact JSON nested viewer, and Add/Edit case draft form.
- [ ] Verify the upload-security panel displays the actual pattern, application, and acceptance content from `knowledge/cross-functional/upload-security-recovery.md` and nothing synthesized around it.
- [ ] Capture suite table, phase 4.5 dossier, upload-security body, exact JSON viewer, draft validation, and saved-not-enabled states.
- [ ] Commit with `git commit -m "feat: expose exact evaluation case dossiers"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Evaluation catalog and draft safety | `npx vitest run tools/knowledge-dashboard/test/evaluationCatalog.test.mjs tools/knowledge-dashboard/test/evalOptional.test.mjs tools/knowledge-dashboard/test/evalImportedRuns.test.mjs` | Exit 0; exact dossier/content and unchanged governed JSON assertions pass. |
| A2 | Evaluation API | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs -t "evaluation suite|case dossier|case draft"` | Exit 0; valid reads/drafts and all invalid schemas produce expected status codes. |
| A3 | Evaluation browser contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-01 --grep "PW-EVAL"` | Ten owned IDs pass with no retry. |
| A4 | Light mobile dossier | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-05 --grep "PW-EVAL-(003|005|006|007|009|010)"` | Modal, source, JSON, and form states pass without clipping. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Evaluation glanceability | Compare suite table and representative rows against oracle | Query/dataset, expected result, and gates are readable without opening a dropdown or decoding a run ID. | `output/playwright/knowledge-ops/v1/diff/stage-5-evaluation-table.md` |
| E2 | Exact dossier/source/JSON | Review phase 4.5, upload-security, and JSON screenshots | Source content is direct and unadorned; JSON is exact and internally scrollable; hierarchy and labels match the oracle. | `output/playwright/knowledge-ops/v1/diff/stage-5-evaluation-detail.md` |
| E3 | Draft consequence | Review invalid and saved draft states | Required errors are focused; success explicitly says not enabled and not automatically run. | `output/playwright/knowledge-ops/v1/production/stage-5-evaluation-draft.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Suites and cases are explicit at a glance | A1, A3, E1 |
| Dossiers expose every exact field/reference | A1, A2, A3, A4, E2 |
| Positives/negatives are only actual source knowledge | A1, A3, A4, E2 |
| Validated drafts do not alter or enable governed JSON | A1, A2, A3, A4, E3 |

**Owned Playwright IDs:** `PW-EVAL-001..010` (10 IDs).

### Stage 6 — Arbitrary retrieval, required feedback, and unified Activity

**Milestone:** Retrieval lab accepts any operator query, ranks only approved searchable inventory with explanations, reuses exact detail/reference modals, records required-text feedback without changing results, and shows all review/sync/evaluation/feedback events in one append-only Activity stream.

**Branch:** `codex/knowledge-ops-design-source-s6`

**Files touched:**

- Create `tools/knowledge-dashboard/static/renderRetrieval.js` and `renderActivity.js`.
- Create `tools/knowledge-dashboard/test/retrievalLab.test.mjs`.
- Modify `tools/knowledge-dashboard/lib/retrievalLab.mjs`, `feedbackStore.mjs`, and `journeyJournal.mjs`.
- Modify `tools/knowledge-dashboard/server.mjs`, `static/api.js`, `app.js`, `viewState.js`, `render.js`, `renderModal.js`, and CSS modules.
- Modify `tools/knowledge-dashboard/test/syncFeedback.test.mjs`, `journeyJournal.test.mjs`, `server.test.mjs`, and `browser/designParity.browser.test.mjs`.

**Interfaces:**

- Retrieval ranks only records where `searchable === true`, `governable` has resolved to an approved/processed state, and `category !== 'system'`.
- Match explanations identify title/tag/body tokens that contributed to the deterministic score; equal scores sort by stable artifact ID.
- Feedback requires query/result context, current digest, reviewer, and non-whitespace note; it appends one Activity event and never alters ranking inputs.

**Execution tasks:**

- [ ] Write pure retrieval tests for arbitrary tokenization, stable ranking, explanations, empty query, limit bounds, and exclusion of system/needs-review/needs-update/rejected records.
- [ ] Run `npx vitest run tools/knowledge-dashboard/test/retrievalLab.test.mjs` and confirm the evaluation-case replay implementation fails.
- [ ] Implement pure ranking/explanation and confine content reads to the current approved inventory snapshot.
- [ ] Replace the replay API with exact `{query, limit}` validation; add server tests for invalid queries and unchanged corpus digests.
- [ ] Add feedback tests for required note, stale digest, append-only query/result context, and identical retrieval results before/after feedback.
- [ ] Add failing `PW-RET-001..004`, `PW-FEED-001..003`, and `PW-ACT-001` Playwright journeys.
- [ ] Implement the free-text Retrieval lab, ranked result cards, shared artifact/reference modal flow, required feedback modal, and one Activity renderer.
- [ ] Build the complete fixture journey in one isolated test so Activity contains approve, reject, request, retract, sync, evaluation, and feedback in chronological order.
- [ ] Capture retrieval input/results, feedback validation/success, and final Activity states.
- [ ] Commit with `git commit -m "feat: add inventory retrieval and unified activity"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Ranking/exclusion/feedback logic | `npx vitest run tools/knowledge-dashboard/test/retrievalLab.test.mjs tools/knowledge-dashboard/test/syncFeedback.test.mjs tools/knowledge-dashboard/test/journeyJournal.test.mjs` | Exit 0; deterministic ranking, exclusions, required feedback, and append-only history pass. |
| A2 | Retrieval/feedback API | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs -t "arbitrary retrieval|retrieval feedback|activity"` | Exit 0; exact schemas/statuses and unchanged corpus digests pass. |
| A3 | Retrieval/Activity browser contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-01 --grep "PW-(RET|FEED|ACT)"` | Eight owned IDs pass with no retry. |
| A4 | Mobile retrieval and feedback | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-04 --grep "PW-(RET|FEED|ACT)"` | Applicable flows pass; form/actions remain reachable. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Retrieval workflow | Compare query/results/detail screenshots against oracle | Free-text query is primary; ranking metadata and explanation scan clearly; no case dropdown is present. | `output/playwright/knowledge-ops/v1/diff/stage-6-retrieval.md` |
| E2 | Feedback and Activity consequences | Review feedback form/success and final Activity screenshots | Required explanation and non-mutating consequence are explicit; all event types form one readable chronology and retraction history remains. | `output/playwright/knowledge-ops/v1/diff/stage-6-activity.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Any valid query returns deterministic approved-inventory results | A1, A2, A3, A4, E1 |
| Non-searchable/governance-pending records never leak | A1, A3 |
| Result details and references match Inventory | A3, A4, E1 |
| Feedback requires text and does not change retrieval | A1, A2, A3, E2 |
| Activity is complete, chronological, and append-only | A1, A2, A3, A4, E2 |

**Owned Playwright IDs:** `PW-RET-001..004`, `PW-FEED-001..003`, `PW-ACT-001` (8 IDs).

### Stage 7 — Cross-browser parity, accessibility, resilience, security, and release evidence

**Milestone:** All 72 mandatory test IDs pass without flakes across the declared Chromium, Firefox, and WebKit desktop/mobile matrix; oracle/production screenshots, diffs, accessibility snapshots, diagnostics, and the result manifest prove the accepted design with zero serious/critical accessibility defects, unexpected errors, or confinement escapes.

**Branch:** `codex/knowledge-ops-design-source-s7`

**Files touched:**

- Complete `playwright.config.mjs` projects MX-01 through MX-09.
- Complete `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs`, `knowledgeOpsReporter.mjs`, and focused helpers split from the contract file when a module approaches 200 lines.
- Modify `tools/knowledge-dashboard/test/browser/layoutAssertions.mjs`, `run-a11y.mjs`, and `verificationScripts.test.mjs`.
- Modify affected production modules only to fix failures proven by the mandatory contract.
- Update `tools/knowledge-dashboard/README.md` with the five destinations, fixture command, required Playwright command, headed acceptance sequence, evidence locations, and non-publishing boundaries.
- Write generated evidence only under `output/playwright/knowledge-ops/v1/`.

**Matrix implementation:**

| Project | Browser | Viewport | Theme | Gate |
|---|---|---:|---|---|
| MX-01 | Chromium | 1440 × 900 | Dark | Full interaction and visual suite. |
| MX-02 | Chromium | 1440 × 900 | Light | Full visual plus theme and primary workflows. |
| MX-03 | Chromium | 768 × 1000 | Dark | Navigation, filters, every modal class, overflow. |
| MX-04 | Chromium | 390 × 844 | Dark | Full mobile interaction and visual suite. |
| MX-05 | Chromium | 390 × 844 | Light | Inventory, details, references, evaluation, theme. |
| MX-06 | Firefox | 1440 × 900 | Dark | Functional, focus, and overflow; no Chromium pixel baseline. |
| MX-07 | Firefox | 390 × 844 | Dark | Mobile functional, focus, and overflow. |
| MX-08 | WebKit | 1440 × 900 | Dark | Functional, focus, and overflow; no Chromium pixel baseline. |
| MX-09 | WebKit | 390 × 844 | Dark | Mobile functional, focus, and overflow. |

**Execution tasks:**

- [ ] Add failing `PW-A11Y-001..004`, `PW-RESP-001..003`, `PW-ERR-001..002`, `PW-SEC-001..002`, and `PW-DIAG-001` journeys with axe, keyboard-only traversal, colors-disabled state checks, reduced motion, rotations, delayed/empty/error APIs, traversal attempts, direct immutable actions, console/request/unhandled-rejection collection.
- [ ] Run the 12 new IDs in MX-01/MX-04 and record the first actual failures; fix production one proven defect at a time with the narrowest unit regression.
- [ ] Add MX-02/MX-03 Chromium visual baselines and MX-05 light-mobile states; use `toHaveScreenshot()` with animations disabled, caret hidden, CSS scale, threshold `0.15`, and the accepted diff ratios.
- [ ] Run functional/focus/overflow checks in MX-06 through MX-09 and fix browser-specific layout or focus defects without weakening Chromium parity.
- [ ] Make the reporter fail on retry-pass, missing screenshot/snapshot, missing PW/MX result, unexpected console/request/rejection, or absent manual-review record.
- [ ] Generate `design-version.txt`, `results.json`, `console.txt`, `failed-requests.json`, trace references, and `review-summary.md`; assert exactly 72 distinct mandatory test IDs appear with no missing/duplicate ID.
- [ ] Run the complete automated command exactly as documented, then run `npm test`; neither may be waived by the earlier baseline race.
- [ ] Use the Playwright skill's CLI wrapper in one headed `knowledge-ops-design` session, using fresh snapshot refs before each interaction, to execute the eleven required visual states against oracle and production.
- [ ] Open every captured PNG and inspect hierarchy, spacing, clipping, overflow, responsive behavior, focus, and state changes; record reviewed paths and findings in `review-summary.md`.
- [ ] Run `stage-done`, review its evidence, and commit with `git commit -m "test: enforce knowledge ops design parity"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Complete mandatory Playwright contract | `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1` | Exit 0; all required project/test combinations pass on first attempt; reporter lists 72/72 unique IDs and no missing evidence. |
| A2 | Full repository regression | `npm test` | Exit 0 with zero failed test files and zero failed tests. |
| A3 | Accessibility evidence | `node tools/knowledge-dashboard/test/run-a11y.mjs --main-evidence playwright/knowledge-ops/v1/a11y.json` | Exit 0; zero serious/critical violations across destinations/modal classes/themes/viewports. |
| A4 | Evidence manifest integrity | `npx vitest run tools/knowledge-dashboard/test/verificationScripts.test.mjs` | Exit 0; version, results, screenshots, snapshots, diagnostics, and review summary are present and internally consistent. |
| A5 | Confinement and production-output boundaries | `node tools/knowledge-dashboard/test/assertNoProductionWorktreeOutputAccess.mjs && npx vitest run tools/knowledge-dashboard/test/pathPolicy.test.mjs tools/knowledge-dashboard/test/mainOutputBoundary.test.mjs` | Exit 0; no escape or linked-worktree mutable-output path is accepted. |
| A6 | Diff hygiene | `git diff --check && git status --short` | `git diff --check` exits 0; status contains only the intentional Stage 7 source/docs changes and no `output/` evidence. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Eleven required visual states | Open every PNG listed in `output/playwright/knowledge-ops/v1/review-summary.md` | Inventory, system, manifest, change request, sync, evaluation, retrieval, Activity, and Help states preserve accepted hierarchy; no clipping, stale text, missing action, or hidden focus. | `output/playwright/knowledge-ops/v1/review-summary.md` |
| E2 | Oracle/production diffs | Open all images under `output/playwright/knowledge-ops/v1/diff/` | Full views are within 0.5%, modal/reference views within 0.1%, geometry differs by no more than 4 CSS px, and no semantic mismatch is accepted by percentage alone. | `output/playwright/knowledge-ops/v1/diff/` |
| E3 | Firefox/WebKit inspection | Review headed desktop/mobile screenshots and snapshots for MX-06..MX-09 | Controls remain readable/reachable, focus is visible/trapped, and no body/modal action overflow appears despite non-Chromium rasterization. | `output/playwright/knowledge-ops/v1/production/cross-browser-review.md` |
| E4 | Real-data read-only smoke | Start the normal dashboard at `http://127.0.0.1:4319/`, visit all five destinations, open one operator artifact/reference, then close it | Current repository data loads; no fixture labels leak; exact content remains confined; no mutation is performed. | `output/playwright/knowledge-ops/v1/production/real-data-smoke.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All 72 IDs pass without flakes in the declared matrix | A1, A4 |
| Accessibility has zero serious/critical defects | A1, A3, E1, E3 |
| Responsive/focus behavior holds across browsers and rotations | A1, E1, E3 |
| Delayed/empty/error states preserve correct context | A1, E1 |
| Traversal and forbidden governance are rejected | A1, A5 |
| No unexpected browser/runtime diagnostics remain | A1, A4 |
| Visual production matches the accepted oracle | A1, A4, E1, E2 |
| Existing repository behavior remains green | A2, A5 |
| Normal confined repository data still loads | E4 |

**Owned Playwright IDs:** `PW-A11Y-001..004`, `PW-RESP-001..003`, `PW-ERR-001..002`, `PW-SEC-001..002`, `PW-DIAG-001` (12 IDs). Stage 7 also reruns the 60 IDs owned by Stages 1–6.

## Playwright coverage ledger

| Stage | ID groups | Count | Primary matrix during stage | Final matrix |
|---|---|---:|---|---|
| 1 | `PW-SHELL`, `PW-THEME`, `PW-HELP` | 7 | MX-01, MX-04 | MX-01..MX-09 as applicable |
| 2 | `PW-INV`, `PW-SYSTEM`, `PW-DETAIL`, `PW-REF`, `PW-MODAL` | 18 | MX-01, MX-05 | MX-01..MX-09 as applicable |
| 3 | `PW-REV` | 9 | MX-01 | MX-01, MX-02, MX-04, MX-06..MX-09 |
| 4 | `PW-SYNC` | 8 | MX-01, MX-04 | MX-01..MX-04, MX-06..MX-09 |
| 5 | `PW-EVAL` | 10 | MX-01, MX-05 | MX-01..MX-09 as applicable |
| 6 | `PW-RET`, `PW-FEED`, `PW-ACT` | 8 | MX-01, MX-04 | MX-01..MX-04, MX-06..MX-09 |
| 7 | `PW-A11Y`, `PW-RESP`, `PW-ERR`, `PW-SEC`, `PW-DIAG` | 12 | MX-01..MX-09 | MX-01..MX-09 |
| **Total** | **Every distinct mandatory ID** | **72** |  |  |

## Required evidence inventory

The final result manifest must link these states for every applicable matrix project:

1. Inventory default.
2. Inventory with system files.
3. System manifest detail.
4. Exact manifest viewer.
5. Change-request validation error.
6. Active change request and Retract action.
7. Sync overview, progress, unchanged detail, and blocked detail.
8. Evaluation suite table, phase 4.5 dossier, source knowledge content, and exact JSON viewer.
9. Retrieval query/results and feedback form.
10. Activity after the complete fixture journey.
11. Help introduction.

Each screenshot has a matching post-interaction accessibility snapshot. Evidence additionally contains the design version, PW/MX result manifest, console and failed-request reports, traces for any failure/retry, and a Markdown review summary. A retry-pass, missing artifact, unreviewed baseline update, or unexplained expected request failure fails Stage 7.

## Implementation stop gates

- Stop after each stage and use `stage-done`; do not accumulate several unreviewed visual stages.
- If production needs a visible interaction or copy change not present in the oracle, update and interactively review the HTML first, increment `data-design-version`, then update tests and production.
- If exact reference size policy, mobile modal model, review-note policy, rejected visibility, or visual thresholds must change, return to “Decisions likely to change” for operator approval before implementation continues.
- Do not soften assertions to accept a production defect. Fix fixture nondeterminism, browser timing, or production behavior and preserve the first-failure trace.
- Do not commit anything under `output/`; commit only production code, tests, fixtures, documentation, and deliberately reviewed screenshot baselines if the repository's final baseline policy requires them.

## Final integration exit

The integration branch is ready for base-branch review only when Stage 7 is closed, every stage branch is integrated, the required Playwright command and `npm test` both exit 0 in the same final session, all 72 IDs are represented in `results.json`, the headed oracle/production review is recorded, and the operator has approved every design diff. Use the `ship` skill for the eventual commit/push/PR workflow; do not merge without explicit instruction.
