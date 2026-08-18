# Handoff — Production generator substitution

## Goal

Ship Production generator substitution: a live `qa-plan-orchestrator` run uses Dynamic-template-v5 as the default plan generator, with an operator feature flag that selects the Current QPO pipeline instead.

Canonical map: [Production generator substitution](../../.scratch/qpo-v5-product-replace/map.md).
Implementation plan: [2026-08-18-qpo-v5-product-replace](../superpowers/plans/2026-08-18-qpo-v5-product-replace.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-18-qpo-v5-product-replace.md`
- Just closed: **Stage 5 — Frozen-evidence, dashboard, operator loop docs** (PR https://github.com/xuyin_mstr/qa-skills/pull/745, squashed into `wayfinder/qpo-v5-product-replace` as `9716db31`)
- Next: none in this plan. Do not PR the integration branch to `m2021` until the operator asks.
- Remaining after that: none
- Integration branch: `wayfinder/qpo-v5-product-replace` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)

## Branch + PR

- Integration: `wayfinder/qpo-v5-product-replace` @ `9716db31`
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/740 (MERGED, squash `2ea315df`)
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/741 (MERGED, squash `c5288a2c`)
- Stage 3 PR: https://github.com/xuyin_mstr/qa-skills/pull/743 (MERGED, squash `a420bf2a`)
- Stage 4 PR: https://github.com/xuyin_mstr/qa-skills/pull/744 (MERGED, squash `b1757280`)
- Stage 5 PR: https://github.com/xuyin_mstr/qa-skills/pull/745 (MERGED, squash `9716db31`)
- Do not implement on `wayfinder/qpo-v5-frozen-replay`.

## Environment & ports

- Comparison board (replay evidence): from repo root, `python3 -m http.server 8765`, then http://127.0.0.1:8765/docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/
- Replay scores (durable, not in git): `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Durable live QPO output: primary checkout `output/qa-plan-orchestrator/` — worktree `output/` is disposable
- Consult: `CONTEXT.md`, replacement-boundary spec, implementation plan, `skills/qa-plan-orchestrator/SKILL.md`, Dynamic-template-v5 README, v5 final-report, go-no-go, `.scratch/qpo-v5-product-replace/`
- This origin's fetch refspec is `+refs/heads/main:refs/remotes/origin/main` only. `gh pr create` needs `--head <branch>`. After merge, update the local integration branch with `git pull origin wayfinder/qpo-v5-product-replace` (plain `git pull` will not see the wayfinder ref).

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
- [x] Stage 2 — Generator-selected sequence
  - Merge: `c5288a2c` (PR #741)
  - Rebase: `wayfinder/qpo-v5-product-replace-s2` onto integration from `3ea0f91a` (handoff conflict resolved; feature commit `34f9c24f`)
  - A1: `npx vitest run skills/qa-plan-orchestrator/scripts/test/workflowState/phaseOrderContract.test.mjs skills/qa-plan-orchestrator/scripts/test/workflowState/phasePipeline.test.mjs skills/qa-plan-orchestrator/scripts/test/docs/phaseLegend.test.mjs` — 3 files, 37 passed, exit 0
  - A2: `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/simplifiedSequence.test.mjs` — 1 file, 14 passed, exit 0; v5 ids throw `HALT_V5_GENERATE_NOT_WIRED`; comprehensive still routes 3/4a/4c/4b/5a/6
  - E1 confirmed: `docs/superpowers/plans/evidence/qpo-v5-product-replace/s2-phase-tables.md`
  - Pre-push core suites: 2610 passed, exit 0
- [x] Stage 3 — Live snapshot and v5 wrap
  - Merge: `a420bf2a` (PR #743)
  - A1: `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/preparation.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/run.test.mjs skills/qa-plan-orchestrator/benchmarks/ablation-v4/test/sourceSnapshot.test.mjs` — 3 files, 14 passed, exit 0
  - A2: `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/requestedSnapshotFamilies.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/liveSnapshotPrepare.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/v5Wrap.test.mjs` — 3 files, 19 passed, exit 0; requested-only jira+github succeeds; missing jira/github fail closed; xf/wiki miss at prepare ok; production `requests[]` envelopes; blocking-gaps draft dispatches review; no live verify/compare
  - E1 confirmed: `docs/superpowers/plans/evidence/qpo-v5-product-replace/s3-wrap-tree.md`
  - Pre-push core suites: 2610 passed, exit 0
- [x] Stage 4 — 5b, sidecar, and Phase 7 consume
  - Merge: `b1757280` (PR #744)
  - A1: `npx vitest run` generator-aware 5b / `executionContractEmission` / Phase 7 promotion tests — 10 files, 109 passed, exit 0; simplified 5b does not require 5a cert or ledger; simplified emit is null; comprehensive emit unchanged; Phase 7 promotes a 5b or 4.5 draft to a headered final
  - E1 confirmed: `docs/superpowers/plans/evidence/qpo-v5-product-replace/s4-final-header.md`
  - Pre-push core suites: 2610 passed, exit 0
- [x] Stage 5 — Frozen-evidence, dashboard, operator loop docs
  - Merge: `9716db31` (PR #745)
  - A1: `npx vitest run` frozenGeneratorStamp + phaseAdapters + skillRegistry + qpoReservedPipeline + runReportCli + cliOptionParity + qpoInvocation + exactAttemptReader — 8 files, 146 passed, exit 0; frozen bind does not force `comprehensive`; simplified reserved set excludes 3/4a/4c/4b/5a/6 and includes v5 stages; no recorded `next`/`complete`/`verify` in Orchestrator Loop
  - E1 confirmed: `docs/superpowers/plans/evidence/qpo-v5-product-replace/s5-operator-loop.md` (HTTP dashboard page not screenshotted; operator accepted legend source + fixture reserved rows)
  - Pre-push core suites: 2618 passed, exit 0

## Remaining (ordered)

1. Do not PR `wayfinder/qpo-v5-product-replace` to `m2021` until the operator asks.
2. Post-ship matcher/draft retune is a later effort.

## Deviations

- Ticket 19 on the replay map said replacement-boundary graduates only on go / go-with-caveat. Operator overrode the scored no-go. Replay bars unchanged.
- Pre-push refused the first s1 push because `runShGeneratorFlag` used `BASH_TIMEOUT_MS` (60s) against the 35s default vitest budget. Those two `it` budgets are 70s.
- Stage 2: default `isPhasePast` uses `PHASE_ORDER_UNION` (v5 between 2.5 and 3) so a `--resume` after 4.5 skips v5 generate. Required by the plan; do not revert.
- Stage 2: the `TRACE_PIPELINE` export stays the comprehensive 14 so the production dashboard default does not silently grow. Generator-aware reserved set is `tracePipelineFor(stamp)`. Stage 5 switched dashboard completeness to that helper via `pipelineForRun`.
- Stage 3: `run.sh` gates v5-review / v5-refactor like 4c (`nextV5Action.mjs`). `phaseOrderContract` now allows those two nested conditionals on the simplified arm. Do not swallow that CLI (`2>/dev/null || true` skips a needed review).
- Stage 3: recorded `dispatchNext` still writes `analyze.manifest.json` / `draft.manifest.json` beside the production `.orch-*` envelopes. Operator-facing `SPAWN_MANIFEST:` is the `.orch-*` `requests[]` file.
- Stage 3: `prepareExperiment({ existingRunDir })` merges recorded `experiment` metadata into production `run.json` (budget/SHA for `dispatchNext`) without replacing production fields. Do not treat that as a `task.json` / `run.json` replace.
- Stage 3 plan listed `contracts.mjs`; required-family optionality landed on `sourceSnapshot.mjs` instead. Omitted args still use `REQUIRED_SOURCE_FAMILIES`.
- Stage 4: `executionContractEmission.mjs` was already 200 lines. Parity helpers moved to `executionContractParity.mjs`; stamp skip helpers to `simplifiedSkip.mjs` / `phase5FoundationGate.mjs`; 5b prompt wiring to `phase5bReviewContext.mjs`.
- Stage 4: refine twin passes `task: state.task` into `prepareExecutionContract`. When `task` is omitted the I/O edge still reads `task.json`. Missing/unknown stamp still does not infer `simplified`.
- Stage 4 spawn/postValidate still resolve a phase5a draft path then skip the foundation gate on `simplified`. That is leftover 5a coupling, not a fake cert.
- Stage 5: frozen bind was not rewritten. Composition of `bindFrozenEvidence` + `applyGeneratorStamp` proved bind leaves `current_phase` null and writes no `generator`; default after bind is still `simplified`.
- Stage 5: `SKILL.md` Orchestrator Loop was not rewritten. `cliOptionParity` now slices that section and forbids recorded `` `next` `` / `` `complete` `` / `` `verify` `` and `run.mjs`.
- Stage 5: `buildQpoCommand` now passes `--generator comprehensive` so golden-backtest-v1 stays Current QPO after a fresh frozen bind. Evaluate still fail-closes without a real `qpo-binding.json`. Campaign frozen-inputs otherwise untouched.
- Stage 5: `runReportCli` writes the same stamp-aware reserved set as dashboard `pipelineForRun`, so committed `run_report.json` and recompute agree. `productionQpoRuntime.mjs` still uses `TRACE_PIPELINE`.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Say **Dynamic-template-v5**, never “dynamic workflow”. Say **Current QPO pipeline**, never “legacy workflow”. Tokens are `simplified` / `comprehensive`.
- Do not copy `--as-of` env wipe for `FQPO_GENERATOR`.
- Do not add `generator` to `defaultTask` / `defaultRun`.
- Stamp check runs at the `run.sh` front door (Phase 0 is skipped on `--resume`).
- Sequence branch after Phase 2.5 reads the **stamp** on `task.json`, never live env. Unknown/missing stamp → comprehensive (do not infer `simplified`).
- Do not skip 3–6 by jumping `current_phase`.
- Do not mint a fake `qpo-binding.json`.
- `isPhasePast` default is `PHASE_ORDER_UNION`. Do not revert it to comprehensive-only or `--resume` after 4.5 re-opens v5.
- v5 wrap is live: `sourceRunDir` = live `runDir`. Compute snapshot SHA; never use the BCIN default SHA on a live key. Merge bind files into the existing run. Do not replace `task.json` / `run.json`. Do not `refreshReport` with `V5_PIPELINE`. Do not call live `verify` / `compare`. After last `complete`, alias draft to `drafts/qa_plan_phase4b_r1.md` and stamp `latest_draft_path` / `latest_draft_phase: 'phase4b'`. Do not leave the only copy at root `qa_plan_final.md`.
- Requested-only (ticket 10): jira + github always; confluence only if design was ingested; figma only if `--figma-url` / `--figma-frames-dir`; wiki miss allowed; xf **not** required at prepare. Fail closed on missing required family. No Lock witness. No auto-`comprehensive`.
- Omitted recorded-harness args must still require six families and the BCIN default tree.
- `nextV5Action.mjs` must fail the run on CLI error. Empty `V5_NEXT` skips review/refactor (correct only when next is `complete`).
- Stage 4 (now live): generator-aware 5b previous draft is the Phase 4.5 draft; skip `assertPhase5FoundationReady` / 5a-named prompt inputs on `simplified`. Do **not** mint a fake 5a draft, fake foundation cert, or fake `coverage_ledger`. `prepareExecutionContract` returns null when `task.generator === 'simplified'`. Do not emit a stub sidecar.
- Stage 5 (now live): dashboard completeness uses `tracePipelineFor(stamp)` via `pipelineForRun`. `TRACE_PIPELINE` stays the comprehensive 14 default. Simplified reserved set excludes 3/4a/4c/4b/5a/6 and includes v5 stages. Operator loop must not document recorded `next` / `complete` / `verify`. Frozen bind must not force `comprehensive`. Golden-backtest-v1 still needs a real Current QPO `qpo-binding.json` and must pass `--generator comprehensive`.
- Durable output lives on the primary checkout `output/` tree.
- Pre-push runs four core suites (~1 min). Spawn tests that import `BASH_TIMEOUT_MS` need a 70s `it` budget.
- Origin fetch tracks only `main`. Push works; `gh pr create` needs `--head`. Do not `git config` a broader fetch.

## Next command to run

```
# Plan stages are closed. Do not PR wayfinder/qpo-v5-product-replace to m2021 until the operator asks.
```
