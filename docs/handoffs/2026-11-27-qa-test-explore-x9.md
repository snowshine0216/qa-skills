# Handoff: qa-test-explore — X9 (the first supervised live run), after attempt 1 stopped at the canary (2026-11-27)

Follows [2026-11-27-qa-test-explore.md](2026-11-27-qa-test-explore.md) (X1–X8, X7 and the ship are done).
Decision: [ADR 0061](../adr/0061-qa-test-explore-skill.md). Spec:
[SPEC.md](../plans/2026-11-27-qa-test-explore/SPEC.md). Proof per slice:
[todo.md](../plans/2026-11-27-qa-test-explore/todo.md). Live log:
[results.md](../plans/2026-11-27-qa-test-explore/results.md).

## State (after attempt 2, 2026-11-27 07:17Z)

- **Branch `feat/qa-test-explore-x9a` (local, not pushed):** X9a (`2a4295659`: `spec/undoRules.ts`, the Undo hold
  `waitForUndo`, counters `undoDropped`/`undoReplaced`), X9b (`4eb3798ad`: run.sh profile root and Chrome stop),
  X9d and this record (the next commit: absolute Bombadil `--output-path`). Not reviewed or merged yet.
- **Attempt 2:** baseline clean; the canary **PASSED** (`canary-grid-F4-20261127T070822Z`, `undoChecked 6`, safety
  clean), which proves X9a live. The explore run `PILOT-X9/20261127-071230` was **invalid**: Bombadil could not
  create `run.bin` (relative `--output-path` under the spec cwd), so nothing was explored. Postflight clean (run
  folder deleted, F4 unchanged, no Chrome, scan 0, no STOP file). Fixed offline as X9d. Details: results.md.
- **Next:** with the owner's go-ahead, resume X9c from step 1 (baseline) and step 3 (dry run, run). The canary
  passed on this code, and X9d touches only the explore run's output path, so repeating step 2 is optional. Then
  steps 4–6. Review and merge the branch when the owner asks.

## State (before attempt 2)

- **Merged on main:** the whole skill, X7 metrics and scorecard, and the review fixes F1–F12 (PR #1286), plus the X9
  attempt-1 record and the operator scripts in `docs/plans/2026-11-27-qa-test-explore/live/` (the X9 docs PR).
  Nothing is open. No STOP file. `My Reports/QA_EXPLORE_RUNS` is empty.
- **Worktree:** `/Users/xuyin/Documents/Repository/qa-skills-formal-pilot` (a linked worktree). Its code runs from
  here, and outputs and `.env` live in the primary checkout `/Users/xuyin/Documents/Repository/qa-skills`
  (`<main>` below). Do not change the primary checkout's branch.
- **X9 attempt 1:** the baseline was clean. The grid able-to-fail canary **failed twice in a row**:
  INV_GONE_STAYS_GONE broke, but INV_RFR_RESETS_UNDO was never read (tracker `undoChecked 0`, `undoUnapplied 0`).
  Lane safety was clean each time. No explore run happened. Owner rule: stop at the first unexpected result, so
  X9 waits for X9a and X9b.

## Session start

```bash
cd /Users/xuyin/Documents/Repository/qa-skills-formal-pilot
git fetch origin && git status -sb                  # expect clean
git switch -c feat/qa-test-explore-x9a origin/main  # a new branch from main for each slice (old branches are merged)
node -v                                             # use the default v25.x, not `nvm use` (.nvmrc 22.13): the
                                                    # TypeScript views need >= 22.18, and 22.13 refuses
                                                    # NODE_OPTIONS=--use-system-ca. Pass --use-system-ca on argv.
npx vitest run skills/qa-test-explore lib/task-metrics lib/tests   # expect green
```

Never use NODE_TLS_REJECT_UNAUTHORIZED=0, even where the older formal-integration README shows it.

## 1. X9a (offline, TDD): why the Undo reading is never taken

- **Evidence:** `<main>/output/qa-test-explore/X9/canary-grid-F4-20261127T061606Z/` and `…T061935Z/` (`trace.json`,
  `run.bin`, the as-run `spec/`, `run.sh.log`). The tracker in both shows removals tracked (32 and 8) and 0 resets.
- **Code:** `skills/qa-test-explore/profiles/report-editor/spec/tracker.ts`. An `x` arms `pending` (about line 37).
  A click where `mayEdit(el)` is true drops it with no counter (about lines 66–67). `undoCheck` (about lines
  97–107) reads Undo only after every pending name has left the grid chips and `UNDO_SETTLE_MS` has passed with no
  spinner. Since `undoUnapplied` is also 0, each pending was most likely dropped by the line 67 rule, or replaced
  by the next `x` before it settled (`names` accumulate and `at` restarts). Grid able-to-fail weights:
  `spec.ts` `GRID_ABLE_TO_FAIL` (`clicks: 40`, `burstRepeat` exported on its own).
- **Compare:** round 4 run r6 broke both rules. Since then the spec moved into the profile (X4 A, `5c133b474`), and
  gained the save fence (X4 B, `df45005ea`), loop B tuning (X6) and review F10 (`978d897c7`, `saveReading.modal`
  gates `explore`). Diff the as-run `spec/` against the r6 spec
  (`docs/plans/2026-11-24-formal-coverage-scorecard/r6-pbt/spec.ts`) and against the formal-integration pbt spec
  in git before `5c133b474` (`git show 5c133b474^:docs/plans/2026-11-25-formal-integration/pbt/<file>`).
- **First step:** add a counter for each drop reason (e.g. `undoDropped`, `undoReplaced`) with a test, so the
  next canary shows which rule fires. Then fix the cause test-first. Keep `bash
  skills/qa-test-explore/profiles/report-editor/spec/check.sh` and `bash tests/qa_test_explore_variant.sh` green.

## 2. X9b (offline, TDD): run.sh robustness

`docs/plans/2026-11-25-formal-integration/pbt/run.sh`: create the profile root (`mkdir -p`) before
`cdp-login.mjs` writes `bombadil-t32.pid` there. When the pid file is missing, stop the Chrome it started
(match `--user-data-dir=<profile-root>`). Attempt 1 left an orphan on port 9343. Test in
`tests/formal_integration_pbt_run.sh` (dry-run level). `live/canary.sh` already creates the folder.

## 3. X9c (live, one session at a time; stop at the first unexpected result)

Operator scripts (read them first; they print no credential and read only `<main>/.env`):
- `node --use-system-ca docs/plans/2026-11-27-qa-test-explore/live/baseline.mjs <reportId>…`: QA_EXPLORE_RUNS
  contents, the originals' dateModified and version, and the shared account's connection count (read-only).
- `bash docs/plans/2026-11-27-qa-test-explore/live/canary.sh`: the grid canary on the formal lane plus every lane
  safety check. Exit 0 only for canary PASS and clean safety. Wait 60 s between lane runs. `DRY_RUN=1` runs no login.
- `node docs/plans/2026-11-27-qa-test-explore/live/scan.mjs <dir> <ENV_VAR>…`: password scan.

Steps:
1. **Baseline.** Run the gate from `<main>` (so it finds `.env`):
   `cd <main> && node --use-system-ca /Users/xuyin/Documents/Repository/qa-skills-formal-pilot/bin/strategy-test-account-gate --account QA_EXPLORE_TEC_L_1183620_LIBRARY --url "$(grep -E '^QA_ENV_TEC_L_1183620_LIBRARY_URL=' .env | cut -d= -f2-)" --allow-bypass QA_EXPLORE_TEC_L_1183620_LIBRARY --reason "ADR 0061 decision 7: the owner keeps the bypass privileges on this exploration account for now"`
   This must print `account gate: PASS`. Then `live/baseline.mjs 2077EB09EB4C62C849138E958B2DCC89`, which must show
   `runsContents: []`. Attempt 1 recorded F4 version `EE935E219F4B9B0224142B98AAB82A9A` and 117–154 connections
   (other people's).
2. **Canary:** `bash docs/plans/2026-11-27-qa-test-explore/live/canary.sh` must PASS with clean safety. If it fails
   again with `undoChecked 0`, X9a is not done: stop.
3. **Dry run, stamp, run, stamp, metrics** (SKILL.md steps 1–2):
   `node skills/qa-test-explore/scripts/explore.mjs run --env tec-l-1183620 --report 2077EB09EB4C62C849138E958B2DCC89 --key PILOT-X9 --runs 1 --minutes 10 --dry-run`
   prints `runId` and `exploreDir`. Then `mkdir -p <main>/<exploreDir>`,
   `node lib/run-receipt/stamp.mjs --skill qa-test-explore --run-dir <main>/<exploreDir> --phase start`, the same run
   command without `--dry-run` and with `--run-id <runId>` (watch `<main>/<exploreDir>/run-1/run.log`), then
   `--phase end` and `node skills/qa-test-explore/scripts/explore.mjs metrics <exploreDir>`.
4. **Check the postflight yourself:** `summary.json` status, `stopReason` and `postflightErrors`;
   `live/baseline.mjs` again shows QA_EXPLORE_RUNS empty and F4 unchanged; no Chrome on
   `<main>/<exploreDir>/profiles`; `live/scan.mjs <main>/<exploreDir> QA_LIBRARY_ADMINISTRATOR_PASS` (the
   exploration password is empty, so record that). Check in run.log and the trace whether a Save and a fenced
   `xplSaveAs` happened, and how the Save As readings and `#waitBox` behaved.
5. **Live facts to confirm or fix test-first:** the REST shapes (`rest/objects.mjs`), the browser token logout
   (204?), connection windows against the server clock (attempt 1 measured 0–1 s skew), the gate wiring,
   INV_SAVE_ROUNDTRIP's read after a Reload.
6. **Record:** a new section in results.md, tick X9 in todo.md, then `explore.mjs triage` and `improve` if the run
   found classes (the owner gives the verdicts). Then the four new-feature pilots (the owner names the features).

## Known gaps

- A postflight probe that throws now reads as "not checked" and stops the account (F1). `openRest` throwing before
  anything is created still rejects with no summary.
- `makeSpec` or `browserLogin` throwing marks that run and the later ones `setup failed`.
- Replays that need a Save, and the two save checks, come back INCONCLUSIVE.
- Full `npm test` in this worktree: 7 `fix-confirmation/domains/installed` tests and `credential-store storeIo`
  fail here and on main alike (node_modules symlink, /tmp vs /private/tmp).

## Never

File Jira issues or notify anyone; set triage for the owner; edit or save an original; close connections outside our
login windows on the shared exploration account (`bxu`); put credentials on argv or in logs; label CONFIRMED
without `--reduce`; push or merge anything without the owner asking.
