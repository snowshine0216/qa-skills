# Handoff — qa-browser-test's declared inputs, and a report that disagreed with its trace

## Goal

Close §1, §2 and §4 of
[`docs/prompts/run-trace/leftovers-after-dashboard-enhancements.md`](../prompts/run-trace/leftovers-after-dashboard-enhancements.md)
— the second item the router
[`after-gate-blindness-leftovers.md`](../prompts/run-trace/after-gate-blindness-leftovers.md) sends a
session to, and the one it calls "the largest open correctness work". Item 1 of that router
(`after-s11-part1.md` §1) and its §3–§4 landed in [#504](https://github.com/xuyin_mstr/qa-skills/pull/504).

## Branch + PR

- Branch: `claude/after-gate-blindness-leftovers-53fdd9`, worktree
  `.claude/worktrees/qa-browser-test-trace-analysis-ffc35b` — **preserved on the operator's
  instruction, do not delete it.**
- PR: [#506](https://github.com/xuyin_mstr/qa-skills/pull/506) — merged to `main`
- VERSION: `0.15.74.0`
- Six commits: the qbt input tables, the provenance comparison, the page, the handoff, the release
  bump, and one follow-up correcting what the page CLAIMS about an unstamped report (see below).

## Environment & ports

- Node 22+ via nvm. This worktree has a real `node_modules` directory already.
- Dashboard: `node tools/run-dashboard/server.mjs --port 4319` — **4317 is taken by another
  session's dashboard**, which serves ITS OWN checkout's code. Verifying a page change on 4317
  measures the other session.
- CI/hook scope: `npx vitest run lib/tests/ lib/run-trace/tests/ test-support/tests/ tools/run-dashboard/tests/`
- Ratchets: `npm run ratchet:qpo`, `npm run ratchet:qbt`, `npm run ratchet:trace`.

## Done (with evidence)

- [x] **§1 — qa-browser-test declares inputs for 13 of 13 stages, was 1 of 13.** The missing rule was
  the one that mattered: `loadState` reads `task.json` and `run.json` on every stage without
  exception. Per-stage reads are each grounded in their own read site, cited beside the entry.
  Evidence: the prompt's own measurement script now prints `with declared inputs: 13`, and
  `with a REQUIRED input: 12` — `init` creates the state files, so it reads them optionally.
- [x] **`stageTrace.mjs` honours `declared` per entry.** It hardcoded `declared: true`, so an
  optional read would have been recorded as a missing required input. Evidence: new case in
  `stageTrace.test.mjs`; the frozen manifest records `declared: false, present: false`.
- [x] **The 13/13 proof runs the real bracket.** `test/trace/stageTraceDeclaredInputs.test.mjs` drives
  `beginStageTrace` through every stage in `STAGE_HANDLERS` against a temp run dir and reads
  `trace.jsonl` — the shape #493 used for the orchestrator's 14 phases.
- [x] **Both §1 repairs re-broken.** Dropping the state files from the table → 12 failures across 3
  files including the empty-input-set and 13/13 cases; making `init`'s state files required → 3
  failures; restored → `114 passed | 1 skipped`.
- [x] **§2 cheap half — a null `generated_at` is `unknown_provenance`, not "committed report".**
  Live against the real store on 4319: **4 of the 5 committed reports** on disk report
  `unknown_provenance`, including the pilot `20260728T034041Z-020d2b9d`; the one stamped report
  (`qa-browser-test/.../20260728T100433Z-e4466533`) still reports `on_disk`.
- [x] **§2 honest half — recompute on load and compare.** New pure
  `lib/run-trace/dashboard/reportProvenance.mjs`, in the purity gate's entry-point list. It found a
  REAL divergence on the first run over real data: `20260727T111947Z-b9510658` lists the same
  `missing_declared_artifact@phase5a::1` violation **twice** where the reducer produces it once
  (`committed 2 / recomputed 1`). Screenshot taken of that banner at
  `http://127.0.0.1:4319/#qa-plan-orchestrator/BCIN-8194/20260727T111947Z-b9510658`.
- [x] **§4 — `hashchange`.** `openHash()` extracted from `boot()` and registered as one listener.
  Verified live by assigning `location.hash` on an already-open page: body and breadcrumb both moved
  to the new run with `performance.getEntriesByType('navigation')[0].type === 'navigate'` — i.e. no
  reload.
- [x] **Two defects found in my own diff by the pre-landing review, both fixed.** (1) The `try` in
  `reportFor` had grown to wrap the recompute, so a failing REDUCTION would have been reported as
  `recomputed_unparsable_report` — a claim about the committed file, which parsed fine — and then
  re-run the same failing reduction inside the `catch`. The try now wraps the parse and nothing else.
  (2) Filling in the input tables put a `join(runDir, …)` in every stage's path where ten of thirteen
  previously resolved nothing, so `beginStageTrace(undefined, 'execution')` went from a harmless empty
  declaration to a TypeError out of a function documented as *never throws*. Verified by running it;
  now wrapped the same way `appendInvocation` wraps its params builder, with the failure RECORDED as a
  `declared_io_unresolved` failed step rather than swallowed.
- [x] **Hostile-input probes on `reportProvenance`, run not described:** `generated_at` as a number
  and as `true`, `violations` as an object, `violations` containing `null`/`3`, `run` missing,
  `committed` as a bare `[]` and as `42` — no throw on any of them, and each lands on the right answer
  (unstamped / declined / compared).
- [x] **The extra reduction per L2 load is measured, not assumed:** 6–19 ms for
  `20260728T034041Z-020d2b9d`, the run with 131 artifacts.
- [x] **The explanation on the page was wrong and is fixed — the behaviour was not.** After shipping, I
  checked WHY every report on disk was unstamped instead of assuming: both `runReportCli` entry points
  pass `generatedAt: options.generatedAt || null`, and `--generated-at` exists to PIN the clock for
  reproducible output. So a report written on the ordinary path is **unstamped by construction** and all
  five on disk are — the label is true of all of them and distinguishes none. The page said the file
  "was hand-written, copied, or partially migrated", which the evidence does not support and would send
  an operator hunting a culprit that does not exist; it now says origin cannot be established, names why
  nothing is stamped, and points at the comparison as the half doing real work. Corroborated by
  accident: `20260728T100433Z-e4466533` read as STAMPED at 09:15 and unstamped at 09:48 the same day,
  because another session re-ran the report CLI over the shared `output/` tree without the flag.
- [x] **Suites green:** `lib/tests/ lib/run-trace/tests/ test-support/tests/ tools/run-dashboard/tests/`
  → `106 files, 1820 tests`. `skills/qa-browser-test/scripts/test/trace/` +
  `depClassifierDispatch` + `repositoryBoundary` + `lib/run-trace/tests/` + `tools/run-dashboard/tests/`
  → `60 files, 1124 passed | 1 skipped`. All three ratchets OK.

## Remaining (ordered)

**The next session's prompt is
[`docs/prompts/run-trace/after-declared-inputs-and-provenance.md`](../prompts/run-trace/after-declared-inputs-and-provenance.md).**
Its §1 is the upstream stamp fix this pass surfaced and deliberately did not make.

- [ ] **§3 of that prompt is already done** — #504's `504fa510` put annotation counts and the
  severity filter on L0/L1. Do not redo it; `viewModel.mjs` carries 9 annotation references.
- [ ] **§5 — the stratified-5 BACKTEST.** The last open item of the parent plan, prompt
  [`backtest-stratified-5.md`](../prompts/run-trace/backtest-stratified-5.md). Supervised, ~10 h.
- [ ] **Two committed reports on disk are wrong, and now visibly so.** The dashboard reports the
  divergence; nothing repairs the files. Deciding whether a stale `run_report.json` gets rewritten (by
  what, under whose authority) is a policy question this pass deliberately did not answer — the viewer
  must not write into what it observes.
- [ ] The remaining `TODOS.md` items under *"Surfaced by the after-S11 pass (v0.15.73.0)"*.

## Deviations

- **The plan offered to add `stageDeclaredIo.mjs` to the repository-boundary allowlist so `execution`
  could declare `test_progress.md`. The operator said to leave the allowlist alone**, so two reads are
  documented omissions instead: `execution`'s `test_progress.md` and `profile_collection`'s objects
  manifest. Both literals are owned by their repository module, and
  `test/run-artifacts/repositoryBoundary.test.mjs` fails the build on either appearing in a
  non-allowlisted `lib/` module. A test asserts no declared path ends in either name, so the omission
  is pinned rather than left to drift.
- **`repro_report` declares `final_report.md` `declared: false`, not `true`.** Node never reads it —
  `buildReproManifest:207` points the `qa-repro-reporter` subagent at it — and only on the dispatch
  arm, since a run with no failed or blocked scenario returns before the manifest is built.
- **No `provenance.recomputed` in the payload.** `differences` already carries both values per field,
  labelled which is which; shipping the whole recomputed report beside it would double every L2
  payload to say the same thing.
- **The differences list is not `dl.kv`.** That grid's first column is 136px and these field names are
  longer, so the values landed on top of the labels — caught on the first screenshot, not by a test.
- **§2's disagreement banner does NOT change the served numbers.** The committed report is still what
  L2 renders; it is real, it is just not this directory's reduction.
- **`beginStageTrace` gained a `resolveIo` seam** (4th arg, an options object, defaulted to the real
  table). It exists for one test — the one proving a THROWING table is recorded rather than swallowed
  — because no fixture can produce that case: a run dir bad enough to make the real table throw is too
  bad to write the record proving it was noticed.
- **`/ship` steps 8 and 9 were done inline, not by subagent.** This session's harness disallows
  spawning agents unasked, the same constraint #504 recorded. Both checklists were worked through
  against the diff by hand, and the two findings above came out of it.

## Gotchas & landmines

- **This session's first hour of edits went into the MAIN CHECKOUT, not the worktree.** Every tool
  path started `/Users/xuyin/Documents/Repository/qa-skills/...`, which is the main checkout that
  another session works in. Recovered with `git diff > patch` + `git -C <worktree> apply` + `git
  checkout --` on the nine tracked files and `rm` on the three new ones; the main checkout is clean
  again. **Check `git -C <worktree> status` after the first edit, not after the tenth.**
- **Port 4317 was already serving another session's dashboard**, and a `curl` against it looked like
  the new code silently failing. `server.mjs` prints `Port 4317 is already in use` and exits — read
  the log before concluding the change did not land.
- **`skills/qa-browser-test/scripts/lib/` has a 200-line-per-module ratchet, and this branch spent
  nearly all the slack.** The rewritten header put `stageDeclaredIo.mjs` at 203 and the
  never-throws wrapper put `stageTrace.mjs` at 204; `npm run ratchet:qbt` failed both times with
  `NEW oversized module`. The fix is to give lines back, not to raise the number. They now sit at
  **194** and **200** — `stageTrace.mjs` is AT the ceiling, so the next edit to it must free a line
  first.
- **The trace ratchet's baseline needed `--update` after this branch.** The new `appendTrace` in
  `stageTrace.mjs` took it from 22 calls to 23, which makes a baseline entry *improvable* — and
  `--update` only prunes, it cannot bank growth. `test-support/trace-ratchet/baseline.json` is one
  line different as a result.
- **Between 2 and 29 foreign vitest processes run in sibling worktrees.** `ps aux | grep "[v]itest" |
  wc -l` before believing any failure set, and `--no-file-parallelism` on a narrow target for a
  trustworthy signal. The full `skills/qa-browser-test/scripts/test/` suite exceeds a 120 s foreground
  budget — run it in the background.
- **`declared: false` on an input is not cosmetic.** Only `declared: true` counts toward the required
  tally the dashboard renders; `direction: 'out'` is the only thing the completeness gate reads today,
  and the discipline that keeps input declarations honest is what keeps that true.
- **`reportProvenance.mjs` is inside the purity gate** (added to `PURE_ENTRY_POINTS`). No `node:fs`,
  `process.env`, `Date.now()` or `new Date()` in it or anything it imports.
- **The provenance comparison must stay narrow.** A deep diff of the two reports disagrees on
  `generated_at` for every run alive, so it would fire on every load and mean nothing.

## Next command to run

```bash
node tools/run-dashboard/server.mjs --port 4319
```

Then read [`after-declared-inputs-and-provenance.md`](../prompts/run-trace/after-declared-inputs-and-provenance.md).
