# Handoff — S9 leftovers fixes

## Goal

Close §1–§3 of [`docs/prompts/run-trace/leftovers-after-s9.md`](../prompts/run-trace/leftovers-after-s9.md)
— the four findings the S9-minimal dashboard surfaced and deliberately did not fix. §1 is the one
that mattered: the completeness gate reported `fail` on the flagship traced run for an artifact that
is on disk, so the pilot's headline verdict was wrong and every reading taken off it inherited that.

Parent plan: [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md)
revision 3. S0–S7, S10, PILOT and S9-minimal were already done; this pass closes the leftovers.

## Branch + PR

- Branch: `claude/s9-leftovers-fixes-975d66` (worktree `adoring-spence-d47536`)
- PR: **none yet** — 6 commits are local and unpushed at time of writing.
- VERSION bumped `0.15.67.0` → `0.15.68.0`; CHANGELOG entry written.

```
827aca3b chore(release): 0.15.68.0 — S9-leftovers fixes
e11ed397 fix(run-trace): close three holes the pre-landing review found in this branch
ee50a370 docs: mark the four S9-minimal dashboard findings landed
7d141542 fix(run-trace): two dashboard guards raised by the S9 adversarial review
c4b164dd fix(json-io): name the file a JSON parse failed on, and carry a code
a3210a61 fix(run-trace): supersede a declared output's absence with its later presence
```

## Environment & ports

A fresh worktree has no `node_modules` and every suite fails without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm (measured on v25.8.1). The dashboard, for eyeballing a run:

```bash
node tools/run-dashboard/server.mjs   # http://127.0.0.1:4317
```

It takes no `--main-root`: `lib/run-trace/paths.mjs` resolves the MAIN checkout via
`git --git-common-dir`, so a linked worktree reads the same `output/` tree the runs live in.

## Done (with evidence)

- [x] **§1 — the gate no longer counts a re-declared output that later landed.** `traceEvidence`
      folds `declaredOut` per `(key, path)`, last record wins; a non-boolean `present` is "not
      recorded" and supersedes nothing. Commit `a3210a61`. Evidence: BCIN-8194 run
      `20260728T034041Z-020d2b9d` re-generated via
      `skills/qa-plan-orchestrator/scripts/lib/trace/runReportCli.mjs --run-dir <dir>` —
      `completeness.verdict` **`fail`/4 violations → `pass`/0**. Dashboard confirmed by screenshot
      both ways: the P7 row's red `4 outstanding` chip is gone and the gate card reads
      `pass · 0 violations`. Four regression cases in `lib/run-trace/tests/completeness.test.mjs`,
      two of which were observed failing before the fix.
- [x] **§2 — a JSON parse failure names its file.** `parseJsonNamed` in `lib/json-io.mjs`; `readJson`
      routes through it (~203 call sites), as do `requestFulfillmentTracking`'s three raw parses.
      Commit `c4b164dd`. Evidence: both required messages produced against a real empty and a real
      truncated artifact through `assertRequestFulfillmentReady` — each names the absolute path,
      carries `code: JSON_PARSE_FAILED`, and reports `instanceof SyntaxError === true`.
- [x] **§3 — both guards, one commit.** `phaseRow` orders/dedupes attempts; `buildL0` reads
      `list(index?.features)`. Commit `7d141542`. Evidence: three cases red before the fix, including
      the exact garbled string `…on attempt 2, 0 on attempt 2`.
- [x] **Pre-landing review round.** Three reviewers (code-reviewer, silent-failure-hunter,
      general-purpose adversarial). They found **one P0 and one P1 in this branch's own new code**;
      both fixed in `e11ed397` with regression tests. See Deviations.
- [x] **The two deterministic known-red tests are pre-existing.** Proven at the branch point
      (`f8b6f5e7`) in a detached worktree, not by `git stash`: `runPhase2_5` matching-digest and
      `featureKeyedBacklink` fail there with none of this branch's code present.
- [x] Affected suites green together: 952 passing across `lib/tests/json-io.test.mjs`,
      `lib/run-trace/tests/`, `tools/run-dashboard/tests/`,
      `skills/qa-plan-orchestrator/scripts/test/workflowState/`.

## Remaining (ordered)

- [ ] **Confirm the full four-gate `npm test` on the final commit, and capture the vitest failure
      list.** NOT yet done at time of writing — this is the top item. An earlier full run reported
      `❌ JavaScript (vitest) (exit 1)` with the other three gates green, which is consistent with
      the known-red baseline (≈9 files / 14 tests) but was **not** confirmed failure-by-failure, and
      it predates `e11ed397`. Capture full output — `npm test 2>&1 | tail -30` truncates the FAIL
      lines and is why this is still open. Compare the failing set against the baseline before
      trusting it.
- [ ] Push the branch, open the PR, merge. PR body drafted (Summary / Test plan / Review notes /
      Coverage / Plan completion / Version).
- [ ] The four **pre-existing** findings the review surfaced, recorded in `TODOS.md` under
      *"Surfaced by the S9-leftovers pre-landing review"*. The first is the significant one: the
      sticky trace-write flag is read through `readJson(...).catch(() => null)`, so a truncated
      `run.json` becomes "no sticky flag" and the completeness gate reports **clean on a run whose
      trace writer died** — the gate UNDER-reporting, the mirror image of the over-reporting §1 just
      fixed, and the failure mode that flag exists to prevent.
- [ ] **§4 — the stratified-5 backtest.** Deferred by the prompt itself: *"~10 h across supervised
      sessions — the pipeline halts at every `SPAWN_MANIFEST` waiting for a dispatch, so this is a
      session you sit with."* §1 was its stated precondition and is now done. Nothing was discarded:
      `qa-plan-orchestrator/BCIN-8171` run `20260729T032131Z-ea228563` is on disk, `in_progress`,
      paused at phase 2.5, resumable, and the dashboard renders it correctly today. Look at it before
      deciding resume-vs-restart. Candidates: `BCIN-8171`, `BCIN-8038`, `BCVE-8234`, `BCED-4819`,
      `BCIN-8337`.
- [ ] **§5 — S8 (annotations) stays unbuilt, and that is the decision.** *"Do not build S8 because it
      is the next unbuilt item on a list."* Build the consumer first, or leave both. S11 (test + eval
      sweep, giving the trace ratchet a trigger) is still open and independent.

## Deviations

- **§2's stated root cause is not what the trace shows.** The prompt says the resume "read the
  classifier's output before the dispatch had produced it." It did not: the failure at
  `10:27:10.290` **precedes** the `prompt_sidecar` step that the classifier dispatch emits, so it
  happened before the prompt was built. The likeliest site is `assertRequestFulfillmentReady` —
  phase 7's second call, whose absence branch named the path while its parse branch did not. Which
  file it actually was is exactly what the bare error destroyed, which is why the fix went into the
  shared reader rather than one call site.
- **§3's `run_report.json` item was fixed as normalization at the point of consumption, not as
  validation-on-read.** `TODOS.md` proposed validating the report on read; the prompt said *"do not
  turn §3 into a validation layer."* `phaseRow` now folds and sorts attempts the way
  `attemptsFromCost` already does, so a pipeline-written report passes through unchanged and no
  schema layer was added.
- **The review found a P0 in this branch's own §3 guard.** `orderedAttempts` keyed a Map on
  `Number(attempt.attempt)`. `Number(undefined)` is `NaN` and a Map treats every `NaN` as ONE key, so
  every attempt row lacking a number collapsed into the last — three attempts rendering as *"its
  single attempt"*, taking their failures, gates, artifacts and llm calls with them, on exactly the
  hand-edited input the guard exists for. `Number(null)` is `0`, which folded a null onto a real
  attempt 0. Now only a finite number, or a string that is one, is folded.
- **Adding `.code` made two sites print less than before.** `stickyFlag.mjs` and
  `validationHistory.mjs` format as `error.code || error.message` — right for `ENOENT`, wrong for a
  parse failure. They reported `run.json is unreadable (JSON_PARSE_FAILED)`, dropping the path, byte
  count and empty-vs-truncated at the one channel that reports a dead trace channel. Both now use
  `describeReadFailure`.
- **`stageRollup`'s `missing_out` was left alone.** phase7's attempt detail still reads `6 out ·
  4 missing` for `qa_plan_final.md`. That is a record tally, which the dashboard README explicitly
  keeps apart from `outstanding` as history, and §1's verify named only the outstanding chip. Worth
  revisiting if it reads as a live claim rather than a count of records.
- **The optional Codex secondary review did not run.** The CLI is installed but its backend was
  unreachable (websocket and HTTPS both reset).

## Gotchas & landmines

- **Known-red on main, NOT yours:** `runPhase2_5` matching-digest and `featureKeyedBacklink` fail
  deterministically; the qa-plan-gap-miner `run.*` and qa-browser-test bash subprocess tests are
  **load-flaky** — the failing set shifts between runs and they pass in isolation. Another session
  frequently runs vitest in a sibling worktree, which is what makes the load real. Baseline ≈ 9 files
  / 14 tests. Prove any suspected regression against a **detached worktree at your branch point**,
  never `git stash`.
- **`npm test` is four gates and does not short-circuit**; `test-all.sh` reports each one. Do not
  pipe it through `tail -N` — that discards the FAIL lines you need and leaves only the summary.
  The exit code you see from a piped background run is the **pipe's last command**, not npm's.
- **`lib/run-trace/dashboard/viewModel.mjs` is inside the purity gate.** A `node:fs`, `process.env`,
  `Date.now()` or `new Date()` added to it — or to anything it imports — fails
  `lib/run-trace/tests/tracePurity.test.mjs`. Deliberate: the reducer runs against live, half-written
  run directories.
- **`JsonParseError` extends `SyntaxError` on purpose.** `xfReservoirCategorize`'s `isParseError`
  classifies on `instanceof SyntaxError`. Do not "clean this up" into a plain `Error`.
- **The dashboard recomputes a STALE report in memory** (`recomputed_stale`) and serves a fresh one
  verbatim (`on_disk`, cyan "committed report" badge). Swapping a `run_report.json` on disk to
  compare before/after does not work on its own — the browser also caches the API response, so hard
  reload. To see genuine pre-fix output you must revert the code and restart the server.
- **The Edit/Write tools turn a typed backslash-u-0000 escape into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects, and which also makes grep treat the file as binary
  and go silent. Build such strings in a node one-liner instead of typing them. The `(key, path)`
  fold sidesteps this by using `JSON.stringify([key, path])` as its Map key rather than a
  NUL-separated string.
- **`git commit --amend` amends HEAD**, which right after a merge is the MERGE commit. Check
  `git log --oneline -2` first.
- **The shell working directory silently resets to the main checkout.** Use `git -C <worktree>` and
  absolute paths for every command, or a `cat >>` lands in the wrong tree.
- **`output/` and `runs/` are both gitignored**, so re-generating a run report pollutes nothing —
  but it also means the regenerated pilot report is not part of the PR and a reviewer must
  regenerate it themselves to see the flip.
- **`package.json`'s `version` is `0.15.7.0` while `VERSION` is `0.15.68.0`.** Long-standing drift;
  release commits touch `VERSION`, `CHANGELOG.md` and `TODOS.md` only. Recorded in `TODOS.md`.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/adoring-spence-d47536 && npm test 2>&1 | tee /tmp/s9-leftovers-final-test.log | grep -E "FAIL|gate summary|Tests +[0-9]|❌|✅"
```
