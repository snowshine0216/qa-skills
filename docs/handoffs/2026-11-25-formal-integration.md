# Handoff: formal integration, tools built, direction recorded (2026-11-25)

> Continued in [2026-11-26-formal-pbt-pilot.md](2026-11-26-formal-pbt-pilot.md) (pilot runs from a separate worktree).

Follows [2026-11-25-r6-pilot-results.md](2026-11-25-r6-pilot-results.md) (the pilot itself, TC-25 and the owner
judgement line are still open there).

## Owner decisions (2026-11-25, in chat)

- **TLA+ is integrated** to (1) **stress-test the spec and plan** and (2) **widen the test plan**, not to replace it.
- **Bombadil is made useful with fixtures** (a catalog of reports built to expose bug classes, plus model rules as
  properties) and is used to **widen testing scope beyond the plan, to find more bugs**. It stays out of qa-test-run
  until the known-bug backtest finds one replay-confirmed defect.
- **No proof-based code verification;** trace validation (TLC checks observed runs) is the implementation check.
- Recorded in [ADR 0059](../adr/0059-formal-integration-direction.md). Roadmap with slices and gates:
  [integration-plan.md](../plans/2026-11-25-formal-integration/integration-plan.md). The owner asked for all three
  tools to be built ("do all of them").

## Owner approval: Bombadil backtest (2026-11-25, in chat: "approve with the backtest")

Covers integration-plan **T3.5 and T3.6** (with the T3.1–T3.4 work they need), on **tec-l-1183620 only**:
- create **one dedicated, non-shared lane account** for Bombadil; its credentials go only into the gitignored `.env`
  (names in `.env.example`), never into files, argv or logs;
- create **one persistent report-mode application** for the backtest (kept between runs, named `APP_FORMAL_BACKTEST_*`);
- build the **fixture reports** (F1–F8) as copies inside the dedicated account's My Reports, recorded in
  `strategy-object-inventory`; never edit source reports;
- run the known-bug backtest (10–30 min per fixture) under D6 safety rules (`--allow-url`, inventory diff, password
  scan, 2-of-3 replay gate) and log the account out after each run.

Not covered (ask first): any other environment; changing shared settings or other people's objects; deleting anything
not created by the backtest; sending leads to developers (leads stay leads under the D6 rule).

## Phase 2 status (2026-11-25, resumed session)

Plan: [todo.md](../plans/2026-11-25-formal-integration/todo.md) "Phase 2". Done and merged into `feat/formal-integration`:
- **T1.1 assumption switches:** `assumption-sweep.mjs <feature-dir> [--only] [--max-runs] [--briefing]` (no TLC
  `-continue`: TLC 1.7.4 printed 387 MB and crashed; the sweep drops each broken rule and reruns). Pilot: Q4–Q7 are
  switches; new rules INV_RFR_NOT_LOST_SILENTLY, INV_GRID_REMOVAL_ARMS_UNDO, REACH_GRID_ONLY_IN_REPORT_MODE, a
  "removed while paused" REACH_RFR_WHILE_PAUSED; 16 combinations, 15 differ from the default; each Qn changes a result
  (Q4 breaks INV_RFR_NOT_LOST_SILENTLY in 2 steps, Q5 makes the paused reach unreachable, Q6 the grid-only reach, Q7
  breaks INV_GRID_REMOVAL_ARMS_UNDO). Pilot backups: `*.orig-20261125`, `*.switches-20261125`.
- **T1.2 AC → rule lint:** `check-ac-map.mjs` + `model/ac-map.md`; `check-model-coverage` adds its problems when the file
  exists. Pilot: 12 ACs, 6 "not modelled" (AC4 privileges, AC4c/AC7 the mode rule is folded into the fixture: a model
  gap, AC8–10 settings plumbing); AC9/AC10 text not local.
- **T3.1 fixture catalog:** `fixtures/catalog.{json,md}` + `check-fixture-catalog.mjs`.
- **T3.5 infrastructure (owner-approved):** user `formal-backtest-1` (Everyone + Group1, account gate PASS, creds only in
  `.env` as `QA_FORMAL_BACKTEST_*`), `APP_FORMAL_BACKTEST_ReportMode` (`6B59ABCDB05047AB8692F7C756A46ADA`), fixtures
  F1–F6 + F8 copied into its My Reports (F7 = never-saved blank-report URL), recorded in the inventory; ids, layouts and
  deviations in `fixtures/built.json`; scripts and evidence in `infra/README.md`. Role assignment over REST is refused
  and not needed (precheck: the report-mode "x" works with the lane's web privileges).
- **T3.2 reachable controls:** `pbt/` spec (no hover in Bombadil 0.8.0: hover-click then "ready" weighting, synthetic
  fallback), `run.sh MODE=grid|report`. Live: the first grid run (coordinator, 08:25Z) did not break (real loads, tracker
  reset on unreadable REPORT OBJECTS and on ALL OBJECTS "Add" clicks); after the fixes, run r6 broke
  INV_RFR_RESETS_UNDO at 1 s and INV_GONE_STAYS_GONE at 10 s with 0 resets (acceptance met; r2/r4 also). Edit Drill
  Map is now blocked in every mode.
- **Checks (merged):** vitest 460 files / 4,595 tests; bash run_trace 29, dump_graph 34, run_feature 51, run_tlc 21,
  formal_integration_pbt_run 17; `pbt/check.sh` ok. Password scan over `output/formal-backtest` and the scripts: 0 hits.

Leads (not findings; need the 2-of-3 replay gate): Edit Drill Map → Browse hangs on "Loading..." ~35 s, then "An
unknown error has occurred" + console "Invariant Violation: Expected drag drop context" (seen twice in the 08:25Z
run; the D6/R6 lead); one noUnhandledPromiseRejections in r6.

Traps: navigate to an editor URL only ~8 s after login (else "Session Timed Out"); run.sh's profile root must exist
(a missing one left an orphan Chrome on port 9343); `close-lane-sessions.mjs` after every run.

**T3.6 backtest result (09:37–11:45Z, [backtest-results.md](../plans/2026-11-25-formal-integration/backtest-results.md)):
the ADR 0057 gate passed.** BCIN-10869 replay-confirmed 3/3 ("analytical engine failed" after "x" on a metric a derived
metric uses; after OK the editor panels are gone 3/3, screenshots in `output/formal-backtest/replay/C3-*`), BCIN-10870
2/3 (Undo enabled after "x" on a derived metric, F5; attribute control holds 3/3). No new defect confirmed; the other
classes stay leads. Not tested: 10868/10888/10935-delay (no network seams yet), the Close path (outside the boundary
after a direct `/edit` start). T3.4: the F8 trace check rejects at the first removal while paused (a Q5 model gap or a
lead; replays did not reproduce). Replay tool: `pbt/replay-window.mjs` (positive control 3/3, negative 0/3). Live time
~2 h 25 min; every run logged out, inventory unchanged, password scan 0 hits (re-checked by the coordinator: 424 files).

Review (read-only reviewer over the phase 2 diff): no blocker; #1 hover clicks bypassing the Save block fixed in the
spec before any report run; #2/#3 check-ac-map parser fixes and #4–#7 infra fixes (system CA instead of disabling TLS,
all cluster nodes, delete docs, failed-create hint) by the coordinator, test-first where code.

Final checks: vitest 464 files, all pass after the replay CLI budget fix (4,636 + the fixed test); bash run_trace 29,
dump_graph 34, run_feature 51, run_tlc 21, formal_integration_pbt_run 25; `pbt/check.sh` ok.

**Owner decisions (2026-11-26, in chat: yes to all four):** (1) ADR 0057 revisited → [ADR 0060](../adr/0060-property-exploration-lane-unparked.md)
(lane un-parked, still outside qa-test-run); (2) the spec may press the error dialog's OK inside the boundary; (3) build
the network seams for 10868/10888/10935 (done in round 2, below); (4) the decision rows are
in the pilot briefing (`## Assumption decision table`, backup `briefing.md.orig-20261126`, check-briefing ok). PR only
when asked.

## Round 2 (2026-11-26) result

[backtest-results.md](../plans/2026-11-25-formal-integration/backtest-results.md) "2026-11-26 round 2". Built: the
error-dialog OK rule (pressed unless the session-timeout dialog or an earlier OK left the boundary), one-shot in-page
seams on the page's own `PUT api/model/reports/<id>` (`failTemplateUpdate` HTTP 500 / network failure,
`slowTemplateUpdate` 3/5/8 s), INV_ASK and CLICK_DROPPED, the Close path (direct `/edit` start; the boundary adds the
exact Library home with only Back offered; the T3.6 save-question selector never matched and is fixed), seam re-arming
in the replay tool.
- F1: 58 error OKs pressed, none left the boundary; INV_PANELS_STAY broke in 2 episodes (Bombadil now sees the
  BCIN-10869 symptom itself); its replay was cut by a lab outage (01:50–02:12Z, local proxy), inconclusive.
- (Superseded by round 3: not confirmed under the evidence rule.) BCIN-10868, BCIN-10888, BCIN-10935: each CONFIRMED 3/3 with its control holding, **by reduced replays built by hand**
  from the run's class (scratch `output/formal-backtest/r2-reduced/reduce.mjs`, not committed or tested); the raw
  run-window replay of 10868 was 0/3. The 10868 refusal was BCIN-10869's engine error, not the view-filter message.
  No new defect. Live ~2 h 05 min; every batch logged out, fixtures unchanged (by id and dateModified), 0 password hits.
- After the outage the lane's predefined My Reports resolves to a new empty folder; `lane-fixture.mjs inventory` now
  lists the RPT_FORMAL copies by search.
- Checks (merged): vitest 468 files / 4,676 tests; bash run_trace 29, dump_graph 34, run_feature 51, run_tlc 21,
  formal_integration_pbt_run 29; `pbt/check.sh` ok.

Next: automated window reduction in `replay-window.mjs` (so a reduced replay is a mechanical subsequence of the run,
not a hand choice), then T3.7.

## Round 3 (2026-11-26): automated reduction and the evidence rule

Owner: a confirmation may rest on a shortened replay only if the shortening is mechanical. Built
`replay-window.mjs --reduce` (pre-pass, ddmin, 2-of-3 gate with a control, labels CONFIRMED (window) / (auto-reduced) /
(hand window)). Live (05:21–06:37Z, 23 valid sessions): the raw run windows of BCIN-10868 and BCIN-10935 did not
reproduce in fresh sessions (the run's earlier page state is not rebuilt by a 16–24 step window), so ddmin had no
reproducing start; no raw BCIN-10888 window has the seam/x/OK/x/Close shape. Positive control CONFIRMED (window) 3/3,
negative NOT_CONFIRMED. **Evidence now:** BCIN-10869 CONFIRMED (window); BCIN-10870 CONFIRMED (hand window, end set
by --onset); 10868/10888/10935 not confirmed (round-2 hand reductions superseded). The ADR 0060 gate still rests on
BCIN-10869. Next (round 4): anchor rules for INV_RFR_RESETS_UNDO / INV_PANELS_STAY, windows from the last page load,
a new F4 run for 10888 with the fixed OK rule.

## Round 4 (2026-11-26): window rules and from-load windows

Built test-first: rule anchors for INV_RFR_RESETS_UNDO, INV_PANELS_STAY and INV_GONE_STAYS_GONE (`replayAnchors.mjs`;
any anchor rule that finds nothing now fails loudly, no fallback to the onset) and `replay-window.mjs --from-load`
(the window starts after the last page load before the anchor). Live (06:57–09:10Z, 2 h 13 min, no `--onset`, no `--window`):
**BCIN-10870 CONFIRMED (auto-reduced)**: the rule anchor gives the old hand end, and ddmin cut 19 steps to the one
"x" on DMCost111, gate 2/3. BCIN-10869 `--reduce` at the default window: ddmin was misled by a flaky single session
to "x" on Category, so the gate gave NOT_CONFIRMED (auto-reduced) 1/3; it keeps its T3.6 CONFIRMED (window). A new
F4 run produced the BCIN-10888 shape (5 INV_ASK classes, 27 OKs, none left); its from-load window and BCIN-10868's
did not replay. Both start with Close presses that had no effect in the run, and in a fresh session the first one
leaves the editor: NOT_CONFIRMED (window, from-load). BCIN-10935 from-load: 208 steps, not reproduced either, NOT_CONFIRMED (window, from-load). **Evidence now:**
BCIN-10869 CONFIRMED (window), BCIN-10870 CONFIRMED (auto-reduced); 10868/10888/10935 not confirmed. Open question:
should the pre-pass also drop a Close the run proved inert (it stayed on the page, no save question)? See
[backtest-results.md](../plans/2026-11-25-formal-integration/backtest-results.md#2026-11-26-round-4-window-rules-and-from-load-windows).

## Active work

- **Branch:** `feat/formal-integration` (local, not pushed), on top of `feat/r6-pilot-bcin-6386-formal`.
- **Spec:** [SPEC.md](../plans/2026-11-25-formal-integration/SPEC.md); status in [todo.md](../plans/2026-11-25-formal-integration/todo.md).
- **Built (S1–S3, merged):**
  - **S1, model walks:** `node skills/qa-test-plan/scripts/model-walks.mjs <feature-dir> [--all] [--max-steps n]`
    → `model/walks.md`, `formal/walks.json`. Pilot: 30 walks, 150 steps cover all 62 case arrows (`--all`:
    48 walks / 262 steps / 120 arrows), ~20 s (18 s is the TLC dump). Graph I/O now shared in
    `scripts/lib/model/graphIo.mjs`; check-model-coverage unchanged.
  - **S2, trace validation spike:** `check-trace.mjs <feature-dir> <observed.jsonl> [--const K=V]`,
    `trace-from-counterexample.mjs`, `bombadil-observed.mjs`, `references/models/run-trace.sh`,
    `references/models/report-editor/observe-dom.js`. Findings:
    [trace-validation-spike.md](../plans/2026-11-25-formal-integration/trace-validation-spike.md).
  - **S3, Formal tab:** coverage heatmap (old plan at freeze / final vs model plan), walks summary, rule board,
    counterexample storyboard; reader adds `arrow`, `compare`, `walks`, `model` row kinds.
- **Pilot data added (gitignored, primary checkout):** `output/qa-test-plan/BCIN-6386-formal/formal/compare.json`
  (old-plan arrows from r6-comparison §2, hand-derived), `formal/walks.json`, `model/walks.md`,
  `model/XButtonRemoveOnBaseObs.tla`, `model/observe.json`, `formal/traces/*.jsonl`.

## Evidence

- **Final (after the review fixes):** `npx vitest run skills/qa-test-plan skills/harness-scorecard lib/tests`: 446
  files, 4,499 tests pass; bash `run_trace` 29, `dump_graph` 34, `run_feature` 51 pass.
- **Review** (read-only reviewer over the branch diff): no merge blocker, no wrong-ACCEPT path, all new scorecard values
  escaped. Five trace-tooling defects fixed test-first: TLC closing lines swallowed into the last state; non-identifier
  `Next` disjuncts dropped silently (now refused); "violated by the initial state" form (fixture from real TLC 2.19);
  indented multi-line CONSTANTS in `run-trace.sh`; partial viewport grid in the Bombadil fallback (grid now omitted).
  R6 300-state prefix now: grid on 0 lines, accepted in 25 s (6.6 M states); the consume-at-150 copy still rejected at 150.
- Tests (merged branch, before the fixes): `npx vitest run skills/qa-test-plan skills/harness-scorecard lib/tests`: 4,488 tests, one
  failure (spawn budgets of the new CLI tests), fixed in `test(qa-test-plan): give ... budgets`; rerun green.
  Bash: `tests/qa_test_plan_run_trace.sh` 28, `..._dump_graph.sh` 34, `..._run_feature.sh` 51, all pass.
  Scorecard UI tests 998 pass after the rule-board wording fix (test-first).
- Trace checks rerun by the coordinator: GONE witness accepted (4/4, 1.6 s); "A back" mutation rejected at prefix 3.
- Heatmap numbers match r6-comparison: model 62; old plan 19 at freeze / 32 final; both 19 / 25; neither 58 / 51.
- Playwright: `output/playwright/formal-tab/integration/{desktop,mobile}-{light,dark}.png` (S3) and
  `.../integration/zoom/` (coordinator: heatmap, rules, storyboard, walks at 1440×900; heatmap and storyboard at
  390×844 light). No horizontal overflow, no NaN/undefined, no console errors.

## Known limits and follow-ups

- **Walk length:** `--max-steps 20` gives the same 30 walks as 12, so walks are capped by something else, most
  likely the model bound `MaxVer = 3` (each edit makes a definition version). Try a walk-only `--const MaxVer=4`
  (state space grows; peak RSS was 4.4 GB at 229k states).
- **Trace validation:** one model step per observed step; the model has one attribute and one metric, so real
  reports need a matching minimal fixture (F8 in the roadmap) or a unit map; partial observation is weak (the "A
  back" mutation is caught only when Report Objects is observed); a reject can mean a too-small bound.
- **observe-dom.js:** grid zones, REPORT OBJECTS and the /edit screen are justified; undo, retrieval, save-question
  and consumption selectors are **UNVERIFIED** (need a short live session, owner OK). The Bombadil `modelObs`
  snippet (`docs/plans/2026-11-25-formal-integration/pbt/observe-extract.ts`) is not wired into any run.
- **Housekeeping:** ~60 trace run folders under `output/qa-test-plan/models/XButtonRemoveOnBase/` (gitignored). The
  three agent worktrees were removed after the merge; their branches remain.
- The 30-walk list on the tab is long (each walk collapsed, the list not).

## Resume

1. Read ADR 0059 and integration-plan.md; `git status`; rerun the test commands above.
2. Next slices (no shared-environment change): **T1.1** assumption switches + decision table, **T1.2** AC → rule
   lint, **T3.1** fixture catalog (design + inventory records), **T3.2** reachable feature controls in the Bombadil
   spec (mouse move before the chip "x").
3. **T3.5 is approved** (see "Owner approval" above): create the dedicated account, the application and the fixtures,
   then T3.3/T3.4/T3.6 (the known-bug backtest). The gate: at least one replay-confirmed finding among the 8 Will Not
   Fix defects (ADR 0057 revisit).
4. PR only when the owner asks.
