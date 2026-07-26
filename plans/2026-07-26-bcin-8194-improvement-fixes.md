# Plan: BCIN-8194 — v3 pipeline gaps + improvement items 1–10

Sources:
- `.claude/worktrees/pensive-chatelet-c40c0c/HANDOFF.md` — **Deviations** (3) and **Gotchas & landmines** (5).
- `output/qa-browser-test/BCIN-8194/improvement_suggestions.md` — 10 ranked items.

Every claim below was re-verified against code and the run's on-disk artifacts before planning. Line numbers are real.
**Two items do not survive verification as written**, and **three more have the right symptom but the wrong root
cause** — including the single highest-leverage finding in the whole set (items 6/7, whose real cause is a stale
worktree path, not a missed activation step). The plan implements what is real and says plainly what it drops.

---

## Context (required)

### A. Confirmed exactly as reported, with sharper numbers

**A1 — Cross-surface fixture-block propagation** (HANDOFF Deviation 2, item 10). `fixtureFailureEvents`
([campaignScheduler.mjs:66-71](skills/qa-browser-test/scripts/lib/coverage-contract/campaignScheduler.mjs:66))
propagates on `u.fixture === failed.fixture` and nothing else. Units already carry their own `surface`
([executionContractV3.mjs:94](skills/qa-browser-test/scripts/lib/coverage-contract/executionContractV3.mjs:94) for
masters, [:116](skills/qa-browser-test/scripts/lib/coverage-contract/executionContractV3.mjs:116) for canaries) — the
predicate simply ignores it.

Measured on the real journal: **9** units were derivatively blocked from one origin,
`campaign_f07c2e0a:master` (surface `Android-Subscription`), all sharing fixture `DSH_SnapshotCapable`:

| Unit | Own surface | Priority | Correct under a surface predicate? |
|---|---|---|---|
| `campaign_bdd581e0:master` | Library-Subscription | **P1** | ❌ falsely blocked |
| `campaign_c61e62d9:master` | Library-Subscription | P2 | ❌ falsely blocked |
| `campaign_c61e62d9:canary:budget:…` | Library-Subscription | P2 | ❌ falsely blocked |
| `campaign_ed186046:master` | Library-Subscription | P2 | ❌ falsely blocked |
| `campaign_f5977cf6:master` | Android-Subscription | P1 | ✅ correctly blocked |
| `campaign_0203fa5f:master` | iOS-Subscription | P2 | ✅ correctly blocked |
| `campaign_7c19dcb3:master` | iOS-Subscription | P2 | ✅ correctly blocked |
| `campaign_1dcc83cb:master` | Android-Subscription | P3 | ✅ correctly blocked |
| `campaign_1dcc83cb:canary:budget:iOS-Subscription:authoring` | Android-Subscription | P3 | ✅ correctly blocked |

A same-surface predicate mechanically recovers **4 of 9**, including the one **P1**. Note the canary row: its own
`surface` (`iOS-Subscription`) differs from its campaign master's (`Android-Subscription`), so the predicate must read
the **unit's** `surface`, never the campaign's.

**A2 — `ingestV3Results` never re-ingests a terminal unit** (HANDOFF Deviation 2 mechanism, Gotcha 2).
[v3ExecutionRuntime.mjs:117-118](skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionRuntime.mjs:117):
`initialStatuses` is computed once, and `fresh` drops any unit already terminal. A corrected executor can write a new
`result.json`, bump `--attempt`, and run `write-meta` — all exit 0 — and the correction never reaches the journal.
The journal itself is append-only last-event-wins (`deriveUnitStatuses`), so a corrective event **is** legal; only the
ingestion gate is broken. This run's 6 corrections were hand-appended to
`coverage_v3_unit_journal.json` as a result.

**A3 — The completion gate has no override** (HANDOFF Deviation 1).
[runStage.mjs:2478-2479](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:2478) throws on
`!completion.gates.ok`; `checkAmplificationGates`
([amplificationMetrics.mjs:63-78](skills/qa-browser-test/scripts/lib/coverage-contract/amplificationMetrics.mjs:63))
has no waiver path and `AMPLIFICATION_GATES.p0p1FixtureBlockMax` is a frozen `0`
([:14-16](skills/qa-browser-test/scripts/lib/coverage-contract/amplificationMetrics.mjs:14)).

**This is independent of A1 and is not fixed by it.** The 6 genuinely-blocked units after correction are:

```
campaign_61391b8a:master  reason=fixture  Android-Subscription  P1
campaign_f07c2e0a:master  reason=fixture  Android-Subscription  P1
campaign_f25efd0b:master  reason=fixture  Android-Subscription  P1
campaign_f5977cf6:master  reason=fixture  Android-Subscription  P1
campaign_0203fa5f:master  reason=fixture  iOS-Subscription      P2
campaign_7c19dcb3:master  reason=fixture  iOS-Subscription      P2
```

Four **P1** fixture blocks are real and irreducible (no Android client exists on this host), so
`p0p1FixtureBlockRate > 0` no matter how good the propagation predicate gets. Both fixes are needed.

**A4 — Stage 8.6 has zero v3 awareness** (HANDOFF Deviation 3). `runReproReport`
([reproReportBuilder.mjs:241-257](skills/qa-browser-test/scripts/lib/run-reporting/reproReportBuilder.mjs:241))
converts `PROGRESS_MISSING` into a hard throw. A v3-enforce run never creates `test_progress.md` by design, so Stage
8.6 can never run on any v3 run — not just this one.

**A5 — Per-stage token attribution is not wired, by construction** (item 1). `collectRunUsage`
([costRecordingCli.mjs:180-187](lib/strategy-test/costRecordingCli.mjs:180)) calls
`collectUsageReportsWithFallback` with **only** `RUN_LEVEL_STAGE_KEY` in `stageFiles` and
`allowAgentUsageBlocks: false`. `reportBuilder.mjs:64` even prints "per-stage attribution not recorded" as a designed
mode. Item 1's diagnosis and proposed fix are both correct.

**A6 — Stale pre-refine fixture dispatched** (item 8). Stage 5's pending filter
([runStage.mjs:1872-1874](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:1872)) reads only
`objects_to_create.json` status; nothing reconciles it against the frozen
`coverage_execution_manifest.json`. `CLI_BIWeb` was dispatched and failed in 69 ms.

### B. Right symptom, wrong root cause — reframed

**B1 — Items 6 and 7 (`RUN_NOT_ACTIVE`): not a missed activation step. A dangling worktree path.**
This is the most important correction in the set. Item 6 guesses "a run-registration step skipped or mis-keyed during
Stage 1/init." Verified on disk, the real chain is:

- `run.json` stores `"strategy_test_run_dir": "output/strategy-test/runs/BCIN-8194"` — **repo-root-relative**.
- Stage 1 resolves it via `resolveRepoRoot()`
  ([runStage.mjs:504-531](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:504)), which in a worktree returns
  the **worktree** root.
- `spawn_manifest_dep_classifier.json`'s `output_file` proves where the run began:
  `…/.claude/worktrees/bcin-8194-browser-test/output/qa-browser-test/BCIN-8194/objects_to_create.json`.
- That worktree **no longer exists** (absent from `git worktree list`; path gone). Its
  `output/strategy-test/runs/BCIN-8194` died with it.
- Later stages ran from the main repo (per the HANDOFF's own "always run from the MAIN repo" rule), where that
  relative path has never existed. `readRunState` maps `ENOENT` → `RUN_NOT_ACTIVE`
  ([runStateStore.mjs:39-51](lib/strategy-test/runStateStore.mjs:39)).

So one fix — making the run-dir binding checkout-proof and verifying it at each stage boundary — resolves items 6 and
7 together, and item 7's "confirm whether they share a root cause" is answered: **yes**. The corollary is that
`capture-finding` degraded silently for days; the 37 zero-rows in the Findings Captured table are the visible tip.

**B2 — Item 3 (13h47m `dependency_classification`): a span measurement, not necessarily a stall.**
Item 3 asks whether the time "was active compute, a stall, or idle waiting." The stage's `end` event is written by
`finishStageWithEvent` on the **next `--resume`**
([runStage.mjs:588-590](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:588)), so `duration_ms` is
resume-to-resume wall clock and **includes operator idle by construction**. The framework already knows this
distinction exists: `sumActiveObjectMs` ([cost-tracker/index.mjs:7-30](lib/cost-tracker/index.mjs:7)) sums
`object_start`/`object_end` pairs, and `reportBuilder.mjs:91-93` renders `span … (active …)` — but **only** for
`object_creation` ([index.mjs:152-155](lib/cost-tracker/index.mjs:152)). The fix is to generalize that machinery to
single-spawn stages, not to hunt a phantom 13-hour stall.

**B3 — Item 9 (missing usage keys): two different failures, not one.** Both key families land in `missing_keys` via
`collectMarkdownRequests` ([runUsageAggregator.mjs:41-61](skills/qa-browser-test/scripts/lib/run-reporting/runUsageAggregator.mjs:41)),
but for different reasons:
- `test-plan-shard-*` → `output_file` is `.staging/test_progress/library-NN.md`, a real markdown file. The parse path
  works; the **agent never appends a `## Usage` block**. Fix is agent-side.
- `dep-classifier` → `output_file` is `objects_to_create.json`. `parseAgentUsageBlock` can never parse JSON, so this
  key is **structurally unreachable** and would stay missing forever even with a perfectly-behaved agent. Fix is a
  sidecar (`<label>.usage.json`), not a markdown block.

Item 9's single proposed fix ("extend the same hook") would fix the shards and silently keep failing on
`dep-classifier`.

**B4 — Item 4 (no terminal `execution` end event): a symptom of A3, not its own bug.** Verified in `events.jsonl`:
`end` events exist for 8 stages; `execution` and `final_report` have `start` with no `end`.
`finishStageWithEvent` sits at [runStage.mjs:2484](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:2484) —
**after** the gate throw at :2478. The call is not missing; it was never reached. Fixing A3 fixes item 4 as a
consequence. Item 4's proposed "audit for a missing `finishStage` call" would find nothing.

### C. Does not survive verification as written

**C1 — Item 2's premise that Stage 5 serialism is an oversight.** Item 2 argues `BLD_SurfaceVersions` running
concurrently "prov[es] the framework already supports parallel dispatch; it just wasn't used." Serial Stage 5 is an
**explicit, documented contract in three places**: `SKILL.md:44` ("dispatched sequentially"), `SKILL.md:401` ("The
orchestrator dispatches each entry **sequentially**"), and `SKILL.md:525` ("**Stage 5 always dispatches
one-at-a-time**"). The one concurrent object was a `qa-standalone-file-creator` — a **non-browser** agent, which is
exactly why it could overlap safely; it proves nothing about browser-driving `qa-object-creator` agents.

The real constraint is what Stage 6 had to solve to go parallel: distinct per-lane MSTR accounts
(`QA_LANE_<k>_USER`/`PASS`), `ensure-lanes-authed`, serialized logins to protect the ~5-failed-login lockout budget,
and per-attempt artifact pinning (`SKILL.md:525-537`). Stage 5 has none of that wiring. The opportunity is real
(~4h44m → potentially <1h30m) but the work is "port the Stage-6 lane machinery to Stage 5", not "remove an
accidental `await`". Planned as an opt-in flag, last, at real cost.

**C2 — Item 10's specific example (CMP-20) is wrong.** Item 10 says CMP-20 "is a documentation-review check with no
mobile-client dependency at all." `campaign_1dcc83cb`'s master surface **is** `Android-Subscription` in the frozen
manifest. A surface-equality predicate keeps it blocked, correctly per its own declaration. The general finding
(A1) is right and worth fixing; this instance is not evidence for it, and recovering CMP-20 automatically would need
a second, different lever (a per-check "does not exercise this fixture" declaration) that no artifact currently
carries. Not planned — the manual-inspection path stays for that class.

---

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Fixture-block propagation predicate | Same `fixture` **AND** same unit `surface`; a result may set `fixture_block_scope: "global"` to opt back into today's fan-out | Typed fixture→surface binding table in the manifest (more correct, needs a manifest schema bump + qa-plan-orchestrator change) | **Low.** One pure function + its test. But a manifest schema bump later would supersede it. |
| Gate override mechanism | Explicit on-disk waiver file (`coverage_v3_gate_waiver.json`) written by a CLI verb, requiring `--reason` and `--approved-by`; waived gates reported loudly in metrics + final report | Env var (`QA_BROWSER_WAIVE_GATES=1`) — trivial, but invisible in artifacts and easy to leave on | **Medium.** The file becomes part of the run-artifact contract; the final report renders it. Removing it later means editing the report builder too. |
| Re-ingestion trigger | Re-ingest when the on-disk result's `attempt`/`generation` **exceeds** the attempt recorded in the unit's latest journal event | Compare file mtime against event `ts` (no schema dependency, but fragile across copies/restores) | **Low.** Localized to `ingestV3Results`, plus a `--reingest <unit_id>` escape hatch. |
| `strategy_test_run_dir` storage | Store the **absolute** path plus the originating checkout root; verify existence + `active` state at every stage that consumes it, failing with a typed `STRATEGY_TEST_RUN_UNUSABLE` | Keep it relative and just add an existence check (simpler, but a same-named dir in a different checkout would silently pass) | **Medium.** `run.json` shape change; needs a back-compat read for in-flight runs. |
| Stale-fixture reconcile disposition | Mark out-of-scope fixtures `out_of_scope` (a new, non-terminal-failure status) rather than dropping them from the manifest | Delete the entry outright | **Low-medium.** A new status value must be taught to every consumer that switches on status. |
| Stage 5 parallelism | Opt-in `QA_BROWSER_OBJECT_LANES` (**default 1** — byte-identical to today) reusing Stage-6 lane machinery | Flip Stage 5 to parallel-by-default like Stage 6 | **High.** Object creation mutates shared MSTR state; a bad default risks corrupting fixtures other scenarios depend on. Default-1 makes reversal free. |

---

## Assumptions & open questions (required)

**Assumptions**
1. The BCIN-8194 run itself is closed. Nothing here re-runs it, and per HANDOFF's landmine, `task.json`'s hand-set
   `execution`/`final_report` stages stay as they are. All verification uses **fixtures and synthetic runs**, never
   `--resume` on BCIN-8194.
2. All source edits happen in this worktree
   (`.claude/worktrees/qa-browser-test-fix-plan-8335d3`); any `run.sh` smoke test runs from the main repo, per the
   HANDOFF's checkout rule.
3. TDD throughout, per CLAUDE.md: failing test first, in `skills/qa-browser-test/scripts/test/**` or
   `lib/**/tests/**` mirroring the source path.
4. `fixture_block_scope: "global"` is an opt-in field on a scenario result; absent means surface-scoped. No existing
   result carries it, so the new default changes behavior for every existing run — that is the point.

**Open questions (do not block Phase 1–2; answer before Phase 4)**
- **Q1.** Should a waived gate mark the run `completed` or a distinct `completed_with_waiver`? The latter is more
  honest in aggregate reporting but touches every status consumer. *Recommendation: `completed` + a
  `gate_waivers[]` array in `coverage_v3_metrics.json`, rendered in the final report.*
- **Q2.** Does `qa-plan-orchestrator` own the fixture→surface binding, or does `qa-browser-test` infer it? If the
  former, the A1 predicate is a stopgap until the manifest carries typed bindings. *Affects only how long the
  chosen predicate lives, not whether to ship it.*
- **Q3.** Item 5's privilege preflight needs a canonical "what privileges must reused user X hold" source. None
  exists today — the run derived it by diffing against the `Consumer` security role (HANDOFF Gotcha 3). Phase 5
  assumes we encode that diff recipe; confirm that is acceptable versus authoring an explicit per-fixture
  privilege manifest.
- **Q4.** `mail_sink` / `QA_MAILSINK_URL` as a first-class env role (HANDOFF Remaining #2) — in or out? It is the
  second feature needing Mailpit, so the "do it once" argument is real, but it is orthogonal to every item here.
  Listed as Phase 7, easily cut.

---

## Steps

Phases are ordered by (correctness risk × root-cause leverage). Phases 1–3 are the ones that prevent silently-wrong
QA results; everything after is efficiency and reporting fidelity.

### Phase 1 — Stop silently losing coverage and knowledge (P0)

**1a. Surface-scoped fixture propagation** (A1 / Deviation 2 / item 10)
- Test first: `scripts/test/coverage-contract/campaignScheduler.test.mjs` — a fixture failure on an
  `Android-Subscription` unit does **not** block a `Library-Subscription` sibling sharing the fixture name; **does**
  block an Android sibling; a result carrying `fixture_block_scope: "global"` restores fan-out. Seed the fixture from
  the 9 real units in the A1 table.
- Change `fixtureFailureEvents` ([campaignScheduler.mjs:66-71](skills/qa-browser-test/scripts/lib/coverage-contract/campaignScheduler.mjs:66))
  to require `u.surface === failed.surface` unless the failure declares global scope. Thread the scope through
  `propagationEventsForFailure` ([:104-111](skills/qa-browser-test/scripts/lib/coverage-contract/campaignScheduler.mjs:104))
  and `applyFailurePropagation` ([v3ExecutionRuntime.mjs:91-104](skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionRuntime.mjs:91)).
  Stays pure — no I/O added.

**1b. Re-ingest superseded units** (A2 / Gotcha 2)
- Test first: a unit with a terminal `blocked` event plus a newer `result.json` at a higher attempt produces a
  corrective journal event; the same result at the **same** attempt is a no-op (idempotent resume).
- Rework the `fresh` filter ([v3ExecutionRuntime.mjs:117-118](skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionRuntime.mjs:117))
  to admit a unit whose on-disk result attempt exceeds its latest journal event's attempt.
- Add `reingest-unit <runDir> <unit_id>` to the runStage CLI as an explicit escape hatch, replacing hand-editing
  the journal.

**1c. Checkout-proof strategy-test run binding** (B1 / items 6 + 7)
- Test first: a `run.json` whose `strategy_test_run_dir` points at a missing directory raises typed
  `STRATEGY_TEST_RUN_UNUSABLE` at the stage boundary rather than degrading; a relative legacy value still resolves
  when the directory exists (back-compat).
- Store the absolute run dir plus the originating checkout root at
  [runStage.mjs:531](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:531); keep reading the legacy relative
  form.
- Add `assertStrategyTestRunUsable(run)` (existence + `readRunState().ok` + status `active`) and call it in every
  stage that already asserts the field is present — `runDependencyClassification` (:621), `runTestPlan` (:1148),
  `runReview` (:1670), `runObjectCreation` (:1766, :1918), `runExecution` (:2460).
- Add `strategy-test-run rebind <runDir> --run-dir <abs>` to repair a stranded run instead of losing findings.
- Make `knowledge_save`'s `RUN_NOT_ACTIVE` skip **loud**: record it in `task.json` and surface it in the final
  report, never a silent 40 ms skip.

### Phase 2 — Let a legitimately-blocked run finish honestly (P1)

**2a. Recorded gate waiver** (A3 / Deviation 1; fixes item 4 as a side effect)
- Test first: `checkAmplificationGates` with a waiver covering `p0p1_fixture_block` returns `ok: true` **and**
  `waived: ['p0p1_fixture_block']`; without a waiver, unchanged; a waiver never suppresses an un-waived gate.
- Extend `checkAmplificationGates` ([amplificationMetrics.mjs:63-78](skills/qa-browser-test/scripts/lib/coverage-contract/amplificationMetrics.mjs:63))
  to take an optional waiver set — stays pure.
- Read `coverage_v3_gate_waiver.json` in `v3Completion` ([v3ExecutionRuntime.mjs:172-176](skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionRuntime.mjs:172));
  write waived gates into `coverage_v3_metrics.json` and render them in the final report.
- Add `waive-gate <runDir> --gate <name> --reason <text> --approved-by <who>`; refuse an unknown gate name.
- Confirm the execution stage now reaches `finishStageWithEvent`
  ([runStage.mjs:2484](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:2484)) → the terminal `end` event of
  item 4 appears.

**2b. Stage 8.6 v3 awareness** (A4 / Deviation 3)
- Test first: `runReproReport` on a v3 fixture run (frozen manifest, journal, `scenarios/<id>/result.json`, **no**
  `test_progress.md`) produces a report; a v1/v2 run still requires `test_progress.md` exactly as today.
- In `runReproReport` ([reproReportBuilder.mjs:241-257](skills/qa-browser-test/scripts/lib/run-reporting/reproReportBuilder.mjs:241)),
  branch on `coverage_contract_version: 3` and source failed/blocked units from the v3 view + journal instead of
  parsed progress. Reuse the existing `buildJoinRecord`/`buildSidecar` shape so the output format is unchanged.

### Phase 3 — Stop wasting dispatch on stale work (P1)

**3a. Reconcile the object queue against the frozen manifest** (A6 / item 8)
- Test first: a fixture referenced by zero in-scope campaigns is marked `out_of_scope` and excluded from
  `requests[]`; a referenced fixture is untouched; the reconcile is idempotent.
- Insert the reconcile before the pending filter at
  [runStage.mjs:1872-1874](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:1872), keyed on the frozen
  `coverage_execution_manifest.json`. `out_of_scope` must read as "not attempted", never as a failure, in the
  objects audit report and final report.

### Phase 4 — Make cost and duration honest (P2)

**4a. Per-stage token attribution** (A5 / item 1)
- Test first: `collectRunUsage` with per-stage candidates populates one row per stage; a stage with no usage file
  still reports `not_reported` rather than throwing.
- Extend the `stageFiles` map at [costRecordingCli.mjs:180-187](lib/strategy-test/costRecordingCli.mjs:180) beyond
  `RUN_LEVEL_STAGE_KEY`, and map captured usage keys → owning stage so `cost_report.json`'s 12 rows populate.

**4b. Close the two usage-capture holes separately** (B3 / item 9)
- Shards: require a `## Usage` block in the `qa-test-planner` agent contract and the Stage-3 manifest preamble; add
  an assertion that a shard output lacking the block is reported, not silently zeroed.
- `dep-classifier` and any agent whose `output_file` is not markdown: emit a sibling `<label>.usage.json` and teach
  `collectMarkdownRequests`/`readMarkdownUsage`
  ([runUsageAggregator.mjs:41-61](skills/qa-browser-test/scripts/lib/run-reporting/runUsageAggregator.mjs:41)) to
  prefer the sidecar. Add a test pinning that a JSON `output_file` never routes to `parseAgentUsageBlock`.

**4c. Generalize span-vs-active duration** (B2 / item 3)
- Test first: a single-spawn stage with a recorded agent duration reports `span … (active …)`; a stage without one
  reports span only (today's behavior).
- Generalize `sumActiveObjectMs`/`active_ms` ([cost-tracker/index.mjs:7-30](lib/cost-tracker/index.mjs:7),
  [:152-155](lib/cost-tracker/index.mjs:152)) from `object_creation` to any stage with paired spawn/complete markers,
  and record agent duration for `qa-dep-classifier` at its completion. Only then judge whether 13h47m hid a real
  stall — do not assume it did.

### Phase 5 — Preflight reused fixture users (P2)

**5a. Privilege-baseline check before first dependent dispatch** (item 5) — *gated on Q3.*
- Test first (pure): given a role's privilege list and a required baseline, the checker reports exactly the missing
  privilege ids; the REST call itself is the only mocked boundary.
- When Stage 5 descopes a `USR_*` fixture in favor of a pre-existing environment user, verify that user's privileges
  before Stage 6 dispatches anything depending on it. Encode the HANDOFF Gotcha 3 recipe (union with the `Consumer`
  role's baseline; `PATCH /api/securityRoles/{id}`, never `PUT`).
- **Lockout safety is non-negotiable**: this is a privilege query on an existing session, never a login probe. Any
  password is tested at most once (memory: MSTR locks after ~5 failed logins).

### Phase 6 — Stage 5 parallel dispatch, opt-in (P3, largest)

**6a. `QA_BROWSER_OBJECT_LANES`, default 1** (C1 / item 2)
- Test first: default 1 produces a byte-identical manifest to today; `N>1` with complete, pairwise-distinct lane
  accounts produces N lanes; any missing/duplicate lane account is a **loud** fallback to 1 (mirroring
  `resolveLaneAccounts`' contract at `SKILL.md:536`).
- Reuse Stage 6's lane machinery — `ensure-lanes-authed`, serialized logins, per-attempt artifact pinning — for
  Stage 5's `requests[]` ([runStage.mjs:1920-1934](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:1920)).
- Respect real dependency edges only (`objectRequirements.mjs` / `typedDependencies.mjs`); confirm during
  implementation that they express object→object ordering, and fall back to serial for any object without a
  verifiable independence claim.
- Update `SKILL.md:44`, `:401`, `:525` — the three places that currently promise one-at-a-time.

### Phase 7 — `mail_sink` env role (P3, optional) — *gated on Q4*
- Add a `mail_sink` role + `QA_MAILSINK_URL` to `envParser.mjs` and `context/environment.json` so Mailpit stops being
  hand-wired per feature.

---

## Verification (required)

Per-phase, executed and shown — never "should work".

| # | Claim | Exact check |
|---|---|---|
| 1a | Cross-surface blocks stop | New scheduler test, seeded with the 9 real units, asserts the 4 Library units stay runnable and the 5 Android/iOS units block: `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/campaignScheduler.test.mjs` |
| 1b | Corrections land without hand-editing | Fixture run: terminal `blocked` + newer higher-attempt `result.json` → `ingestV3Results` appends a corrective event; re-running is a no-op. Assert on the journal, not on the derived status. |
| 1c | Stranded run dir fails loudly | Fixture run whose `strategy_test_run_dir` points at a deleted dir → typed `STRATEGY_TEST_RUN_UNUSABLE` at the first consuming stage; `rebind` then makes `capture-finding` succeed (assert a real line in `findings.jsonl`) |
| 2a | Waiver works and is visible | Gate-failing fixture run: without a waiver → throws as today; with one → completes, `coverage_v3_metrics.json` lists the waived gate, and **`events.jsonl` now contains a terminal `end` event for `execution`** (this is item 4's proof) |
| 2b | Stage 8.6 runs on v3 | `runReproReport` on a v3 fixture with no `test_progress.md` emits a report; v1/v2 fixture still throws `PROGRESS_MISSING` |
| 3a | Stale fixtures never dispatch | Fixture with a manifest-absent object → excluded from `requests[]`, marked `out_of_scope`, and **not** counted as a failure in the audit report |
| 4a/4b | Cost rows populate | On a fixture run, `cost_report.json` has ≥1 stage row with `tokens_source != "not_reported"`, and `run_usage.json` `missing_keys` contains neither `dep-classifier` nor any `test-plan-shard-*` |
| 4c | Span vs active | `cost_report.md` renders `span … (active …)` for `dependency_classification` |
| 5a | Privilege gap caught pre-dispatch | Pure checker test: reused user missing a baseline privilege is reported before dispatch; zero live login attempts in the test |
| 6a | Default unchanged | With `QA_BROWSER_OBJECT_LANES` unset, the generated `spawn_manifest_objects.json` is byte-identical to a pre-change golden |
| all | No regressions | `npx vitest run skills/qa-browser-test lib` green, and `npx vitest run skills/qa-plan-orchestrator` still at its known-good count (memory: mass failures here are usually environment — stale `node_modules`, `LEFTOVER_INBOX`, missing `_catalog.json` — verify before believing a regression) |

---

## Implementation findings (added 2026-07-27, after Phases 1–2 shipped)

Two things in this plan did not survive contact with the code. Both were verified against the
run's on-disk artifacts before being recorded here.

**F1 — Phase 3a has no join key and was NOT implemented.**
Step 3a and verification row 3a assume Stage 5's object queue can be reconciled against the frozen
`coverage_execution_manifest.json`. There is no join key between those two artifacts:

- The manifest's only object vocabulary is the LOGICAL `fixture` / `fixture_name` — a capability
  class. BCIN-8194's manifest carries exactly five: `DOC_Subscribable`, `DSH_SnapshotCapable`,
  `RPT_Subscribable`, `SUB_EmailBursting`, `SUB_MigratedSnapshot`.
- `objects_to_create` carries 21 CONCRETE object names (`DSH_GrossRevenue`, `CLI_BIWeb`,
  `SUB_SnapshotByFormat`, `USR_FullPrivilege`, …). The two sets are **disjoint**, and each concrete
  name occurs **0 times** anywhere in the manifest.
- Objects join to work via `scenarios: ["scenario-068", …]`. Those ids also occur **0 times** in the
  manifest. The only `scenario-NN` strings there are four free-text `reset_strategy.evidence_ref`
  values, in a different (2-digit) numbering scheme.

A name-keyed reconcile would therefore mark **all 21** objects `out_of_scope` and Stage 5 would
dispatch nothing — the exact opposite of the intent. `CLI_BIWeb` is genuinely stale (A6 is a real
observation), but its staleness is only visible in the pre-v3 `scenario-NNN` vocabulary, because this
run's objects store predates its v3 manifest regeneration. The correct fix is either a manifest
schema change carrying object references (which this plan lists as out of scope) or a reconcile at
manifest-REGEN time rather than at Stage-5 dispatch time. Deliberately not implemented; implementing
it on a fabricated join would have been a severe regression.

**F2 — Verification row 1a's arithmetic contradicts the chosen predicate.**
Row 1a asserts "the 4 Library units stay runnable and the 5 Android/iOS units block". Under the
decision of record — same `fixture` AND same unit `surface` — a failure whose origin surface is
`Android-Subscription` cannot block an `iOS-Subscription` unit. The plan's own prose already flags
this for the canary row ("its own `surface` (`iOS-Subscription`) differs … the predicate must read
the **unit's** `surface`"), which contradicts that same row's ✅ in the A1 table.

The implemented and tested behavior, seeded from the 9 real units: **2 block** (the two other
Android-Subscription units) and **7 are recovered** (4 Library + 3 iOS, including the cross-surface
canary). This converges on the same end state as A3 — the iOS masters are dispatched and discover
their own fixture failure, producing their own evidence, instead of inheriting Android's. The A1
table's ✅/❌ column is unreliable for the iOS rows; the rule stated in step 1a is what shipped.

---

## Out of scope (required)

- **Re-running or resuming BCIN-8194.** Its `task.json` has hand-set stage statuses (HANDOFF landmine 1); a
  `--resume` would report every stage complete and immediately throw. Nothing here touches it. Stage 5 objects are
  live MSTR fixtures on `tec-l-1183620` and are not re-created (landmine 4) — notably `SUB_SnapshotByFormat`, whose
  Snapshot→Email mutation is permanent and intentional.
- **Android/iOS mobile-test infrastructure.** Confirmed absent from `qa-browser-test` and `strategy-test` — no
  environment role, no emulator/simulator wiring. That is an infrastructure investment decision, not a fix, and it is
  the actual reason 6 units blocked. The waiver (2a) makes such a run *completable*; it does not make it *tested*.
- **Automatically recovering CMP-20-class units** (C2). Its master declares `Android-Subscription`; recovering it
  needs a per-check "does not exercise this fixture" declaration that no artifact carries today. Manual inspection
  stays.
- **`USR_NoFTPFilePriv` / `USR_NoHistoryListPriv` provisioning.** Affects 3 sub-checks inside CMP-9's 24-check unit,
  already `DEPENDENCY_BLOCKED` without dragging down CMP-9. Phase 5 makes the gap *visible earlier*; it does not
  provision the users.
- **Filing the run's product findings as issues** (Bursting-config data-loss risk on an Email→Snapshot→Email round
  trip; the Type-combobox lock inconsistency; the checklist citing a non-existent response-time budget). These are
  product conversations, not pipeline fixes. Recommend filing separately.
- **Manifest schema changes** (typed fixture→surface bindings, per-check fixture-need declarations). Phase 1a is
  deliberately a scheduler-local predicate so it ships without a `qa-plan-orchestrator` change; the schema work is
  the follow-up if Q2 says the manifest should own bindings.
