# qa-test-explore todo

- [x] X1 Inputs and run plan: `lib/inputs.mjs` (from a qa-test-run run folder or flags), `lib/runPlan.mjs` (budget, account and URL variable names), `explore.mjs plan`.
- [x] X2 Violation classes and known match: `lib/classes.mjs`, `lib/known.mjs`, `profiles/report-editor/known/{any,tec-l-1183620}.json`, `scripts/list-classes.mjs`.
- [x] X3 Run record and live cap: `lib/record.mjs` (`qa-test-explore-run/v1`), `lib/liveCap.mjs`, stop rule.
  - Proof X1–X3: `npx vitest run skills/qa-test-explore` 8 files, 122 tests pass (RED first per module: missing module, then the engine-refusal signature and the list-classes default). Classes over 11 pilot traces: 130 classes, 7 known (BCIN-10869 engine refusal added after the run), INV_GONE_STAYS_GONE over-splits by object (the replay pick takes one class per property). `tec-l-1183620.json` is empty: Bombadil's `noHttpErrorCodes` reads only the page's own load status, so the documented dossierPersonalView 500s never reach it.
  - Follow-ups: `--from-run` takes the first objects of the run's Test objects table (a run can list lane copies); X5 adds `--report` to pick among them and a REST type check (reports only).
- [x] X4 Profile move and save fence: pilot spec in `profiles/report-editor/spec/` (0b85c1dfb); `SAVE_ON` / `RUN_COPIES` / `RUN_FOLDER` / `RUN_PREFIX` (default off: the pilot's "never Save"); Save only on a run copy or an object a fenced Save As created; Save As saves only through the custom action `xplSaveAs` (run folder shown, boxes unchecked, name `<prefix>_<n>`, else Cancel); no default click while the Save As editor or an overwrite question is up; checks INV_SAVED_CLEAN and INV_SAVE_ROUNDTRIP.
  - Proof: `saveRules.test.mjs` 23 tests (RED: module missing), `pbtAskDropRules.test.mjs` 18 (RED: 6 failing for `onSaved` and the `clean` Close), `tests/qa_test_explore_variant.sh` 12/12 (RED 9 failing), `tests/formal_integration_pbt_run.sh` 30/30, `spec/check.sh` tsc + 5 load checks (new: save-on), vitest `skills/qa-test-explore skills/qa-test-plan skills/harness-scorecard lib/tests` green after bounding two spawns in the X1/X2 tests.
  - Live checks left (X9): the Save As editor readings (Save in row, mojo checkbox state), the `#waitBox` "Saving..." selector, INV_SAVE_ROUNDTRIP's Report Objects read after a Reload.
  - For X5: after Save As the editor URL names the new object, so an explore run's `--allow-url` is the project prefix under the app (the postflight's objects-touched check covers what that widens); `xplSaveAs` has no replay step yet (`traceStep` marks it `skip`), so a class whose window holds a Save As replays without it.
- [x] X4b REST edge: run folder, copies, changed-objects check, deletion under the folder (report-mode app per environment: reuse `APP_FORMAL_BACKTEST_ReportMode` on tec-l-1183620; creation moves to X5 for a new environment).
  - Proof: 7 test files, 79 tests pass (RED: each module missing); offline only. Live checks left for X5/X9: browser logout with the login response's token, folder response shapes, connection-window clock skew.
- [ ] X5 Runner: `explore.mjs run` (preflight, copies, runs, classes, replays under the cap, postflight, STOP); `tests/qa_test_explore_dry.sh`.
- [ ] X6 Loops: `triage` (loop A), `improve` (loop B tuning within bounds, loop C spawn manifest + improver agent), check of the checks.
- [ ] X7 Metrics and scorecard: `explore_run` task-metrics record with steps; scorecard cost and outcome.
- [ ] X8 SKILL.md and README (Core skills row + introduction).
- [ ] X9 Supervised live run on tec-l-1183620 with Save on.
