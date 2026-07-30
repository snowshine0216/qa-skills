# Handoff — qa-browser-test instrumentation, verification detail, and the phase ledger

Successor to `docs/handoffs/2026-07-30-dashboard-ledger-and-relative-rundir.md`. That handoff
left four items; **items 1–4 are all closed** and two operator-raised items with them. This
records the reasoning that is not obvious from the diffs, and what is genuinely left.

## Goal

Close the previous handoff's remaining items (2–4) plus two the operator raised: a
misrendered phase ledger, and a report that stated conclusions without stating how anything
was verified.

## Branch + PR

All three merged to `main` on 2026-07-30. Plan of record:
`docs/plans/2026-07-30-qbt-instrumentation-and-ledger-ux.md`.

- **PR #513** `claude/qbt-ledger-ux-legend` — dashboard layout + qbt stage legend. Merge `302726d9`.
- **PR #517** `claude/qbt-trace-instrumentation` — user prompt, agent calls, observed io. Merge `439d08f8`.
- **PR #519** `claude/qbt-report-verification-detail` — `## Verification Detail` + executor contract. Merge `d200edc8`.

Merged `main` verified green after all three landed (plus an unrelated #520 on top):
**7918 passed | 11 skipped** across `lib/`, `test-support/`, `tools/`, `skills/qa-browser-test/`.

## Environment & ports

- Dashboard: `node tools/run-dashboard/server.mjs --port 4317`, viewer at http://localhost:4317.
  Read-only with one write surface (`POST /api/annotate`); never writes into a run directory.
  **Restart it from a checkout that has the merge** — a long-lived instance serves the code it
  started with, which is how the previous session nearly concluded a fix "didn't take".
- Deep link straight to a run: `http://localhost:4317/#<skill>/<feature>/<run-id>`.
- **A fresh worktree has no `node_modules`** and must be linked before anything works:
  ```bash
  ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
  ```
  Without it `npx` still finds vitest by walking up, so suites appear to run — but per-package
  checks fail on missing paths and unrelated skill tests time out. Those failures are not real.

## Done (with evidence)

- [x] **Phase ledger renders correctly.** Three compounding defects, all measured on the live
      viewer before and after: `.ph-hd` declared **5** grid tracks while `phaseRow` appended
      **6** children (the ✎ button wrapped to a phantom row); the name/stage tracks were fixed
      at 52px/92px, which a 24-character `dependency_classification` overflowed *over* its
      neighbour; and `viewModel`'s `label: stage.stage` fallback printed every row's identity
      twice. Evidence — computed style read off the running page:
      before `5 tracks / 6 cells / 16px 52px 92px …` and row text `▶initinitclosed`;
      after `6 tracks / 6 cells`, `--ph-stg: 27ch`, row text `▶S1initclosed`.
- [x] **qa-browser-test has a stage legend** (previous handoff item 2). 13 labels (`S1`–`S10`,
      `PC1`–`PC3`) generated into `skills/qa-browser-test/reference/stage-legend.md`,
      drift-guarded **both ways** against `TRACE_PIPELINE`. `repro_report`'s `not_run` now
      states its reason, which is the specific gap that item named.
      Regenerate with `node skills/qa-browser-test/scripts/lib/docs/applyStageLegend.mjs`.
- [x] **The user prompt can no longer be silently absent** (part of item 4). A capture that did
      not happen is recorded under its own key, `operator_request_capture: {captured, reason,
      checked_at, source}`, and the dashboard prefers that reason over its generic sentence.
- [x] **Every non-unit agent call is recorded, with a readable prompt.** Evidence — the real
      entry point driven against a temp copy of
      `output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533`: the trace gained its
      **first** non-unit `llm` record (`repro_report` / `qa-repro-reporter`, `model_source:
      declared`) with a 1166-byte prompt sidecar present on disk, and `runReportCli` still read
      `finalized  pass  0 violation(s)` over 13 stages.
- [x] **Observed-output io rows raise ledger coverage without adding gate promises** (item 4).
      `declared: false`, which `traceEvidence` never promotes to a promise.
- [x] **The report says HOW each scenario was verified.** `## Verification Detail`, built in
      code and handed to the summarizer as ground truth. Evidence — rendered against the real
      run's 23 on-disk scenarios: 100 lines, 3 evidence rows with full prose and screenshot
      lists, 21 scenarios stating plainly that nothing was recorded.
- [x] **`verification[].method` is now part of the executor contract** — `dom_probe`,
      `network_payload`, `screenshot`, `mailpit`, `cli`, `operator_manual` — so manual vs
      automated becomes a recorded fact instead of an inference. Snapshot updated, so the
      prompt change is visible in the diff.

## Remaining (ordered)

- [ ] **Restart the `:4317` dashboard from merged `main`.** Until then the ledger fix and the
      legend are not on screen, and the *recompute* path still serves pre-merge behaviour.
- [ ] **Previous handoff item 3, still open and still not urgent.** `generateRunReport` is
      silent when it cannot claim a durable slot (`lib/run-trace/reportIo.mjs:216` —
      `durablePath: null`). Documented and intended for an unmanaged directory, but silence is
      how the relative-path bug would have re-entered as a missing durable record rather than a
      crash. `describeManagedRun` now refuses relative paths, so no caller can rederive `"."`.
- [ ] **Fill in the verification coverage the new section just exposed.** Only **3 of 23**
      BCIN-8194 scenarios carry any structured verification. The section reports that honestly,
      which is the point — but the number is a real gap in what executors record, and the
      `verification[]` contract only helps runs made from now on. Worth one fresh run to
      confirm executors actually populate it, and a look at whether the older `check_results`
      projection should backfill.
- [ ] **Decide whether screenshots should get observed-io rows.** They are the bulk of the
      remaining `undeclared` artifacts (hundreds per run). Deliberately excluded: the durable
      record has a ~100 KB budget it must hold for the life of the feature, and ~300 rows at
      ~200 bytes would roughly double it. The dashboard's own disk scan already lists them.
- [ ] **Consider giving the post-completion stages the spawn signal.** `repro_report` and
      `suggestion_generation` hand-roll the handoff (print `SPAWN_MANIFEST:`, return state), so
      they also hand-roll their llm dispatch record and are excluded from the close-time sweep.
      Converting them to `throw spawnSignal` would let the one choke point own it — but it
      skips `saveState`, a control-flow change on two live stages, which is why it was not done
      inside an instrumentation PR.

## Deviations

- **The capture gap got its OWN run.json key**, not a `{captured:false}` variant of
  `operator_request` as planned. A second shape under one name would be read as a request by
  anything testing the key's presence — and `report.mjs` and the dashboard's projection both
  do exactly that.
- **No `declared:true` promotions at all.** The plan proposed `test_plan` →
  `test_progress.md`; that path does not exist (`progressPlanningStage.mjs:63` writes
  `.staging/test_progress/<shard-id>.md`, and a shard id is not knowable before the stage
  runs). Exactly the guessed path `stageDeclaredIo`'s own header forbids.
- **The `materialize` seam does not reach this skill.** `TEST_SPAWN_OUTPUT_MODE` is used by
  `lib/spawn-from-manifest.mjs` and two other skills; qa-browser-test has no wiring to it. The
  verification route became "drive `runStage.mjs` against a temp copy of a real run", which is
  what `bcin8194Compat.e2e.test.mjs` already does.
- **The llm sweep is scoped by STAGE, not `(stage, attempt)`**, unlike qa-plan-orchestrator's.
  Dispatching and resuming processes resolve the attempt independently from `events.jsonl`, so
  the narrower scope would leave earlier attempts' calls reading `dispatched` forever — a
  permanent false "llm call without output".
- **Post-completion stages are excluded from the sweep.** They dispatch and close in ONE
  process, so sweeping would look for the output before the subagent had been dispatched and
  write `failed` on a call about to succeed. Caught as a red test, not in review.
- **A B3 premise was fixed upstream mid-flight.** `main`'s `13f3bdb2` ("declare the inputs all
  13 stages read, was 1 of 13") covers the INPUT side; `observedIo.mjs` covers the OUTPUT side.
  Additive, not overlapping — but **the previous handoff's "440 of 458 undeclared" is no longer
  the baseline** and must not be quoted as something these PRs closed.

## Gotchas & landmines

- **Four repo gates pushed back during this work, and every one was obeyed rather than
  loosened.** Expect them:
  - *Module-size ratchet (200 lines).* Permits **no** growth in an already-oversized module and
    has no "accept growth" path. `stageTrace.mjs` sat at exactly 200, so its io half moved to
    `stageIoRecords.mjs`; `finalReportBuilder` and `unitPromptBlocks` were split the same way.
  - *Trace ratchet.* `appendTrace` calls per module are a FLOOR, so **moving** a call reads as
    deleting instrumentation. It refuses `--update` in that state by design — loosening must
    arrive as a hand edit to `baseline.json`. `stageTrace`'s floor is hand-lowered `6 → 4` with
    `stageIoRecords` at `2`; the arithmetic `6 = 4 + 2` is the justification.
  - *Facade re-exports are rejected.* Importers must point at a symbol's physical home.
  - *`SKILL.md` line budget (620).* Rejected a 17-line doc block; it is one line now.
- **A gate passing over an empty expectation set reads `pass, 0 violations`** — identical on
  screen to a clean run. Any future "0 phases" ledger is an instrumentation failure, never a
  healthy run.
- **A committed `run_report.json` is served verbatim when newer than the trace**, with a cyan
  "committed report" badge and no warning. The "no pipeline is registered" notice fires only on
  the *recompute* path. This is why the original empty-ledger bug survived: the screen looked
  authoritative.
- **Pipeline and cost channel are ONE fact** in `tools/run-dashboard/skillRegistry.mjs`.
  Registering a pipeline without its channel is worse than registering neither: all N rows
  reserve and every one reads `not_run`, so a healthy run renders as a pipeline that never
  started.
- **The trace is append-only and written live.** These changes affect what FUTURE runs record.
  BCIN-8194 cannot be retro-instrumented — its 25 historical unit records will never carry a
  `prompt_path`, and the dashboard's "agent prompts" section correctly lists outputs only there.
- **GitHub's `MERGEABLE` is pairwise against `main` only.** #513 and #517 both added the plan
  doc and both reported `MERGEABLE / CLEAN`; the collision would have surfaced on the second
  merge. Found by merging all three into a scratch worktree first. Do that before merging a
  stack.
- **New swallowing catches must be registered** in `silentFailureInventory.test.mjs`'s
  `ACCEPTED` map with a reason, or the build fails.

## Next command to run

```bash
node tools/run-dashboard/server.mjs --port 4317
```
