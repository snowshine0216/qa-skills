# run-dashboard — the run-trace viewer

A localhost, **read-only** dashboard over the run-trace observability layer. It computes nothing:
S6 reduced each run's trace into `run_report.json`, S7 reduced the run tree into the cross-run index,
and `lib/run-trace/dashboard/viewModel.mjs` decided what a row says. This tool is the I/O edge.

```bash
node tools/run-dashboard/server.mjs
```

Then open <http://127.0.0.1:4317>. There is also a `run-dashboard` entry in `.claude/launch.json`.

| Flag | Meaning |
|---|---|
| `--port <n>` | default `4317`; `0` picks a free port |
| `--main-root <dir>` | override the resolved main repo root |
| `--floor <version>` | eligibility floor for the cross-run index |

`--main-root` is rarely needed: `lib/run-trace/paths.mjs` resolves the **main** checkout through
`git --git-common-dir`, so running this from a linked worktree still reads the `output/` tree the runs
actually live in rather than the worktree's own empty one.

## The four levels

| | Shows |
|---|---|
| **L0** | every feature, its run count, and how many of those runs are in the metrics population |
| **L1** | one feature's runs as facts side by side, each carrying its eligibility verdict |
| **L2** | one run's phase ledger — **every reserved phase**, run or not — plus per-phase errors, gates, artifacts and LLM calls |
| **L3** | one artifact's real bytes, with the served sha checked against the sha the report recorded |

`#<skill>/<feature>/<runId>` in the URL deep-links straight to L2.

## What it will not do, and why

- **No write path.** No annotations, no re-running a phase, no editing run state, no approving a gate.
  The parent plan's S9 included `POST /api/annotate`; `plans/2026-07-29-s9-minimal-dashboard.md`
  decision 2 cut it — annotations are worth building once something consumes them, and no
  `lib/eval-harness` consumer exists. A test greps the server source, so a route added later fails
  the build rather than passing unnoticed.
- **No run-vs-run subtraction, and no run's history drawn as a curve.** Decision 5. At two runs per
  feature across two different git shas, that subtraction spans unknown generators.
- **No LLM in any path.** Every label, pill and verdict is computed by code.
- **It never rewrites what it is viewing.** A stale or absent `run_report.json` is rebuilt *in memory*
  through `buildRunReport`, never through `generateRunReport` (which writes two files). The Run record
  card says which of the two you are looking at.

## The one judgement this tool exists to get right

The phase ledger's headline for a phase is **never a bare failure count**.

`phase5a` on BCIN-8194's instrumented pilot failed 3 gates on attempt 1 and passed 17/0 on attempt 2.
Rendered as *"3 gate failures"* that is a broken run. Rendered as
*"recovered on attempt 2 of 2 — 3 gate failures on attempt 1, 0 on attempt 2"* it is the review loop
doing its job. The second is what happened, and `stageRollup.mjs` already states the rule this view
carries to the screen: a stage's outcome is its **last** attempt's, because reporting the failure as
the stage's outcome would make every recovered run read as broken.

Three tallies, kept apart and never added together:

| | Means |
|---|---|
| **recorded errors** | history — an error the run hit and then got past |
| **outstanding** | completeness violations, still true at finalize — what an operator must act on |
| **failures** | a phase whose *last* attempt ended failed |

`not_run` is not a failure either, and is not painted like one. A phase reserved by the pipeline and
never opened says so, and carries the phase legend's own reason for being conditional.

## Path confinement

`/api/artifact` is the only route that reads arbitrary bytes. The run directory is derived from
validated path segments, the requested path is resolved against it, both sides are `realpath`'d, and
anything landing outside is **403** — not 404, which would read as "no such file" and hide the
attempt. It answers with an `x-artifact-sha256` header so a caller can check the bytes against the
report's own hash without a second read.

## Tests

```bash
npx vitest run lib/run-trace/tests/dashboardViewModel.test.mjs tools/run-dashboard/tests/
```

`lib/run-trace/tests/tracePurity.test.mjs` also pins `dashboard/viewModel.mjs` as pure — no `node:fs`,
no clock, no env — so the page is a reproducible function of the report and the index, and pointing it
at a half-written run is the same operation as pointing it at a fixture.
