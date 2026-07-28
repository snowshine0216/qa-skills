# Handoff — run-trace for qa-browser-test (B0)

**Date:** 2026-07-28
**Plan:** [`plans/2026-07-28-run-trace-qa-browser-test.md`](../../plans/2026-07-28-run-trace-qa-browser-test.md)
**Parent plan:** [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md) (revision 3)
**Parent handoff:** [`docs/handoffs/2026-07-28-run-trace-pilot-fixes.md`](2026-07-28-run-trace-pilot-fixes.md)

## Goal

Bring qa-browser-test onto the shared `lib/run-trace/` layer the parent plan built for
qa-plan-orchestrator, add a cross-run per-phase workbook, and consolidate both skills into one
dashboard. **B0 — run identity, run-scoped directories, main-root resolution, and the
strategy-test fold-in — is COMPLETE** as of session 2, except the migration `--apply`, which is
operator-gated. B1–B4, X1 and S7–S9 remain.

## Branch + PR

- Branch: `claude/qa-browser-test-trace-analysis-ffc35b` (worktree
  `.claude/worktrees/qa-browser-test-trace-analysis-ffc35b`)
- PR: see the branch's PR on GitHub — opened at the end of this session
- Commits: `2b727b4a` (plan), `e047bfb7` (migration message), `86b1dfd9` (run identity),
  `8f27ff06` (run-scoped dirs)

## Environment & ports

Nothing to bring up — no services, no ports. Node 22+ via nvm.

**This worktree has an EMPTY `node_modules`** (only `.vite` caches). `npx vitest` still works by
resolving from the main checkout, but any test that *reads* `<repoRoot>/node_modules` fails
spuriously — `skillGovernance/vitestConfigParity.test.mjs` is the one that does. Run `npm install`
in the worktree, or accept that one extra red test and ignore it.

No new env vars. `QA_SKILLS_MAIN_ROOT` already existed and is now honoured by qa-browser-test too
(it overrides the resolved main worktree root; tests use it to sandbox).

## Done (with evidence)

- [x] **Spec written and committed** — `2b727b4a`, 13 "decisions likely to change", verification
      table. Follows `~/.claude/templates/plan-template.md`.
- [x] **Migration planner names the field it actually missed** — `e047bfb7`. It reported
      `[id from directory name — no run.json]` for all 20 qa-browser-test directories; the real
      cause for most was a missing `run_key`. Evidence: re-running
      `node lib/run-trace/cli/migrateRuns.mjs --skill qa-browser-test` now separates two groups the
      old message merged — `BCDA-9359` and its two variants genuinely have no `run.json`, while
      `BCDA-8653`, `BCED-4819` and the rest have one without a key. A pinning test asserts every
      reason the planner can emit has a distinct phrasing, so a new one cannot reach an operator as
      `undefined`.
- [x] **`run_key` + `finalized_at` on qa-browser-test's `run.json`** — `86b1dfd9`. `finalized_at`
      had **zero** occurrences in the entire skill, so `classifyRunStatus` would have called every
      run `in_progress`/`abandoned`, `checkCompleteness` would have returned `not_yet_evaluated`
      forever (**the completeness gate could never have fired**), and `writeLatestPointer` was
      never reached — the migration dry run said so directly: `LATEST POINTERS (0)`. Stamped in
      `finishStage`, the one seam every stage goes through that returns `run`.
- [x] **Run-scoped directories + main-root resolution** — `8f27ff06`. Evidence:
      `bash tests/qa_browser_run_boundary.sh` → 8 assertions;
      `bash tests/run_trace_main_root.sh` → 7 assertions, and it printed
      `mode: LINKED WORKTREE`, so it genuinely exercised the stranding case rather than passing
      trivially.
- [x] **`lib/run-trace/mainRoot.sh` extracted, both skills source it** — rather than copy
      qa-plan-orchestrator's `main_repo_root()` into qa-browser-test.
- [x] **`run-context/runIdentity.mjs` extracted** — `workflowState.mjs` 320 → **293**, below its
      recorded ratchet baseline of 301.
- [x] **Both ratchets green** — `npm run ratchet:qbt` and `npm run ratchet:qpo`:
      "OK — no ratchet regressions".
- [x] **strategy-test folded under the run dir (plan decision 5)** — session 2. Evidence: the red
      run printed the old shared path `<repoRoot>/output/strategy-test/runs/TEST-INIT-1`; after the
      change, `run.json.strategy_test_run_dir` is `<runDir>/strategy-test/TEST-INIT-1` and two runs
      of ONE feature get two live dirs. `npx vitest run lib/strategy-test skills/qa-browser-test`
      → **259 files, 4,324 passing, 0 failing**. Both ratchets green. Both bash tests green
      (`qa_browser_run_boundary` 12 assertions; `run_trace_main_root` 7, mode `LINKED WORKTREE`).
- [x] **Full suite: 13,656 passing, 4 failing** — session 2, and the 4 are the same pre-existing
      files named below (`vitestConfigParity` now passes after `npm install`). The 2
      `qaSkillDocumentationDiagrams` failures read `docs/recent-qa-skill-enhancements.html`; the
      other 2 are qa-plan-orchestrator. This session's diff touches only `skills/qa-browser-test/`.
- [x] **Full suite at session 1: 13,520 passing.** The 4 remaining failures were **proven** pre-existing, not
      assumed: a detached worktree at the merge-base (`77c9afd4`) was created, `node_modules` linked
      in, the same four files run, and the failing test **names** diffed — byte-identical.

## Remaining (ordered)

### 1. ~~Finish B0 — the strategy-test fold-in~~ — DONE (session 2 of B0)

Plan decision 5 is implemented. `run.json.strategy_test_run_dir` is now absolute at
`<run-dir>/strategy-test/<FEATURE_KEY>/`, so a run is one directory and "persist a backtest" means
copying one path. See "Session 2 — what changed and what the last handoff got wrong" below.

**Two of the three findings the previous handoff left here were wrong, and acting on them would
have caused a regression.** Do not resurrect them:

1. ~~Point `repoRoot.mjs` at `resolveMainRepoRoot()`~~ — **NO.** Its result is not a data root. It
   is passed as `--repo-root`, and `lib/strategy-test/sessionRunner.mjs:225` hands that to
   `stageFile({ cwd: repoRoot })`, which runs `git add`. Knowledge articles under
   `skills/strategy-test/` are git-tracked, and `finalizeRun` also calls
   `preexistingModifiedFiles({ cwd: repoRoot })` (`git status`). Repointing it at the main
   worktree makes a worktree's `knowledge_save` stage stage files into the MAIN checkout's
   working tree, onto whatever branch it has out. It is correctly worktree-local at 11 of its 13
   call sites, and the approved plan's B0 file list never included the file.
2. ~~Split CODE root from DATA root in `initStage.mjs`~~ — **nothing to split.** Both uses there
   (the CLI path and `--repo-root`) are CODE/checkout roots, per finding 1. `QA_STRATEGY_TEST_REPO_ROOT`
   confirms it from the test side: ~20 test files set it, and `createStrategyTestRepoFixture`
   builds it as a `git init`'d directory with `bin/` and `lib/` copied in.
3. **The fold-in was the real item** — and it closes the data stranding *by construction*: the
   qa-browser-test run dir is already main-root-resolved as of `8f27ff06`, so folding the
   strategy-test tree under it inherits that with no second resolver.

### 2. ~~Stop at the migration~~ — APPLIED (session 2), with a caveat that needed operator input

`--apply` ran with the operator's explicit go-ahead. Evidence:

- **20 directories moved, 6 skipped (`already_migrated`).** All six variants grouped under their
  base feature exactly as the dry run predicted, with zero code change.
- **All 13,251 files byte-identical.** A sha1 manifest of every file under
  `output/qa-browser-test/` was taken before and after and diffed: the content multiset is
  unchanged, so nothing was lost or altered. The `.run-trace-migration` staging directory was
  cleaned up.
- Top level went 26 → 20 directories.

**The caveat — `LATEST POINTERS (0)`, and why that mattered.** No legacy run carries `finalized_at`
(it is only stamped going forward), so the migration wrote no pointers, and
[`resolveLatestRunDirIn`](../../lib/run-trace/resolveRunDir.mjs) line 97 falls back to
`runs[runs.length - 1]` — the **lexicographically last** run. For the **four** features that have
variants, that silently picked the wrong directory, where before migration the flat fallback had
picked the real run:

| Feature | Lexicographic pick | Pointer now names |
|---|---|---|
| `BCIN-8194` | `legacy-BCIN-8194.bak-20260724-preregen` (37 files) | `legacy-BCIN-8194` (444) |
| `BCIN-8211` | `legacy-BCIN-8211.descoped-discarded-20260626` (20) | `legacy-BCIN-8211` (981) |
| `BCDA-9359` | `legacy-BCDA-9359-new-env` (**0 files**) | `legacy-BCDA-9359-demo` (18) |
| `BCED-4819` | `legacy-BCED-4819-xverify-0613b` (1519) | unchanged — newest by mtime and a real run |

`latest` pointers were written for all four via `writeLatestPointer` (the same function the
migration uses, so the format is identical), and every one of the 20 features was then verified to
resolve to a non-empty run. **Watch for this if you migrate another skill**: a tree whose runs all
predate `finalized_at` gets zero pointers, and lexicographic order is not recency.

### 3. Then B1 → B2 → B3 → B4 → X1 → PILOT → S7 → S8 → S9

Per the plan's Steps section. B1's first move is `readCostEvents` / `generateRunReport` gaining a
`costEventsFilename` parameter — qa-browser-test writes `events.jsonl`, not `cost_events.jsonl`.

**X1 feasibility, checked this session:** `exceljs@4.4.0` resolves from the registry, so decision 8
is actionable. It would be the **5th** runtime dependency (`@larksuiteoapi/node-sdk`,
`@markxmind/markxmind-core`, `dotenv`, `jszip`). Worth knowing before you commit: **`jszip` is
already a runtime dep**, which is the substrate decision 8's rejected alternative would have
hand-rolled on — so the "one more dep" cost is real but the alternative is not as expensive as the
decision implies. Decision 8 stands; this is context, not a reversal.

## Session 2 — what changed and what the last handoff got wrong

**B0 is now complete.** The strategy-test fold-in landed; the migration `--apply` still awaits the
operator (item 2 above).

Changed:

- **`scripts/lib/pipeline/strategyTestBegin.mjs` (new)** — `resolveStrategyTestRunsRoot(runDir, env)`
  (pure) + `beginStrategyTestRun({runDir, featureKey})` (I/O), extracted from `runInit` because the
  qbt ratchet caught `runInit` 169 → 188 and the module 204 > 200. Both green after the extraction.
- **`initStage.mjs`** — the 30-line spawn block collapsed to one call; `spawnSync`,
  `resolveRepoRoot` and `resolve` imports dropped.
- **`SKILL.md`** — the Output tree still documented the pre-`8f27ff06` flat
  `output/qa-browser-test/<RUN_ID>/`. Now `<FEATURE_KEY>/runs/<RUN_ID>/`, with `strategy-test/`
  in the tree and the legacy location recorded.
- **Tests** — 2 fold-in integration tests (default location; two runs of ONE feature get two
  distinct dirs) + 4 unit tests on the pure runs-root choice, including the `''`-override case,
  since `resolve('')` answers cwd.

Three things worth knowing that were not in the last handoff:

1. **The old default was worse than "flat".** `resolveRunDir` returned a *relative* string, so
   `mkdir` created the tree at the process **cwd** while `bindStrategyTestRun` recorded it against
   `repoRoot`. The two silently disagreed whenever cwd ≠ repoRoot — the stored path pointed at a
   directory that was never created. The red test run showed exactly this. It only "worked" because
   cwd and the worktree root normally coincide.
2. **`QA_STRATEGY_TEST_RUNS_ROOT` is preserved as the escape hatch** and takes precedence, which is
   why ~20 sandboxed test files needed no changes.
3. **Nothing enumerates `output/strategy-test/runs/*`** — verified by grep before folding in, so no
   globber lost sight of runs. `runnerPaths.mjs:38` was its only producer.

## Deviations

Four, all of them corrections made mid-session rather than departures from the approved plan:

1. **`lib/run-trace/mainRoot.sh` was extracted** rather than copying qpo's `main_repo_root()` into
   qa-browser-test. The plan said "update `common.sh`" without saying how.
   `lib/run-trace/paths.mjs`'s own header warns that two resolvers for one rule is how the output
   trees split apart, and a second bash copy would have made three.
2. **`run-context/runIdentity.mjs` was extracted.** Not in the plan. Forced by the qbt ratchet
   catching `workflowState.mjs` growing 301 → 320; the ratchet has no accept-growth verb by design.
   Cheap because `defaultRun` had **zero** production importers outside its own module — the two
   greps that looked like consumers were `defaultRunGit` and `defaultRunCli`.
3. **The new resume flag is `--resume-run-id`, not `--run-id`.** The plan says `--run-id`. It is
   already taken in qa-browser-test's `run.sh` meaning the **feature** identifier. The first draft
   added a second `--run-id` case to the same `case` statement — bash takes the first match, so it
   was dead code that would have read as a working flag.
4. **`runShDryRun.test.mjs` was sandboxed via `QA_SKILLS_MAIN_ROOT`.** With the root now resolving
   to the MAIN checkout, an unsandboxed test would have written its runs into the real `output/`
   tree from whichever worktree ran it. A refusal test was added in the same file.

## Gotchas & landmines

- **Four tests are red on `main` and are not yours.** `lib/tests/qaSkillDocumentationDiagrams`
  (×2), `runPhase2_5` (matching-digest spine reuse), `featureKeyedBacklink`. Prove any suspected
  regression against a **detached worktree at the merge-base** — never `git stash`. The recipe that
  worked: `git worktree add --detach /tmp/check <base>`, symlink the main checkout's
  `node_modules` in (the new worktree has none, and vitest cannot even start without it), run the
  files, diff the failing test **names**.
- **`vitestConfigParity` is a fifth apparent failure and is environmental.** It reads
  `<repoRoot>/node_modules/vitest/package.json`; this worktree's `node_modules` is empty. It passes
  at both revisions once deps resolve.
- **`--run-id` in qa-browser-test means the FEATURE key**, not a run id. `--resume-run-id` names a
  run. Do not "fix" this by renaming `--run-id` — 35 test files and the operator's muscle memory
  depend on it.
- **The qbt ratchet forbids facade re-exports.** After splitting a module, importers must reach the
  *physical* home; a convenience `export { x } from './newHome.mjs'` fails the check. That is why
  34 files had their `defaultRun` import repointed rather than re-exported.
- **Do not rename `events.jsonl`.** It is the completeness gate's independent oracle and must stay
  byte-stable; renaming also breaks `eventsLogger`'s idempotency key and every existing run dir.
  B1 adds a filename parameter instead.
- **macOS `/private/var` vs `/var` is a live trap.** `mktemp -d` answers `/var/...` while the
  resolver canonicalizes to `/private/var/...`, and two spellings of one directory are two output
  trees. `tests/qa_browser_run_boundary.sh` tripped on exactly this; use `cd "$(mktemp -d)" && pwd -P`.
- **`--repo-root` on `bin/strategy-test-run` is a GIT CHECKOUT root, not a data root.** It reaches
  `stageFile({ cwd: repoRoot })` → `git add` and `preexistingModifiedFiles({ cwd: repoRoot })` →
  `git status`. Treat any proposal to main-root it as a regression, and read
  `sessionRunner.mjs:214-282` before believing otherwise.
- **Test debris exists in BOTH output trees and is pre-existing, not live.** 6 dirs in the MAIN
  checkout's `output/qa-browser-test/` (stamped 14:37, before `8f27ff06`'s sandboxing at 14:55) and
  29 in this worktree's `output/strategy-test/runs/` (from the cwd-relative default the fold-in
  removed). A full `npm test` after the fold-in added to neither — verified with
  `find ... -newermt`. Left in place: they are in the operator's data tree.
- **`tests/run_trace_main_root.sh` prints which mode it ran in.** From the main checkout its
  assertions still pass but prove much less — the worktree case is only exercised when main root and
  current root differ. Trust the `LINKED WORKTREE` line.

## Next command to run

**B0 is fully closed** — code shipped (PR #449, merged), migration applied, `latest` pointers
written. The next session starts B1. **Reuse this worktree**; it already has `npm install` done and
`main` merged in.

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/qa-browser-test-trace-analysis-ffc35b && git pull origin main
```

Then B1's first move, per the plan — the filename parameter:

```bash
grep -n "COST_EVENTS_FILENAME" lib/run-trace/reportIo.mjs
```

The pilot feature is **BCIN-8194**; its run now resolves correctly to the 444-file
`legacy-BCIN-8194` (see item 2), and its `scenarios/campaign_0203fa5f:master/` is the fixture B2's
unit-grain test is specced against.
