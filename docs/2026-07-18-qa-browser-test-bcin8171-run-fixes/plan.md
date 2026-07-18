# Plan: qa-browser-test skill fixes from the BCIN-8171 run

Status: **draft — awaiting approval (plan-only; do not implement yet).**
Author: session 2026-07-18 (triggered by `output/qa-browser-test/BCIN-8171/improvement_suggestions.md`).
Branch: `claude/qa-browser-test-bcin-8171-88b5e0` (rebased onto `origin/main` @ `cbf42bbc`).

## Context (required)

The BCIN-8171 qa-browser-test run produced 10 ranked improvement suggestions
(`output/qa-browser-test/BCIN-8171/improvement_suggestions.md`) plus a `HANDOFF.md`. Three
read-only investigators verified each suggestion against the **current** code (main HEAD
`cbf42bbc`), because main moved 6 commits since the run and some fixes have already landed.

**Verified state of all 10 (so the plan targets only real, open work):**

- **#4 (bare→prefixed localStorage key) — ALREADY FIXED.** The prefixed key
  `mstr.report.objectBrowserGridColumnOptions` is now the only functional reference; the sole
  remaining bare-key strings are the intentional "this is the wrong key" warnings in
  `skills/strategy-test/domain-skills/library/report-authoring/object-browser.md` (updated this
  session). No bare-key references survive in any plan template / scaffolding.
- **#6 (promotion gate promoted 0/27) — ROOT CAUSE FIXED by PR #359** (`6323aa30`,
  `lib/strategy-test/findingPromotion.mjs:78-88` `scrubRunId`, applied at
  `consolidator.mjs:103`). It was never a threshold problem — the gates are boolean rules. Two
  residuals are *not* code defects: (a) this run's 27 records are stamped `synced_at` and need a
  one-off operational re-sync to recover; (b) product-**defect**-shaped findings are excluded
  from skill-doc promotion *by design* — they route to `productDefect.mjs` →
  `product_defects_triage.json` instead.
- **#10 (~27min/object REST traps) — LARGELY NON-ACTIONABLE.** There is no REST object-creation
  path in the repo; creation is browser-driven (`qa-object-creator` via `playwright-cli`). The
  traps were hit by ad-hoc REST calls during the run, not by committed code. The only actionable
  residue is a `strategy-test` domain-skill note on the `POST /api/objects/*/copy` query-string
  `folderId` silent-success trap.

**In scope for this plan (user decision: "actionable high-value set"):** #1, #2, #3, #7, #8.
**Deferred to the backlog section:** #5, #9, #10, and the #6 operational re-sync.

Two suggestions turned out to be **one defect each after investigation**:
- **#7 + #8 are the same root defect** — the executor writes findings *live* to the **shared**
  `strategyTestRunDir/findings.jsonl`, but both the per-scenario `findings_captured` counter and
  the final report read a **per-unit** path that nothing populates. (#7's original diagnosis —
  "capture never fired, only backfilled" — is wrong: capture fires live; `backfill-*` ids are the
  expected namespace because `captureFinding` mints no id and ids are stamped at sync time.)
- **#2 + #3 share the account-lockout hazard** and both resolve to distinct per-lane users.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Lane authentication model (#2/#3) | **Distinct per-lane user per lane** (each lane logs in as its own account, e.g. `ai-admin-1..N`), matching this run's manual mitigation | Single shared user with serialized/capped pre-auth | Medium — env plumbing + provisioning of N accounts is threaded through `lanePreflight`/`sessionBootstrap`; unwinding to a shared user later means re-collapsing the lane→account map, but the call sites are localized |
| Setup-only unit handling (#1) | **Both**: add `setup_steps` to the executable predicate *and* emit a loud skipped-count warning | Warning-only (leave setup-only units unexecuted) | Low — one predicate + one log line in `runStage.mjs`; trivially revertible |
| Findings attribution fix (#7/#8) | **Per-unit capture file** (`scenarios/<id>/findings.jsonl`) for attribution **+** consolidated `findings.jsonl` count as the report headline | Reuse the shared before/after delta already computed at `atomicUnitCommit.mjs:167-168` | Medium — a per-unit path changes the executor's capture target; the shared-delta shortcut is unsafe under parallel lanes (races misattribute one lane's finding to another), so choosing it would have to be undone later |
| Liveness-probe target URL (#3) | A **dashboard-agnostic app URL** (e.g. `/app`) for the hard `goto` | The lane's object-specific `/edit` URL | Low — a constant; but the `/edit` URL would reintroduce object-state coupling |
| PR sequencing | **Land A (#1) + C (#7/#8) first** (self-contained code + tests), **B (#2/#3) as a follow-up** once the env-delivery open question and account provisioning are confirmed | One big PR | Low — independent workstreams; splitting is the default-safe choice |

## Assumptions & open questions (required)

1. **[OPEN — blocks Workstream B] Does `SUBAGENT_RUNTIME=claude` deliver credentials into the
   subagent shell at all?** Agent-2 flagged that `sessionBootstrap.mjs:23` *asserts* subagents
   inherit creds via process-env, and the run's failure ("credentials never reach the lane")
   suggests they do not under Agent-tool dispatch. If env is genuinely not inherited, the fix is
   to pass creds **in the Agent task prompt / manifest**, not to rely on inheritance — this
   changes where Workstream B plumbs the per-lane account. Resolve by reading the openclaw
   manifest builder + `runSubagent` env handling before implementing B.
2. **[OPEN — blocks Workstream B] Are N distinct accounts guaranteed available** in the target
   env for a given run? The run used `ai-admin-1..5`. The plan assumes a lane→account map is
   supplied (env var or run config) and fails closed with a clear error if fewer accounts than
   lanes are provided.
3. **Assumption:** even with distinct users, concurrent same-credential mistakes can trip the
   ~5-failed-login MSTR lockout, so pre-auth must be **serialized with a capped retry** and the
   auto-reset of login-blocked scenarios must not form a retry loop.
4. **Assumption:** including `setup_steps`-only units in dispatch (#1) will surface them as
   coarse pass/fail/blocked units with no `check_id`; they will aggregate to `partial`/no-findings
   rather than pass. This is acceptable and better than silent exclusion — but it *will* change
   coverage counts on plans that contain such units, so the loud warning is retained as the
   guarantee against silent drops.
5. **Assumption:** the plan-only decision holds — this document is the deliverable; no code is
   written until it is approved.

## Steps

### Workstream A — Stage-6 dispatch no longer silently drops setup-only units (#1) · Effort S

- **File:** `skills/qa-browser-test/scripts/lib/runStage.mjs:1593-1594` (the `executable`
  predicate). `setup_steps` originates in `parseTestProgress.mjs:236` (`setup_steps:
  parseStepsBlock(sectionMap.Setup||'')`), assembled by `buildScenarioV2`
  (`parseTestProgress.mjs:222-241`); a v2 unit carries `setup_steps`+`checks`, never `steps`.
- **Step A1 (test-first):** in `coverageContractE2E.test.mjs` (extend the "Gap A proof" block
  ~`:505-511`), add a plan mixing a check-bearing unit and a **setup-only** unit (setup_steps,
  zero checks, zero steps); assert **both** appear in the executable set. Add a second assertion
  that a warning is emitted naming the count of would-be-skipped units. (Red.)
- **Step A2:** make the predicate additive, mirroring Task 10's pattern:
  `... || (s.setup_steps||[]).length>0`. The v1 path (steps-only, never checks/setup_steps) must
  stay byte-identical. (Green.)
- **Step A3:** emit a hard `console.warn`/debug-log at Stage-6 start counting non-skipped units
  that resolve to zero steps **and** zero checks **and** zero setup_steps, so any future silent
  exclusion is impossible to miss.
- **Secondary test:** `runStageTestPlanV2Dispatch.test.mjs` stays green.

### Workstream C — Findings attribution wiring (#7 + #8) · Effort M

- **Root defect:** executor captures live to the **shared** `strategyTestRunDir/findings.jsonl`
  (prompt: `scenarioRunner.mjs:312-332`, esp. the `capture-finding "${strategyTestRunDir}"` at
  `:329`; `strategyTestPreamble.mjs:18`; writer `sessionRunner.mjs:133-139`, no `finding_id` at
  `:136`). But `atomicUnitCommit.mjs:151` counts `join(containerDir,'findings.jsonl')` — the
  **per-unit** `scenarios/<id>/findings.jsonl` that nothing writes → `findings_captured` is
  structurally ~0. The final report compounds it: `buildFindingsSectionForReport`
  (`runStage.mjs:1481-1517`, reads `findings_captured` at `:1488`/`:1495`; rendered by
  `finalReportBuilder.mjs:154`) reports the per-unit 0s and never reads the consolidated file.
- **Step C1 (test-first):** in `atomicUnitCommit.test.mjs` + `runStageWriteMetaFindings.test.mjs`,
  assert a scenario that captured k findings records `findings_captured === k` (not 0). In
  `finalReportBuilder.test.mjs` / `runStageFinalReport.test.mjs`, assert the "Findings captured"
  section reports the **consolidated** total (via `countFindings(strategyTestRunDir)`,
  `findingsTracker.mjs:6-15`) and flags any per-unit/consolidated delta rather than printing 0.
  (Red.)
- **Step C2 (attribution):** give the executor a **per-unit** capture target
  (`scenarios/<id>/findings.jsonl`) so each scenario's findings are attributable and
  parallel-lane-safe. Update `atomicUnitCommit.mjs` to count that path. Do **not** switch to the
  shared before/after delta at `:167-168` — it races under parallel lanes and misattributes.
- **Step C3 (report headline):** make `buildFindingsSectionForReport` treat the consolidated
  `findings.jsonl` count as the authoritative headline (from `findingsTracker`/`sync_report.json`),
  with per-unit rows as attribution detail, and explicitly reconcile the two — reporting both and
  flagging the delta if they disagree (kills the "report contradicts the file next to it" bug #8).
- **Tests:** `atomicUnitCommit.test.mjs`, `findingsTracker.test.mjs`,
  `runStageWriteMetaFindings.test.mjs`, `finalReportBuilder.test.mjs`, `runStageFinalReport.test.mjs`.

### Workstream B — First-class per-lane auth + liveness (#2 + #3) · Effort M+M · **gated on open Q1/Q2**

- **#2 current state:** `lanePreflight.mjs:9-11` opens each lane on `/edit` with **no login**;
  `sessionBootstrap.mjs:41-114` authenticates once against the base session only; `:116-145`
  offers reactive per-unit login capped at one attempt (`:141`). No `preauth_lanes.sh` exists in
  the repo. Wired at `runStage.mjs:431-460` (Stage-5.5 lane preflight).
- **#3 current state:** no liveness/ensure-authed check exists anywhere. The correct pattern
  (goto → detect loginPage → re-login → re-goto) already lives in `buildSessionPreflightBlock`
  (`sessionBootstrap.mjs:66`,`:91`) but runs **once** up front.
- **Step B0 (resolve open questions first):** confirm env-delivery under `SUBAGENT_RUNTIME=claude`
  (Q1) and the lane→account provisioning contract (Q2). Implementation of B1–B3 branches on Q1.
- **Step B1 (per-lane auth, #2):** add `buildLaneAuthCommands` (or generalize
  `buildSessionPreflightBlock` to loop over `lane_sessions[]`), allocating a **distinct account
  per lane** from a supplied lane→account map; fail closed if accounts < lanes. Serialize the
  logins with a capped retry to protect the lockout budget. If Q1 shows env isn't inherited, pass
  each lane's creds through the Agent task prompt / openclaw manifest rather than env. Ship the
  `preauth_lanes.sh` pattern as a documented, skill-owned helper.
- **Step B2 (liveness, #3):** add a re-runnable `ensure_lanes_authed` that, at **each batch
  boundary** (not mid-scenario), forces a hard `goto` to a dashboard-agnostic app URL, **then**
  re-reads `location.href`, and re-logs-in any lane that landed on `loginPage`.
- **Step B3 (auto-reset, #3):** auto-reset + re-queue any scenario blocked with a login-page
  signature so an idle lapse never masquerades as a product block (touches `laneRecovery.mjs` and
  the reconcile path); guard against a reset→re-block retry loop.
- **Tests:** `lanePreflight.test.mjs`, `sessionPreflight.test.mjs`, `sessionBootstrap.test.mjs`,
  `laneRecovery.test.mjs`.

## Verification (required)

- **Per workstream (TDD):** each step lands a failing test first, then the fix. Full suite:
  `npm test` from repo root (or the scoped `vitest` files listed per workstream) must be green.
- **#1:** `npx vitest run skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs` — the
  new mixed-plan case shows the setup-only unit in the executable set **and** the skipped-count
  warning fires.
- **#7/#8:** `npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs
  skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs` — a scenario with k captured
  findings reports `findings_captured===k` and the report headline equals the consolidated count.
- **#2/#3:** `npx vitest run skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
  skills/qa-browser-test/scripts/test/laneRecovery.test.mjs` — per-lane auth commands carry
  distinct accounts; `ensure_lanes_authed` issues a hard goto **before** reading href; a
  login-signature block is auto-reset. Plus a live re-run smoke (a small multi-lane plan) once
  implemented, to prove lanes no longer share/corrupt a session.
- **Self-test (SOP step 5):** spawn the affected `qa-scenario-executor` / dispatch path against a
  minimal fixture plan and confirm setup-only units execute and findings attribute per scenario.

## Out of scope (required)

- **#5 (fixture id resolution / canonical object-identity layer)** — deferred. Name-based
  resolution is the current design; a hard id gate risks breaking reuse-by-name and
  inventory-reused fixtures, so it needs its own advisory-vs-hard design pass.
- **#9 (real per-stage Usage attribution)** — deferred; largest lift, crosses the
  copilot-vs-claude runtime split, and must capture from spawn-runtime metadata (self-reported
  `## Usage` blocks are hallucinated and explicitly rejected by
  `agentScenarioExecutorUsageClause.test.mjs`).
- **#10 (REST creation invariants)** — non-actionable (no REST creation path exists). Only a
  `strategy-test` domain-skill note on the `copy` `folderId` trap is worth capturing, tracked in
  the backlog, not here.
- **#6 operational recovery** — recovering this run's 27 BCIN-8171 findings is a one-off op
  (clear `synced_at`/`promoted_at`, re-run `sync-findings` on the post-#359 binary), **not** a
  code change. A tiny optional guardrail — have `buildSyncReport` (`findingsSync.mjs:98-118`)
  surface a sample of rejected findings whenever promotion rate is 0% with non-trivial
  candidates — is noted for a future PR, not built here.
- **#4** — already fixed; no work.
- Changing the product-defect promotion channel (defects are excluded from skill-doc promotion by
  design and route to `product_defects_triage.json`).
- Implementation of any of the above — this is a plan only.
