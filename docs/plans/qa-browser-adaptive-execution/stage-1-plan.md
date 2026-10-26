# Plan: Stage 1 — stop waste and expose current state

Date: 2026-09-22. Revision: 1. Status: **draft for implementation-plan review**.

Retirement update: G1's CDT-specific checker has since been retired and removed.
QBT still has no portable approved closure gate; this does not create a gate or
authorize implementation. See
[`../../retirements/customer-defect-trends.md`](../../retirements/customer-defect-trends.md).

The user approved the overall [revision-2 plan](plan.md) and requested this Stage 1 implementation draft before code. That approval does not resolve G1 or approve this new packet. This document, [stage-1-contracts.md](stage-1-contracts.md) and [stage-1-work-items.json](stage-1-work-items.json) specialize S1.1–S1.3; [contracts.md](contracts.md), sections 1–3, remain the shared runtime contract. S2/S3 remain downstream scope.

## Context

Baseline: `a9a7a72ee05e1e8a026d2962d01e27929b0fd1fb`. Planning branch: `codex/qa-browser-adaptive-plan`. No implementation has started.

- Existing dependency eligibility and v3 failure propagation already suppress dependent work. Extend these controls rather than replace the scheduler.
- `unit-commit/runStageMarkDispatched.mjs:markUnitDispatched` is the real attempt-booking boundary. Prepared manifests alone cannot authorize a launch.
- `dispatch-control/stagePoolResume.mjs:resumeStagePools` reacts to result outcomes; checkpoint-only changes need a wake-up path.
- `run-context/showStatus.mjs:buildCoverageSummary` unconditionally calls the v2 aggregator. Its CLI `main` also reconciles state and rewrites usage. Stage 1 must correct version routing **and remove writes from status reads**, with a subprocess regression test.
- `tools/run-dashboard/server.mjs:routeRun` already assembles run detail at the I/O boundary, and `lib/run-trace/dashboard/viewModel.mjs:buildRunDetail` is pure. Inject the new projection through these seams.
- `tools/run-dashboard/static/views/navigation-actions.mjs:openRun` resets filters and closes annotations; `run-detail.mjs:renderL2` clears the entire detail DOM. Timer refresh must not call either operation.
- `tools/run-dashboard/dashboardAssets.mjs` explicitly registers browser modules/styles and computes a revision. New assets must enter this manifest.

Requirements carried into this stage: **R1** scoped prerequisite suppression; **R2** intermediate visibility; **R4** honest coverage/recovery; **R5** compatible lifecycle integration. R3 exploratory judgment remains Stage 2.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Delivery order | S1.1 policy/checkpoint/auxiliary foundation, S1.2 admission/recovery, S1.3 projection/UI; internal steps below have individual RED/GREEN evidence | Deliver a new scheduler first | Medium; shared identity and lifecycle must exist before enforcement |
| Shared blockers | Exact structured prerequisite identity, never message similarity; unknown coordinates stay run-local | Global stop or implicit wildcard | High after persisted evidence exists |
| Auxiliary scope | Stage 1 supports readiness, diagnosis and reprobe; reserves the subtype extension for Stage 2 | Implement exploration now | Low; no charter scheduler/action gateway in S1 |
| Runtime mode | Missing policy stays legacy; explicit `observe` or `enforce` on new/adopted runs; no default promotion | Automatically adopt current runs | High; affects execution authority |
| Parent tick integration | Bring the minimal Stage-6 tick/response instructions forward into S1.2; broad skill/role rollout remains S3 | Leave all instructions to S3 | Low; otherwise the 30-second active-parent contract has no operational caller |
| Dashboard refresh | Fetch existing run endpoint; replace only the live-status region, preserving other DOM and user state | Reopen/re-render the whole detail page | Low; add a dedicated refresh owner |
| Status CLI | Read-only source collection; maintenance remains explicit reconciliation commands | Keep status-triggered repairs | Medium; update tests that assume status mutates disk |
| Stage workflow G1 | Retain as an explicit prerequisite; recommend a narrowly scoped QBT workflow exception if no compatible hook is supplied | Add a generic gate platform to this feature | Workflow-owner decision; no exception has been approved |

## Assumptions & open questions

- Overall design approval is recorded from the user's message; this draft's implementation approval remains pending.
- **G1 — material, owner: repository workflow owner/user.** Either supply an approved QBT-compatible closure hook/contract/packet, or explicitly approve a QBT-specific exception to the CDT packet/hook requirement while retaining TDD, independent reviews, exact ownership, evidence acceptance, `ship`, and `stage-done`. This draft recommends the latter to keep gate-platform engineering outside Stage 1. Approval of runtime behavior alone does not grant that exception.
- The installed readiness checker checks structure. A passing result does not discharge G1 or authorize dispatch.
- Existing primary-checkout historical runs remain read-only. Tests use temporary roots. Mutable planning/implementation receipts use `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test-enhancement/BCIN-9446/runs/20260922-stage-1/`.
- The worktree currently lacks installed Vitest dependencies. Before RED, provision the stage worktree's locked dependencies using the repository's supported Node environment. Never run changed-code acceptance against an unchanged primary checkout.
- No external libraries/providers are introduced. Existing local locking, runtime termination, artifact resolution and usage APIs are reused; if an implementation discovers a missing provider capability, stop the affected slice and amend the plan.

## Out of scope

Stage 2 charters, behavioral findings/C1–C3 fixes, exploration permits, held-out discovery evaluation, global default promotion, live BCIN-9446 reruns, product fixes, external notifications/issue filing, a daemon, or a reusable closure-gate implementation. Historical execution outcomes and frozen coverage manifests are not rewritten.

## Numbered work items

Exactly three canonical entries occur in the active-stage index. The steps within them are implementation order, not new stage or work-item identities. Each is dispatched to an `implementer` only after approval and entry prerequisites; the parent coordinates and reviews. Shared files are owned sequentially, never edited by competing slices.

1. **S1.1 — Freeze prerequisite authority and carry observations through real attempts.** R1/R2/R4/R5. Packet: `stage-1-work-items.json#S1.1`.
2. **S1.2 — Enforce scoped admission and recover without erasing failures.** R1/R4/R5. Packet: `stage-1-work-items.json#S1.2`. Depends on S1.1.
3. **S1.3 — Show version-correct live progress in CLI and dashboard.** R2/R4/R5. Packet: `stage-1-work-items.json#S1.3`. Depends on S1.1 and S1.2.

### S1.1 execution order

**Step 1: policy and prerequisite freeze.** Write `policyAdoption.test.mjs` first. Its input is a fresh run plus an idle legacy run with approved coverage/object bindings; inject a crash before and after the atomic pointer, then attempt adoption with a live actor, booked attempt and lease. GREEN adds `policyRepository.mjs`, `policyCli.mjs` and `prerequisites.mjs`; init records preparation, Stage-6 entry freezes resolved bindings, and the public adoption verb verifies quiescence under the same lock as booking. A content-addressed prepared file without a valid two-digest commit pointer cannot enable enforcement. Missing/malformed scopes hold only affected work; an absent known coordinate is not `not_applicable`.

**Step 2: lossless checkpoint protocol.** Write `checkpoints.test.mjs` through the real CLI, not just a validator. Enqueue failure sequence 2 followed by heartbeat 3 before polling, duplicate bytes, conflicting sequence bytes, stale generation, a sequence gap, outside-run/symlink evidence and append-before-ack crash. GREEN implements immutable spool, validation, journal append, contiguous receipt and generation-bound decision/ack CLI handling. No final result is needed. The gap cannot hide the later failure; a heartbeat cannot erase it. Interior corruption rejects admission visibly; only incomplete final journal bytes may be ignored. Lock claims are passed through rather than reacquired.

**Step 3: auxiliary lifecycle.** Write `auxiliaryLifecycle.test.mjs` parameterized over readiness/diagnosis/reprobe. Parent freezes each auxiliary body; public prepare/book/checkpoint/commit/advance/terminate paths must use the real identity, container, lifecycle ledger, screenshots and usage seams. Extend kind switches explicitly. A forged `aux_id`, wrong generation or terminal result masquerading as a scenario is rejected. Verify crash recovery, stalled live actor, terminal actor receipts, exactly-once usage and unchanged planned manifest/counts. Five-minute/two-attempt limits apply per scope/reset epoch; overall run budget dominates. Auxiliary dispatch still uses the existing orchestrator spawn boundary, never a provider CLI.

**Step 4: child integration.** Both classic and v3 prompt entry paths receive checkpoint and decision-ack instructions when policy is active. Pass frozen policy/attempt identity from `executionRequests.mjs` and `v3DispatchEntries.mjs` through `scenarioRunner.mjs:buildScenarioPrompt` into `executionInstructionsBlock`; keep the builder pure. Evidence claims need a source; liveness may omit new evidence. The child checks the current generation's control response before each browser interaction and acknowledges `stop_safe` at a safe boundary. The `.claude`, `.github` and `.codex` executor role definitions receive a minimal kind discriminator: auxiliary uses its supplied outcome/container contract, while planned execution keeps its existing result/screenshot rules. S1.1 does not enable exploration or change planned result schemas; comprehensive role rollout stays S3.

For each step capture the initial behavior failure, implement, rerun the identical command, and retain the result. Tests for missing new files may be introduced through a public CLI assertion so RED proves unsupported behavior instead of only an import error. The main checkpoint test retains the exact name in the index; additional named cases are in the verification matrix below.

### S1.2 execution order

**Step 1: pure blocker/decision reduction.** Add `scopedAdmission.mjs` and retain the contract's blocker lifecycle and cause classes. Fixtures A/B share prerequisite C; D is independent. A's evidenced failure must hold B and leave D runnable. Identical messages in another account/build/surface or unrelated operation do not match. Ordinary assertion failures and executor fallback metadata do not manufacture prerequisite blocks. Uncertain cause gets one bounded diagnosis job with at most two controlled attempts, not a new budget on every poll.

**Step 2: booking transaction and tick.** Add `controlTick.mjs` behind the existing public `advance-dispatch-pool` verb; do not introduce a competing polling command. Under `dispatchAdvanceLock -> commitLock`, drain observations, project state, apply admission and book. Extend `commitLock.mjs` with run-bound claim forwarding through event and lifecycle-ledger writes. Batch callers pass their existing outer claim; commit-only callbacks never acquire the dispatch lock. Integrate classic, batch, v3 and pool re-entry; revalidate booked-but-unlaunched recovery before launch. Race tests force blocker-first and booking-first order: blocker-first produces zero matching bookings; booking-first is reported as in flight and receives safe-stop. Split current authentication/close work from locked publication: capture intent under lock, perform external work outside locks, then reacquire and revalidate identity, lease and cursor before booking. No lock spans browser/network/agent execution.

The active parent calls `advance-dispatch-pool` at most 30 seconds apart during waits and before admitting work, using the current run path. Tick output contains current decision IDs, work ready for the existing spawn protocol, acknowledgement/termination requests and summary state. Tick never launches an agent itself. Checkpoint-only events wake the appropriate pool. After two missed decision acknowledgements, request the existing termination adapter; keep ownership until an exact terminal actor receipt exists. Five-minute liveness staleness warns; ten minutes without meaningful progress suppresses new lane work and requests diagnosis. Heartbeats do not reset the 45-minute final-output fence. Minimal `SKILL.md` Stage-6 instructions and an adaptive-execution reference document this caller now; full role parity and rollout remain S3.

**Findings synchronization boundary.** `commitFindingsPhase.mjs` currently calls the 30-minute synchronous subprocess in `findingsSyncRunner.mjs` under commit locking. Preserve canonical hydration/stamping/capture publication in the short transaction, then persist a sync-pending intent. Process that intent asynchronously outside both locks using the existing local sync command; control ticks never wait for it. Persist a generation/source-digest-bound completion or warning-only failure under a short lock, retaining pending state through crash. Never run two sync processes for the same shared source; uncertain running ownership stays pending until reconciled. A public-path test suspends sync, ingests a new blocker and proves matching booking is refused before sync finishes. See the focused contract for restart semantics.

**Step 3: selective recovery.** Public `record-blocker-resolution` schedules a current-scope reprobe; it does not mark the blocker resolved. `resume-affected` requires that probe's successful receipt. Derive v3 pause state from unresolved source causes; resolving one of two causes cannot clear the other. Require explicit provenance mapping for `legacy_unattributed`. Append pending only for eligible attempt-0 derived blocks without their own execution or remaining blockers/dependencies; terminal attempted failures require explicit existing retry/continuation APIs and retain their history. Replaying old results cannot reapply an already resolved cause. CLI flags and routing must be registered and tested through the real parser.

**Step 4: partial completion and disable.** All held means an actionable open partial run, not success or a hot scheduling loop. Operator stop uses existing version-specific blocked/partial settlement with inherited provenance. Disable stops new admission, settles actors, commits disabled authority and retains all history; it does not expose held work to an old scheduler. Regression tests cover pending, failed, blocked and inflight mixtures across versions.

### S1.3 execution order

**Step 1: version adapters and projection.** Add pure `versionAdapters.mjs`/`liveProgress.mjs` plus I/O-only `liveProgressRepository.mjs`. Inject time and source reads. v1 derives from task/results, v2 from manifest/check journals, v3 from manifest/unit journal. Present unknown/corrupt inputs as partial/unavailable, never zero or pass. Scenarios, units, planned checks and auxiliary work remain distinct denominators. Missing active time/cost is null with provenance. Source times and cursors remain distinct from `generated_at`/HTTP fetch time. Parent tick writes the rebuildable snapshot atomically; read requests recompute in memory.

**Step 2: CLI and server consumer.** Extend status JSON with `live_progress`, and run detail with the same `live_progress` payload. No write on either read path: test directory contents/digests/mtimes before and after both CLI and HTTP requests. Remove status-triggered reconciliation/usage rewriting, preserving explicit maintenance verbs. Pass projection data into the pure dashboard view model. A stale stored final report must not produce a green current-state headline over a newer running/held journal. Historical invalidation banners remain visible; missing policy means read-only legacy visibility.

**Step 3: focused view and refresh.** New `views/live-execution.mjs`, `core/live-refresh.mjs`, and `styles/live-execution.css` own rendering, scheduling and presentation separately. Register them in the existing asset manifest and link the stylesheet. Show top blocker, attempted versus unattempted held coverage, healthy running work, last meaningful observation, freshness and next action with evidence links. Use the existing read endpoint/revision guard. Initial navigation renders normally; refresh updates only the live region and its current-state banner, leaving annotation/evidence DOM intact. Keep scroll, filters, selected evidence and unsaved annotations.

Schedule one request every 15 seconds after the previous request settles, with at most one outstanding request. Use run identity plus navigation generation to reject stale responses. Pause when hidden or outside run detail; on visible return fetch immediately. Stop periodic polling on confirmed completed/completed_partial state; keep it active for paused/needs_attention runs. Manual refresh uses the same single-request path and remains available on error. Network failure retains the last valid snapshot and marks it stale. Do not increment producer timestamps when refreshing.

**Step 4: real-browser evidence.** Use `frontend-design` during implementation and `playwright` for verification. Start the actual dashboard server against temporary synthetic run files. Drive navigation, timer refresh, pending-to-held changes, stale parent, annotation editing, delayed response after navigation, hidden/visible behavior and revision mismatch at 1440×900 and 390×844. Capture under the primary checkout's `output/playwright/qbt-adaptive-execution/s1/`; no live product credentials are needed for this dashboard acceptance.

## Stage closure gate hook

**G1 remains open-material. No executable hook or approved dispatch packet is asserted.** At the time this draft was written, `tools/cdt-recovery/scripts/check.mjs` delegated to a schema requiring the CDT integration branch and CDT plan paths. That checker has since been retired and removed; it never supplied a QBT gate. Merely renaming files could not make its result valid for QBT.

After the workflow decision, build the active-stage packet from the exact three index IDs, current plan/index/contracts/review digests, approval, owned paths and protected foreign paths. If a compatible hook is supplied, include its literal `cwd`, argv array, contract/receipt/evidence paths and typed expected result with real digests, as required by the plan template. If the owner approves an exception, record the precise superseded rules and approved alternative before dispatch. Do not fill either route with placeholders or fabricate passing receipts.

## Stages

Integration branch: `codex/qbt-adaptive-execution`. Stage branch: `codex/qbt-adaptive-execution-s1`. Create isolated branches/worktrees after this draft is approved and G1 is resolved; the current branch contains planning artifacts only. Integrate S1 only into the integration branch. Do not start S2 at closure.

### Stage 1 — Stop waste and expose current state

**Milestone:** A shared prerequisite failure prevents further matching scenario launches, independent coverage continues, and the user can see the blocker and current run state without waiting for completion.

**Work items:** S1.1, S1.2, S1.3. **Files touched:** the exact existing/proposed paths in `stage-1-work-items.json`; shared-file changes are serial. New leaves use `scripts/lib/execution-control/` with mirrored `scripts/test/execution-control/`. The parent may not hand an implementer the whole S2/S3 scope.

**Verification — automated (blocking)**

Commands run from the implementing checkout with its own installed dependencies. Files/names below are planned tests, not tests claimed to pass now. Each test must be discovered with a nonzero test count; an empty filtered run is failure.

| ID | Check and literal command | Pass criterion |
|---|---|---|
| A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/policyAdoption.test.mjs` | Partial publish rejected; committed adoption idempotent; busy actor/booking/lease rejects adoption; unknown policy fails closed |
| A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/checkpoints.test.mjs` | Failure then heartbeat retained; duplicate idempotent; stale/conflicting/outside evidence rejected; contiguous receipt survives crash |
| A3 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/auxiliaryLifecycle.test.mjs` | Three subtype round trips; terminal ownership/usage/screenshots correct; no planned credit or orphaned recovery |
| A4 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/scopedAdmission.test.mjs` | All supported booking paths: zero post-blocker matching starts, independent D starts once, no duplicate diagnostics, exact-scope recovery only |
| A5 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/controlTick.test.mjs skills/qa-browser-test/scripts/test/execution-control/recovery.test.mjs skills/qa-browser-test/scripts/test/execution-control/findingsSyncIsolation.test.mjs` | Checkpoint-only wake; two-tick termination request; original stall preserved; two-cause v3 recovery correct; no held-only spin |
| A6 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs skills/qa-browser-test/scripts/test/execution-control/statusReadOnly.test.mjs` | Pending/running v3 truth, version matrix and null cost; CLI does not change source files |
| A7 | `node_modules/.bin/vitest run tools/run-dashboard/tests/liveExecution.test.mjs` | HTTP projection matches CLI; no writes; newer evidence wins over stale final report |
| A8 | `node_modules/.bin/playwright test tools/run-dashboard/tests/liveExecution.browser.test.mjs --project=compatibility --workers=1 --reporter=list --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qbt-adaptive-execution/s1/test-results` | Real desktop/mobile UI; serialized refresh; drafts/filters/evidence preserved; hidden/nav/revision races safe |
| A9 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/protocolContract.test.mjs` | Minimal skill instructions, both prompt paths and all three role files agree on active-policy tick/checkpoint/response and auxiliary/planned outcome/screenshot rules |
| A10 | `npm test` | Exit 0 before integration; relevant existing booking/lease/termination/usage/dashboard suites pass; failures resolved before claiming acceptance |

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to review | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | One failed prerequisite with healthy coverage continuing | Open captured desktop/mobile dashboard and CLI summary | Reader can identify the failed prerequisite, held unattempted checks, independent running work and next repair step without raw JSON; labels/evidence links legible without page overflow | Primary `output/playwright/qbt-adaptive-execution/s1/desktop.png`, `mobile.png`; stage run `reports/s1/live-status.txt` |
| E2 | Stale producer and recovery | Open before/after captures and recovery timeline | Fresh browser fetch does not imply fresh producer; recovery explains what resumes and retains original failure/probe evidence; two causes remain distinguishable | Stage run `reports/s1/recovery-review.md` and screenshot links |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Prerequisites stop initial duplicate fan-out | A1, A3, A4 |
| A new shared failure stops later matching launches | A2, A4, A5, A9 |
| Independent coverage continues; recovery is selective | A4, A5, E2 |
| Current state/blockers are visible before finalization | A6, A7, A8, E1 |
| Restarts, unavailable evidence and stale actors remain honest | A1, A2, A3, A5, A6, E2 |

## Planning readiness reviews

Checker command: `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-1-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`.

### Cold implementer review

Independent report and dispositions: [stage-1-readiness-review.md](stage-1-readiness-review.md). The reviewer checks public CLI, lifecycle, tick caller, RED discovery, ownership and evidence paths against source.

### Cross-stage contract review

Independent report and dispositions: [stage-1-readiness-review.md](stage-1-readiness-review.md). Preserve S2 auxiliary/observation extensions, S3 rollout authority, planned coverage truth and additive legacy reads. G1 remains material regardless of structural success.

## Rollback and handoff

After each bounded slice retain RED/GREEN commands, output and changed-code revision under the stage run's `reports/s1/`. Keep the immutable bindings, checkpoint spool, controller history, original verdicts and auxiliary evidence. Disable only new admission, settle actors/leases, then use compatible readers; reverting UI cannot resume held work.

Before closure, capture A/E evidence, obtain human acceptance, run the approved workflow route, and use `stage-done` to refresh the handoff and stop at S1. `ship` handles any commit/push/PR workflow. No protected-branch auto-merge. No integration, user evidence acceptance or stage completion is implied by this planning draft.
