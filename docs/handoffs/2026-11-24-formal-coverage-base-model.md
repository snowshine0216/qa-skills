# Handoff: formal coverage, Phase 1B base model and D6 measurement (2026-11-24)

Supersedes [2026-11-23-formal-coverage-phase0.md](2026-11-23-formal-coverage-phase0.md).

## Active work

- Goal: set up a shared base model of the Library report working instance, check it with a blind backtest, and
  measure the Bombadil property lane (owner decisions D5 and D6, accepted 2026-11-24).
- Plan: [../plans/2026-11-23-qa-test-plan-run-formal-coverage.md](../plans/2026-11-23-qa-test-plan-run-formal-coverage.md)
  (Phase 1B, M1–M4, Phase 1R). Work folder:
  [../plans/2026-11-24-formal-coverage-base-model/](../plans/2026-11-24-formal-coverage-base-model/).
- ADRs: 0056 Accepted (with a note); 0057 Accepted (measurement recorded); **0058 Proposed** (adopt the base model,
  supersedes 0056 once accepted).
- Branch: `feat/qa-formal-coverage-base-model` (local commits; not pushed).
- Blocked on owner decision **D7**: accept ADR 0058? If yes, Phase 1R starts with R1 (base contract fixes).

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
- Not done: review personas were not run (docs and models only, no skill change yet).

## Open questions

- D7 (above).
- Base CONSTANTS still open: `CarriedIsUnsaved`, `AddClearsUndo`. Probes not run: P8, P13, P14, P16, P19, P21.
- Library restarted twice during the runs (01:35–01:44 and 02:19–02:32 UTC). Cause unknown; another session was
  also using the environment. Whether the exploration load contributed needs server logs (SSH credentials exist, but
  reading server logs was out of scope).
- The probes ran on an unknown build (the UI shows no version and REST was not used in the browser runs).

## Resume

1. Ask the owner for D7.
2. If accepted: Phase 1R in order R1 → R6. Rerun B3 and the three B4 blind models (in `output/.../2026-11-24/b4/`)
   on the fixed base as R1's verification.
3. Environment and accounts (names only): `QA_ENV_TEC_L_1183620_LIBRARY_URL`, project
   `B7CA92F04B9FAE8D941C3E9B7E0CD754`, lane `QA_LANE_1`. Lane My Reports holds `RPT_BOMBADIL_M1..M3_20261124`,
   `RPT_BASE_PROBE_20261124`, `RPT_BASE_PROBE_PROMPTED_20261124` and `RPT_BASE_PROBE_SAVEAS_1..3` (kept for reruns).
   Node REST calls to this host need `node --use-system-ca`.
4. Tools: Bombadil v0.8.0 at `~/.local/share/bombadil/v0.8.0/`, linked to `~/.local/bin/bombadil`; statechart and TLC
   via mise.
5. Commands: base check
   `~/.claude/skills/statechart/scripts/statechart model/ReportWorkingInstance.tla --config model/ReportWorkingInstance.cfg --view model/view.ts --out <new>`;
   a feature `bash model/run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> <new>`; D6 runs
   `ENV_FILE=<main>/.env SPEC_DIR=measure bash measure/run-surfaces.sh <out> <profiles> M2=<reportId>`.
