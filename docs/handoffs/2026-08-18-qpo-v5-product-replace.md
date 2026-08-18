# Handoff — Production generator substitution

## Goal

Ship Production generator substitution: a live `qa-plan-orchestrator` run uses Dynamic-template-v5 as the default plan generator, with an operator feature flag that selects the Current QPO pipeline instead.

Canonical map: [Production generator substitution](../../.scratch/qpo-v5-product-replace/map.md).
Implementation plan: [2026-08-18-qpo-v5-product-replace](../superpowers/plans/2026-08-18-qpo-v5-product-replace.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-18-qpo-v5-product-replace.md`
- Just closed: **Stage 1 — Flag contract and generator stamp** (PR https://github.com/xuyin_mstr/qa-skills/pull/740, squashed into `wayfinder/qpo-v5-product-replace` as `2ea315df`)
- Next: **Stage 2 — Generator-selected sequence** (implemented on this branch, rebased onto integration; close with `/stage-done`)
  - Milestone: `run.sh` with stamp `comprehensive` still executes the fourteen-stage Current QPO order (only 4c conditional); stamp `simplified` executes `0 → 0.5 → 1 → 2 → 2.5 →` v5 phase ids `→ 4.5 → 5b → 7` and never calls 3 / 4a / 4c / 4b / 5a / 6; `TRACE_PIPELINE` / SKILL.md phase table / `phaseOrderContract` are generator-aware; v5 phases halt `HALT_V5_GENERATE_NOT_WIRED` until Stage 3.
- Remaining after that: Stage 3 — live snapshot and v5 wrap; Stage 4 — 5b, sidecar, and Phase 7 consume; Stage 5 — frozen-evidence, dashboard, operator loop docs.
- Integration branch: `wayfinder/qpo-v5-product-replace` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)

## Branch + PR

- Integration: `wayfinder/qpo-v5-product-replace` @ `fd57fdb8` (Stage 1 squash `2ea315df` plus Stage 1 handoff)
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/740 (MERGED, squash)
- Stage 2 branch: `wayfinder/qpo-v5-product-replace-s2` (rebased onto integration)
- Do not implement on `wayfinder/qpo-v5-frozen-replay`.

## Environment & ports

- Comparison board (replay evidence): from repo root, `python3 -m http.server 8765`, then http://127.0.0.1:8765/docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/
- Replay scores (durable, not in git): `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Consult: `CONTEXT.md`, replacement-boundary spec, implementation plan, `skills/qa-plan-orchestrator/SKILL.md`, Dynamic-template-v5 README, v5 final-report, go-no-go, `.scratch/qpo-v5-product-replace/`

## Done (with evidence)

- [x] Destination named; map + tickets 01–11; replacement-boundary spec
- [x] Implementation plan — `docs/superpowers/plans/2026-08-18-qpo-v5-product-replace.md`
- [x] Stage 1 — Flag contract and generator stamp
  - Merge: `2ea315df` (PR #740)
  - A1: `npx vitest run` generatorEnv + applyGeneratorStamp — 20 passed, exit 0
  - A2: cliOptionParity — 8 passed, exit 0
  - A3: stateRoundTrip + backtestCutoffEnv — 11 passed, exit 0
  - A4: generatorEnv.mjs 98 lines, applyGeneratorStamp.mjs 45 lines (both ≤ 200)
  - E1 confirmed: `docs/superpowers/plans/evidence/qpo-v5-product-replace/s1-flag-docs.md`
  - Hook fix on the way out: `runShGeneratorFlag` its now use `{ timeout: 70_000 }` so pre-push spawn-timeout-budget passes
- [x] Stage 2 implementation (not yet merged): generator-selected `run_phase` sequence; E1 at `docs/superpowers/plans/evidence/qpo-v5-product-replace/s2-phase-tables.md`

## Remaining (ordered)

1. `/stage-done` Stage 2 from `wayfinder/qpo-v5-product-replace-s2` (E1 already confirmed: `s2-phase-tables.md`).
2. Stage 3 wrap recorded v5 into the production `runDir`.
3. Stage 4 consume (5b / no sidecar / Phase 7).
4. Stage 5 frozen-evidence + dashboard + operator-loop docs.
5. Post-ship matcher/draft retune is a later effort.

## Deviations

- Ticket 19 on the replay map said replacement-boundary graduates only on go / go-with-caveat. Operator overrode the scored no-go. Replay bars unchanged.
- Stage 1 intermediate on integration: both tokens still execute the fourteen-stage loop until Stage 2 merges.
- Pre-push refused the first s1 push because `runShGeneratorFlag` used `BASH_TIMEOUT_MS` (60s) against the 35s default vitest budget. Raised those two `it` budgets to 70s (same pattern as `runShPhaseLogs.test.mjs`).
- Stage 2: default `isPhasePast` uses `PHASE_ORDER_UNION` so a `--resume` after 4.5 skips v5 generate.

## Awaiting human confirmation

- none (Stage 2 E1 already confirmed: `docs/superpowers/plans/evidence/qpo-v5-product-replace/s2-phase-tables.md`)

## Gotchas & landmines

- Say **Dynamic-template-v5**, never “dynamic workflow”. Say **Current QPO pipeline**, never “legacy workflow”. Tokens are `simplified` / `comprehensive`.
- Do not copy `--as-of` env wipe for `FQPO_GENERATOR`.
- Do not add `generator` to `defaultTask` / `defaultRun`.
- Stamp check runs at the `run.sh` front door (Phase 0 is skipped on `--resume`).
- First entry = `current_phase` null. Unstamped in-flight = `current_phase` set and no stamp. Unstamped refuse needs **CLI** `--generator comprehensive`.
- Flag docs: tokens only, no Replay/BCVE score text.
- Do not mint a fake `qpo-binding.json`. Do not skip 3–6 by jumping `current_phase`.
- `isPhasePast` default on Stage 2 is `PHASE_ORDER_UNION` (v5 between 2.5 and 3). Do not revert it to comprehensive-only or `--resume` after 4.5 re-opens v5.
- v5 `run_phase` ids halt `HALT_V5_GENERATE_NOT_WIRED` until Stage 3.
- Durable output lives on the primary checkout `output/` tree.
- Pre-push runs four core suites (~1 min). Spawn tests that import `BASH_TIMEOUT_MS` need a 70s `it` budget.

## Next command to run

```
# On wayfinder/qpo-v5-product-replace-s2 after rebase onto integration:
# /stage-done for Stage 2
```
