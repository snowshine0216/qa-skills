# Plan: formal coverage, measured and scalable

Specs: [capability map](capability-map.md) (approved), [base-registry](SPEC-base-registry.md),
[formal-records](SPEC-formal-records.md), [plan-stage-trace](SPEC-plan-stage-trace.md) (approved 2026-11-24).
Branch `feat/qa-formal-coverage-r6`. Tasks: [todo.md](todo.md).

## Order and why

1. **base-registry** first: the pilot's freeze records base hashes, and formal-records needs the surface id.
2. **formal-records** and **plan-stage-trace** in parallel. They touch different files: qa-test-plan scripts and
   the model tools for one; `lib/run-trace`, harness-scorecard usage and SKILL.md for the other.
3. Specs for **r6-pilot** and **scorecard-formal-tab** (owner review), then both, with the tab built on fixtures.
4. Verify the tab on the pilot's real data (desktop and mobile Playwright), then review personas, then a PR.

## Slices (each: RED → GREEN → refactor → commit)

| Slice | Module | Verify |
|---|---|---|
| S1 registry core: pure parse, resolve and check, plus `check-base-registry.mjs` | base-registry | vitest registry + CLI smoke |
| S2 move the base to `report-editor/`; tools resolve by EXTENDS; freeze records surface and contract | base-registry | bash suites (fake and `RUN_TLC=1`); base, B3, c1–c3 identical before and after |
| S3 backlog seeded; loop and adding-a-surface docs; links fixed | base-registry | `check-base-registry` passes and fails on crafted breaks; link grep |
| S4 TLC `run.json` + `runs.jsonl` | formal-records | parser on real outputs; `RUN_TLC=1` counts equal `tlc.out` |
| S5 `coverage.json` + Results table check | formal-records | with-model fixture fails without the row, passes with it |
| S6 `pbt-summary.mjs` + D6 import | formal-records | 4 summaries match measure/results.md; secret test |
| S7 `stage.mjs` CLI + qa-test-plan step list + SKILL.md paragraph | plan-stage-trace | CLI smoke; skillBudget green |
| S8 run-cost config + step view + fixture split | plan-stage-trace | real `runSteps` path splits steps; gate wait counted |

## Risks

- **c1 memory.** The c1 port needs about 4.5 GB and a minute. Run it once before and once after the move, not on
  every test.
- **Relative links.** The move goes one folder deeper and breaks links to `docs/plans`. Fix them with a grep check
  in S3.
- **SKILL.md budget.** The skillBudget test pins the support links; S7 adds prose only, no new link.
