# Item 004 — implementation notes / deviations

- **Task 8 (AC6 wiring test, manifest-exclusion assertion):** the plan's literal test asserted
  `expect(task).not.toContain('Sort Rows > metric data type > Integer')` over the WHOLE filled task
  string. That assertion can never pass regardless of correct residual filtering: the rubric's
  pre-existing `## Inputs` documentation (`goldenOracle.md` line 11 — NOT part of this item's
  additive edit) illustrates path-qualified DISTINCTNESS with that exact literal example string
  ("Sort Rows > metric data type > Integer" vs "Sort Columns > Sort by metric > metric data type >
  Integer"), so the substring is always present in every filled rubric. Fix: a local
  `goldenLeavesInTask(task)` helper extracts and JSON-parses the actual `{{golden_leaves}}` payload
  (the segment between `GOLDEN_LEAVES: ` and ` — each entry`) and the absence/presence assertions
  run against that parsed array — which is a STRONGER check (exact leaf membership in the real
  judge input, not substring luck). Conservative — test-only change; the implementation is exactly
  the plan's; the filtering behavior asserted is unchanged and verified end-to-end.

- **Task 9 (`npm test` exit-code nuance, pre-existing):** the plan's expectation "the full vitest +
  bash suite passes green" runs through `npm test` = `test:vitest && test:bash && test:bash:cleanup`.
  The vitest step reports **683 files / 6555 tests, 0 failed** but exits 1 because of the known
  `[vitest-worker]: Timeout calling "onTaskUpdate"` unhandled-error NOISE (explicitly tolerated by
  the dispatch contract), so the chained bash steps never execute inside `npm test`. Verified
  separately: `npm run test:bash` → 83/83 bats ok; `npm run test:bash:cleanup` → 13 passed,
  0 failed. Pre-existing harness behavior, not introduced by this item; the binding criterion-10
  requirement ("the vitest portion must be fully green", plan Task 9 Step 3) is met with 0 failed
  tests.

- **Task 9 (concurrent-run flakes, environmental only):** two extra `npm run test:vitest`
  verification runs launched CONCURRENTLY with the main suite showed 1–2 timeout failures in
  `skills/qa-plan-gap-miner` bash-spawning tests (`run.help.test.mjs`, `run.missingFindings.test.mjs`,
  30s+/10s+ timeouts) — the exact CPU-saturation spawnSync condition the repo's own
  `vitest.config.js` maxThreads comment warns about. Both files pass in ~5s when run in isolation,
  and the clean solo full-suite run passed 6555/6555. No relation to item 004 (which touches only
  the golden-oracle benchmark scorer); no code change made for this.

- **Environment note:** ambient node is v25.8.1 (≥ 22, per repo "Prefer Node 25+ when available");
  `nvm use 22` (v22.22.2) was also verified available. No separate `package.json` exists under
  `benchmarks/qa-plan-v2`, so only the worktree root and `skills/qa-plan-orchestrator/` needed
  `npm install`.

- **Ledger location:** `.superpowers/sdd/progress.md` was maintained per task as instructed but is
  gitignored in this repo (verified with `git check-ignore`), so it is not part of any commit —
  matching items 001–003, whose ledgers are likewise absent from history.

No other deviations. The rubric diff is exactly one added `## Inputs` line (diff-reviewed per
criterion 9 / RD-Q1); Rules 1/2/3 and the Output block are byte-identical; `rubric_version` stays
`v3`; goldens and calibration fixtures untouched; all matchers pure (no I/O); every authored file
NUL-guarded to 0 before each of the 8 implementation commits.

## Orchestrator triage (2026-07-13)

- Task 8/AC6 assertion scoping → triage: accepted — plan's whole-text .not.toContain was unsatisfiable (rubric prose contains the example leaf); the parsed-payload assertion is strictly stronger.
- npm test chain stopping after vitest exit-1 noise → triage: accepted — bash suites verified separately, green; environmental, not a diff issue.
- Gitignored ledger → triage: accepted — matches items 001–003 convention.

## Fix round 1 (ship reviews)

Work order: `docs/2026-07-13-parity-recall-fix/items/004-ship-blocked.md` (ship steps 8+9, 2026-07-13).
One commit per finding, TDD red-first for findings 1–5 (finding 6 is a pin — green by design, it
documents already-correct behavior and guards it against binding-set regressions; finding 7 is
docs-only). Rubric file untouched this round (finding 5's self-check is code-side in `fillRubric`).

- **Finding 1 (P0, dd78e6fd) — multiset credit/residual accounting.** `unionCredits` gained the
  golden multiset as its first argument and now keeps up to occurrence-count records per leaf text
  (first wins); `filterResidual` consumes exactly one occurrence per credit record. A duplicate-text
  golden leaf can no longer vanish from both lanes; `leafCountMismatch === true` now also emits
  `GOLDEN_ORACLE_LEAF_COUNT_MISMATCH` via console.error at the I/O edge. Signature change is
  intra-module only (no external callers; grep-verified).
- **Finding 2 (P0, e4975fdd) — depth-agnostic binding over full ancestor chains.**
  `computeRepeatedBranches` keys each segment by its full normalized ancestor chain, not its
  immediate parent. Regression pinned on real leaves 4-6/39-41 (`both attr and metric in col`
  repeated under both axes with the same immediate parent): a suffix-less declaration now refuses
  all 6. Deviation from item-004 baseline tests: the two `not.toContain('integer')` assertions were
  intentionally FLIPPED/replaced — under full-chain contexts value names like `integer` are now
  (safely, RD-Q8) flagged binding; the single-context probes are `attribute` (fixture) /
  `derived attribute` (real golden).
- **Finding 3 (P0, 271f1f87) — judge ∩ residual.** New pure `intersectJudgeVerdicts` drops verdicts
  not in the residual multiset; drops are recorded as `droppedJudgeVerdicts: {count, leaves}` in the
  bundle (null when pending) and warned via `GOLDEN_ORACLE_OUT_OF_RESIDUAL_VERDICTS`. Stray-echo
  wiring test proves no double-count in `combined`.
- **Finding 4 (P1, 211decdf) — Iterates parse accounting.** New pure `accountIteratesLines` records
  `{iterates_lines_seen, parsed, rejected: [verbatim lines]}` as `iteratesAccounting` in BOTH pending
  and completed bundles; rejects warn via `GOLDEN_ORACLE_REJECTED_ITERATES_LINES`. The grammar regex
  is hoisted to a shared const so parser and accounting cannot drift.
- **Finding 5 (Note, 588edf83) — fillRubric self-check.** After the 4 replaces, any surviving
  `{{token}}` throws `GOLDEN_ORACLE_UNFILLED_PLACEHOLDER: {{token}}`. Code-side only; the rubric file
  is byte-untouched this round.
- **Finding 6 (Note, 9fec6f32) — multi-form pin.** Real-golden test naming
  `Sort Columns [F] > Sort by attr > multi-form > library` / `> developer`: a suffix-less multi-form
  declaration is always refused and both leaves always stay in the residual for the judge.
- **Finding 7 (accepted by design, 363fd7f7) — ADR 0022 amendment.** Documents the
  Iterates-as-execution-contract trust model (ADR 0018 semantics), that the replaced judge-only path
  had the identical trust model for prose scenarios, and the authoring-side bounds (G2
  steps-identical rule + per-candidate audit, phase-6 per-value proof, 5a challenge). No code change.

Verification after the round: golden-oracle suite (9 files incl. rubricV3/calibration/rule3Fixture
drift guards + phase4Contract.matrix) 112/112; full `npm run test:vitest` from the worktree root
683 files / 6568 tests, 0 failed (known [vitest-worker] onTaskUpdate noise only, exit-code caveat
unchanged from the base round); `npm run test:bash` 83/83 ok; cleanup 13/13 passed.
