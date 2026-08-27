# Why did harvest runs go 1-wide then 5-wide?

Type: research
Status: resolved
Blocked by:

## Question

The four qa-browser-test harvest files describe a serial 01–N prefix and then 5-wide waves. Current code has no dedicated prefix: wave size is `resolveLaneCount` (`QA_BROWSER_PARALLEL` / `QA_BROWSER_LANES`, max 5), and a missing/duplicate lane account collapses a batch to `serial-fallback`.

For each of the four runs (BCED-5250 `20260818T133655Z-48b05b8f`, BCIN-9016 `20260819T054010Z-011416a8`, BCIN-9122 `20260821T040200Z-1157f3eb`, BCVE-8232 `20260820T052031Z-d64ac66c`), what actually set lane width over time?

Read `task.json` flags, `events.jsonl` `scenario_start`/`progress.resume_count`, `spawn_manifest_exec*.json`, lane-auth / environment pool, and `logs/execution-*.log`. Name the exact cause of each 1-wide stretch (operator flag, serial-fallback, resume with `laneCount === 1`, persisting-scenario serial pass, or something else). Do not treat “warmup prefix” as a product feature unless the code still implements one.

## Answer

There is no dedicated 01–N warmup prefix. Lane width is `resolveLaneCount(process.env)` at each Stage 6 resume (`QA_BROWSER_PARALLEL=false` forces 1; else `QA_BROWSER_LANES` clamped 1–5; unset defaults to 5). Serial file vs batch file follows `laneCount === 1`. None of the four leftover `lane_auth.json` files is `serial-fallback`. A [[Persisting scenario]] final serial pass is not implemented.

BCED-5250 and BCIN-9016 really went 1-wide then 5-wide because traced env flipped mid-run to `QA_BROWSER_LANES=1` + `QA_BROWSER_PARALLEL=false`, then to `QA_BROWSER_LANES=5` (BCED also selected one unit on a default-5 parallel first wave, then materialized 02–06 and only dispatched 02). BCVE-8232 and BCIN-9122 were 5-wide from scenario-01; harvest “serial batches” are inter-wave resume idle.

Findings: [01-why-harvest-runs-went-1-wide-then-5-wide.md](../research/01-why-harvest-runs-went-1-wide-then-5-wide.md) on `research/qbt-lane-width-harvest` (`0bc1dadc`).

## Comments

- 2026-08-24: charting session dispatched research on throwaway branch `research/qbt-lane-width-harvest`. Findings land at `.scratch/qbt-improvement-clusters/research/01-why-harvest-runs-went-1-wide-then-5-wide.md`.
- 2026-08-24: research returned. Resolved.
