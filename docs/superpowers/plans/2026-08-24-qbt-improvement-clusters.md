# QBT Improvement Clusters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the four resolved qa-browser-test improvement clusters: the Lifetime allowlist, output-driven slot-fill and Stage 5 overlap, the trimmed Executor preamble with screenshot glue, and Proven-absence/knowledge-capture hardening.

**Architecture:** Keep policy and pure classification in focused domain modules, and keep filesystem, git, process, and browser effects at existing orchestration seams. Reuse the current result validator, commit path, candidate triage, scenario prompt builder, and strategy-test consolidation flow; add only the missing explicit policy and orchestration interfaces.

**Tech Stack:** Node.js ESM, Vitest, shell entrypoints, Git, Playwright CLI orchestration, immutable JSON run artifacts.

**Spec:**

- `.scratch/qbt-improvement-clusters/map.md`
- `.scratch/qbt-improvement-clusters/issues/06-which-lifetime-signatures-ship-in-the-c3-allowlist.md`
- `.scratch/qbt-improvement-clusters/issues/07-when-is-scenario-end-committed.md`
- `.scratch/qbt-improvement-clusters/issues/08-what-stays-in-the-executor-preamble.md`
- `.scratch/qbt-improvement-clusters/issues/09-what-is-the-run-scoped-skip-and-knowledge-save-contract.md`

## Context

The tracker worktree contains the resolved QBT contracts but intentionally contains no product implementation. Stage 8 still calls `runCandidateTriage({ runDir })`, Stage 5/6 still operate as fixed wait-all waves, every Stage 6 prompt still renders all GAP-2607 dossiers and child-side screenshot moves, and later Pause units do not consume any run-scoped proof of absence.

Implementation must start from clean `main` on `wayfinder/qbt-improvement-clusters`, not from the dirty tracker worktree. The tracker branch must be merged first, or the resolved spec files must be made reachable without copying uncommitted QPO work into the implementation branch.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Dispatch progress seam | Add a thin `advance-dispatch-pool` direct verb over a deep `dispatch-control/advanceDispatchPool.mjs` module. It observes output files/events and returns commit/stall/launch actions; it never spawns or waits for children. | Encode polling only as prose in `SKILL.md`, or add a Node daemon. | Medium: callers and tests depend on the action result shape; the implementation remains replaceable behind one interface. |
| Slot occupancy authority | Derive active slots from `events.jsonl` start events without matching terminal events; do not add a second mutable pool ledger. | Persist a new `dispatch_pool.json`. | Medium: adding a ledger later requires recovery/migration semantics; event-derived occupancy avoids a second writer now. |
| Completion timestamp | Make result admission return the admitted output path and filesystem mtime, then thread that timestamp through terminal events, meta, and usage. | Re-stat independently in each consumer or retain commit-time `nowIso()`. | Low: one result-admission interface changes, but it eliminates cross-artifact timing drift. |
| Stage 5 late-child fencing | Keep the spec's canonical Stage 5 output path and require `closeAndVerifyGone` before retry; do not invent a fenced Stage 5 path. | Change Stage 5 to generation-fenced output paths. | High: fencing later changes creator prompts, resume compatibility, and canonical promotion. |
| Screenshot owner | Pin Playwright session opens to an explicit `sessionOwnerDir` equal to the executing checkout root, and pass that exact value into prompt routing and commit-time copy. | Infer the owner from the run directory or inspect Playwright state after opening. | Medium: every prompt/copy path uses this value, but it is isolated behind `screenshotHopPaths`. |
| Screenshot copy semantics | Copy only strict `NNN-kebab.png` basenames from `<sessionOwnerDir>/.playwright-cli/<unitId>/` and preserve names exactly. | Feed files through the renumbering screenshot auditor. | Medium: changing later breaks citations already committed in `result.json`. |
| Stalled-child retry fence (approved deviation, 2026-08-26) | Preserve the exact unit-scoped `<sessionOwnerDir>/.playwright-cli/<unitId>/` screenshot path. Give every external child attempt an immutable dispatch identity plus a parent-recorded post-spawn runtime binding, and require an exact parent-adapter-published terminated receipt before session close, stall bookkeeping, screenshot cleanup, retry, or exhaustion. | Change screenshots to generation-scoped staging paths. | High: runtime adapters, request ledgers, classic/manual dispatch, pool advancement, and retry fixtures all consume the identity/receipt protocol; reversal would also invalidate the approved citation-preserving path contract. |
| Proven-absence registry | Versioned object with `schema_version: 1` and `absences[]`; the shipped key is `library.pause-consumption-controls`. First proof wins and records proving unit plus evidence pointer. | Key directly by error code, or store one ad-hoc Pause object. | Medium: later absence families will reuse this schema; key/schema changes would require compatibility reads. |
| Mixed-unit transport | Carry the Pause-drop decision explicitly as `provenAbsence` in the execution request entry and write a per-attempt projection sidecar consumed by commit. | Hide another read inside `buildScenarioPrompt` or mutate canonical task scenarios. | Medium: explicit data flow adds one request field, while avoiding frozen-plan mutation and hidden I/O. |
| Force-promotion comparison | Add a Git adapter that reads `HEAD:<destination>` and let only the three closed force classes bypass `not_non_obvious` when HEAD lacks the fingerprint. | Compare against the dirty working tree or bypass every promotion gate. | Low: the adapter is isolated; other durable/actionable/scoped/duplicate gates remain unchanged. |

## Assumptions & open questions

- The resolved ticket answers are the binding requirements; no behavior decision remains open.
- The tracker specification branch will be merged before the implementation branch is cut from `main`. If it is not merged, implementation is blocked because the plan's Spec must travel with the branch.
- Existing structured result validation remains authoritative for both output polling and commit; no second validator is introduced.
- The parent orchestrator can poll the filesystem and dispatch new children while earlier children are still running. The Node code only computes/commits actions and emits manifests.
- `QA_BROWSER_LANES=1` and `QA_BROWSER_PARALLEL=false` remain byte-compatible serial paths.

## Out of scope

- QPO improvement clusters.
- Per-stage nested strategy-test token attribution.
- Google Sheets or I-Server run-wide circuit breakers.
- Forced five-wide execution from scenario 01.
- Playwright run-directory allowed-root support.
- GAP-2607 per-dossier matching or prompt cache accounting.
- Pre-serialization removal of `defect_candidates[]`.
- Environment provisioning, extra C3 hosts, or leftover-project recovery guidance.
- A Node daemon, a new object-lane environment variable, or a second dispatch ledger.

## Global Constraints

- TDD is mandatory: every production behavior starts with a failing test observed for the intended reason.
- Use pure functions and immutable return values; keep filesystem, Git, process, and browser effects at explicit seams.
- Production modules stay under 200 lines and functions under 50 lines; run `npm run ratchet:qbt` at every stage.
- New qa-browser-test domain code lives under `skills/qa-browser-test/scripts/lib/<domain>/` with mirrored tests under `skills/qa-browser-test/scripts/test/<domain>/`.
- Do not mutate arguments or shared state.
- Do not add a GitHub Actions workflow, axios, secrets, or a new runtime dependency.
- `skills/qa-browser-test/SKILL.md` must remain at or below its existing 620-line ratchet.
- Parent stays orchestrator; each bounded task is implemented by a fresh implementer and receives spec and quality review.
- Each stage closes through `stage-done`; do not merge a protected branch automatically.

---

## Stages

**Integration branch:** `wayfinder/qbt-improvement-clusters` — the long-lived branch; its worktree survives every stage. Stage sub-branches are `wayfinder/qbt-improvement-clusters-s1` through `-s4`.

### Stage 1 — Ship the Lifetime allowlist and writer firewall

**Milestone:** Stage 8 applies the exact twelve-rule Lifetime allowlist, persists only survivors to `product_defects.jsonl`, keeps count-only suppression evidence, leaves raw scenario results untouched, and prevents the final-report writer from treating `defect_candidates[]` as authoritative Product Defects input.

**Branch:** `wayfinder/qbt-improvement-clusters-s1`

**Files touched:**

- Create `skills/qa-browser-test/scripts/lib/defect-detection/lifetimeAllowlist.mjs`
- Create `skills/qa-browser-test/scripts/test/defect-detection/lifetimeAllowlist.test.mjs`
- Modify `skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs`
- Modify `skills/qa-browser-test/scripts/lib/run-reporting/candidateTriageReportPrompt.mjs`
- Modify `skills/qa-browser-test/scripts/lib/run-reporting/finalReportBuilder.mjs`
- Modify `skills/qa-browser-test/scripts/test/defect-detection/candidateTriageRun.test.mjs`
- Modify `skills/qa-browser-test/scripts/test/run-reporting/finalReportBuilder.test.mjs`
- Modify `skills/qa-browser-test/scripts/test/run-reporting/finalReportStageOrdering.test.mjs`

#### Task 1.1 — Baseline policy and Stage 8 wiring

**Interfaces:**

- Produces `C3_LIFETIME_ALLOWLIST: ReadonlyArray<Readonly<{urlPattern?: string, messagePattern?: string}>>`.
- `runCandidateTriage({ runDir, allowlist, now })` remains unchanged and keeps its empty default for non-production callers.

- [ ] Write `lifetimeAllowlist.test.mjs` first. It imports the missing constant, asserts the exact ordered twelve rules, asserts both array and rules are frozen, sends one representative `ErrorSignal` through `applyAllowlist` per rule, and asserts all named keep-visible signatures survive.

```js
expect(C3_LIFETIME_ALLOWLIST).toEqual([
  { urlPattern: 'mstr-vi-react-10' },
  { messagePattern: 'mstr-vi-react-10[78]' },
  { urlPattern: '?type=55' },
  { urlPattern: 'gstatic.com' },
  { urlPattern: 'huaban.com' },
  { urlPattern: 'chinacloudapi.cn' },
  { urlPattern: 'i.pinimg.com' },
  { urlPattern: 'telemetry' },
  { urlPattern: '/api/auth/identityToken' },
  { urlPattern: '/api/folders/preDefined' },
  { urlPattern: 'ptm.gif' },
  { urlPattern: '/api/documents/', messagePattern: 'ERR_ABORTED' },
])
```

- [ ] Run the new test and observe RED with module-not-found.

```bash
npx vitest run skills/qa-browser-test/scripts/test/defect-detection/lifetimeAllowlist.test.mjs
```

- [ ] Implement the immutable constant with no matcher changes.

```js
const rule = (value) => Object.freeze(value)

export const C3_LIFETIME_ALLOWLIST = Object.freeze([
  rule({ urlPattern: 'mstr-vi-react-10' }),
  rule({ messagePattern: 'mstr-vi-react-10[78]' }),
  rule({ urlPattern: '?type=55' }),
  rule({ urlPattern: 'gstatic.com' }),
  rule({ urlPattern: 'huaban.com' }),
  rule({ urlPattern: 'chinacloudapi.cn' }),
  rule({ urlPattern: 'i.pinimg.com' }),
  rule({ urlPattern: 'telemetry' }),
  rule({ urlPattern: '/api/auth/identityToken' }),
  rule({ urlPattern: '/api/folders/preDefined' }),
  rule({ urlPattern: 'ptm.gif' }),
  rule({ urlPattern: '/api/documents/', messagePattern: 'ERR_ABORTED' }),
])
```

- [ ] Extend `finalReportStageOrdering.test.mjs` with one allowlisted signal and one googlesheets survivor. Assert the raw `result.json` bytes are unchanged, JSONL contains only googlesheets, and triage counts are one allowlisted/one surviving. Observe RED because both currently survive.
- [ ] Import the constant in `finalReportStage.mjs` and call `runCandidateTriage({ runDir, allowlist: C3_LIFETIME_ALLOWLIST })`.
- [ ] Re-run the focused tests and observe GREEN.

#### Task 1.2 — Final-report writer firewall

**Interfaces:**

- Product Defects survivor detail comes only from `product_defects.jsonl`.
- `defect_candidates_triage.json` contributes only counts and triage failures.
- Authoritative scenario result fields are `status`, step counts/details, `errors[]`, `observations[]`, and lessons; `defect_candidates[]` is excluded.

- [ ] Extend `finalReportBuilder.test.mjs` first with literal assertions for the named authoritative fields, the raw-candidate prohibition, and the two Product Defects sources. Observe RED against the current prompt.
- [ ] Replace the broad `result.json` input line in `finalReportBuilder.mjs` with the named-field contract, and put the detailed Product Defects firewall in `candidateTriageReportPrompt.mjs` so the grandfathered builder does not grow.
- [ ] Extend `candidateTriageRun.test.mjs` to assert the serialized triage JSON contains neither the suppressed URL nor message body.
- [ ] Re-run the complete Stage 1 focused set.

```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/defect-detection/lifetimeAllowlist.test.mjs \
  skills/qa-browser-test/scripts/test/defect-detection/errorChannel.test.mjs \
  skills/qa-browser-test/scripts/test/defect-detection/candidateTriage.test.mjs \
  skills/qa-browser-test/scripts/test/defect-detection/candidateTriageRun.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/finalReportBuilder.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/finalReportStageOrdering.test.mjs \
  skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs
```

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Exact Lifetime allowlist policy | `npx vitest run skills/qa-browser-test/scripts/test/defect-detection/lifetimeAllowlist.test.mjs` | Exit 0; exact 12 rules pass. |
| A2 | Stage 8 survivor/count/raw-result contract | `npx vitest run skills/qa-browser-test/scripts/test/defect-detection/candidateTriageRun.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportStageOrdering.test.mjs` | Exit 0; one suppressed and one survivor, raw bytes unchanged. |
| A3 | Writer firewall | `npx vitest run skills/qa-browser-test/scripts/test/run-reporting/finalReportBuilder.test.mjs` | Exit 0; prompt names allowed sources and excludes raw candidates. |
| A4 | Size gates and repository regression | `npm run ratchet:qbt && npm test` | Both commands exit 0. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final-report Product Defects instructions | Open the captured focused test output plus `candidateTriageReportPrompt.mjs` diff | The prompt names survivor JSONL for detail, triage JSON for counts/failures, and explicitly rejects raw `defect_candidates[]`. | `output/playwright/` not applicable; save `git diff --check` and focused test output under the stage SDD workspace review package. |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Exact twelve-rule policy | A1 |
| Only survivors persist and raw results stay unchanged | A2 |
| Suppressed bodies stay out of Stage 8 summary input | A2 |
| Writer cannot treat raw candidates as Product Defects authority | A3, E1 |

### Stage 2 — Commit on output, recover silent children, slot-fill, and overlap Stage 5

**Milestone:** Stage 5/6 commits structurally valid current-generation outputs at file mtime without waiting for child return, retries a 45-minute Silent-child stall within the three-attempt budget, fills newly free slots up to `QA_BROWSER_LANES`, and overlaps only independent Stage 5 objects/files on authenticated `oN` sessions.

**Branch:** `wayfinder/qbt-improvement-clusters-s2`

**Files touched:**

- Create `skills/qa-browser-test/scripts/lib/dispatch-control/outputObservation.mjs`
- Create `skills/qa-browser-test/scripts/lib/dispatch-control/stallResolution.mjs`
- Create `skills/qa-browser-test/scripts/lib/dispatch-control/syntheticResult.mjs`
- Create `skills/qa-browser-test/scripts/lib/dispatch-control/advanceDispatchPool.mjs`
- Create mirrored tests under `skills/qa-browser-test/scripts/test/dispatch-control/`
- Modify `skills/qa-browser-test/scripts/lib/unit-commit/commitCanonicalResult.mjs`
- Modify `skills/qa-browser-test/scripts/lib/unit-commit/atomicUnitCommit.mjs`
- Modify `skills/qa-browser-test/scripts/lib/unit-commit/commitUnitEvents.mjs`
- Modify `skills/qa-browser-test/scripts/lib/unit-commit/normalizeTiming.mjs`
- Modify `skills/qa-browser-test/scripts/lib/unit-commit/reconciler.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/consumeScenarioResults.mjs`
- Modify `skills/qa-browser-test/scripts/lib/batch/inFlightGuard.mjs`
- Modify `skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs`
- Modify `skills/qa-browser-test/scripts/lib/pipeline/directVerbs.mjs`
- Modify `skills/qa-browser-test/scripts/lib/pipeline/executionStage.mjs`
- Create `skills/qa-browser-test/scripts/lib/object-provisioning/objectDispatchPlan.mjs`
- Create `skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs`
- Modify `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs`
- Modify `skills/qa-browser-test/scripts/lib/object-provisioning/objectSpawnManifest.mjs`
- Modify `skills/qa-browser-test/scripts/lib/object-provisioning/objectPendingSelection.mjs`
- Modify `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreatorBuilder.mjs`
- Modify `skills/qa-browser-test/scripts/lib/object-provisioning/standaloneFileCreatorBuilder.mjs`
- Modify `skills/qa-browser-test/scripts/lib/object-provisioning/objectMatrixDispatch.mjs`
- Modify `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreatorBootstrap.mjs`
- Modify `skills/qa-browser-test/scripts/lib/browser-session/sessionName.mjs`
- Create `skills/qa-browser-test/scripts/lib/browser-session/objectSessionAuth.mjs`
- Create `skills/qa-browser-test/scripts/test/browser-session/objectSessionAuth.test.mjs`
- Modify `skills/qa-browser-test/SKILL.md` by replacing/compressing old sequential/wait-all prose.

#### Task 2.1 — Output observation and timestamped commit

**Interfaces:**

```js
observeOutput({ outputPath, dispatchedAt, observedAt, validate })
// => { kind: 'missing'|'changing'|'invalid'|'valid'|'stalled', outputPath,
//      completedAt, size, mtimeMs, validation }

resolveCanonicalResult(...)
// additionally returns { admittedPath, admittedCompletedAt }
```

- [ ] Write `outputObservation.test.mjs` first for missing output, changing invalid output, stable invalid output, valid current-generation output, and output-only 45-minute aging. Observe module-not-found RED.
- [ ] Add integration RED tests showing a fenced attempt is not committed on resume and fallback terminal/meta/usage times use late commit time today.

```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/dispatch-control/outputObservation.test.mjs \
  skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs \
  skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs
```

- [ ] Implement `observeOutput` using `stat` plus the existing structural result validator. Screenshots and scratch paths are not inputs.
- [ ] Extend result admission to return admitted path/mtime. Thread one ISO completion timestamp through `appendUnitEndEvent`, `buildUnitMeta`, and timing normalization. Executor `started_at`/`completed_at` still takes precedence.
- [ ] At Stage 5/6 resume entry, call the same admission/commit path for valid current-generation outputs before legacy result consumption.
- [ ] Re-run the focused tests and observe GREEN; retain `RESULT_INVALID` for off-enum/truncated results.

#### Task 2.2 — Stall resolution and slot-fill

**Interfaces:**

```js
resolveStall({ observation, attempt, maxAttempts: 3, unit })
// => { kind: 'wait'|'retry'|'exhausted', nextGeneration?, syntheticResult? }

advanceDispatchPool({ requests, events, observations, laneLimit })
// => { commits, retries, exhausted, active, launches }
```

- [ ] Write failing unit tests for exactly 45 minutes without size/mtime change, changing invalid output, attempt 1/2 retry, attempt 3 exhaustion, active-slot accounting, and a free slot launching the next eligible unit despite another active request.
- [ ] Add RED coverage to `inFlightGuard.test.mjs`/`prepBatch.test.mjs` showing the current `BATCH_IN_FLIGHT` barrier prevents slot-fill.
- [ ] Implement pure stall/action planning. The exhausted result is exactly:

```js
{
  scenario_id: unit.id,
  status: 'blocked',
  status_reason: {
    code: 'RETRY_EXHAUSTED',
    detail: 'No valid output_path update for 45 minutes across 3 attempts',
  },
  steps_total: unit.steps_total ?? 0,
  steps_pass: 0,
  observations: ['Executor exhausted after a Silent-child stall.'],
  errors: [],
}
```

- [ ] Add the thin direct verb that reads events/output paths, calls `advanceDispatchPool`, closes stalled sessions with `closeAndVerifyGone`, writes/commits exhausted results, and emits only new launch manifests. It does not spawn or block on child handles.
- [ ] Replace whole-wave `BATCH_IN_FLIGHT` refusal with event-derived active occupancy. Preserve current-generation and already-committed fencing.
- [ ] Wire both legacy/v2 and the separate v3 Stage 6 path through the same pool decision.
- [ ] Update only QBT orchestration prose: dispatch requests, poll `output_path`, invoke the advance verb, and launch replacements/new work as slots free. Leave global Grok/Codex wait-all docs unchanged.

#### Task 2.3 — Stage 5 object/file overlap

**Interfaces:**

```js
planObjectDispatch({ pending, createdIds, activeIds, laneLimit, matrixActive })
// => { serialMatrix, launches, blocked }

objectSessionName(runDir, laneNumber)
// => `qa-${basename(runDir)}-o${laneNumber}`
```

- [ ] Write `objectDispatchPlan.test.mjs`, `objectSessionAuth.test.mjs`, and session-name tests first. Cover flat independent objects, `depends_on`, uncreated parent, same-object retry, standalone file generation, matrix serialization, lane cap, and `o1..oN` naming. Observe RED because all creators currently share the base session and no dependency-aware lane plan exists.
- [ ] Extract one-session authentication from `ensureLanesAuthed.mjs`. Stage 6 keeps distinct-account `wN`; Stage 5 serially opens/authenticates `oN` with `QA_LIBRARY_DEFAULT_USER`, then overlaps only creation work.
- [ ] Route non-matrix objects and standalone files through `planObjectDispatch` and `advanceDispatchPool`. Matrix per-page remains serial on shared DB1; same-object retry and unmet dependencies do not overlap.
- [ ] Close every `oN` session on Stage 5 completion. Require verified closure before canonical-path retry so a late child cannot overwrite a new attempt.
- [ ] Replace the old sequential Stage 5 contract in `SKILL.md` without exceeding 620 lines.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Output-driven commit and mtime timing | `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/outputObservation.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` | Exit 0; valid output commits at file mtime, invalid output does not. |
| A2 | Stall and slot-fill | `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/stallResolution.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs skills/qa-browser-test/scripts/test/batch/inFlightGuard.test.mjs skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs` | Exit 0; 45-minute rule, retry/exhaustion, and free-slot launch all pass. |
| A3 | Stage 5 overlap boundaries | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs skills/qa-browser-test/scripts/test/browser-session/objectSessionAuth.test.mjs skills/qa-browser-test/scripts/test/browser-session/sessionName.test.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs` | Exit 0; independent work overlaps, matrix/dependencies/retries stay serial. |
| A4 | Documentation and size gates | `npx vitest run skills/qa-browser-test/scripts/test/skillMdContent.test.mjs skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs && npm run ratchet:qbt && npm test` | Exit 0; SKILL.md remains <=620 lines and full suite passes. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthetic dispatch-pool trace fixture | Run the Stage 2 integration fixture and open its generated events/meta/usage files | End timestamp equals output mtime; one active sibling remains while a free slot launches the next unit; retry exhaustion is blocked, never fail/out_of_scope. | Stage SDD workspace fixture copy and test log. |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Valid output commits without child return and uses file mtime | A1, E1 |
| Silent-child stall is output-only, 45 minutes, and capped at three attempts | A2, E1 |
| Slots fill while siblings remain active | A2, E1 |
| Independent Stage 5 objects/files overlap on `oN`; matrix/dependencies/retries do not | A3 |

### Stage 3 — Trim Executor preamble and move screenshot hop into orchestrator glue

**Milestone:** Every executor still receives one complete task, but unrelated units omit GAP-2607, prompt contracts are compact and non-duplicated, screenshots write only to the pinned Playwright owner and are copied with citation-preserving basenames into canonical scenario/object storage.

**Branch:** `wayfinder/qbt-improvement-clusters-s3`

**Files touched:**

- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/knownProductGaps.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioRunner.mjs`
- Modify `skills/qa-browser-test/scripts/lib/browser-session/strategyTestPreamble.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/unitPromptBlocks.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioOutputContract.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/screenshotLocation.mjs`
- Create `skills/qa-browser-test/scripts/lib/unit-commit/screenshotHop.mjs`
- Create `skills/qa-browser-test/scripts/test/unit-commit/screenshotHop.test.mjs`
- Modify Stage 5 object prompt builders and `atomicUnitCommit.mjs`
- Create focused dispatch-identity, runtime-binding, and terminated-receipt modules/tests under the mirrored `dispatch-control/` subtrees
- Modify the classic/manual prepared-pool, Stage 5 object, and Stage 6 v3 dispatch/lifecycle adapters so every external child attempt uses the same termination gate
- Modify parent spawn glue so it records the runtime and cancellable task handle immediately after a successful spawn
- Modify `skills/strategy-test/interaction-skills/screenshots.md`, QBT SKILL prose, and mirrored executor/object-creator agent cards.

#### Task 3.1 — GAP-2607 gate and compact contracts

**Interfaces:**

```js
scenarioNeedsGap2607(scenario) -> boolean
renderKnownGapsBlock(scenario) -> string
```

- [x] Add RED table tests for title, `operation`, step text, `setup_steps`, and check `action`/`expected`/`expected_result`/`selector_hint`/`notes` matching `selectors?`, FilterBox/filter box, Panel Selector, AM Selector, and Parameter Selector. Add no-match cases for Home description, SQL-view Save As, Export Options, `selection`, grid, report, and dashboard.
- [x] Implement a pure searchable-body projection and the closed token regex. A match renders all three dossiers; a miss returns `''`.
- [x] Add RED prompt tests that require exactly one finding heredoc, no duplicate preflight required-key list, a stale-correction stub with `supersedes_finding_id`, and an 8–12-line result skeleton retaining status, `failure_kind`, error enum, six verification methods, cite prefix, and gated `defect_candidates[]`.
- [x] Compact the preflight, finding/stale blocks, and output example without changing their behavior. Keep production `lessonsText` unused.

```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/scenario-execution/knownProductGaps.test.mjs \
  skills/qa-browser-test/scripts/test/scenario-execution/scenarioRunner.test.mjs \
  skills/qa-browser-test/scripts/test/browser-session/strategyTestPreamble.test.mjs \
  skills/qa-browser-test/scripts/test/scenario-execution/unitPromptBlocks.test.mjs \
  skills/qa-browser-test/scripts/test/scenarioRunnerV2.test.mjs
```

#### Task 3.2 — Screenshot routing and exact copy

**Interfaces:**

```js
screenshotHopPaths({ sessionOwnerDir, runDir, kind, unitId })
// => { writeDir, canonicalDir, citationPrefix }

copyStagedScreenshots({ writeDir, canonicalDir })
// => { copied, basenames }
```

- [x] Write `screenshotHop.test.mjs` first for scenario/object routes, strict `NNN-kebab.png` filtering, exact-basename copy, stale/non-PNG exclusion, and immutable return values. Observe module-not-found RED.
- [x] Update screenshot prompt tests first: require `--filename="<owner>/.playwright-cli/<unitId>/NNN-slug.png"`, canonical run-relative citations, and absence of canonical write attempt, `test -f`, `mv`, allowed-root/exit-0 novel, or audit-sweep recovery. Observe RED.
- [x] Implement the routing/copy module with explicit `sessionOwnerDir`; create canonical storage and copy without renumbering.
- [x] Make Stage 6 and Stage 5 prompt builders use the same route. Pin lane/session opens to the same owner directory.
- [x] Call `copyStagedScreenshots` inside commit before the legacy auditor, then add both counts. Copy errors are visible commit errors; hop-copied files never enter renumbering.
- [x] Update screenshot docs and mirrored agent cards to teach staging-path write plus orchestrator-owned copy.

#### Task 3.3 — Parent-adapter termination fence for stalled attempts (approved deviation, 2026-08-26)

**Interfaces and durable records:**

```js
// Stable before spawn; immutable across repeated manifest reads for this exact attempt.
dispatchIdentity({ kind, unitId, generation, requestDigest })
// => { kind, unit_id, generation, dispatch_id, dispatch_digest, request_digest }

// Parent records this only after spawn returns a cancellable handle.
recordRuntimeBinding({ runDir, identity, runtime, taskHandle, spawnedAt, boundAt })
// => <runDir>/dispatch/runtime-bindings/<kind>/<unitId>/attempt-<generation>.json

terminationReceiptPath({ runDir, kind, unitId, generation })
// => <runDir>/dispatch/termination-receipts/<kind>/<unitId>/attempt-<generation>.json
```

The parent runtime adapter publishes the terminated receipt create-only at that canonical path. Validation requires exact equality with the active attempt's `kind`, `unit_id`, `generation`, `dispatch_id`, `dispatch_digest`, `request_digest`, `runtime`, and `task_handle`, plus valid ordered timestamps for spawn/binding, termination request, and confirmed termination. A missing, malformed, stale-generation, mismatched, overwritten, nonconforming, or temporally impossible receipt is not proof of termination.

`authored_by: parent` is a behavioral parent-orchestrator contract, matching `docs/reference/codex-subagent-dispatch.md`: lifecycle code exposes receipt publication only through the parent runtime-adapter API and children remain response-only. Record validation proves exact canonical content and provenance coordinates; it does not cryptographically prove authorship against a hostile child with the same filesystem/runtime authority. Runtime-signed attestations and parent-only storage are unavailable and outside Stage 3 scope.

- [x] Write failing pure tests first for stable attempt identity, request/dispatch digest changes, immutable parent runtime binding, create-only receipt persistence, exact field matching, timestamp ordering, wrong unit/generation/handle/runtime/digest rejection, replay/overwrite rejection, and runtimes that return no cancellable task handle. Observe RED for the intended missing protocol.
- [x] Write failing lifecycle tests before implementation for classic/manual Stage 6, v3 Stage 6, Stage 5 object, and standalone-file attempts. At the 45-minute stall boundary, advancement must emit/return `termination_required` for the exact active attempt and perform **none** of: `closeAndVerifyGone`, stalled-event append, screenshot cleanup, retry bookkeeping, retry spawn, synthetic exhaustion, or new work launch.
- [x] Stamp every external child attempt with the stable dispatch identity before spawn. After spawn succeeds, require the parent/runtime adapter to record the runtime binding containing its cancellable task handle. A runtime without such a handle fails closed: the attempt stays active/termination-required and cannot be cleaned, retried, exhausted, or replaced.
- [x] Accept only the exact parent-adapter-published terminated receipt for the active attempt. Once it validates, enforce the ordered transition `closeAndVerifyGone` -> append attempt-stalled event -> existing unit-scoped screenshot cleanup -> existing retry mark -> spawn next generation for attempts 1–2. The screenshot write path remains exactly `<sessionOwnerDir>/.playwright-cli/<unitId>/`; no generation component is introduced.
- [x] Gate attempt 3 identically: request and confirm exact runtime termination, verify the Playwright session is gone, append the stall event, and clean the staging directory before writing/committing the existing synthetic exhausted result. Receipt validation never increases or resets the three-attempt budget.
- [x] While any attempt has outstanding `termination_required`, continue admitting/committing valid outputs from already-running siblings, but suppress every new Stage 5/6 launch (including retry, slot-fill, stage resume, classic/manual dispatch, and unrelated pending work). Repeated advancement is idempotent and returns the same required identity until a valid receipt exists.
- [x] Extend classic/manual execution to the same stall lifecycle rather than leaving its external child outside the termination fence. Keep legacy direct canonical commit compatibility only for already-completed outputs; it is not an exception for spawning or retrying a live child.
- [x] Implement the smallest parent-only runtime-adapter seam needed to terminate by the recorded task handle and atomically publish the behavioral `authored_by: parent` receipt. The Node advancement layer validates evidence and computes/executes the gated lifecycle; it must not infer termination from elapsed time, output absence, process-name scans, session closure, or screenshot-directory state.
- [x] Re-run the focused deviation suite and obtain implementation/spec reviews before the unchanged A1–A4 Stage 3 gates.

Implementation, spec review, quality review, controller verification, and human E1 inspection are complete. Coverage and adversarial audit regressions now pin the compact C3 result skeleton and citation-prefix validation, `SESSION_NOT_GONE` enforcement, exact object-attempt fence correlation, commit/termination-request mutual exclusion, and atomic lock release. Final gates: A1 204/204, A2 53/53, A3 62/62, A3b 146/146, A4 docs 64/64, QBT ratchet clean, and full `npm test` green (1,972 passed + 1 skipped Vitest files; 22,870 passed + 12 skipped tests; isolation 12 suites; Bats 164; cleanup 13). Non-blocking pre-landing/adversarial P1 followups are recorded in `TODOS.md` under v0.17.1.24. Stage 3 remains in progress; closure, commit, and PR are still pending for `stage-done`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion | Result |
|---|---|---|---|---|
| A1 | GAP and compact prompt contract | `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution/knownProductGaps.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/scenarioRunner.test.mjs skills/qa-browser-test/scripts/test/browser-session/strategyTestPreamble.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/unitPromptBlocks.test.mjs skills/qa-browser-test/scripts/test/scenarioRunnerV2.test.mjs` | Exit 0; closed token gate and compact one-task contract pass. | ✅ 204/204 |
| A2 | Prompt-side screenshot route | `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution/screenshotLocation.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectCreatorBuilder.test.mjs` | Exit 0; only staging write plus canonical citation remain. | ✅ 53/53 |
| A3 | Commit-side exact copy | `npx vitest run skills/qa-browser-test/scripts/test/unit-commit/screenshotHop.test.mjs skills/qa-browser-test/scripts/test/unit-commit/screenshotAuditor.test.mjs skills/qa-browser-test/scripts/test/atomicUnitCommitParallel.test.mjs` | Exit 0; basenames preserved and counts include copied files. | ✅ 62/62 |
| A3b | Approved-deviation termination fence | `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/runtimeTermination.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPoolCli.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/stageDispatchLifecycle.test.mjs` | Exit 0; every external attempt has bound cancellable identity, all stall side effects and attempt-3 exhaustion wait for an exact create-only terminated receipt, siblings may commit but no new work launches while termination is outstanding, and classic/manual execution is covered. | ✅ 146/146 |
| A4 | Docs/agent cards and regression | `npx vitest run skills/qa-browser-test/scripts/test/agentScenarioExecutorUsageClause.test.mjs skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs skills/qa-browser-test/scripts/test/skillMdContent.test.mjs && npm run ratchet:qbt && npm test` | Exit 0. | ✅ Docs 64/64; ratchet clean; full suite green |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact | Result |
|---|---|---|---|---|---|
| E1a | Representative selector and non-selector prompts | Save one generated selector prompt and one Export Options prompt from tests | Both are one task; only selector prompt contains all GAP-2607 dossiers; neither contains child-side move prose; output skeleton remains understandable. | Stage SDD workspace prompt fixtures. | ✅ Human-confirmed by direct inspection |
| E1b | Stalled-child termination fixture | Run the Stage 3 termination integration fixture and inspect its decision trace, runtime binding, terminated receipt, events, screenshot staging directory, and next-generation manifest | Before the exact receipt: only `termination_required`, sibling commits are retained, and no close/stall/cleanup/exhaustion/launch occurs. After the receipt: close precedes stall and cleanup, then attempts 1–2 retry or attempt 3 exhausts; exact screenshot basenames cannot be contaminated by the terminated writer. | Stage SDD workspace termination fixture and test log. | ✅ Human-confirmed by direct inspection |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One task remains complete but unrelated units omit GAP-2607 | A1, E1a |
| Finding/output prose is compact and non-duplicated | A1, E1a |
| Child writes only under the pinned owner and cites canonical path | A2 |
| Orchestrator copies exact basenames and reports failures | A3 |
| A live stalled child cannot contaminate the preserved unit-scoped screenshot path after retry | A3b, E1b |
| Attempts 1–3, classic/manual execution, objects, and scenarios all fail closed until exact parent-adapter termination evidence | A3b, E1b |
| Already-running siblings may commit, but no new work launches while termination is outstanding | A3b, E1b |

### Stage 4 — Proven-absence registry, capture-failure evidence, and real knowledge-save visibility

**Milestone:** The first consumption Pause proof writes a run-scoped registry; later Pause-only units synthesize canonical failures without spawning, mixed units run with Pause work dropped and still fail that edge, malformed finding payloads survive as capture evidence without failing the unit, and knowledge-save reports/force-promotes the three closed finding classes against Git HEAD.

**Branch:** `wayfinder/qbt-improvement-clusters-s4`

**Files touched:**

- Create `skills/qa-browser-test/scripts/lib/scenario-execution/provenAbsence.mjs`
- Create `skills/qa-browser-test/scripts/test/scenario-execution/provenAbsence.test.mjs`
- Create `skills/qa-browser-test/scripts/lib/run-context/knownAbsenceStore.mjs`
- Create `skills/qa-browser-test/scripts/test/run-context/knownAbsenceStore.test.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/executionBatchSelection.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/executionRequests.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioRunner.mjs`
- Modify `skills/qa-browser-test/scripts/lib/scenario-execution/unitPromptBlocks.mjs`
- Modify `skills/qa-browser-test/scripts/lib/unit-commit/atomicUnitCommit.mjs`
- Modify `skills/qa-browser-test/scripts/lib/unit-commit/commitResultProjection.mjs`
- Create `skills/qa-browser-test/scripts/lib/unit-commit/captureFailureCommit.mjs`
- Create `skills/qa-browser-test/scripts/test/unit-commit/captureFailureCommit.test.mjs`
- Modify `captureFindingCommand.mjs`, `commitFindingsPhase.mjs`, `atomicUnitCommit.mjs`, and final-report tally/prompt modules.
- Create `lib/strategy-test/forcePromotion.mjs`
- Create `lib/strategy-test/tests/forcePromotion.test.mjs`
- Modify `lib/strategy-test/gitStaging.mjs`
- Modify `lib/strategy-test/consolidator.mjs`
- Modify `lib/strategy-test/consolidatorPlanning.mjs`
- Modify `lib/strategy-test/findingsSync.mjs`
- Modify `lib/strategy-test/tests/findingsSync.test.mjs`
- Modify `lib/strategy-test/tests/findingPromotion.test.mjs`
- Modify `lib/strategy-test/tests/strategy-test-run.test.mjs`
- Modify `lib/strategy-test/runnerCli.mjs` and CLI tests.
- Modify `knowledgeSaveStage.mjs`, its tests, and final-report knowledge-save projection.

#### Task 4.1 — Proven-absence classification, storage, and dispatch

**Interfaces:**

```js
classifyProvenAbsence(scenario, registry)
// => { kind: 'unchanged'|'skip'|'mixed', scenario, droppedChecks, citation }

readKnownAbsences(runDir) -> registry
recordKnownAbsence(runDir, proof) -> registry
```

- [ ] Write pure RED tests for consumption-only Pause tokens across title/operation/steps/setup/checks, editor `/edit` exclusion, Last Updated conditional matching, setup-only remainder, mixed remainder, and immutable scenario projection.
- [ ] Write store RED tests for missing/corrupt registry, first-proof-wins upsert, schema version, atomic write, and evidence pointer.
- [ ] Implement the registry shape:

```json
{
  "schema_version": 1,
  "absences": [
    {
      "key": "library.pause-consumption-controls",
      "error_code": "UI_CONTROL_ABSENT",
      "proving_unit": "scenario-02",
      "evidence": { "result_path": "scenarios/scenario-02/result.json", "screenshot": null },
      "recorded_at": "<ISO-8601>"
    }
  ]
}
```

- [ ] After a committed consumption result with `status: fail` and `UI_CONTROL_ABSENT`, record the first proof. Do not cancel in-flight peers.
- [ ] Before Stage 6 spawn, classify the dispatched body. Pause-only units write canonical `result.json`/`meta.json` with `status: fail`, `failure_kind: product_assertion`, `errors[].code: UI_CONTROL_ABSENT`, `status_reason.code: PROVEN_ABSENCE`, proving unit/evidence, and no usage sidecar; then consume them without executor dispatch.
- [ ] Mixed units remove Pause-family steps/checks, inject one citation in the Per-unit stub, and persist the projection sidecar. Commit reads that sidecar and merges a `UI_CONTROL_ABSENT` error for dropped checks so the matrix edge remains fail.
- [ ] Slot-fill ignores synthetic units as lane occupants and continues selecting eligible work.

#### Task 4.2 — Capture-failure evidence and CLI help

**Interfaces:**

```js
collectCaptureFailure({ scratchDir, result })
// => result with appended capture_failures[]; status unchanged
```

- [ ] Write RED tests requiring the finding command's failure branch to copy `finding.json` to `finding.json.rejected`, preserve `.out`, and never retry or alter scenario status.
- [ ] Write `captureFailureCommit.test.mjs` first for MALFORMED_JSON output, payload/evidence projection, no failure on missing files, and immutable result update.
- [ ] Extend strategy-test CLI tests first: malformed `--from-file` returns `MALFORMED_JSON`, required field names, and this exact eight-line example:

```json
{
  "type": "workflow",
  "surface": "library",
  "finding": "Pause is absent in consumption mode.",
  "snippet": "Open the More menu; Pause is not present.",
  "why": "Prevents repeated searches for an unavailable action.",
  "evidence": "scenario screenshot and observation",
  "proposed_destination": "domain-skills/library/pause.md"
}
```

- [ ] Implement the prompt copy, commit projection, and fail-closed CLI help. Keep `observations[]` required and do not coerce/retry malformed JSON.
- [ ] Add a pure `capture_failure_count` to Stage 8 final-report prompt input by summing committed `capture_failures[]`; preserve scenario status tally.

#### Task 4.3 — Git-HEAD force promotion and knowledge-save summary

**Interfaces:**

```js
forcePromotionClass(finding)
// => 'iserver-overlay'|'dead-spa-paint'|'save-as-folder-reseed'|null

readHeadFile({ cwd, path }) -> string|null
```

- [ ] Write `forcePromotion.test.mjs` first for the three closed case-insensitive token conjunctions and near-miss Prompt Options/partial-token cases. Observe module-not-found RED.
- [ ] Extend findings-sync fixtures first: dirty working tree contains the fingerprint, HEAD does not, and each closed class promotes; if HEAD already contains it, it remains `not_non_obvious`; all other durable/actionable/scoped/duplicate gates still reject normally.
- [ ] Implement the pure classifier. Add a Git adapter using `git show HEAD:<path>` with bounded process execution and ENOENT/path-missing mapped to `null`.
- [ ] Thread both working-tree and HEAD destination content through consolidation. Only a classified force finding evaluates `not_non_obvious` against HEAD; rendered content still merges into the working tree and stages through existing helpers.
- [ ] Extend `sync_report.json` and CLI result with `force_promoted[]`; retain `promoted_count`, `skipped_count`, and `skipped_by_reason`.
- [ ] Extend `knowledgeSaveStageOrdering.test.mjs` first so both fresh finalize and idempotent cost-report resume read `sync_report.json` and complete with:

```js
promotion_summary: {
  promoted_count,
  skipped_count,
  skipped_by_reason,
  force_promoted,
}
```

- [ ] Project `promotion_summary` onto `task.stages.knowledge_save`. Add one final-report line only when `skipped_count > 0`; an empty log alone never proves success.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Proven-absence classification/store/dispatch | `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution/provenAbsence.test.mjs skills/qa-browser-test/scripts/test/run-context/knownAbsenceStore.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/executionBatchSelection.test.mjs skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs` | Exit 0; first proof stamps, Pause-only skips, mixed drops/injects/merges. |
| A2 | Capture-failure durability and reporting | `npx vitest run skills/qa-browser-test/scripts/test/unit-commit/captureFailureCommit.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/unitPromptBlocks.test.mjs lib/strategy-test/tests/strategy-test-run.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportPromptInput.test.mjs` | Exit 0; rejected payload/out survive, status unchanged, report count present. |
| A3 | Force promotion and sync summary | `npx vitest run lib/strategy-test/tests/forcePromotion.test.mjs lib/strategy-test/tests/findingsSync.test.mjs lib/strategy-test/tests/findingPromotion.test.mjs` | Exit 0; only three classes compare against HEAD and summary is complete. |
| A4 | Knowledge-save visibility | `npx vitest run skills/qa-browser-test/scripts/test/pipeline/knowledgeSaveStageOrdering.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportBuilder.test.mjs` | Exit 0; completed stage carries promotion summary and skipped-count line. |
| A5 | Full validation | `npm run ratchet:qbt && npm test` | Both commands exit 0 with no warnings/errors. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthetic run artifact fixture | Open generated `known_absences.json`, Pause-only/mixed `result.json`, rejected finding payload/out, `sync_report.json`, and task knowledge-save stage | Every artifact points to the proving evidence; mixed remains a fail; capture failure is instrumentation only; promotion summary names forced classes and skip reasons. | Stage SDD workspace fixture tree. |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| First Pause proof stamps and later Pause-only units skip spawn | A1, E1 |
| Mixed units drop Pause work but preserve a failing matrix edge | A1, E1 |
| Malformed capture survives without failing the scenario | A2, E1 |
| Three closed classes force-promote only when absent from Git HEAD | A3, E1 |
| Knowledge-save exposes promotion/skip outcomes | A4, E1 |

## Final branch verification

After all stage branches have passed `stage-done` and merged into `wayfinder/qbt-improvement-clusters`:

```bash
npm run ratchet:qbt
npm test
git diff --check main...HEAD
```

The broad final reviewer must compare the integration branch against all four resolved ticket answers, verify no QPO files or tracker-only dirty changes entered the branch, and confirm every out-of-scope item remains absent.
