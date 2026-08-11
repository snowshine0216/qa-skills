# Stage 3 frozen-evidence backtest — final-fix evidence handoff

This is an in-progress Stage 3 evidence record. It is not a stage-closure,
final-gate, independent-review, or `stage-done` record. Do not begin Stage 4
or collect live inputs or measured campaign trials from this handoff.

## Automated evidence available so far

| Gate | Current evidence | Status |
| --- | --- | --- |
| A1 — Campaign unit/integration suite | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` completed with 18 files / 97 tests passed. | PASS |
| A2 — CLI matrix | `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` printed `INPUTS_VALID`. | PASS |
| A3 — No run-all default | The same fixture-only environment with bare `run --campaign golden-backtest-v1` exited 1 and named `--case`, `--lane`, `--trial`, and `--attempt` as required. | PASS |
| A4 — Documentation contract | `npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs` completed with 1 file / 7 tests passed. | PASS |
| A5 — Repository gate | `npm test` completed with 1,644 Vitest files / 19,346 tests passed (1 file and 12 tests skipped), the 12-suite isolation gate, 164 Bats checks, and 13 cleanup checks. | PASS |
| A6 — Diff hygiene | `git diff --cached --check` exited 0 for the final staged implementation/docs wave and again for the staged evidence report. | PASS |

## Eyeball evidence available so far

| Gate | Evidence | Inspection result |
| --- | --- | --- |
| E1 — Fixture campaign report | [`preliminary.md`](../../output/plan-quality/golden-backtest-v1-fixture/reports/preliminary.md) | Available from the fixture-only campaign; it separates exact and semantic evidence and labels invalid/disagreement rows. It is not a measured QPO plan. |
| E2 — Benchmark map desktop/mobile | [`plan-quality-desktop.png`](../../output/playwright/benchmark-map/plan-quality-desktop.png) and [`plan-quality-mobile.png`](../../output/playwright/benchmark-map/plan-quality-mobile.png) | Opened and inspected after local Playwright capture at 1280px and 390px. `plan-quality` is visible with `GREEN · approval pending`; no overlap or clipping remains. |

## Documentation boundary delivered

- [`plan-quality README`](../../skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md)
  now documents the production-default front door, fixture opt-in, exact
  same-attempt flow, output tree, stop/recovery behavior, metrics, scopes, and
  invalid or unscored handling.
- [`SKILL.md`](../../skills/qa-plan-orchestrator/SKILL.md) keeps the
  frozen-evidence contract generic and links campaign details out to the
  benchmark documentation.
- [`BENCHMARKS.md`](../../skills/qa-plan-orchestrator/docs/BENCHMARKS.md) and
  [`benchmark-map.html`](../../skills/qa-plan-orchestrator/docs/benchmark-map.html)
  add the plan-quality suite once with `GREEN · approval pending`.

## Required continuation

1. Preserve the final scoped independent-review verdict (`CLEAN`) and stop at `STAGE-3-REVIEW`; this is not Stage 4 authorization.
2. Do not treat this documentation status as a measured campaign score or
   approval to advance to Stage 4.
3. Preserve the explicit M7 source gap: authorized canonical Figma URLs remain
   required before the affected Stage 4 captures can be frozen.
