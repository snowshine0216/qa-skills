# Handoff — run-trace for qa-browser-test (B1–B4, X1)

**Date:** 2026-07-28
**Plan:** [`plans/2026-07-28-run-trace-qa-browser-test.md`](../../plans/2026-07-28-run-trace-qa-browser-test.md)
**Parent plan:** [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md) (revision 3)
**Previous handoff:** [`docs/handoffs/2026-07-28-run-trace-qa-browser-test-b0.md`](2026-07-28-run-trace-qa-browser-test-b0.md)

## Goal

Bring qa-browser-test onto the shared `lib/run-trace/` layer, add a cross-run per-phase workbook,
and consolidate both skills into one dashboard. **B0–B4 and X1 are COMPLETE.** What remains is the
PILOT (a real instrumented qa-browser-test run) and then S7–S9 (cross-run index, annotations,
dashboard).

## Branch + PR

- Branch: `claude/qa-browser-test-trace-analysis-ffc35b`
  (worktree `.claude/worktrees/qa-browser-test-trace-analysis-ffc35b`)
- PR: **[#451](https://github.com/xuyin_mstr/qa-skills/pull/451) — OPEN, not merged.**
  The operator has not given a merge instruction; do not merge without one.
- Commits this session: `d66e52a3` (B1), `2cff44bc` (B2), `aa752915` (B3), `b3619661` (B4),
  `fc5f0732` (X1), `b66a68fc` (release 0.15.56.0)

## Environment & ports

Nothing to bring up — no services, no ports. Node 22+ via nvm. `npm install` is done in this
worktree.

**One new runtime dependency: `exceljs@4.4.0`** (plan decision 8, the fifth). If a fresh checkout
reports `Cannot find package 'exceljs'`, run `npm install` — X1's writer and two of its tests
import it directly.

No new env vars. `QA_SKILLS_MAIN_ROOT` still sandboxes the resolved main worktree root, and the
tests rely on it.

## Done (with evidence)

- [x] **B1 — pipeline registry and stage instrumentation** — `d66e52a3`.
      `scripts/lib/run-context/stagePipeline.mjs` (TRACE_PIPELINE), `scripts/lib/trace/{stageAttempt,
      stageDeclaredIo,stageTrace}.mjs`, `stageDispatch` as the single choke point, `run.sh` teeing
      to `logs/<stage>-r<n>.log`, and `costEventsFilename` threaded through `lib/run-trace/reportIo.mjs`.
      Evidence: the `--dry-run` test drives the REAL pipeline and asserts `init` closes,
      `dependency_classification` pauses with a `spawn_pause` step naming
      `spawn_manifest_dep_classifier.json`, every stage record joins `events.jsonl` on
      `<stage>::<attempt>`, and `logs/init-r1.log` is non-empty.
- [x] **B2 — the unit grain** — `2cff44bc`. `scripts/lib/trace/unitTrace.mjs` plus `rollupUnits`
      in `lib/run-trace/stageRollup.mjs`; hooks in `markUnitDispatched` and `commitUnitLocked`.
      Fixture: the real BCIN-8194 `campaign_0203fa5f:master` container, committed at
      `skills/qa-browser-test/scripts/test/fixtures/unit-grain/BCIN-8194/` with a provenance record,
      a checksum gate, and a drift check against the live run dir.
- [x] **B3 — silent failures made visible** — `aa752915`. Seven sites converted; a closed reason-code
      enum; `silentFailureInventory.test.mjs` as the backlog gate over what remains.
- [x] **B4 — reducer wiring** — `b3619661`. `scripts/lib/trace/runReportCli.mjs`.
      Evidence, executed against the REAL run in a sandbox main root:
      `legacy-BCIN-8194  abandoned  fail  10 violation(s)  untraced_stage`.
- [x] **X1 — the cross-run phase workbook** — `fc5f0732`. `lib/run-trace/workbook/` +
      `lib/run-trace/cli/exportWorkbook.mjs`. Evidence, from four REAL durable records:
      `4 run(s)  Runs=4  Phases=55  Units=0  LLM=9  Errors=53  Artifacts=12`, both skills present,
      9 never-ran phase rows, empty `eval_*` cells, read back through ExcelJS as valid OOXML.
- [x] **Full suite: 13,931 passing, 4 failing** — and the 4 are the pre-existing red on `main`
      (`qaSkillDocumentationDiagrams` ×2, `runPhase2_5`, `featureKeyedBacklink`).
- [x] **Both ratchets green** (`npm run ratchet:qbt`, `npm run ratchet:qpo`), both bash tests green
      (`qa_browser_run_boundary` 12 assertions; `run_trace_main_root` 7, printing `LINKED WORKTREE`).
- [x] **`bcin8194Compat.e2e.test.mjs` un-redded** — it was failing on this branch because B0's
      migration turned its fixture path into a container.

## Remaining (ordered)

### 1. PILOT — BCIN-8194 through the instrumented pipeline

The first two-skill row set built from a run that was actually traced. Everything shipped so far is
verified against fixtures plus one *legacy* run; nothing has yet exercised B1–B3 end to end on a
live browser run.

What the pilot should produce that nothing has yet:
- a `trace.jsonl` with real `stage`, `io`, `step` and per-unit `llm` records (the legacy run has
  none, which is why its report reads `10 violation(s) untraced_stage`);
- a non-empty `Units` sheet — the real workbook above has `Units=0` for exactly this reason;
- a `finalized` qbt run, so the completeness gate returns `pass`/`fail` on live data rather than on
  a fixture.

Run it from the MAIN checkout, not this worktree, unless you sandbox `QA_SKILLS_MAIN_ROOT` — the
run root now resolves to the main worktree root by design.

### 2. S7 — cross-run index, two-skill

`listFeatureRuns` extended to enumerate every skill; configurable version floor on the full dotted
tuple. Note X1's `readDurableRecords` already enumerates skills by directory listing and needs no
skill list — reuse that shape rather than inventing a registry.

### 3. S8 — annotations

Per the parent plan's blind spot 8, S8 is justified **only** if an `lib/eval-harness` consumer for
`feedback/` is written. qbt's `unit` joins the `kind` vocabulary alongside `campaign_<hash>`.

### 4. S9 — consolidated dashboard

Parent plan's S9 plus a skill column at L0 and a skill filter (decision 13). `POST /api/annotate`
stays the only write endpoint.

## Deviations

Four, each forced and each documented in the commit that made it.

1. **The B2 dispatch hook is in `unit-commit/runStageMarkDispatched.mjs`, not
   `batch/dispatchBatch.mjs`** as the plan's file list said. `markUnitDispatched` is the one
   function BOTH dispatch paths go through (`dispatchBatch` and `runStageSubCommands`), so hooking
   the caller would have left every serially-dispatched unit untraced. Independently forced anyway:
   `dispatchBatch.mjs` sits at its 603-line ratchet baseline and cannot grow by a single line.
2. **`github_issues` is a third post-completion stage**, alongside the two the plan named. Same
   class — dispatched by `run.sh` after `final_report`, driven by the same `postCompletionStages.mjs`,
   emitting no lifecycle events — and omitting it would hide a real stage, the exact failure
   decision 6 rejects the "omit them" alternative for.
3. **`run-reporting/depClassifierUsageBackfill.mjs` was extracted.** Not in the plan. Converting
   `runUsageAggregator`'s two swallowed catches grew it 333 → 353 lines, past its ratchet baseline;
   the ratchet has no accept-growth verb by design.
4. **B3's site count was re-derived, not taken from the plan.** The plan counted 7 at writing time;
   the tree has drifted since (the `runStage.mjs` decomposition landed in between). Seven genuinely
   silent sites with a `runDir` in hand were converted; the rest are recorded in
   `silentFailureInventory.test.mjs`'s `ACCEPTED` with a reason each, so the claim is checkable
   rather than a number in a commit message.

## Gotchas & landmines

- **Four tests are red on `main` and are not yours.** `lib/tests/qaSkillDocumentationDiagrams` (×2),
  `runPhase2_5` (matching-digest spine reuse), `featureKeyedBacklink`. Prove any suspected
  regression against a **detached worktree at the merge-base** — never `git stash`. Recipe:
  `git worktree add --detach /tmp/check <base>`, symlink the main checkout's `node_modules` in,
  run the files, diff the failing test **names**.
- **`review_dispatched.attempt` is NOT a stage attempt.** It counts review-dispatch rounds per
  digest. Any new reader of `events.jsonl` must filter to `kind` `start`/`end` before deriving an
  attempt, or it will invent attempts of stages that ran once. Two places already do
  (`completeness.mjs`, `stageRollup.mjs`) plus `trace/stageAttempt.mjs`; a fourth reader must too.
- **A spawn is a PAUSE.** `run.sh` exits 0 on `SPAWN_MANIFEST` without closing the stage, so a
  spawning stage legitimately carries an `open` with no terminal row in BOTH channels. Do not
  "fix" the trace by closing it — that makes the channels disagree and every normal spawn reads as
  an unclosed stage.
- **Do not use `llm.mjs`'s `deriveCallId` for per-unit calls.** It keys on the output file's
  BASENAME and every unit's output is `result.json`, so a whole run's units fold into one call.
  `unitTrace.mjs`'s `unitCallId` keys on the unit.
- **`commitLock.mjs` cannot import anything under `scripts/lib/trace/`.** `silentFailure` →
  `stageAttempt` → `eventsLogger` → `commitLock` is a real import cycle and the ratchet rejects
  cycles. That is why its two `console.warn`-only catches are in `ACCEPTED` rather than converted.
- **`showStatus.mjs` must stay untraced.** It is a read-only viewer invoked outside the pipeline
  (`run.sh --status`); it has no stage and no attempt, and appending records from it would grow a
  run's own trace every time somebody looks at it.
- **ENOENT on `scenarios/` must stay silent.** An un-executed run is not a fault; a failed step in
  every run's trace before its first unit is dispatched is how a real signal gets ignored.
- **`--run-id` in qa-browser-test means the FEATURE key**, not a run id. `--resume-run-id` names a
  run. Do not "fix" this — 35 test files and the operator's muscle memory depend on it.
- **Do not rename `events.jsonl`.** It is the gate's independent oracle, must stay byte-stable, and
  renaming breaks `eventsLogger`'s idempotency key and every existing run dir. B1 added the
  filename parameter instead.
- **The qbt ratchet forbids facade re-exports** and has no accept-growth verb. Expect to extract a
  module whenever a function or file grows past its baseline.
- **`--repo-root` on `bin/strategy-test-run` is a GIT CHECKOUT root, not a data root.** It reaches
  `stageFile({ cwd: repoRoot })` → `git add`. Treat any proposal to main-root it as a regression;
  `repoRoot.mjs` stays module-location-derived.
- **macOS `/private/var` vs `/var`.** `mktemp -d` answers `/var/...` while the resolver
  canonicalizes to `/private/var/...`; two spellings of one directory are two output trees. Use
  `cd "$(mktemp -d)" && pwd -P`.
- **`lib/tests/spawn-timeout-budget.test.mjs` polices subprocess smoke tests.** A new
  `spawnSync` smoke test must have its timeouts sum to less than its own vitest budget (30s by
  default), or the suite fails with a named offender. Both new CLIs' smoke tests are at 10–12s each.
- **The workbook's `created` stamp is a PARAMETER.** `writeWorkbookFile` must be passed
  `--created-at` for byte-identical output; without it exceljs stamps the current clock and two
  exports of identical records differ on disk.
- **Verification against real data must be sandboxed.** Both real-data checks this session copied
  the run directory and durable records into a scratch main root. Running `runReportCli` or
  `exportWorkbook` directly against the main checkout writes `run_report.json` into the operator's
  run dirs and durable records under `<main>/runs/`.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/qa-browser-test-trace-analysis-ffc35b && git pull origin main
```

Then, to see the shipped surface working end to end on real data before starting the PILOT
(sandboxed — writes nothing into the operator's tree):

```bash
SB=$(mktemp -d) && mkdir -p "$SB/output/qa-browser-test/BCIN-8194/runs" && cp -R ~/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/legacy-BCIN-8194 "$SB/output/qa-browser-test/BCIN-8194/runs/" && cp -R ~/Documents/Repository/qa-skills/runs/qa-plan-orchestrator "$SB/runs-qpo-tmp" && mkdir -p "$SB/runs" && mv "$SB/runs-qpo-tmp" "$SB/runs/qa-plan-orchestrator" && node skills/qa-browser-test/scripts/lib/trace/runReportCli.mjs --run-dir "$SB/output/qa-browser-test/BCIN-8194/runs/legacy-BCIN-8194" --generated-at 2026-07-28T12:00:00.000Z; node lib/run-trace/cli/exportWorkbook.mjs --out "$SB/workbook.xlsx" --main-root "$SB" --created-at 2026-07-28T12:00:00.000Z
```

The pilot feature is **BCIN-8194**; its `latest` resolves to the 444-file `legacy-BCIN-8194`, and
`scenarios/campaign_0203fa5f:master/` is the committed unit-grain fixture's source.
