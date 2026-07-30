# Handoff — dashboard phase ledger + relative `--run-dir`

## Goal

Two fixes that came out of one investigation: a qa-browser-test run rendering an empty phase
ledger in the run-trace dashboard, and the run-report CLIs crashing on a relative `--run-dir`.
Both are complete and merged; this records the reasoning that is not obvious from the diffs, and
the follow-ups that were deliberately left out of scope.

Started from: "why is there no ledger showing up in the error analysis dashboard for
`output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533`".

## Branch + PR

- `claude/ledger-error-analysis-dashboard-964075` — PR #507, commit `3fc93748`.
  Registers qa-browser-test's pipeline **and** its cost channel in the dashboard's skill registry.
- `claude/relative-rundir-crash` — PR #508, commit `f781c6a5`.
  Resolves a relative run directory before deriving a main root from it.

Both were `MERGEABLE` / `mergeStateStatus: CLEAN` against `main` with no CI checks configured —
the `pre-push` hook is the only automated gate in this repo, and it ran green on both.

## Environment & ports

- Dashboard: `node tools/run-dashboard/server.mjs --port 4317`, viewer at http://localhost:4317.
  It is a read-only viewer with exactly one write surface (`POST /api/annotate`); it never writes
  into a run directory.
- A long-lived instance was running from the **main checkout** during this work (started 07:02).
  It therefore served old code all session — worth knowing before concluding a fix "didn't take".
  Restart it after pulling `main`.
- Tests: `npx vitest run <paths>`. A **fresh worktree has no `node_modules`** and must be linked
  before anything works properly:

  ```bash
  ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
  ```

  Without it `npx` still finds vitest by walking up to the main checkout, so suites appear to run —
  but per-package checks (`vitestConfigParity`) fail on missing paths and unrelated skill tests
  time out at 20–55s. Those failures look real and are not.

## Done (with evidence)

- [x] Root-caused the empty ledger. `stageExpectations` (`lib/run-trace/completeness.mjs:98`) maps
      over the `pipeline` argument **only** — deliberately, so the trace is never its own oracle.
      `REGISTRY` in `tools/run-dashboard/skillRegistry.mjs` held `qa-plan-orchestrator` alone, so
      qa-browser-test reserved nothing, and nothing reserved is nothing to violate. Evidence:
      `pipeline=[]` → 0 stages; the skill's own 13-stage pipeline → 13 stages, over the real
      531-line trace.
- [x] Registered pipeline + cost channel together — PR #507, commit `3fc93748`. A/B on a real run
      directory (`BCDA-8653/legacy-BCDA-8653`): 0 phases + "no pipeline is registered" before,
      13 phases after (7 `untraced`, 6 `not_run`).
- [x] Refreshed BCIN-8194's committed report and durable record via the skill's own CLI:
      `stages: 0` → `13`, `reserved 13 / ran 10 / not_run 3`, gate `pass`.
- [x] Fixed the relative `--run-dir` crash — PR #508, commit `f781c6a5`. The exact reported
      command: exit 1 with an `INVALID_LAYOUT_ROOT` stack trace before, exit 0 and
      `finalized  pass  0 violation(s)` after.
- [x] `3104 passed | 1 skipped` across `lib/`, `test-support/`, `tools/run-dashboard/` and both
      skills' trace suites. `1823 passed` in the pre-push gate on #508, `1809 passed` on #507.

## Remaining (ordered)

- [ ] Restart the `:4317` dashboard from the merged `main` so its **recompute** path picks up the
      registry fix. Until then only the committed-report path is correct there.
- [ ] Decide whether a phase legend is worth authoring for qa-browser-test. Its registry entry
      carries `phaseNotes: {}` on purpose — rows are labelled by stage id, which is honest but
      gives `repro_report`'s `not_run` no stated reason the way phase4c's has one. If you add
      notes, they need a committed doc to drift-guard against, the way
      `buildPhaseLegendRows` guards qa-plan-orchestrator's.
- [ ] Consider whether `generateRunReport` should say something when it cannot claim a durable
      slot. `durablePath: null` is documented and intended for an unmanaged directory, but it is
      silent, and silence is how the relative-path bug would have re-entered as a missing durable
      record instead of a crash. Not urgent — `describeManagedRun` now refuses relative paths
      outright, so no caller can rederive `"."`.
- [ ] Instrumentation coverage on qa-browser-test artifacts is low: the BCIN-8194 run declared
      only **5 distinct paths** across 107 io records, so 440 of 458 files render `undeclared`.
      Not a bug — but it means the completeness gate can promise nothing about almost every file
      the run produced. Worth a decision on whether scenario dirs, spawn manifests and the
      `coverage_v3_*` family should go through the io hook.

## Deviations

- **Registry, not sniffing, for the cost channel.** `indexIo.mjs` already reads both
  `cost_events.jsonl` and `events.jsonl`, so mirroring that in the dashboard looked cheaper. It is
  wrong here: `indexIo` reads both only for the activity tail, where a wrong file can at worst
  fail to move a timestamp forward. On the report path the channel decides a *verdict*, and
  `reportIo.mjs` refuses to guess between the names for exactly that reason.
- **`describeManagedRun` refuses a relative path rather than resolving one.** Resolving there
  would have been the smallest diff and would have fixed every caller at once. Rejected: it is a
  decomposition, and reading cwd would make its answer depend on where the caller stands. The
  resolve went to the two callers that touch the disk instead.
- **`pointLatestAtRun` was pulled into scope.** The change above silently converted that
  function's crash on a relative path into a skipped `latest` pointer — indistinguishable at its
  one call site (`phase7PlanPromotion.mjs:114`) from the `FQPO_RUN_DIR` override case that
  *should* be skipped. It got its own `resolve()` and a test. Trading a crash for silence would
  have been worse than the original bug.
- **The `INVALID_LAYOUT_ROOT` message was reworded, not re-plumbed.** Naming the offending
  `runDir` directly would mean threading a parameter through `durableRunsRootFor` →
  `durableFeatureRootFor` → `durableRecordFor` — API churn on a pure path module for a message
  that should now be unreachable from that route.
- **Work was briefly done on `main` by mistake.** Three files under `tools/run-dashboard/` were
  edited in the main checkout while it was on `main`. Nothing was committed; the diff was captured,
  `main` was reverted to clean, and the patch was reapplied on the branch. Flagged here so it is
  not discovered later in a reflog.

## Gotchas & landmines

- **Pipeline and cost channel are ONE fact.** Registering a pipeline without its channel is worse
  than registering neither: all N rows reserve and every one reads `not_run`, so a healthy run
  renders as a pipeline that never started — a confident wrong answer replacing a visibly empty
  one. `skillRegistry.mjs` says this where the next entry gets added; do not split them.
- **A committed `run_report.json` is served verbatim when it is newer than the trace.** So a bad
  report keeps being served with a cyan "committed report" badge and no warning — the
  "no pipeline is registered" notice only fires on the *recompute* path (`computed()`), never when
  a committed report is served. That is why this bug survived: the screen looked authoritative.
- **`stampProvenance.mjs` is NOT in the pure closure**, so `resolve()` there is in bounds. Only
  `reportIo.mjs` imports it, and `reportIo` is on `tracePurity`'s impure list. An earlier draft of
  those code comments claimed the module was pure; it is not. The reason to keep
  `describeManagedRun` cwd-free is determinism, not the purity walk.
- **A gate passing over an empty expectation set reads `pass, 0 violations`** — identical on the
  page to a clean run. Any future "0 phases" screen should be treated as an instrumentation
  failure, never as a healthy run.
- **`--generated-at` matters for reproducibility.** Omitting it leaves `generated_at: null` in the
  report. Staleness is measured from file mtimes, not that field, so nothing breaks — but a
  report with no stamp is harder to reason about later.
- **`runReportCli --run-dir` wants an absolute path on `main` before #508 lands.** Post-merge,
  relative works.

## Next command to run

```bash
node tools/run-dashboard/server.mjs --port 4317
```
