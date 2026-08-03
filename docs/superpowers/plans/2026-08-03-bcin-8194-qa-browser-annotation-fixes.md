# Plan: BCIN-8194 qa-browser-test annotation fixes

> **Required subskill:** Use `superpowers:executing-plans` to implement this plan one stage at a time, and close every stage with `stage-done`.

## Context

The source of truth is the 16 active records in `/Users/xuyin/Documents/Repository/qa-skills/output/.annotations/qa-browser-test/BCIN-8194/20260802T122459Z-361688b5.jsonl` plus the prior run at `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/20260802T122459Z-361688b5`. One annotation id (`9e0f12c4-c502-4c46-961c-b23b6a957fe0`) was written twice with the same S5 concern, so the plan treats it as one requirement while preserving both source rows in the final coverage report.

The current implementation already exposes several useful facts but fails to present or preserve them consistently:

- Run-trace can derive the finalized wall clock and reconstruct six LLM calls, but `tools/run-dashboard/static/dashboard.html:851-899` does not put wall clock or total tokens in the headline and marks every absent artifact simply `missing`.
- `lib/run-trace/dashboard/viewModel.mjs:508-545` knows some artifact causality, but it has no first-class applicability state such as `not_applicable`, `not_supplied`, or `skipped`.
- Enforced v3 deliberately projects the frozen machine contract without a planner (`skills/qa-browser-test/scripts/lib/test-plan/testPlanV3Projection.mjs:10-23`) and reviews manifest integrity without a prose reviewer (`skills/qa-browser-test/scripts/lib/review/reviewV3Completion.mjs:33-59`). The static legend currently promises agents in both stages (`skills/qa-browser-test/scripts/lib/docs/stageLegendNotes.mjs:46-53`), causing the dashboard to look incomplete even when v3 behaved correctly.
- The `--skip-confirm` v3 path starts and finishes S6 but records no explicit skipped-feedback reason (`skills/qa-browser-test/scripts/lib/pipeline/v3ApprovalStage.mjs:81-89`).
- Reused-only object sets already take a skipped branch (`skills/qa-browser-test/scripts/lib/object-provisioning/objectStageCompletion.mjs:59-79`), but the run/dashboard does not explain that no creator was expected.
- Orchestrator usage discovery trusts a spawn manifest's staging `output_file` (`skills/qa-browser-test/scripts/lib/run-reporting/orchestratorUsage.mjs:30-42`), while the dependency classifier promotes its authoritative result to `context/dependency_classifier_output.json`. Backfill then reads the vanished staging path (`skills/qa-browser-test/scripts/lib/run-reporting/depClassifierUsageBackfill.mjs:39-52`) and records the observed `usage_backfill_read_failed` ENOENT.
- Unit metadata only trusts result timestamps or a prior committed attempt (`skills/qa-browser-test/scripts/lib/unit-commit/unitMetaBuilder.mjs:21-43`), so an executor that omits timestamps produces `0s · unavailable` instead of using the orchestrator's dispatch/commit envelope.
- Findings are reconciled into final-report prose (`skills/qa-browser-test/scripts/lib/unit-commit/findingsSummary.mjs:17-59`) but are not materialized as structured dashboard data.
- The subscription knowledge index still says avatar → My Subscriptions (`skills/strategy-test/domain-skills/library/subscriptions/README.md:33-44`), while the more recent entry-point evidence correctly identifies `[data-feature-id="library-sidebar-subscriptions"]` (`skills/strategy-test/domain-skills/library/subscriptions/entry-points.md:22-32`).
- The prior run's `003-subscription-list-recovered.png` visibly shows the Subscriptions view and valid empty state (“No Subscriptions”), yet the scenario stayed blocked. Recovery evidence was not allowed to supersede the earlier hidden-control observation, and the oracle was narrower than the requirement (“the subscription list renders without an auth/environment error”).
- The PNG API now returns `image/png` for `002-subscription-entry-hidden.png`, but the current test only exercises the viewer as a unit. There is no real-browser assertion that the image finishes loading with `naturalWidth > 0`.

### Annotation-to-work mapping

| Source annotations | Requirement | Planned stage |
|---|---|---|
| `00ff7731…` | Headline wall clock and honest total token usage, including spawned calls | 2 |
| `bccf32f0…`, `feb5aad8…` | Contract-aware artifact applicability, lookup location, absence reason, and impact | 1, 2 |
| `c3b1a681…`, `300255d7…` | Correct attempt/stage start, end, duration, and timing provenance | 1, 3 |
| `d6d250db…` | Visible v3 ingestion, validation, freezing, and projection (“pre-feed/hydration”) | 1, 2 |
| `d1d1e200…`, both `9e0f12c4…`, `982ce6d3…` | Honest v3 execution mode: deterministic S4/S5; skipped S7 when reuse means no creator | 1, 2 |
| `e63178f4…` | `v3_user_feedback.md` shown as skipped with reason under `--skip-confirm` | 1, 2 |
| `dfa9afba…` | Prompt size visible | 2 |
| `9963bb9a…` | Dependency-classifier usage backfill resolves the promoted output | 3 |
| `21e41af9…` | Findings shown in dashboard, including explicit zero | 3 |
| `5e3ab73a…` | PNG loads in an actual browser and has a saved visual proof | 2, 4 |
| `2cc87116…` and all four `improvement_suggestions.md` items | Complete usage/timing, bounded recovery, sidebar preflight, accurate blocked-attempt duration | 3, 4 |

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| v3 S4/S5 agent behavior | Preserve deterministic manifest projection/integrity review and emit explicit `execution_mode`, named trace steps, reason, and evidence. | Spawn planner/reviewer agents solely to satisfy the dashboard expectation. | Low if changed before implementation; high later because fake calls would alter cost, runtime, and the v3 trust model. |
| Artifact state model | Add `present \| not_supplied \| not_applicable \| skipped \| missing_required`, with reason, lookup path, and impact. | Keep `missing: boolean` plus filename-specific UI prose. | Medium; the enum becomes part of run-report/dashboard JSON but removes repeated heuristics. |
| Timing fallback | Use agent timestamps when valid, otherwise the orchestrator-owned dispatch-start/commit-end envelope and label the source. Never invent a duration from a lone end timestamp. | Render unavailable or clamp every incomplete attempt to zero. | Medium because unit meta gains timing-source fields and resume compatibility must remain. |
| Token headline | Sum all deduplicated run-trace LLM calls and display provenance (`agent_reported`, `estimated_backfill`, or `mixed`) plus unmeasured-call count. | Display only `run_usage.json`, or label estimates as actual cost. | Medium; one projection must remain authoritative to prevent double counting. |
| Subscription success oracle | Accept either a visible subscription grid header or the visible “No Subscriptions” empty state, provided there is no auth/environment error. | Require a row matching a subscription fixture. | Low for this navigation-only pilot; higher for fixture-specific scenarios, which will retain owner-bound row oracles. |
| Findings representation | Generate one structured `findings_summary.json` from the same pure reconciliation used for final-report Markdown, then project it into the dashboard. | Parse final-report prose in the dashboard. | Low now; parsing prose would become brittle immediately. |
| Visual evidence location | Keep test screenshots inside the fresh run; write dashboard review captures and a manifest to the stable `output/qa-browser-test/BCIN-8194/verification/latest/` directory, whose manifest identifies the timestamped source run. | Save ad hoc screenshots to `/tmp` or only inside Playwright's ephemeral test output. | Low; the stable path is intentional so the reviewer never has to guess the new run id. |

## Assumptions & open questions

- Approval of this plan authorizes code, tests, strategy-test knowledge corrections, and a fresh BCIN-8194 run, but not a commit, push, PR, issue update, or merge. Shipping remains a separate request.
- The fresh run must be newly minted; the 2026-08-02 run remains immutable evidence and is excluded by the exit-gate verifier.
- The fixture remains the existing `bcin8194-inventory-pilot` v3 contract with two P0 campaigns and `QA_BROWSER_LANES=2`.
- The navigation-only subscription campaign may run in parallel because it requires no per-user mutable subscription row. Any scenario that asserts a particular subscription object must bind the fixture owner and run in that owner's serial lane.
- “Total token cost” means token count in the headline. USD is rendered only when every contributing call has a rate and measurable token provenance; otherwise the UI explicitly says USD is partial/unavailable.
- No open question blocks implementation. If the target environment or credentials are unavailable at rerun time, implementation stops with evidence rather than weakening the exit gate.

## Out of scope

- Retrofitting or rewriting the immutable 2026-08-02 run artifacts.
- Restoring legacy v1/v2 planner/reviewer behavior to v3.
- Creating subscription fixtures for the navigation-only P0 campaign.
- Filing product defects, publishing knowledge, or changing external environments beyond normal test execution.
- Broad dashboard redesign unrelated to the annotated run.

---

## Stages

**Integration branch:** `codex/bcin-8194-annotation-fixes` — the long-lived branch; its worktree survives every stage. Stage sub-branches are `codex/bcin-8194-annotation-fixes-s1`, `-s2`, `-s3`, and `-s4`. Each stage is merged locally into the integration branch only after `stage-done`; no remote PR is created without a separate shipping request.

### Stage 1 — Make v3 lifecycle and artifact semantics truthful

#### Task 1 — Stage 1 implementation

**Milestone:** Every v3 S1–S7 phase has a complete start/end envelope, an explicit execution mode and reason, and contract-aware artifact states; S4/S5 show deterministic work rather than fictitious agents, S6 records skip-confirm, and reused-only S7 is skipped.

**Branch:** `codex/bcin-8194-annotation-fixes-s1`

**Files touched:**

- `skills/qa-browser-test/scripts/lib/run-context/workflowState.mjs`
- `skills/qa-browser-test/scripts/lib/test-plan/testPlanV3Projection.mjs`
- `skills/qa-browser-test/scripts/lib/review/reviewV3Completion.mjs`
- `skills/qa-browser-test/scripts/lib/pipeline/v3ApprovalStage.mjs`
- `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs`
- `skills/qa-browser-test/scripts/lib/object-provisioning/objectStageCompletion.mjs`
- `skills/qa-browser-test/scripts/lib/trace/stageExecutionMode.mjs` (new, pure)
- `skills/qa-browser-test/scripts/lib/trace/stageDeclaredOutputs.mjs`
- `skills/qa-browser-test/scripts/lib/docs/stageLegendNotes.mjs`
- Corresponding tests under `skills/qa-browser-test/scripts/test/{test-plan,review,pipeline,object-provisioning,trace,docs}/`

**Implementation steps:**

1. Write failing tests for v3 phase envelopes, execution-mode records, skip reasons, and reused-only object behavior.
2. Add a pure contract-sensitive stage-mode resolver. Its v3 records are:
   - S4 `deterministic_projection`: `execution_contract_ingest`, schema/digest validation, manifest freeze, and scenario projection counts.
   - S5 `deterministic_integrity_review`: rollout and frozen-manifest integrity gates, with no LLM expected.
   - S6 `operator_gate_skipped`: `--skip-confirm` and the snapshot hash that was accepted; `v3_user_feedback.md` state is `skipped` because no feedback was solicited.
   - S7 `inventory_reuse_skipped` when zero objects were created in this run; otherwise `agent_dispatch` with creator call records.
3. Begin deterministic/short-circuit stages before their named work and finish them in `finally`/explicit terminal paths so a fresh trace always has start and end records.
4. Emit structured declared-artifact applicability from contract version and activation condition. Do not infer applicability from file existence.
5. Make the generated stage legend describe v1/v2 agent mode and v3 deterministic mode without claiming a subagent is universally required.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | v3 projection and review record deterministic work with complete envelopes | `npx vitest run skills/qa-browser-test/scripts/test/test-plan/testPlanStageOrdering.test.mjs skills/qa-browser-test/scripts/test/review/reviewV3Completion.test.mjs skills/qa-browser-test/scripts/test/trace/stageDeclaredIo.test.mjs` | Exit 0; tests assert one start and one terminal event for S4/S5 and zero expected LLM calls. |
| A2 | skip-confirm and inventory reuse have explicit reasons | `npx vitest run skills/qa-browser-test/scripts/test/pipeline/v3ApprovalStage.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectStageCompletion.test.mjs` | Exit 0; S6/S7 are `skipped` in the applicable sub-flow and reasons are non-empty. |
| A3 | generated docs cannot drift from pipeline modes | `npx vitest run skills/qa-browser-test/scripts/test/docs/stageLegendDoc.test.mjs skills/qa-browser-test/scripts/test/trace/stageExecutionMode.test.mjs` | Exit 0; every registered stage/mode has a legend and no v3 legend promises planner/reviewer/creator output when none is expected. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Generated stage-mode fixture report | Open the rendered fixture from the stage-done evidence bundle. | S4/S5 read as deterministic with named operations and “0 LLM expected”; S6/S7 state why they skipped. No row says unavailable. | `docs/stage-evidence/bcin-8194-s1/v3-stage-modes.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every v3 S1–S7 phase has complete lifecycle data | A1, A2 |
| S4/S5 show deterministic work rather than fictitious agents | A1, A3, E1 |
| S6 records skip-confirm and S7 records reused-only skip | A2, E1 |
| Artifact expectations are contract-aware | A3, E1 |

### Stage 2 — Project and render complete dashboard evidence

#### Task 2 — Stage 2 implementation

**Milestone:** The dashboard headline shows wall clock and honest aggregate tokens; phase cards distinguish absent-artifact states, show prompt bytes and timing provenance, explain v3 work, and load PNGs in a real browser.

**Branch:** `codex/bcin-8194-annotation-fixes-s2`

**Files touched:**

- `lib/run-trace/executionContract.mjs`
- `lib/run-trace/dashboard/artifactState.mjs` (new, pure)
- `lib/run-trace/dashboard/viewModel.mjs`
- `lib/run-trace/metrics/llmMetrics.mjs`
- `tools/run-dashboard/server.mjs`
- `tools/run-dashboard/static/dashboard.html`
- `lib/run-trace/tests/{executionContract,dashboardViewModel,llm,metrics,stageRollup}.test.mjs`
- `tools/run-dashboard/tests/{dashboardPage,phaseCardRender,pngViewer,server}.test.mjs`
- `tools/run-dashboard/tests/pngViewer.browser.test.mjs` (new)

**Implementation steps:**

1. Write failing view-model tests using the exact BCIN-8194 shapes: optional seed absent, v2-only files in v3, skip-confirm feedback, deterministic v3 phases, mixed token sources, and prompt paths with artifact-ledger byte sizes.
2. Replace presentation-level `missing: boolean` decisions with `present`, `not_supplied`, `not_applicable`, `skipped`, or `missing_required`. Preserve `missing` as a compatibility projection until all current consumers migrate.
3. Add headline chips for finalized wall clock and total LLM tokens. Include source and unmeasured-call count; show USD only when complete.
4. Join each LLM prompt path to the artifact ledger and expose/render `prompt_bytes` without rereading the file in the browser.
5. Render phase execution mode and named deterministic steps beside the agent table. “0 LLM expected” is distinct from “LLM usage missing.”
6. Add PNG load error text and a real-browser test that opens the prior `002-subscription-entry-hidden.png`, waits for `img.complete`, and asserts `naturalWidth > 0` before capture.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Dashboard projection covers headline metrics, artifact states, prompt bytes, modes, and timing source | `npx vitest run lib/run-trace/tests/dashboardViewModel.test.mjs lib/run-trace/tests/executionContract.test.mjs lib/run-trace/tests/llm.test.mjs lib/run-trace/tests/metrics.test.mjs lib/run-trace/tests/stageRollup.test.mjs` | Exit 0; BCIN-8194 fixture assertions contain no false missing state or zero/unavailable timing. |
| A2 | Dashboard DOM renders each new field and preserves keyboard/error behavior | `npx vitest run tools/run-dashboard/tests/dashboardPage.test.mjs tools/run-dashboard/tests/phaseCardRender.test.mjs tools/run-dashboard/tests/pngViewer.test.mjs tools/run-dashboard/tests/server.test.mjs` | Exit 0; all DOM and API assertions pass. |
| A3 | Actual prior-run PNG decodes in Chromium | `npx playwright test tools/run-dashboard/tests/pngViewer.browser.test.mjs --workers=1` | Exit 0; response is HTTP 200 `image/png`, SHA-256 matches disk, and the displayed image has positive natural width and height. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Dashboard fixture headline and v3 phase cards | Open the stage-done HTML fixture at 1400×900. | Wall clock and token total are legible; N/A/skipped states are neutral rather than red; S4/S5 show named deterministic work; prompt sizes are visible. | `docs/stage-evidence/bcin-8194-s2/dashboard-v3-overview.png` |
| E2 | PNG viewer | Open `002-subscription-entry-hidden.png` from the dashboard fixture. | The full 1400×900 Library screenshot is visible, not a broken-image icon or perpetual loader. | `docs/stage-evidence/bcin-8194-s2/png-viewer.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Headline shows wall clock and honest aggregate tokens | A1, A2, E1 |
| Phase cards distinguish all artifact states and timing modes | A1, A2, E1 |
| Prompt byte size and v3 work are visible | A1, A2, E1 |
| PNGs load in a real browser | A2, A3, E2 |

### Stage 3 — Fix usage, findings, and unit timing at the producer

#### Task 3 — Stage 3 implementation

**Milestone:** The skill resolves promoted LLM outputs before usage backfill, every scenario attempt has an honest orchestrator fallback duration, and a structured findings summary reaches both final report and dashboard.

**Branch:** `codex/bcin-8194-annotation-fixes-s3`

**Files touched:**

- `skills/qa-browser-test/scripts/lib/run-reporting/orchestratorUsage.mjs`
- `skills/qa-browser-test/scripts/lib/run-reporting/depClassifierUsageBackfill.mjs`
- `skills/qa-browser-test/scripts/lib/run-reporting/runUsageAggregator.mjs`
- `skills/qa-browser-test/scripts/lib/unit-commit/normalizeTiming.mjs`
- `skills/qa-browser-test/scripts/lib/unit-commit/unitMetaBuilder.mjs`
- `skills/qa-browser-test/scripts/lib/unit-commit/atomicUnitCommit.mjs`
- `skills/qa-browser-test/scripts/lib/unit-commit/findingsSummary.mjs`
- `skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs`
- `skills/qa-browser-test/scripts/lib/run-reporting/findingsSummaryArtifact.mjs` (new)
- `lib/run-trace/reportIo.mjs`
- `lib/run-trace/dashboard/viewModel.mjs`
- `tools/run-dashboard/static/dashboard.html`
- Corresponding tests under `skills/qa-browser-test/scripts/test/{run-reporting,unit-commit}/`, `lib/run-trace/tests/`, and `tools/run-dashboard/tests/`

**Implementation steps:**

1. Reproduce the exact staging-promotion failure in a red test: manifest output points to missing `.staging/objects-to-create/classifier-output.json`, while `context/dependency_classifier_output.json` exists.
2. Add a pure effective-output resolver that prefers a completed trace output/promotion target, uses the authoritative dependency-classifier archive as the known compatibility mapping, and never mutates the original spawn manifest.
3. Write the usage sidecar beside the authoritative output, aggregate it once, and preserve `estimated_backfill` provenance. A failed resolution remains visible and makes the exit verifier fail.
4. Carry dispatch-start and commit-end timestamps into unit commit. Resolve timing in this priority: valid executor span, valid orchestrator envelope, prior attempt start for resume; store `timing_source` and anomaly detail. Never convert missing timestamps to a silent zero-second success.
5. Refactor findings reconciliation into a pure data builder plus Markdown formatter. Persist `findings_summary.json` with total, per-unit attribution, consolidated count, reconciliation status, and evidence paths.
6. Load and render findings in the dashboard. A clean run explicitly says “0 findings captured”; a nonzero fixture lists count, unit, type, and artifact link.
7. Wire the strategy-test session's usage/timing record to the same per-unit usage sidecars so its report no longer lists completed scenario calls as unmeasured, while preventing top-level double counting.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Promoted dependency output backfills without ENOENT and contributes once | `npx vitest run skills/qa-browser-test/scripts/test/run-reporting/orchestratorUsageBackfill.test.mjs skills/qa-browser-test/scripts/test/run-reporting/runUsageAggregator.test.mjs` | Exit 0; exact promoted-path fixture has no `usage_backfill_read_failed`, captures `dep-classifier`, and totals are not duplicated. |
| A2 | Missing executor timestamps use the dispatch/commit envelope | `npx vitest run skills/qa-browser-test/scripts/test/unit-commit/normalizeTiming.test.mjs skills/qa-browser-test/scripts/test/unit-commit/unitMetaBuilder.test.mjs skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs` | Exit 0; duration is positive and `timing_source=orchestrator_envelope` for the BCIN-8194 blocked-attempt shape. |
| A3 | Findings stay consistent in JSON, Markdown, and dashboard | `npx vitest run skills/qa-browser-test/scripts/test/unit-commit/findingsSummary.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportStage.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs tools/run-dashboard/tests/phaseCardRender.test.mjs` | Exit 0 for zero and nonzero fixtures; all three views report the same total and reconciliation state. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Telemetry fixture dashboard | Open the stage-done fixture's execution phase. | Dep-classifier and scenario usage are nonzero or explicitly estimated, blocked attempt duration is positive with source, and findings say exactly zero or list real rows. | `docs/stage-evidence/bcin-8194-s3/telemetry-and-findings.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Promoted outputs resolve before backfill and aggregate once | A1, E1 |
| Attempts have honest fallback timing | A2, E1 |
| Structured findings agree across report and dashboard | A3, E1 |
| Strategy-test no longer loses completed per-unit usage | A1, E1 |

### Stage 4 — Make the subscription campaign bounded and recovery-aware

#### Task 4 — Stage 4 implementation

**Milestone:** The BCIN-8194 subscription navigation preflights the 26.08 sidebar, accepts grid or empty-state success, performs at most one reset/retry, lets final recovered evidence determine the verdict, and always writes screenshots and duration.

**Branch:** `codex/bcin-8194-annotation-fixes-s4`

**Files touched:**

- `skills/qa-browser-test/scripts/lib/scenario-execution/librarySubscriptionNavigation.mjs` (new, pure prompt block)
- `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioRunner.mjs`
- `skills/qa-browser-test/scripts/lib/scenario-execution/unitPromptBlocks.mjs`
- `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioStatus.mjs`
- `skills/qa-browser-test/scripts/lib/unit-commit/atomicUnitCommit.mjs`
- `skills/strategy-test/domain-skills/library/subscriptions/README.md`
- `skills/strategy-test/domain-skills/library/subscriptions/entry-points.md`
- Corresponding tests under `skills/qa-browser-test/scripts/test/scenario-execution/` and `skills/qa-browser-test/scripts/test/unit-commit/`

**Implementation steps:**

1. Add red prompt/status tests for the exact `Library-SubscriptionList` surface and the prior recovery sequence.
2. Correct the strategy-test index so left-sidebar navigation is canonical and avatar/My Subscriptions is explicitly legacy/incorrect for 26.08.
3. Inject a surface-specific but reusable bounded recipe into matching scenario prompts:
   - normalize viewport to 1400×900;
   - dismiss one blocking message box/account overlay if present;
   - assert `[data-feature-id="library-sidebar-subscriptions"]` is visible and hit-testable;
   - click once and wait for settled content;
   - pass on visible grid headings **or** visible “No Subscriptions” empty state, provided no authentication/environment error is visible;
   - permit one sidebar reopen/reset and one retry, then stop.
4. Make the final observation authoritative. An earlier hidden-control diagnostic remains evidence but cannot keep the scenario blocked after a later valid page oracle passes.
5. Require before/action/final screenshots and a result timing span. Fixture-specific subscription checks continue to require the owner-bound row and do not inherit the navigation-only empty-state oracle.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Prompt has the bounded 26.08 recipe only for the correct surface | `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution/unitPromptBlocks.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/scenarioRunner.test.mjs` | Exit 0; matching prompt includes selector, two success oracles, and one-retry cap; unrelated prompts are unchanged. |
| A2 | A recovered final oracle produces pass while an unrecovered attempt stays blocked | `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution/scenarioStatus.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs` | Exit 0; prior BCIN-8194 observation sequence resolves pass with all evidence retained. |
| A3 | Strategy-test subscription docs agree | `rg -n 'library-sidebar-subscriptions|No Subscriptions|My Subscriptions' skills/strategy-test/domain-skills/library/subscriptions/{README.md,entry-points.md}` | Exit 0; both files name the sidebar as current 26.08 entry, and any My Subscriptions reference is marked legacy/incorrect. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Prior screenshot interpreted by the new oracle | Open the staged visual fixture. | Sidebar Subscriptions is selected and the “No Subscriptions” content area is accepted as a rendered list, while the earlier hidden state is still shown as recovery evidence. | `docs/stage-evidence/bcin-8194-s4/recovered-empty-state.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Navigation uses the current sidebar and bounded recovery | A1, A3 |
| Grid and empty state are both valid navigation oracles | A1, A2, E1 |
| Final recovered evidence controls verdict | A2, E1 |
| Screenshots and duration are mandatory | A1, A2 |

### Stage 5 — Fresh BCIN-8194 rerun and annotation exit gate

#### Task 5 — Stage 5 implementation

**Milestone:** A newly minted BCIN-8194 run passes both P0 campaigns and every annotation-derived automated assertion, and ten named 1400×900 dashboard/scenario snapshots are saved to disk with a review manifest.

**Branch:** `codex/bcin-8194-annotation-fixes`

**Files touched:**

- `skills/qa-browser-test/scripts/verifyBcin8194AnnotationExitGate.mjs` (new verifier)
- `skills/qa-browser-test/scripts/test/verification/verifyBcin8194AnnotationExitGate.test.mjs`
- Runtime artifacts only under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/<new-run-id>/`
- Review evidence only under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/verification/latest/`

**Implementation steps:**

1. Merge the four stage branches into the integration branch and run the full repository suite.
2. Add an exit-gate verifier that resolves the newest finalized BCIN-8194 run, rejects `20260802T122459Z-361688b5`, and writes `annotation_exit_gate.json`. It must check:
   - all 13 phases have the expected terminal disposition and every executed/deterministic stage has start, end, duration, and timing source;
   - S4/S5 deterministic mode, S6 skip-confirm reason, and S7 reused-only skip are explicit;
   - no required artifact is missing; optional/incompatible/skipped artifacts have the right state and reason;
   - all six expected LLM calls are measured or honestly estimated, aggregate tokens are positive, prompt bytes are positive, and there is no usage-backfill read failure;
   - findings summary exists and reconciles;
   - both P0 campaign results are `pass`, final report is pass, and no scenario is failed/blocked/unsupported;
   - scenario durations are positive and required screenshots decode;
   - run trace has no silent-write errors, unclosed attempts, or unavailable timing.
3. Run the same v3 pilot from the integration branch with two lanes and skip-confirm. The runner must mint a new physical run and leave the old run untouched.
4. Start the run dashboard against `/Users/xuyin/Documents/Repository/qa-skills/output`, open the new run at 1400×900, execute DOM assertions, and save these exact review files:
   - `01-headline-walltime-token-total.png`
   - `02-s1-seed-not-supplied.png`
   - `03-s2-v3-artifacts-not-applicable.png`
   - `04-s4-contract-ingest-projection.png`
   - `05-s5-deterministic-review-no-agent.png`
   - `06-s6-skip-confirm-reason.png`
   - `07-s7-inventory-reuse-skipped.png`
   - `08-s8-prompt-size-findings.png`
   - `09-s8-png-artifact-rendered.png`
   - `10-final-pass-and-cost.png`
5. Write `visual-review-manifest.json` beside the images. Each row contains requirement/annotation ids, source run id, screenshot path, page/artifact path, viewport, SHA-256, and the DOM assertion that passed before capture.
6. Close the stage with `stage-done`. The user reviews the saved images; any rejected image or failed gate reopens the owning stage rather than being waived.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Repository regression suite | `npm test` | Exit 0 with zero failed tests. |
| A2 | Fresh two-lane v3 pilot | `QA_BROWSER_LANES=2 QA_EXECUTION_CONTRACT_MODE=enforce bash skills/qa-browser-test/scripts/run.sh --qa-plan skills/qa-browser-test/scripts/test/fixtures/bcin8194-inventory-pilot/qa_plan_final.md --request-file skills/qa-browser-test/scripts/test/fixtures/bcin8194-inventory-pilot/operator_request.md --run-id BCIN-8194 --scenario priority:P0 --skip-confirm` | Exit 0; command prints a new physical run id and final status `completed`. Credentials come from the repository's existing gitignored environment configuration. |
| A3 | All annotation-derived gates against the fresh run | `node skills/qa-browser-test/scripts/verifyBcin8194AnnotationExitGate.mjs --main-root /Users/xuyin/Documents/Repository/qa-skills --feature BCIN-8194 --exclude-run 20260802T122459Z-361688b5 --latest --write /Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/verification/latest/annotation_exit_gate.json` | Exit 0; JSON says `verdict: "pass"`, `failed_checks: 0`, two passing scenarios, positive wall time/tokens/prompt bytes/durations, and no trace/backfill errors. |
| A4 | Visual manifest and every screenshot are valid | `node skills/qa-browser-test/scripts/verifyBcin8194AnnotationExitGate.mjs --verify-visuals /Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/verification/latest/visual-review-manifest.json` | Exit 0; exactly 10 unique 1400×900 PNGs exist, decode, match their hashes, and each manifest row records a passed DOM assertion. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Complete dashboard and run visual review set | Open `visual-review-manifest.json`, then the ten ordered PNGs beside it. | Headline has wall time/tokens; artifact states and v3 modes are truthful; prompt/findings are visible; PNG viewer renders; final run is pass; no overlap, clipping, broken image, false red missing badge, or unavailable timing at 1400×900. | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/verification/latest/visual-review-manifest.json` and `01-*.png` through `10-*.png` |
| E2 | Fresh scenario evidence | Follow the source paths recorded in `visual-review-manifest.json`. | Sales dashboard is visibly loaded; Subscriptions is selected and shows either its grid or valid empty state; there is no login, No Access, application-error, or blocking overlay. | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/verification/latest/scenario-evidence/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| A fresh run, not the old run, is evaluated | A2, A3 |
| Both P0 campaigns and all automated requirements pass | A1, A2, A3 |
| Ten named snapshots are saved and machine-valid | A4 |
| Dashboard and scenario visuals satisfy the requirements | E1, E2 |

## Final exit gate

Work is complete only when all of the following are simultaneously true:

- `npm test` and every targeted stage test pass in the same implementation session.
- The fresh BCIN-8194 run is finalized and both P0 scenarios pass; the previous run is unchanged.
- `annotation_exit_gate.json` reports zero failures across all 16 source rows and all four `improvement_suggestions.md` recommendations.
- `visual-review-manifest.json` references exactly ten valid 1400×900 dashboard captures plus the fresh scenario evidence, all stored on disk at the stable review path.
- The user can review those captures without starting the dashboard or rerunning the test.
