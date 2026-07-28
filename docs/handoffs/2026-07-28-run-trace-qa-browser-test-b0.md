# Handoff — run-trace for qa-browser-test (B0)

**Date:** 2026-07-28
**Plan:** [`plans/2026-07-28-run-trace-qa-browser-test.md`](../../plans/2026-07-28-run-trace-qa-browser-test.md)
**Parent plan:** [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md) (revision 3)
**Parent handoff:** [`docs/handoffs/2026-07-28-run-trace-pilot-fixes.md`](2026-07-28-run-trace-pilot-fixes.md)

## Goal

Bring qa-browser-test onto the shared `lib/run-trace/` layer the parent plan built for
qa-plan-orchestrator, add a cross-run per-phase workbook, and consolidate both skills into one
dashboard. **B0 — run identity, run-scoped directories, main-root resolution — is the committed
scope of this session.** B1–B4, X1 and S7–S9 remain.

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
- [x] **Full suite: 13,520 passing.** The 4 remaining failures were **proven** pre-existing, not
      assumed: a detached worktree at the merge-base (`77c9afd4`) was created, `node_modules` linked
      in, the same four files run, and the failing test **names** diffed — byte-identical.

## Remaining (ordered)

### 1. Finish B0 — the strategy-test fold-in (start here)

Plan decision 5. `run.json.strategy_test_run_dir` folds under the qa-browser-test run dir, so a run
is one directory and "persist a backtest" means copying one path.

Three findings from this session that scope it:

1. **`skills/qa-browser-test/scripts/lib/run-context/repoRoot.mjs:9` is a THIRD
   module-location resolver** (`resolve(MODULE_DIR, '../../../../..')`). `common.sh` is fixed;
   this one is not, so strategy-test is still worktree-stranded on the **node** side. Point it at
   `resolveMainRepoRoot()` from `lib/run-trace/paths.mjs`.
2. **`initStage.mjs:152` conflates CODE root and DATA root in one variable.** The same `repoRoot`
   builds `join(repoRoot, 'bin', 'strategy-test-run')` — which must stay **worktree-local**, or a
   worktree executes the main checkout's older CLI — and is passed as `--repo-root` for data.
   Split them the way `common.sh` splits `CODE_ROOT` from `REPO_ROOT`. **Do this before the
   resolver change**, or fixing the resolver silently repoints the CLI path.
3. **The fold-in itself is small.** `initStage.mjs:153-157` already supports a `--runs-root`
   override (and `QA_STRATEGY_TEST_RUNS_ROOT`). Pass `<qbtRunDir>/strategy-test` unless the env var
   is set. `bin/strategy-test-run begin` is keyed on `task.run_id` — the **feature** key — which is
   why two runs of one feature share a strategy-test run today.

`lib/strategy-test/runBinding.mjs` already stores an **absolute** path plus the checkout root
(BCIN-8194 Phase 1c), with legacy-relative back-compat. Gap 5 in the plan overstates the relative-path
risk for *new* runs; the live risk is the flat `runs/<KEY>` layout and `repoRoot.mjs`.

### 2. Stop at the migration — do not run `--apply` without the operator

`node lib/run-trace/cli/migrateRuns.mjs --skill qa-browser-test --apply` physically moves **20 real
directories** in the main checkout's `output/qa-browser-test/`. Dry-run it, show the operator the
mapping, and get an explicit go-ahead. The dry run is safe and free — run it as often as you like.

The mapping is already correct with zero code change: `FEATURE_KEY_RE` groups all six variants under
their base feature (`BCED-4819-defect-driven` → `BCED-4819/runs/legacy-BCED-4819-defect-driven`),
which is the "variants become runs of the base feature" disposition the operator chose.

### 3. Then B1 → B2 → B3 → B4 → X1 → PILOT → S7 → S8 → S9

Per the plan's Steps section. B1's first move is `readCostEvents` / `generateRunReport` gaining a
`costEventsFilename` parameter — qa-browser-test writes `events.jsonl`, not `cost_events.jsonl`.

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
- **`tests/run_trace_main_root.sh` prints which mode it ran in.** From the main checkout its
  assertions still pass but prove much less — the worktree case is only exercised when main root and
  current root differ. Trust the `LINKED WORKTREE` line.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/qa-browser-test-trace-analysis-ffc35b && npm install
```

Then start item 1 — split CODE root from DATA root in `initStage.mjs`, before touching
`repoRoot.mjs`:

```bash
sed -n '145,175p' skills/qa-browser-test/scripts/lib/pipeline/initStage.mjs
```
