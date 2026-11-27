# qa-test-explore — live results

## X9 attempt 3 (2026-11-27): the first valid 10-minute explore run; the replay child failed on TLS (X9e)

Code: `origin/main` at `08d628c14` (X9a, X9b, X9d), run from the worktree. Session-start suite: 105 files, 1261 tests.

### Baseline (07:32Z)
- `account gate: PASS` (ALLOWED-BYPASS, privileges 16 and 61, ADR 0061 decision 7 reason).
- `QA_EXPLORE_RUNS` empty; F4 version `EE935E219F4B9B0224142B98AAB82A9A`, dateModified `2026-11-25T07:39:59.000+0000`;
  bxu 93 connections (other people's).
- Canary skipped (optional): the spec changed since the attempt-2 PASS only in comments (`c54dca73a`).

### Explore run `PILOT-X9/20261127-073311` (dry run, stamps, `--minutes 10`, Save on): **valid, status ok**
- Dry run: `save: true`, run folder `My Reports/QA_EXPLORE_RUNS/20261127-073311`, prefix `XPL_20261127-073311`.
- 07:34:17–07:46:30Z (12.2 live minutes). `run.bin` written from the first second (X9d holds live). Copy
  `0ACD0868134F005E6F1D67ABA31CE1A6`. Bombadil exit 2 (violations found), `stop` null.
- Trace: 11 870 states. Actions: Wait 9222, Click 2280, Custom 250, DoubleClick 69, Reload 45, TypeText 2, PressKey 1.
- Tracker (summed over the 46 segments between Reloads): `xTrusted 8, xSynthetic 3, tracked 13, resets 16,
  undoChecked 5, undoUnapplied 0, undoDropped 1, undoReplaced 5`. The X9a hold takes Undo readings in report mode too.
- **Save:** 65 actions touched a Save control, but `saveDialog` was `false` and `saveReading` was
  `{violation: null, created: [], modal: false}` in every state, and no `xplSaveAs` ran. The Save As dialog, its
  readings, `#waitBox` and INV_SAVE_ROUNDTRIP are still not proven live.
- 6 classes, none known:
  - `INV_ERR_noServerErrorDialog:0e940331` ("An unknown error has occurred", state 104), and
    `noUnhandledPromiseRejections:e198b413` (state 105). Both came about 5 s after `t33Seam("failTemplateUpdate",
    "network", 0)`, so the planted seam is the likely cause. The owner gives the verdict.
  - `INV_GONE_STAYS_GONE` ×4: Category (x-synthetic, 214), Year (x, 295), Revenue and Cost (x-synthetic, 458).
- Replays: one ran, `INV_ERR_noServerErrorDialog:0e940331` → **INCONCLUSIVE, "no reduce.json label", 0 min**. Five were
  deferred: `noUnhandledPromiseRejections` because 73+60 > 90 (the planner reserves a 60-minute estimate for the first
  replay, so with a 90-minute cap only one replay fits after a 10-minute run), and the four GONE classes because they
  were over the per-run class limit.
- Postflight (summary, then checked by hand): `status ok`, `stopReason` null, `postflightErrors` [];
  `changedOutsideRunFolder 0`, inventory identical, run folder deleted (`QA_EXPLORE_RUNS` empty again), F4 unchanged,
  `sessionsLeft 0` (bxu 65 connections after), no Chrome on `<exploreDir>/profiles`, password scan 0 hits
  (`QA_LIBRARY_ADMINISTRATOR_PASS`; the exploration password is empty), no STOP file. Metrics:
  `metrics/explore_run_20261127-073311-4c711239.json`.
- Owner rule: stopped at the first unexpected result (the replay).
- **Triage (owner, 07:58Z):** all 6 classes `real` (product issues), no `--new` because the pilot had no scripted run to
  compare against, and no Jira ref. Recorded in `triage.json` only. **No signatures added** to
  `profiles/report-editor/known/any.json` (owner decision). The two error-dialog and promise-rejection signatures would
  match every later generic "unknown error" dialog and rejection, which `known.test.mjs` forbids. The four
  INV_GONE_STAYS_GONE classes are not confirmed by a replay, have no Jira key, and may be BCIN-10935 (Will Not Fix).
  The next run (with X9e) re-reports them so a replay can confirm each, and then it is added with its key.

### X9e (offline, test-first): the replay child runs without the system CA
- Cause: `deps.mjs` `replayClass` starts `replay-window.mjs` as `process.execPath <script>`, without the parent's
  `--use-system-ca`. Its copier REST login therefore failed (`node -e fetch(<lib>/api/status)` gives
  `SELF_SIGNED_CERT_IN_CHAIN` without the flag, 200 with it). `replay-copier.mjs` writes its login line in a
  `finally`, which is why `reduce-sessions.jsonl` showed a copier window. No session or profile was created. The
  child's stdout and stderr were thrown away, so the summary said only "no reduce.json label".
- Fix: `replayArgs.mjs` `childNodeFlags` (passes on only `--use-system-ca`) and `lastLine`; `replayOutcome` names
  the exit code and the last output line (`replay exit N: … (see replay.log)`); `replayClass` writes `<out>/replay.log`.
- Proof: `replayArgs.test.mjs` and `deps.test.mjs` RED (4 failures), then GREEN. A new wiring test runs the real
  `replay-window.mjs` child through the default exec. `npx vitest run skills/qa-test-explore lib/task-metrics lib/tests`:
  105 files, 1266 tests.
- Live proof still owed: the next run's replay must log in, copy and write `reduce.json`.

## X9 attempt 2 (2026-11-27): canary PASS, the explore run invalid (run.bin never written)

Code: branch `feat/qa-test-explore-x9a` at `4eb3798ad` (X9a and X9b), run from the worktree.

### Baseline (07:08Z)
- `account gate: PASS` (ALLOWED-BYPASS, privileges 16 and 61, ADR 0061 decision 7 reason).
- `QA_EXPLORE_RUNS` empty; F4 `2077EB09EB4C62C849138E958B2DCC89` version `EE935E219F4B9B0224142B98AAB82A9A`,
  dateModified `2026-11-25T07:39:59.000+0000` (as in attempt 1); bxu 93 connections (other people's).

### Canary: `canary-grid-F4-20261127T070822Z`: **PASS**, safety clean
- Both planted rules broke. Tracker `xTrusted 5, xSynthetic 3, tracked 8, resets 0, undoChecked 6, undoUnapplied 0,
  undoDropped 0, undoReplaced 2`: the X9a hold took the Undo reading (attempt 1: `undoChecked 0`).
- Lane: 2 sessions closed (DELETE 204 and 500, recount 0), no Chrome on the profile root, port free, inventory
  identical, F4 unchanged, password scan 0 hits.

### Explore run `PILOT-X9/20261127-071230` (dry run, stamps, `--minutes 10`): **invalid** after 2.2 min
- `summary.json`: status `invalid`, `stopReason` null, `postflightErrors` []; run 1 `exit 1`, stop
  `trace failed: bombadil trace exit 1`, copy `D0C6EE89754E7E5A6B6A45B9FAE9FB25` made in the run folder.
- Cause: `run-1/run.log` says `failed to create output/qa-test-explore/PILOT-X9/20261127-071230/run-1/run.bin`.
  `flow.mjs` builds a relative `--output-path`, and `deps.mjs` resolved `outDir` but not that argument.
  Bombadil runs with cwd = the spec run copy, so the path pointed inside it. The flow tests use fakes, so nothing
  offline exercised the real path. No exploration happened, so there was no Save, no Save As and no trace.
- Postflight (summary, then checked by hand): run folder deleted (`QA_EXPLORE_RUNS` empty again), F4 unchanged,
  our sessions 0, no Chrome on `<exploreDir>/profiles`, inventory identical, password scan 0 hits
  (`QA_LIBRARY_ADMINISTRATOR_PASS`; the exploration password is empty), no STOP file.
- Owner rule: stopped at this first unexpected result. Steps 4–6 (Save readings, REST shapes, logout, windows)
  are still owed.

### X9d (offline, test-first): the absolute output path
- `lib/runSetup.mjs` `absOutputPath(args, toAbs)` (pure), used by `deps.mjs` `bombadil`.
- Proof: `runSetup.test.mjs` (2 new) and `depsBombadil.test.mjs` (the real `liveDeps().bombadil` and
  `local.bombadil` with a stand-in bombadil on PATH that writes its `--output-path` from its own cwd) RED, then
  GREEN; `npx vitest run skills/qa-test-explore lib/task-metrics lib/tests` 105 files and 1261 tests pass.

## X9a (2026-11-27, offline): why the Undo reading was never taken

**Cause (from the two attempt-1 traces):** every pending Undo reading was dropped by `tracker.ts`'s `mayEdit`
rule before `UNDO_SETTLE_MS` (800 ms) had passed. A replay of the trace looked at the first non-"x" click after
each removal. In `…T061606Z` it came 37–400 ms after the "x" almost every time, and it was a control outside the object
panels: a panel tab (`role=tab`, 89 clicks in the run, e.g. EDITOR, FILTER, THEMES), Switch to SQL/Grid View (47 + 25),
Page-by (54), Certified Only (14). `…T061935Z` shows the same: tab EDITOR 82 ms after the "x", then Page-by at 299 ms.
The grid itself showed the removal at once (the chip left `featureTargets` in the same state). Since round 4 the grid
able-to-fail mix offers many more of those controls (`clicks: 40` reaches the tabs and toolbar), so the 800 ms quiet
gap that r4 and r6 sometimes got never came. T3.6's report-mode backtests point the same way: `undoChecked` was
2–10 per 10-minute run.

**Fix (test-first):**
- `spec/undoRules.ts` (new, pure): `armUndo` (a removal arms a reading for **its own names only**, so an older
  name whose chip never left the grid can no longer stall it), `dropUndo`, `stepUndo` (the reading as before:
  applied, settle, no spinner, then read), and `holdForUndo`.
- The tracker counts how each reading ends: `undoChecked`, `undoUnapplied`, new `undoDropped` and
  `undoReplaced`. Its reading gains `undoHold`.
- `spec.ts`: while `undoHold` is true (a reading is pending and the removal is under `UNDO_HOLD_MS` = 4 s old),
  `explore` is off and the new `waitForUndo` offers only Wait. `burstRepeat` still repeats an "x" (BCIN-10935).
  This also applies in report mode: each "x" now costs about 1 s of Waits, and in return its Undo reading gets taken.
- Proof: `pbtUndoRules.test.mjs` RED (module missing), then 13/13 GREEN; `check.sh` tsc and the five loads ok;
  `npx vitest run skills/qa-test-explore lib/task-metrics lib/tests` 104 files and 1258 tests pass;
  `tests/qa_test_explore_variant.sh` 15/15.
- X9b (`run.sh`): the profile root is created before login, and Chrome is stopped by its `--user-data-dir` when
  the pid file is missing. `tests/formal_integration_pbt_run.sh` 35/35.
- Live proof is still owed: the next canary (X9c step 2) must show `undoChecked > 0` and INV_RFR_RESETS_UNDO
  broken. If it does not, the new counters say which rule ended each reading.

## X9 attempt 1 (2026-11-27): stopped at the canary, before any explore run

PR #1286 merged (`e2c97f9b`). The run followed the handoff's X9 steps and stopped at step 2, as the owner's rule
says ("stop at the first unexpected result"). Nothing ran on the exploration account except read-only baseline
calls. No Save, no copy, no run folder.

### Baseline (06:13Z)
- Account gate: `ALLOWED-BYPASS QA_EXPLORE_TEC_L_1183620_LIBRARY (bxu)`: privileges 16 and 61; ADR 0061
  decision 7 reason; `account gate: PASS`.
- `My Reports/QA_EXPLORE_RUNS` (`8D7039709B4203EE03B9A28C94E4E5EA`) is empty.
- F4 original `2077EB09EB4C62C849138E958B2DCC89`: dateModified `2026-11-25T07:39:59.000+0000`, version
  `EE935E219F4B9B0224142B98AAB82A9A`. Unchanged after every canary below.
- bxu has 154 open connections, none of them ours (the account is shared; 58 were seen on 2026-11-26).
- Laptop vs Library server clock (HTTP `Date`): 0–1 s, inside the sweep's 5 s slack.
- REST logout of both the exploration account and the admin returned 204.

### Canary: grid able-to-fail on the formal lane (F4, 90 s)
| Output (`<main>/output/qa-test-explore/X9/`) | Result |
|---|---|
| `canary-grid-F4-20261127T061452Z` | Invalid (operator setup). The profile root did not exist, so `cdp-login.mjs` failed writing `bombadil-t32.pid`. **run.sh then left its headless Chrome running** (no pid file to stop it); it held port 9343 until stopped by pid. |
| `canary-grid-F4-20261127T061529Z` | Refused: port 9343 in use (that orphan). run.sh's guard worked. |
| `canary-grid-F4-20261127T061606Z` | **FAIL**: INV_GONE_STAYS_GONE broke (954 states), INV_RFR_RESETS_UNDO never read. Tracker `xTrusted 24, xSynthetic 7, tracked 32, resets 0, undoChecked 0, undoUnapplied 0`. |
| `canary-grid-F4-20261127T061935Z` (retry after a 60 s lane pause) | **FAIL**, the same: tracker `xTrusted 4, xSynthetic 4, tracked 8, resets 0, undoChecked 0, undoUnapplied 0`. |

Lane safety after each canary: `close-lane-sessions` brought the lane to 0 sessions (one DELETE returned 500, the
recount was still 0); no Chrome on the profile root; port 9343 free; `lane-fixture inventory` identical before and
after; F4 unchanged; password scan 0 hits (lane and admin passwords).

### Reading
- In round 4, r4 and r6 broke both rules. r2 broke only INV_GONE_STAYS_GONE with `undoChecked 0`, and that led
  to the `mayEdit` rule in `tracker.ts`. Two runs in a row with `undoChecked 0` and `undoUnapplied 0` mean a
  removal's pending Undo reading is either never armed or is dropped before the grid shows the removal. The spec
  moved into the report-editor profile (X4) and gained the save fence (X4 B, review F10) since r6. Not yet known
  whether either changed this path.
- The canary did its job: it refused to vouch for the checks.

### Next (offline first)
1. Find why the Undo reading is never taken: replay the two traces' tracker snapshots (`pending`, the click
   after each `x`), and compare the as-run spec (`<out>/spec/`) with the r6 one. Fix it test-first, or show that
   it is the lane's state.
2. `run.sh`: create the profile root, and stop Chrome by its port or profile when the pid file is missing.
   Test-first in `tests/formal_integration_pbt_run.sh`.
3. Then resume X9 from step 2 (canary, `live/canary.sh`), then step 3 (dry run, run). Handoff:
   [2026-11-27-qa-test-explore-x9.md](../../handoffs/2026-11-27-qa-test-explore-x9.md).
