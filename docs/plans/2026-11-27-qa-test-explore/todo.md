# qa-test-explore todo

- [ ] X1 Inputs and run plan: `lib/inputs.mjs` (from a qa-test-run run folder or flags), `lib/runPlan.mjs` (budget, account and URL variable names), `explore.mjs plan`.
- [ ] X2 Violation classes and known match: `lib/classes.mjs`, `lib/known.mjs`, `profiles/report-editor/known/{any,tec-l-1183620}.json`, `scripts/list-classes.mjs`.
- [ ] X3 Run record and live cap: `lib/record.mjs` (`qa-test-explore-run/v1`), `lib/liveCap.mjs`, stop rule.
- [ ] X4 Profile move and save fence: pilot spec into `profiles/report-editor/`; Save on a run copy, Save As into the run folder only; checks "Close asks nothing after Save" and "reopen shows the saved units", each able to fail; pilot checks green.
- [ ] X4b REST edge: run folder, copies, changed-objects check, deletion under the folder, report-mode app per environment.
- [ ] X5 Runner: `explore.mjs run` (preflight, copies, runs, classes, replays under the cap, postflight, STOP); `tests/qa_test_explore_dry.sh`.
- [ ] X6 Loops: `triage` (loop A), `improve` (loop B tuning within bounds, loop C spawn manifest + improver agent), check of the checks.
- [ ] X7 Metrics and scorecard: `explore_run` task-metrics record with steps; scorecard cost and outcome.
- [ ] X8 SKILL.md and README (Core skills row + introduction).
- [ ] X9 Supervised live run on tec-l-1183620 with Save on.
