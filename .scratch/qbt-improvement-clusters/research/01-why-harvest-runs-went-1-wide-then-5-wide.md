# Why harvest runs went 1-wide then 5-wide

Research for `.scratch/qbt-improvement-clusters/issues/01-why-harvest-runs-went-1-wide-then-5-wide.md`.
Primary checkout artifacts: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/`.
Do not treat a “serial prefix” as a product feature. Current code has none.

## Verdict

Lane width on these four runs was set by `resolveLaneCount(process.env)` at each Stage 6 resume (`QA_BROWSER_PARALLEL=false` wins and forces 1; else `QA_BROWSER_LANES` clamped to 1–5; unset defaults to 5), then `prepareDispatchManifest` picks the serial file `spawn_manifest_exec_<id>.json` iff `laneCount > 1` is false, else `spawn_manifest_exec_batch.json`. That is not a dedicated 01–N prefix. Two harvest files (BCED-5250, BCIN-9016) really did run 1-wide then 5-wide because the traced env flipped mid-run from `QA_BROWSER_LANES=1` + `QA_BROWSER_PARALLEL=false` to `QA_BROWSER_LANES=5`. The other two (BCVE-8232, BCIN-9122) were 5-wide from scenario-01; their harvest prose about “serial batches” is inter-wave resume idle, not 1-wide units. None of the four leftover `lane_auth.json` files is `serial-fallback`. A [[Persisting scenario]] final serial pass is a CONTEXT.md term only — no scheduler in `qa-browser-test` implements it.

## Per-run table

| Run | 1-wide span | 5-wide span | Cause |
|-----|-------------|-------------|--------|
| BCED-5250 `20260818T133655Z-48b05b8f` | scenario-01 alone (parallel path, 1 selected); scenario-02 alone (orchestrator ran 1 of a 5-wide batch); scenario-03–33 serial path | scenario-34–63 in 5-wide waves; scenario-64–65 remainder 2-wide | **Mixed.** Wave 1: traced env unset → default `laneCount` 5, parallel artifact, `selected.length === 1` (eligibility reason not persisted). Wave 2: same default-5 env materialized 02–06 on w1–w5; only 02 was `scenario_start`’d. Waves 3–33: operator/orchestrator **`QA_BROWSER_LANES=1` + `QA_BROWSER_PARALLEL=false`** (`laneCount === 1` serial path). Waves 34+: **`QA_BROWSER_LANES=5`**. Not `serial-fallback`. |
| BCIN-9016 `20260819T054010Z-011416a8` | scenario-01–09 | scenario-10–29 in four 5-wide waves | **Operator flag / resume with `laneCount === 1`.** First nine execution invocations traced `QA_BROWSER_LANES=1` + `QA_BROWSER_PARALLEL=false`; at 10:35:18Z the same process flipped to `QA_BROWSER_LANES=5` (PARALLEL unset). Serial leftover manifests `spawn_manifest_exec_scenario-01.json`…`09.json`. |
| BCIN-9122 `20260821T040200Z-1157f3eb` | none | scenario-01–55 in 5-wide waves; scenario-56–58 remainder 3-wide | **`QA_BROWSER_LANES=5` from the first execution invocation.** Operator request: “must run in parallel”. Harvest file never claimed a 01–N 1-wide prefix. |
| BCVE-8232 `20260820T052031Z-d64ac66c` | none (10 sequential *waves*, each 5-wide) | scenario-01–54 in ten 5-wide waves (some ids skipped) | **`QA_BROWSER_LANES=5` from the first execution invocation.** Harvest “ten serial batches” + 752s inter-wave idle is the resume-after-commit loop, not 1-wide units. Operator request: “must run in parallel”. |

### BCED-5250 — evidence

- `run.json`: `git_sha` `7592a1e66f51e449c6d4166b190bacd1983e0a9c` (v0.17.1.12). `flags` has no LANES/PARALLEL (only `--library-url`, `--profile-path`, `--profile-project`, `--qa-plan`, `--request-file`, `--run-id`).
- `task.json` `flags`: `{ "headless": true, "skip_confirm": false }` only. No `depends_on` on any of 65 `task.scenarios`. `execution_scope.json` `selector.kind: "all"`, 65 `selected_ids`, `created_at` `2026-08-18T21:52:10.474Z`.
- `trace.jsonl` execution invocations:
  - line 418 `2026-08-18T21:52:10.454Z` — no `params.env` (LANES/PARALLEL unset); `scenario_count: 0` at *entry*; `stage_status: pending`.
  - line 659 `2026-08-19T01:15:29.259Z` through line before 4385 — `env: { QA_BROWSER_LANES: "1", QA_BROWSER_PARALLEL: "false" }` (32 execution invocations).
  - line 4385 `2026-08-19T10:31:21.928Z` onward — `env: { QA_BROWSER_LANES: "5" }` (12 execution invocations).
- `events.jsonl`: 33 singleton `scenario_start`s (scenario-01 at line 22 `2026-08-18T21:54:25.075Z` … scenario-33), then five simultaneous starts at `2026-08-19T10:34:39.240Z`–`.675Z` (scenario-34 line 154). `progress.resume_count` 1…33 then 38, 43, 48, 53, 58, 63, 65 (deltas 1 then 5 then 2).
- Spawn `manifest_path`: scenario-01/02 → `spawn_manifest_exec_batch.json` (events.jsonl line 23 for 01). scenario-03–33 → `spawn_manifest_exec_scenario-0N.json`. scenario-34+ → batch again.
- Prompt mtimes: only scenario-01 materialized at `2026-08-18T21:52:10Z`. At `2026-08-18T22:16:30Z` (second execution resume, still unset LANES) prompts for **scenario-02–06** were written together on [[Execution lane]] sessions `qa-BCED-5250-w1`…`w5`. Only scenario-02 got a `scenario_start`. 03–06 later ran under the serial path; leftover `spawn_manifest_exec_scenario-03.json` task names shared session `qa-BCED-5250` (serial), while `attempts/1/result.json.prompt.txt` still has the unused 5-wide `w2` bootstrap.
- `logs/execution-r1.log` lines 1–9: two `SPAWN_MANIFEST: …/spawn_manifest_exec_batch.json` then serial `…/spawn_manifest_exec_scenario-03.json`. One `SCENARIO_DEGRADED` for scenario-01 on the first batch (not five, unlike BCIN-9122/BCVE).
- Leftover `spawn_manifest_exec_batch.json`: `parallel: true`, `lane_count: 2`, requests scenario-64/65 (last remainder wave). `lane_auth.json`: `mode: "parallel"`, five `ai-admin-1`…`5` sessions; `checked_at` ms = `2026-08-20T01:32:04.740Z` (last 5-wide wave, not the 1-wide stretch).
- `context/environment.json`: library.default only (`mstr1`). No `lane_account_selection.json`. No `batches/` dir (Stage 6 resume loop, not `prep-batch`).

Wave-1 `selected.length === 1` on a default-5 parallel path is **not** explained by an operator LANES flag (unset), **not** by skill-side `serial-fallback` (that would emit `spawn_manifest_exec_scenario-01.json` only if `laneCount === 1`), and **not** by a persisting-scenario pass. The evaluate reason is not in `debug.md` (`DEBUG_MODE` off). Candidates were already 65 (`execution_scope.json`).

### BCIN-9016 — evidence

- `run.json`: `git_sha` `6bf8d8fba4ddc1c1b602527e5e1a4085b8881c16` (v0.17.1.16). Operator request does not mention parallel.
- `trace.jsonl` execution: line 621 `2026-08-19T08:10:30.974Z` `QA_BROWSER_LANES=1` `QA_BROWSER_PARALLEL=false` (9 invocations, through `2026-08-19T10:18:59.642Z`); line 1649 `2026-08-19T10:35:18.912Z` `QA_BROWSER_LANES=5` (7 invocations).
- `events.jsonl`: scenario-01 start line 38 `2026-08-19T08:12:05.824Z`, spawn line 39 `spawn_manifest_exec_scenario-01.json`; scenario-10 start line 74 `2026-08-19T10:35:40.707Z`. `resume_count` 1…9 then 14, 19, 24, 29.
- Leftover serial manifests 01–09: shared session `qa-BCIN-9016` (byte-identical serial path). Leftover batch: `lane_count: 5`, requests 25–29. Prompt mtimes: 01–09 each on its own resume; 10–12 (and the rest of that wave) share `2026-08-19T10:35:19Z`.
- The 10:35Z flip is ~4 minutes after BCED’s 10:31Z flip to LANES=5 — same operator session changing process env / `.env`, not a scheduler prefix.
- `lane_auth.json`: `mode: "parallel"`, five distinct `ai-admin-*` accounts; `checked_at` `2026-08-19T11:12:59.193Z` (late 5-wide, not the serial stretch).

### BCIN-9122 — evidence

- `run.json`: `git_sha` `c21ea3c00499e683ef8e529fe818df0f95196535` (v0.17.1.20). Flags include `--skip-confirm`. Operator request ends “must run in parallel”.
- `trace.jsonl` line 293 and all 16 execution invocations: `QA_BROWSER_LANES=5` (+ `QA_BROWSER_SKIP_CONFIRM=true`). Never LANES=1 / PARALLEL=false.
- `events.jsonl`: first five `scenario_start`s at `2026-08-21T04:21:13.040Z`–`.358Z`. `resume_count` 5, 10, … 55, 58. No serial `spawn_manifest_exec_scenario-*.json`.
- `logs/execution-r1.log` lines 1–30: first `SPAWN_MANIFEST` is batch.json, then five `SCENARIO_DEGRADED` rows (01–05) — grok actually fanned the [[Wave request]]s.
- Prompt mtimes: 01–05 share `2026-08-21T04:19:03Z`. Leftover batch: `lane_count: 3`, requests 56–58. `lane_auth.json`: `mode: "parallel"`, w1–w5 `ai-admin-1`…`5`.

### BCVE-8232 — evidence

- Same `git_sha` as BCIN-9122. Operator request: “must run in parallel”.
- `trace.jsonl` line 931 and all 13 execution invocations: `QA_BROWSER_LANES=5` only.
- `events.jsonl`: ten waves of five `scenario_start`s from `2026-08-20T07:21:23.598Z` (01–05). `resume_count` 0 (stage begin), then 5…50. Harvest `improvement_suggestions.md` §2: “Inter-wave idle between the ten serial batches was **752 s**” — sequential *waves*, width 5.
- Prompt mtimes: 01–05 share `2026-08-20T07:19:10Z`. Leftover batch: `lane_count: 5`, requests 50–54. `lane_auth.json`: `mode: "parallel"`. No 1-wide unit span.

## Code model of lane width

Harvest SHAs already contained this model (shown for `7592a1e` `envParser.mjs` / `executionBatchSelection.mjs` / `executionDispatchManifest.mjs`; current tree matches).

1. **Count** — `resolveLaneCount(env)` in `skills/qa-browser-test/scripts/lib/environment/envParser.mjs` (lines 25–41):
   - `QA_BROWSER_PARALLEL` in `{false,0,no,off}` → **1** (overrides LANES).
   - else `QA_BROWSER_LANES` parsed int, clamped `[1, MAX_LANES]` (5).
   - unset / blank / non-numeric → **5**.
2. **Select** — `selectExecutionBatch` (`executionBatchSelection.mjs` 40–46) uses that count as `selectEligibleUnits` `limit` (`laneCount > 1 ? laneCount : 1`). It does **not** call `effectiveLaneCount` / `resolveLaneAccounts`. A missing lane account does not shrink this limit.
3. **Emit** — `prepareDispatchManifest` (`executionDispatchManifest.mjs` 140–142): `laneCount > 1` → `buildParallelDispatch` → `spawn_manifest_exec_batch.json` with `effectiveLanes = min(laneCount, selected.length)` (lines 57–74); else `buildSerialDispatch` → `spawn_manifest_exec_<id>.json` (lines 81–96). `runExecution` passes `process.env` (`executionStage.mjs` 130–134; `executionStageLifecycle.mjs` 110–114).
4. **Accounts** — `resolveLaneAccounts` (`laneAuth.mjs` 109–131) returns `serial` when `laneCount === 1`; `serial-fallback` on missing/duplicate `QA_LANE_<k>_*`; else `parallel`. `effectiveLaneCount` (150–152) collapses non-parallel to 1. **`prepBatch` uses that collapse** (`prepBatch.mjs` 94–98, 157–159); **the harvest Stage 6 loop did not** (no `batches/` on any of the four runs). `dispatch-batch` can refuse `SERIAL_FALLBACK_FANOUT`. SKILL.md Stage 6 Parallel Dispatch (lines 541–553) tells the orchestrator to run `ensure-lanes-authed` before a batch; leftover `lane_auth.json` is the *last* auth, always `parallel` here.
5. **Eligibility, not a prefix** — v1 `depends_on` is inert when absent (`eligibilityInputs.mjs` 136; SKILL.md notes v1 `depends_on` is vacuous). `sortByDependency` only orders. [[Persisting scenario]] “final serial pass” exists only in CONTEXT.md (line 316–318); no `qa-browser-test` scheduler implements it. Stage 6 Preflight Warm-Up (SKILL.md) is shared-session login, not a 01–N unit prefix.

Traced flags are the allowlist in `stageInvocationParams.mjs` `TRACED_ENV_FLAGS` (`QA_BROWSER_LANES`, `QA_BROWSER_PARALLEL`, …). Empty `params.env` means those names were unset/blank in `process.env`, not “default was 1”.

## What this does *not* prove

- That a product “warmup prefix” existed at harvest time or exists now. The 01–N 1-wide stretches that *did* happen were process-env `laneCount === 1` (BCIN-9016 01–09; BCED 03–33) plus two BCED irregularities (wave 1: 1 selected on default-5 parallel; wave 2: 5 selected, 1 dispatched).
- Why BCED wave 1 selected only scenario-01 of 65 candidates with default `laneCount` 5. `debug.md` was not written. `scenario_count: 0` at invocation *entry* is task.json before rebuild; `execution_scope.json` already lists 65 ids from that same invocation.
- That grok always fanned every `requests[]` row. BCED wave 2 shows it did not. BCIN-9122/BCVE first waves show it can.
- Historical `.env` bytes (gitignored). Current primary `.env` has `QA_BROWSER_LANES=5` and `QA_LANE_1`…`5` under a comment “BCED-5250 Stage 6 parallel lanes”; that matches the mid-run flip, not a recorded file history.
- `serial-fallback` as the 1-wide cause. Leftover `lane_auth.json` is `parallel` on all four; execution logs have no `[LANE-ACCOUNTS]` line. Skill-side `runExecution` would still emit a multi-request batch if `laneCount` stayed 5.
- That remaining-wave widths 2 (BCED 64–65) or 3 (BCIN-9122 56–58) are a second scheduler. They are `min(laneCount, selected.length)` on the last wave.
- That “start 5-wide from unit 01” is the right fix. Map explicitly leaves that as a non-rewrite. This note only names what set width.
- Token, C3, or fixture clusters in the same harvest files.
