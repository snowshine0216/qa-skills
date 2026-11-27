# qa-test-explore todo

- [x] X1 Inputs and run plan: `lib/inputs.mjs` (from a qa-test-run run folder or flags), `lib/runPlan.mjs` (budget, account and URL variable names), `explore.mjs plan`.
- [x] X2 Violation classes and known match: `lib/classes.mjs`, `lib/known.mjs`, `profiles/report-editor/known/{any,tec-l-1183620}.json`, `scripts/list-classes.mjs`.
- [x] X3 Run record and live cap: `lib/record.mjs` (`qa-test-explore-run/v1`), `lib/liveCap.mjs`, stop rule.
  - Proof X1–X3: `npx vitest run skills/qa-test-explore` 8 files, 122 tests pass (RED first per module: missing module, then the engine-refusal signature and the list-classes default). Classes over 11 pilot traces: 130 classes, 7 known (BCIN-10869 engine refusal added after the run), INV_GONE_STAYS_GONE over-splits by object (the replay pick takes one class per property). `tec-l-1183620.json` is empty: Bombadil's `noHttpErrorCodes` reads only the page's own load status, so the documented dossierPersonalView 500s never reach it.
  - Follow-ups: `--from-run` takes the first objects of the run's Test objects table (a run can list lane copies); X5 adds `--report` to pick among them and a REST type check (reports only).
- [ ] X4 Profile move and save fence: pilot spec into `profiles/report-editor/`; Save on a run copy, Save As into the run folder only; checks "Close asks nothing after Save" and "reopen shows the saved units", each able to fail; pilot checks green.
- [x] X4b REST edge: run folder, copies, changed-objects check, deletion under the folder (report-mode app per environment: reuse `APP_FORMAL_BACKTEST_ReportMode` on tec-l-1183620; creation moves to X5 for a new environment).
  - Proof: 7 test files, 79 tests pass (RED: each module missing); offline only. Live checks left for X5/X9: browser logout with the login response's token, folder response shapes, connection-window clock skew.
- [ ] X5 Runner: `explore.mjs run` (preflight, copies, runs, classes, replays under the cap, postflight, STOP); `tests/qa_test_explore_dry.sh`.
- [ ] X6 Loops: `triage` (loop A), `improve` (loop B tuning within bounds, loop C spawn manifest + improver agent), check of the checks.
- [ ] X7 Metrics and scorecard: `explore_run` task-metrics record with steps; scorecard cost and outcome.
- [ ] X8 SKILL.md and README (Core skills row + introduction).
- [ ] X9 Supervised live run on tec-l-1183620 with Save on.
