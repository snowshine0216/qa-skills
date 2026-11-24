# Handoff: formal coverage, Phase 1B base model and D6 measurement (2026-11-24)

Supersedes [2026-11-23-formal-coverage-phase0.md](2026-11-23-formal-coverage-phase0.md).

## Active work

- Goal: set up a shared base model of the Library report working instance, check it with a blind backtest, and
  measure the Bombadil property lane (owner decisions D5 and D6, accepted 2026-11-24).
- Plan: [../plans/2026-11-23-qa-test-plan-run-formal-coverage.md](../plans/2026-11-23-qa-test-plan-run-formal-coverage.md)
  (Phase 1B, M1–M4, Phase 1R). Work folder:
  [../plans/2026-11-24-formal-coverage-base-model/](../plans/2026-11-24-formal-coverage-base-model/).
- ADRs: 0056 Superseded by 0058; 0057 Accepted (measurement recorded); **0058 Accepted** 2026-11-24 (D7): adopt the
  base model for stateful report features in `qa-test-plan`, after base-contract fixes.
- Branches: all merged to `main` on 2026-11-24: PR #1259 (R1–R3 plus the earlier Phase 1B commits), PR #1260 (R4)
  and PR #1261 (R5). Start R6 on a new branch from `origin/main`.
- **R1 done** (2026-11-24): [r1-results.md](../plans/2026-11-24-formal-coverage-base-model/r1-results.md). Base contract
  version R1 in [README.md](../../skills/qa-test-plan/references/models/README.md).
- **R2 done** (2026-11-24): the base lives in
  [skills/qa-test-plan/references/models/](../../skills/qa-test-plan/references/models/README.md) with its probe
  rerun list; `docs/plans/2026-11-24-formal-coverage-base-model/model/` is a stub. Tests:
  `bash tests/qa_test_plan_run_feature.sh` (add `RUN_TLC=1` to also run B3).
- **R3 done** (2026-11-24): `node skills/qa-test-plan/scripts/check-model-coverage.mjs <feature-dir> [--list]`; how it works
  and its cost are in the models README, "Coverage check". Open for R4/R5: a 199-arrow table (c1) is real authoring
  work; the views decide arrow granularity, so view wording matters (B3's DE-editor label hides an existing unsaved
  DE). INV_n-to-case mapping and retired-TC checks (old T1.1) are not in R3; R5 did not add them; they are still open (decide in R6 or Phase 3 whether the freeze or the check needs them).
- **R4 done** (2026-11-24): [behavior-model.md](../../skills/qa-test-plan/references/behavior-model.md). With it (owner
  request): `run-feature.sh` and `dump-graph.sh` write to the primary checkout's
  `output/qa-test-plan/models/<module>/<UTC stamp>-<cfg>/` when no out dir is given, from any worktree; `run-feature.sh`
  runs the base alone (`bash run-feature.sh ReportWorkingInstance.tla ReportWorkingInstance.cfg view.ts`). A
  fresh-context review found no blocker; its findings (same-second collisions, drift check with no recorded build,
  backtest wording, copy-back wording, able-to-fail variant location, `REACH_*` in the contract, scope line) are fixed.
- **R5 done** (2026-11-24, merged in PR #1261): SKILL.md skeleton step 6 (behavior model,
  optional), one plan-template Coverage row linking `model/coverage.md`, a briefing "State combinations (behavior
  model)" section that embeds the arrow table (`check-briefing.mjs` compares it with `model/coverage.md` and checks the
  Coverage row), and `draft.frozen.json` `model` hashes (feature files and base files). The skillBudget test was red on
  `main` after PR #1259; fixed here. A fresh-context review found no blocker; its findings are fixed.
- Ready: **R6** (first live use on the next stateful report feature, with owner review minutes and tokens recorded).
  Nothing is blocked. No subagents or runs are active.

## Evidence and decisions

- B0: 3 escapes sealed (`output/qa-formal-spike/sealed/escapes.json`, SHA-256 `abf220e0…557f`).
- B1: [sources.md](../plans/2026-11-24-formal-coverage-base-model/sources.md) (76 cited rows) and
  [probes.md](../plans/2026-11-24-formal-coverage-base-model/probes.md) (15 live probes on tec-l-1183620).
- B2: [model/](../plans/2026-11-24-formal-coverage-base-model/model/): 13,218 / 20,899 states, no deadlock.
  INV_LIVE and INV_CONSUME hold. INV_ASK breaks (Resume alone asks to save) and INV_NOLOSS breaks (browser Back or
  reload drops edits silently); both are observed product behavior and open questions. Able-to-fail caught.
- B3: BCIN-152 on the base reaches the BCFR-6858 path in 5 steps (Phase 0 could not).
- B4: PASS 2 of 3 plus the bonus alternate; audit clean. Reachability, not detection.
  [b4-results.md](../plans/2026-11-24-formal-coverage-base-model/b4-results.md).
- D6: [measure/results.md](../plans/2026-11-24-formal-coverage-base-model/measure/results.md). M1 (prompted) not
  explorable after one fix round. M2 and M3 produced a recurring Drill Map Editor lead; replay gate 0/3. The lane stays
  parked. Per the owner, the drag-drop lead stays a lead.
- Checks: no file on this branch contains the lane password (masked-context check on two raw traces: numeric
  coincidences). `npx vitest run lib/tests/noBridgeSelector.test.mjs` (see the commit message for the result).
- Not done: review personas were not run (docs and models only, no skill change yet). R1's base diff had one
  fresh-context reviewer pass (findings fixed, see r1-results.md); the ports were not reviewed.

## Open questions

- From R1: S45 vs RA/template-and-certify.md:104 (does File > Save on a template-created report open Save As or
  overwrite the source?) is still open; R1 follows S45 and probe P14 decides it. Whether a new report is dirty before
  its first edit, and what a timeout does to a never-saved report, are Inferences.
- R1 ports: copied to the main checkout's `output/qa-formal-spike/2026-11-24/r1/` on 2026-11-24 (`diff -rq` identical).
  The worktree copy can go with the worktree.
- Library restarted a third time around 03:43 UTC (`/api/status` at 04:12 UTC reported 28 min 51 s up); cause unknown.

- Base CONSTANTS still open: `CarriedIsUnsaved`, `AddClearsUndo`. Probes not run: P8, P13, P14, P16, P19, P21.
- Library restarted twice during the runs (01:35–01:44 and 02:19–02:32 UTC). Cause unknown; another session was
  also using the environment. Whether the exploration load contributed needs server logs (SSH credentials exist, but
  reading server logs was out of scope).
- The probes ran on an unknown build (the UI shows no version and REST was not used in the browser runs).

## Resume

1. Read the plan's Phase 1R section, [ADR 0058](../adr/0058-report-working-instance-base-model.md),
   [models/README.md](../../skills/qa-test-plan/references/models/README.md) (the feature contract) and the
   "Base-contract gaps" table in [b4-results.md](../plans/2026-11-24-formal-coverage-base-model/b4-results.md). Run
   `git status` and `git log --oneline -6`.
2. SKILL.md routes a stateful report feature through skeleton step 6 to
   [behavior-model.md](../../skills/qa-test-plan/references/behavior-model.md); the briefing table and freeze hashes
   are in (R5). R1 is done; see [r1-results.md](../plans/2026-11-24-formal-coverage-base-model/r1-results.md). Every cfg now binds
   `WithTemplate`, `Denied`, `SaveStep` and `AnswerStep` (README, "Hooks").
3. **Next: R6** (first live use): pick the next stateful Library report feature, run `qa-test-plan` through the
   skeleton with the model step, and record owner review minutes and tokens per stage (feeds Phase 3). Open from the
   R5 review (low): the briefing table compares case order strictly, and invalid "Covered by" values compare equal
   (`check-model-coverage` still rejects them in `model/coverage.md`).
3. Environment and accounts (names only): `QA_ENV_TEC_L_1183620_LIBRARY_URL`, project
   `B7CA92F04B9FAE8D941C3E9B7E0CD754`, lane `QA_LANE_1`. Lane My Reports holds `RPT_BOMBADIL_M1..M3_20261124`,
   `RPT_BASE_PROBE_20261124`, `RPT_BASE_PROBE_PROMPTED_20261124` and `RPT_BASE_PROBE_SAVEAS_1..3` (kept for reruns).
   Node REST calls to this host need `node --use-system-ca`.
4. Tools: Bombadil v0.8.0 at `~/.local/share/bombadil/v0.8.0/`, linked to `~/.local/bin/bombadil`; statechart and TLC
   via mise (Java: `~/.local/share/mise/installs/java/temurin-25*/`; `tla2tools.jar` under
   `~/.local/share/mise/installs/http-tla2tools/`; `/usr/bin/java` has no runtime).
5. Commands: base check (in `skills/qa-test-plan/references/models/`)
   `bash run-feature.sh ReportWorkingInstance.tla ReportWorkingInstance.cfg view.ts`;
   a feature `bash skills/qa-test-plan/references/models/run-feature.sh <Feature.tla> <Feature.cfg> <view.ts>` (both
   land in the main checkout's `output/qa-test-plan/models/`); D6 runs
   `ENV_FILE=<main>/.env SPEC_DIR=measure bash measure/run-surfaces.sh <out> <profiles> M2=<reportId>`.
