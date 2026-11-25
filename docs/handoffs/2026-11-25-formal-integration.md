# Handoff: formal integration, tools built, direction recorded (2026-11-25)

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
