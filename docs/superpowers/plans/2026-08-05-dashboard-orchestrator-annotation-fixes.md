# Dashboard and Orchestrator Annotation Fixes Implementation Plan

> **For agentic workers:** Execute this plan inline in the current session. Do not dispatch subagents. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the annotated run dashboard defects, make runtime model provenance truthful across both traced skills, and classify every material artifact produced by every `qa-plan-orchestrator` phase and every `qa-browser-test` stage.

**Architecture:** Keep presentation in the existing browser-native dashboard modules, keep model identity in the shared run-trace registry, and make artifact ownership stage-boundary-defined. Both skills emit receipt-aware LLM provenance and use a persisted begin-stage filesystem baseline to declare every new or changed file at terminal stage close, including nested and dynamically named outputs.

**Status:** Implemented and verified on 2026-08-05 without rerunning either end-to-end pipeline.

**Tech Stack:** Node.js ESM, Vitest, browser-native DOM modules, CSS, Playwright CLI, JSONL run traces.

## Global Constraints

- Use TDD with one failing behavioral test followed by the smallest implementation for that behavior.
- Do not run a fresh end-to-end planner or browser-test pipeline; use focused fixtures and existing archived run data.
- Do not fabricate or backfill runtime receipts for historical runs.
- Every physical artifact in a mocked completed run must be classified as declared output, declared/reference input, or an explicitly named non-material exclusion with a producer and reason.
- Artifact classification covers all fourteen `qa-plan-orchestrator` phases and every `qa-browser-test` stage, not only Phase 4a and Phase 7.
- Save Playwright screenshots under `output/playwright/dashboard-orchestrator-annotation-fixes/` and inspect them visually before completion.

## Context

- `tools/run-dashboard/static/views/phase-row.mjs` renders the long token phrase and the two-column phase I/O card.
- `tools/run-dashboard/static/styles/ledger.css` allows content-driven ledger tracks without a containing overflow boundary.
- `tools/run-dashboard/static/views/wiki-retrieval.mjs` always renders rejected retrieval rows expanded.
- `tools/run-dashboard/static/core/navigation.mjs` resets the document to the top on every level transition.
- `skills/qa-browser-test/scripts/lib/trace/llmTrace.mjs` and `llmSweep.mjs` use static agent declarations instead of the receipt-aware resolver used by `qa-plan-orchestrator`.
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs` omits material outputs from multiple branches; Phase 4a's assembled draft and Phase 7's companions are confirmed regressions.
- `skills/qa-plan-orchestrator/scripts/lib/coveragePreservation/coveragePreservationContract.mjs` cannot reconcile a reviewer row marked `clarified` with a valid `merged-into` refactor sidecar.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Ledger overflow | Bound the ledger to its parent, wrap semantic text, and scroll only the content region that cannot wrap | Let the page grow horizontally | Low |
| Rejected retrieval UI | Native collapsed disclosure, expanded only by operator action | Hide rejected rows entirely | Low |
| Scroll restoration | Store scroll per dashboard level and restore it on return | Browser history-only restoration | Medium |
| Runtime models | Shared receipt-first resolver; configured fallback is labeled and missing evidence remains unmeasured | Infer historical runtime from current agent files | High provenance risk |
| Artifact ownership | Persist a recursive baseline at phase/stage begin; terminal close declares every new or changed path | Maintain incomplete filename registries | Medium |
| Pauses/resumes | Preserve the original baseline through non-terminal closes and remove it only after terminal reconciliation | Reset the baseline on every resumed attempt | Medium |
| Phase5a merge reconciliation | Require a valid sidecar row, a present named survivor, and related preserved coverage | Trust any sidecar assertion | High coverage risk |

## Assumptions & open questions

- The current run-dashboard visual language remains unchanged except for layout containment and disclosure behavior.
- Existing historical traces remain immutable; improvements apply to newly generated or mocked traces.
- No open question blocks implementation.

## Out of scope

- A full BCIN-8194 pipeline rerun.
- Fabricated historical model receipts.
- Unrelated dashboard visual redesign.
- Commit, push, pull request, or merge unless separately requested.

## Steps

### Task 1: Dashboard behavior

**Files:**
- Modify: `tools/run-dashboard/static/views/phase-row.mjs`
- Modify: `tools/run-dashboard/static/views/wiki-retrieval.mjs`
- Modify: `tools/run-dashboard/static/core/navigation.mjs`
- Modify: `tools/run-dashboard/static/styles/ledger.css`
- Test: `tools/run-dashboard/tests/phaseLedgerLayout.test.mjs`
- Test: `tools/run-dashboard/tests/phaseCardRender.test.mjs`
- Test: `tools/run-dashboard/tests/dashboardModules.test.mjs`

- [x] Add one failing test for bounded ledger overflow and wrapping, then implement it.
- [x] Add one failing test for rejected retrieval rows collapsed by default and operator expansion, then implement it.
- [x] Add one failing test for the simplified `tokens` headline, then implement it.
- [x] Add one failing test for exact L2 scroll restoration after opening and closing an artifact, then implement it.

### Task 2: Shared genuine-model provenance

**Files:**
- Modify: `lib/run-trace/agentRegistry.mjs`
- Modify: `lib/run-trace/tests/dispatchReceipt.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/trace/llmTrace.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/trace/llmTrace.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/trace/llmSweep.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/trace/stageLlmChannel.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/trace/llmTrace.test.mjs`
- Test: `skills/qa-browser-test/scripts/test/trace/llmTrace.test.mjs`
- Test: `skills/qa-browser-test/scripts/test/trace/llmSweep.test.mjs`

- [x] Reproduce blank `profile_digest` receipts and receipt-less Phase 5b calls in focused tests.
- [x] Define a shared receipt-validation result that separates invalid runtime coordinates from unavailable profile-digest provenance.
- [x] Ensure every qa-browser-test spawn request names its receipt path before the manifest is surfaced.
- [x] Use the shared receipt-first resolver at dispatch/completion boundaries in both skills.
- [x] Verify the shared projection receives the measured runtime model when attested and an explicit configured/unmeasured state otherwise.

### Task 3: Complete artifact accountability across both skills

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs`
- Modify or create focused producer-output resolver modules beside the producing phase modules.
- Modify: `skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/trace/stageDeclaredIo.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/trace/stageTrace.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo*.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/cli/phaseTrace.test.mjs`
- Test: `skills/qa-browser-test/scripts/test/trace/stageDeclaredIo.test.mjs`
- Test: `skills/qa-browser-test/scripts/test/trace/stageTrace.test.mjs`
- Add: focused artifact-inventory reconciliation tests for both skills.

- [x] Build fixture coverage for all fourteen qa-plan-orchestrator phases and assert every new or changed file is owned by the closing phase.
- [x] Cover dynamically named and nested outputs, including the Phase 4a assembled draft and Phase 7 companion pattern.
- [x] Build fixture coverage for every qa-browser-test stage and assert the same ownership invariant.
- [x] Preserve the original baseline through pause/resume attempts.
- [x] Fail reconciliation tests when a physical new or changed file is missing from traced outputs.
- [x] Implement the shared stage-boundary artifact reconciler until both fixtures report zero unclassified artifacts.
- [x] Verify traced outputs flow through the existing dashboard output field under their owning phase/stage.

### Task 4: Phase5a coverage-preservation reconciliation

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/coveragePreservation/coveragePreservationContract.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs`
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`
- Modify: `.codex/agents/qa-reviewer.toml`
- Test: `skills/qa-plan-orchestrator/scripts/test/coveragePreservation/coveragePreservationContract.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs`

- [x] Reproduce the six BCIN-8194 failures with the archived before/after/audit-sidecar evidence.
- [x] Require merge losers to name a `merged-into` or `superseded-by` survivor that exists in the rewritten draft.
- [x] Accept a stale `clarified` reviewer status only when a valid merge sidecar proves the actual disposition.
- [x] Keep unaudited, missing-target, unrelated-target, and silently removed scenarios failing closed.

### Task 5: Verification and visual evidence

- [x] Run the focused dashboard, trace, declared-I/O, and Phase5a suites.
- [x] Run the architecture ratchets.
- [x] Run the final post-edit `npm test` repository gate.
- [x] Start the dashboard against mocked/existing run data without rerunning either pipeline.
- [x] Use fresh Playwright snapshots before changed interactions.
- [x] Capture desktop and mobile screenshots for ledger containment, rejected disclosure, and scroll restoration; provenance/output ownership use focused mock tests because historical receipts/traces remain immutable.
- [x] Open the screenshots with the local image viewer and inspect clipping, overflow, wrapping, disclosure state, scroll restoration, and table readability.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Dashboard behaviors | `npx vitest run tools/run-dashboard/tests/*.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs lib/run-trace/tests/dispatchReceipt.test.mjs` | Exit 0, zero failures |
| A2 | Browser-test runtime provenance | `npx vitest run skills/qa-browser-test/scripts/test/trace/llmTrace.test.mjs skills/qa-browser-test/scripts/test/trace/llmSweep.test.mjs` | Exit 0, zero failures |
| A3 | Orchestrator complete artifact ownership | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo*.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseTrace.test.mjs` | Exit 0 and zero unclassified fixture artifacts |
| A4 | Browser-test complete artifact ownership | `npx vitest run skills/qa-browser-test/scripts/test/trace/stageDeclaredIo.test.mjs skills/qa-browser-test/scripts/test/trace/stageTrace.test.mjs` | Exit 0 and zero unclassified fixture artifacts |
| A5 | Phase5a audited merges | `npx vitest run skills/qa-plan-orchestrator/scripts/test/coveragePreservation/coveragePreservationContract.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs` | Exit 0; six-case fixture passes and negative controls fail closed |
| A6 | Architecture ratchets | `npm run ratchet:trace && npm run ratchet:qpo` | Both exit 0 |
| A7 | Repository gate | `npm test` | Exit 0, zero failures |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Desktop phase ledger | Open existing run at 1077×998 | Ledger stays within the page; long text wraps; no page-level horizontal clipping | `output/playwright/dashboard-orchestrator-fixes/phase-ledger-desktop.png` |
| E2 | Mobile phase ledger | Open existing run at 390×844 | Each row remains readable in a compact two-line layout | `output/playwright/dashboard-orchestrator-fixes/phase-ledger-mobile.png` |
| E3 | Rejected disclosure | Expand Phase 0 wiki retrieval | Rejected rows start collapsed | `output/playwright/dashboard-orchestrator-fixes/wiki-rejected-collapsed.png` |
| E4 | Artifact return position | Scroll L2, open an artifact, activate the run breadcrumb | Exact prior L2 offset (`2932.5px`) is restored | `output/playwright/dashboard-orchestrator-fixes/scroll-return-restored.png` |
