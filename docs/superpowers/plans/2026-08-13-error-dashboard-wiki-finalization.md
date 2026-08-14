# Plan: Error dashboard truth and resumable wiki finalization

## Context

The exit goal is one coherent result across the two reported runs:

- `BCIN-9016 / 20260812T120940Z-0ec41740` must show Phase 6 and Phase 7 as executed (and terminal where the trace proves that), not `not run`.
- `BCIN-9122 / 20260812T071804Z-4df3b0f7` must attribute its finalization and recovery evidence to the correct producers, complete its pending wiki compile, preserve the generated wiki article on durable local disk, and open the rendered article from the dashboard.

The diagnosis is evidence-backed:

1. `lib/run-trace/stageRollup.mjs:176-194` builds dashboard attempts only from `stageExpectations`, while `lib/run-trace/completeness.mjs:72-110` intentionally derives those expectations only from cost lifecycle rows. BCIN-9016 has terminal Phase 6/7 stage records in `trace.jsonl`, but its `cost_events.jsonl` has only `nonllm` rows for those phases. The dashboard therefore says `not_run` despite direct execution evidence. The cost fold also fails to reset a prior terminal state when the same attempt is reopened (`start -> fail -> start`).
2. `skills/qa-plan-orchestrator/scripts/lib/final/wikiInjectionHook.mjs:88-101` saves the pending wiki paths, emits `SPAWN_MANIFEST`, and calls `process.exit(0)` from inside Phase 7. That bypasses the normal `OrchestratorSpawnSignal` boundary and prevents `endPhaseTrace` from closing/reconciling the phase.
3. Phase 7 writes `finalized_at`, `overall_status=completed`, and the `latest` pointer before the wiki handoff (`phase7PlanPromotion.mjs:45-115`, `phase7Finalization.mjs:45-65`). A plain documented `--resume` selects only unfinalized runs (`lib/run-trace/runResolution.mjs:27-68`), so the emitted wiki continuation and the run-resolution contract contradict each other.
4. BCIN-9122's compiler output exists at `knowledge/raw/qa-plan-orchestrator/BCIN-9122/llm_compile_output.md` in the originating worktree. It passes `validateAndPrepareArticle`, has no merge target, and a dry compile into `/tmp` produced `operational/library-sql-view-save-plan-recovery-BCIN-9122.md` with no warnings. Generation succeeded; the missing step is resume/consume/persist.
5. The raw wiki workspace is worktree-local, while mutable run state is correctly main-checkout-local. A removed worktree can therefore strand a pending compile. The dashboard's artifact route correctly refuses outside-run paths (`tools/run-dashboard/server.mjs:483-587`), so serving the canonical knowledge path directly would weaken an existing security boundary.
6. BCIN-9122 finalized during the premature exit, so Phase 7 never emitted its terminal declarations. The compatibility ownership projector is intentionally limited to versions at or below `0.16.20.0` (`tools/run-dashboard/artifactOwnership.mjs:47-52`), while this affected run is `0.16.44.2`. The recovery directories also need producer rules.
7. The Phase 7 log contains a separate Feishu HTTP failure. The SDK's default error logger serializes the complete Axios request configuration, including credentials. This is not the wiki root cause, but the credential must be rotated and future logs must be redacted before another live finalization is used as evidence.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Initial Phase 7 completion boundary | Treat wiki `compiled`, `skipped`, or `failed` as terminal; while it is `pending`, keep `finalized_at` unset and do not move `latest` | Finalize first and add a special resolver mode that mutates finalized runs | Medium. The chosen model changes timestamp semantics once but preserves the existing meaning that `finalized_at` marks the end of all required Phase 7 work. A special resolver would spread QPO-specific continuation rules into shared run resolution. |
| Wiki lifecycle model | Persist one structured `run.wiki_generation` object with `not_started`, `pending`, `compiled`, `skipped`, or `failed` | Continue coordinating through three nullable legacy path fields | Low. A mapper can continue reading legacy fields; reversing would reintroduce ambiguous combinations and dashboard inference. |
| Pending workspace | Put manifest, compiler output, receipt, and prompt under `<runDir>/.staging/wiki/` | Keep them under worktree-local `knowledge/raw/` | Low. `injectKnowledge` already accepts `rawDir`; changing later is a path migration, not a content-format migration. |
| Dashboard article source | Copy the exact compiled bytes to `context/wiki_article_<KEY>.md` and serve them through the existing confined artifact viewer | Add an endpoint that reads arbitrary canonical knowledge paths outside the run | Low. The snapshot costs one small duplicate file and keeps run evidence durable and content-addressable. The alternative permanently widens the server's read boundary. |
| Stage truth | Union cost lifecycle attempts with trace stage attempts for display, and label the lifecycle source; keep completeness expectations cost-only | Make the completeness oracle consume trace, or continue showing `not_run` | Medium. This preserves the independent completeness oracle while allowing the display to report direct trace evidence. |
| Affected-run artifact repair | Allow historical producer projection for runs carrying an explicit `wiki_generation.recovered_from_legacy_pending=true` marker, and add recovery-family ownership rules | Raise the global compatibility version ceiling or rewrite archived trace rows | Low. The marker is narrow and auditable; a global ceiling would mask fresh instrumentation regressions, while trace rewriting would alter primary evidence. |
| Notification logging | Inject a redacting Feishu SDK logger and persist only a sanitized error summary | Suppress all notification errors or keep the SDK default logger | Low. The logger interface is already injectable; the chosen path retains actionable status without credential-bearing request objects. |

## Assumptions & open questions

- “Wiki” means the repository's `strategy-knowledge` Markdown article, not publication to Confluence or another external service.
- The canonical article remains a tracked candidate under `knowledge/domain/` or `knowledge/operational/`; the run-local snapshot is immutable evidence and the dashboard source.
- A wiki compile error remains non-fatal to the QA plan: it is persisted as `failed`, exposes a retry instruction, and allows finalization. A valid compiler output, such as BCIN-9122's existing output, must compile and snapshot successfully.
- `--refine` uses the same wiki state model, but an already-finalized refine run keeps its existing `finalized_at`; its documented `--refine <KEY>` re-entry consumes pending output without reapplying the refined plan.
- The exposed Feishu credential must be rotated outside this repository before any live notification verification. No credential value will be copied into tests, plans, fixtures, or reports.
- No blocking open question remains for implementation.

## Out of scope

- Repairing the Feishu proxy/TLS routing that returned HTTP 400; this plan only prevents secret-bearing diagnostic dumps and preserves a sanitized retry state.
- Publishing or promoting the generated draft article to an external wiki.
- Serving files outside a run directory from `/api/artifact`.
- Rewriting the immutable trace history of BCIN-9016 or BCIN-9122. The only BCIN-9122 mutation is a supported continuation that appends new evidence and writes the missing article snapshot/state.
- Raising the historical ownership version ceiling for unrelated runs.
- Redesigning the rest of the error-analysis dashboard.

---

## Stages

**Integration branch:** `codex/error-dashboard-wiki-finalization` — create this branch before implementation; this detached planning worktree must not be used for product edits. Stage sub-branches are `codex/error-dashboard-wiki-finalization-s1` through `-s4`.

### Stage 1 — Trace-backed phase truth and narrow historical ownership

**Milestone:** BCIN-9016's trace-only Phase 6/7 attempts render as executed with their real terminal outcomes, cost lifecycle reopen is folded correctly, and only explicitly affected finalized QPO runs receive historical producer attribution.

**Branch:** `codex/error-dashboard-wiki-finalization-s1`

**Files touched:**

- `lib/run-trace/stageRollup.mjs`
- `lib/run-trace/completeness.mjs`
- `lib/run-trace/tests/stageRollup.test.mjs`
- `lib/run-trace/tests/completeness.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseArtifactOwnership.mjs`
- `skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs`
- `tools/run-dashboard/artifactOwnership.mjs`
- `tools/run-dashboard/tests/artifactOwnership.test.mjs`
- `tools/run-dashboard/tests/server.test.mjs`

Implementation steps:

1. Add failing reducer tests for: trace-only `open -> close`, trace-only `open -> fail`, trace-only spawn pause, duplicate trace opens for one attempt, and cost `start -> fail -> start -> close`. Assert `ran=true`, final outcome, timing source, and no duplicate attempt.
2. Split stage-attempt discovery from completeness expectations. Keep `stageExpectations({pipeline,costEvents})` unchanged as the independent gate oracle, but make `rollupStages` union its cost attempts with keys discovered from `kind=stage` trace records. Add `lifecycle_source: cost | trace | cost+trace` to the display attempt.
3. Reset `ended` and `endLifecycle` on every later cost `start` for the same attempt; the last lifecycle segment wins.
4. Add producer rules for `context/recovery/pre-capability-adoption-spine/**` and `context/recovery/stale-capability-reference-*/**`, preserving the original Phase 2.5 owner and diagnostic/supporting role.
5. Extend `shouldProjectQpoArtifactOwnership` with one additional audited condition: finalized report plus `run.wiki_generation.recovered_from_legacy_pending === true`. Do not change the legacy version ceiling and never override a real trace declaration.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Stage union, terminal reset, and completeness independence | `npx vitest run lib/run-trace/tests/stageRollup.test.mjs lib/run-trace/tests/completeness.test.mjs` | Exit 0; trace-only phases are executed in the view while completeness still derives reservations from cost only. |
| A2 | Recovery ownership and narrow compatibility gate | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs tools/run-dashboard/tests/artifactOwnership.test.mjs tools/run-dashboard/tests/server.test.mjs` | Exit 0; affected recovery paths have owners, unrelated `0.16.21.0+` runs remain undeclared without trace evidence. |
| A3 | Trace purity and shared reducer regression | `npx vitest run lib/run-trace/tests/tracePurity.test.mjs lib/run-trace/tests/report.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs` | Exit 0 with no filesystem dependency introduced into pure reducers. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCIN-9016 Phase ledger at desktop width | Open `http://127.0.0.1:4318/`, select `BCIN-9016`, then `20260812T120940Z-0ec41740`, expand Phase 6 and 7 | Neither phase says `not run`; each shows its terminal trace outcome and `trace`/`cost+trace` lifecycle source without duplicate attempts | `output/playwright/error-dashboard-wiki-finalization/s1/bcin-9016-phase6-phase7.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Trace-only Phase 6/7 render as executed | A1, E1 |
| Reopened cost attempt takes its latest terminal state | A1 |
| Completeness remains independent of trace | A1, A3 |
| Historical ownership is narrow and recovery-aware | A2 |

### Stage 2 — Resumable, durable wiki generation and safe Phase 7 completion

**Milestone:** A normal Phase 7 can pause for `qa-wiki-compiler`, resume exactly once without re-promoting the plan, compile valid output, persist a run-local article snapshot, close its trace, and finalize; notification failures cannot leak secrets.

**Branch:** `codex/error-dashboard-wiki-finalization-s2`

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/lib/final/wikiGenerationState.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/final/wikiArticleSnapshot.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/final/wikiInjectionHook.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7Finalization.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7PlanPromotion.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/finalPlanHeader.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDispatch.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/workflowStateDefaults.mjs`
- `skills/strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs`
- `lib/feishu/client.mjs`
- `lib/feishu/client.test.mjs`
- focused tests under `skills/qa-plan-orchestrator/scripts/test/final/`, `scripts/test/cli/`, and `skills/strategy-knowledge/scripts/test/compile/`

Implementation steps:

1. Write failing state-transition tests for `not_started -> pending -> compiled`, `not_started -> skipped`, `not_started -> failed`, repeated resume after a terminal state, legacy pending-field migration, and refine continuation.
2. Add `run.wiki_generation` with this stable shape: `status`, `reason`, sanitized `error`, run-relative `manifest_path`, `llm_output_path`, `article_snapshot_path`, `article_sha256`, `article_title`, canonical article identifier/path for local operators, timestamps, and `recovered_from_legacy_pending`. Keep a read-only mapper for `wiki_pending_llm_output_file`, `wiki_pending_manifest_path`, and `wiki_compiled_article_path` until old runs have been recovered.
3. Pass `rawDir: join(runDir, '.staging', 'wiki')` to `injectKnowledge`, making the manifest, prompt, receipt, and compiler response durable with the run. Store run-local fields as confined relative paths.
4. Replace the hook's internal `process.exit(0)` and duplicate `tracePhaseSpawnPause` write with `OrchestratorSpawnSignal`. Let `dispatchPhase` call `endPhaseTrace`, which already knows a spawn is a pause.
5. Refactor Phase 7 into an idempotent state machine:
   - Core plan promotion/companions run once and stamp `phase7_core_completed_at` plus `plan_generated_at`.
   - A pending resume skips promotion, classifier, archives, parity-map persistence, and notifications, then consumes the existing compiler output.
   - Initial finalization sets `finalized_at`, finalize provenance, `overall_status=completed`, and `latest` only after wiki reaches `compiled`, `skipped`, or `failed`.
   - A compile failure records a failed wiki step and retry command but remains non-fatal to the already-generated QA plan.
   - Refine keeps its prior finalization timestamp and resumes only the pending wiki leg.
6. Copy the exact compiled article bytes atomically to `context/wiki_article_<KEY>.md`; calculate and persist SHA-256/title from those bytes. Declare the snapshot, Phase 7 companions, XMind files, execution contract, classifier narrative, and refinement manifest as Phase 7 outputs.
7. Inject a Feishu SDK logger that emits a short redacted error code/message and never serializes request config, headers, bodies, app IDs, secrets, tokens, or Axios objects. Add a regression using sentinel credentials and assert no captured stdout/stderr or persisted notification state contains the sentinels.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Wiki state machine and spawn/resume boundary | `npx vitest run skills/qa-plan-orchestrator/scripts/test/final/wikiInjectionHook.test.mjs skills/qa-plan-orchestrator/scripts/test/final/wikiInjectionSkip.test.mjs skills/qa-plan-orchestrator/scripts/test/final/phase7Finalization.smoke.test.mjs skills/qa-plan-orchestrator/scripts/test/final/phase7WikiResume.test.mjs` | Exit 0; pending emits one manifest, resume compiles once, no second promotion/archive/notification occurs, and Phase 7 closes. |
| A2 | Durable raw workspace and valid compiler consumption | `npx vitest run skills/strategy-knowledge/scripts/test/compile/knowledgeInjector.test.mjs skills/strategy-knowledge/scripts/test/compile/knowledgeInjector.defaultPaths.test.mjs skills/qa-plan-orchestrator/scripts/test/final/wikiArticleSnapshot.test.mjs` | Exit 0; all handoff files are under the run and snapshot SHA equals canonical article bytes. |
| A3 | Complete Phase 7 output declaration | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseTrace.test.mjs skills/qa-plan-orchestrator/scripts/test/final/phase7HookTrace.test.mjs` | Exit 0; terminal Phase 7 records all requested final artifacts and the wiki snapshot. |
| A4 | Secret-free notification failure | `npx vitest run lib/feishu/client.test.mjs skills/qa-plan-orchestrator/scripts/test/final/phase7Finalization.smoke.test.mjs` | Exit 0; sentinel credentials do not occur in captured logs, errors, or run state. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Two-pass Phase 7 transcript from a temp fixture | Read the captured first-pass and resume transcript | First pass ends with one wiki manifest and `pending`; resume reports compiled snapshot then Phase 7 complete, with no duplicate plan archive or raw SDK dump | `output/playwright/error-dashboard-wiki-finalization/s2/phase7-wiki-resume-transcript.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Wiki dispatch is resumable through the normal phase boundary | A1, E1 |
| Resume is idempotent and does not re-promote | A1, E1 |
| Compiler workspace and final content survive worktree cleanup | A2 |
| Snapshot and final artifacts are declared | A2, A3 |
| Notification errors do not expose secrets | A4, E1 |

### Stage 3 — Wiki lifecycle and rendered content in the dashboard

**Milestone:** The Phase 7 card truthfully shows wiki pending/compiled/skipped/failed state, and a compiled run opens its run-local wiki article as rendered Markdown without widening the artifact security boundary.

**Branch:** `codex/error-dashboard-wiki-finalization-s3`

**Files touched:**

- `lib/run-trace/report.mjs`
- `lib/run-trace/dashboard/viewModel.mjs`
- `lib/run-trace/tests/report.test.mjs`
- `lib/run-trace/tests/dashboardViewModel.test.mjs`
- `tools/run-dashboard/static/views/wiki-generation.mjs` (new)
- `tools/run-dashboard/static/views/phase-row.mjs`
- `tools/run-dashboard/static/views/artifact-links.mjs`
- `tools/run-dashboard/dashboardAssets.mjs`
- `tools/run-dashboard/tests/dashboardAssets.test.mjs`
- `tools/run-dashboard/tests/phaseCardRender.test.mjs`
- `tools/run-dashboard/tests/server.test.mjs`
- `tools/run-dashboard/tests/wikiGeneration.browser.test.mjs` (new)

Implementation steps:

1. Add failing report/view-model tests for new structured state, legacy pending fields, compiled snapshot metadata, skipped reason, and sanitized failure reason. Do not include article body bytes in `/api/run`.
2. Project `wiki_generation` into `report.run` and `detail.run`, preserving only the run-relative openable snapshot path for the browser. Keep canonical outside-run paths informational and non-linkable.
3. Add a Phase 7 `wiki generation` block with a status badge, reason/error, generated title, SHA, and `View generated article` link when a snapshot exists. Pending explicitly says the compiler output has not yet been consumed; failed shows the retry instruction.
4. Reuse `artifactAnchor` and the current `/api/artifact?...&view=rendered` flow. Do not add a new content endpoint. Register the new browser module in the revision-pinned dashboard asset manifest.
5. Add desktop and 390x844 browser coverage: compiled article opens rendered, raw toggle shows exact Markdown, pending has no broken link, failed has no secret-bearing text, no overflow, and no console error.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Report/API wiki projection | `npx vitest run lib/run-trace/tests/report.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs tools/run-dashboard/tests/server.test.mjs` | Exit 0; all lifecycle states are truthful and only run-confined content is openable. |
| A2 | Static UI and revision graph | `npx vitest run tools/run-dashboard/tests/phaseCardRender.test.mjs tools/run-dashboard/tests/dashboardAssets.test.mjs tools/run-dashboard/tests/dashboardModules.test.mjs` | Exit 0; the new view is revision-pinned and renders every state. |
| A3 | Real browser behavior | `npx playwright test tools/run-dashboard/tests/wikiGeneration.browser.test.mjs --workers=1` | Exit 0 at desktop and mobile; rendered/raw content works, no overflow, and zero unexpected console errors. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Compiled wiki state and rendered article | Open the Stage 3 fixture run, expand Phase 7, click `View generated article` | The card says `compiled`, title/SHA are legible, the article renders headings/bullets, and Raw shows the same bytes | `output/playwright/error-dashboard-wiki-finalization/s3/wiki-compiled-desktop.png` |
| E2 | Mobile Phase 7 card | Open the same run at 390x844 | Status, title, retry/content action wrap without horizontal clipping | `output/playwright/error-dashboard-wiki-finalization/s3/wiki-compiled-mobile.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Lifecycle state is truthful | A1, A2, E1 |
| Generated content is visible in-dashboard | A1, A3, E1 |
| Existing confinement remains intact | A1, A3 |
| Desktop and mobile presentation is usable | A3, E1, E2 |

### Stage 4 — Recover BCIN-9122 and close both reported dashboard cases

**Milestone:** The exact BCIN-9016 and BCIN-9122 runs meet the requested exit goal on the live error-analysis dashboard, and BCIN-9122's generated wiki article exists both canonically in the implementation checkout and as a run-local snapshot.

**Branch:** `codex/error-dashboard-wiki-finalization-s4`

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/verification/errorDashboardWikiAcceptance.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/verification/errorDashboardWikiAcceptance.test.mjs` (new)
- `docs/handoffs/2026-08-13-error-dashboard-wiki-finalization.md` (new)
- Mutable recovery output only under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9122/runs/20260812T071804Z-4df3b0f7/`
- One generated draft article under `knowledge/operational/` in the implementation checkout

Implementation/recovery steps:

1. Confirm the existing compiler output hash before mutation:
   `shasum -a 256 /Users/xuyin/.codex/worktrees/cb9c/qa-skills/knowledge/raw/qa-plan-orchestrator/BCIN-9122/llm_compile_output.md`
   Expected SHA-256: `87645208023b517cf049c5e6ea5a1201f41718d91fab91aaff55c147986a8a12`.
2. Run the supported pending-only Phase 7 continuation from the implementation checkout (the new early-resume branch must prevent plan re-promotion):
   `node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase7 BCIN-9122 /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9122/runs/20260812T071804Z-4df3b0f7`
3. Verify that the recovery appended terminal trace/declarations, migrated the legacy pending state, wrote `context/wiki_article_BCIN-9122.md`, and created the canonical operational article. Do not hand-edit `run.json` or `trace.jsonl`.
4. Start the candidate dashboard on port 4318 from the implementation checkout with main-root `/Users/xuyin/Documents/Repository/qa-skills`; leave the existing 4317 process untouched until acceptance passes.
5. Run the machine acceptance and browser capture against both exact run IDs. Only after the landed build passes should port 4317 be restarted onto that build.
6. Refresh the handoff with the accepted API JSON paths, screenshots, article paths/SHA, tests, branch, and PR status. Record the required external credential rotation as an operator action without recording any credential value.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Exact two-run exit contract | `node skills/qa-plan-orchestrator/scripts/verification/errorDashboardWikiAcceptance.mjs --base-url http://127.0.0.1:4318 --output output/verification/error-dashboard-wiki-finalization/acceptance.json` | Exit 0 and JSON `{ "ok": true, "failures": [] }`; BCIN-9016 Phase 6/7 are executed, BCIN-9122 undeclared count is zero, Phase 7 is terminal, and wiki is compiled/openable. |
| A2 | BCIN-9122 snapshot bytes | `curl -fsS 'http://127.0.0.1:4318/api/artifact?skill=qa-plan-orchestrator&feature=BCIN-9122&run=20260812T071804Z-4df3b0f7&path=context%2Fwiki_article_BCIN-9122.md&view=rendered' | jq -e '.kind == "markdown" and (.raw | contains("Library SQL View Save Plan Recovery"))'` | Exit 0 and the rendered endpoint returns the recovered article. |
| A3 | Focused trace/QPO/dashboard regression | `npx vitest run lib/run-trace/tests skills/qa-plan-orchestrator/scripts/test/final skills/qa-plan-orchestrator/scripts/test/cli tools/run-dashboard/tests skills/strategy-knowledge/scripts/test/compile` | Exit 0 with no focused failures. |
| A4 | Architecture gates | `npm run ratchet:trace && npm run ratchet:qpo && git diff --check` | All commands exit 0. |
| A5 | Full repository gate | `npm test` | Exit 0; Vitest, isolation, Bats, and cleanup all pass. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCIN-9016 final phase truth | `http://127.0.0.1:4318/` -> BCIN-9016 -> `20260812T120940Z-0ec41740` | Phase 6 and Phase 7 are visibly executed and terminal, not `not run` | `output/playwright/error-dashboard-wiki-finalization/s4/bcin-9016-final.png` |
| E2 | BCIN-9122 ownership and wiki state | `http://127.0.0.1:4318/` -> BCIN-9122 -> `20260812T071804Z-4df3b0f7` | No undeclared filter count; finalization/recovery evidence has named producers; Phase 7 says wiki `compiled` | `output/playwright/error-dashboard-wiki-finalization/s4/bcin-9122-final.png` |
| E3 | BCIN-9122 article content | From E2, click `View generated article`, then toggle Rendered/Raw | Rendered recovery article is readable; Raw contains the same title/frontmatter; SHA matches the snapshot metadata | `output/playwright/error-dashboard-wiki-finalization/s4/bcin-9122-wiki-article.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| BCIN-9016 Phase 6/7 are shown correctly | A1, E1 |
| BCIN-9122 evidence ownership is correct | A1, E2 |
| BCIN-9122 wiki compile is consumed and terminal | A1, A2, E2 |
| Wiki content is persisted locally and visible in the dashboard | A1, A2, E3 |
| Repository-wide behavior remains green | A3, A4, A5 |
