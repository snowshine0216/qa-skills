# Handoff: qa-test-explore — X9 (the first supervised live run): closed after attempt 3 (2026-11-27)

**Status: X9 is closed (owner decision, 2026-11-27).** Attempt 3 produced the first valid 10-minute run with a clean
postflight, and every fix (X9a, X9b, X9d, X9e) is on main (PRs #1289, #1290, #1291). The owner triaged all 6 classes
`real`; the verdicts are in that run's `triage.json` only, with no known signatures (see results.md). What is left is
not more X9 work. It moves to the new-feature pilots (the owner names the features), whose runs exercise it anyway:

- A replay end to end with X9e live: login, fresh copy, `reduce.json`; check `replay-<k>/replay.log`.
- Save As (`xplSaveAs`), its editor readings, `#waitBox` and INV_SAVE_ROUNDTRIP. In attempt 3 the 65 Save clicks
  never opened a Save dialog. Find out offline whether Save As is reachable before relying on it.
- The four INV_GONE_STAYS_GONE classes: confirm each by replay and compare it with BCIN-10935 (Will Not Fix). Add
  known signatures only with a Jira key, and never a generic error-dialog signature (`known.test.mjs`).
- The replay cap: with 90 minutes and the 60-minute estimate, only one replay fits after a 10-minute run (owner's call).
- Not checked live yet: the browser token logout status, the connection windows against the server clock.

The sections below are the X9 record, kept for reference.

Follows [2026-11-27-qa-test-explore.md](2026-11-27-qa-test-explore.md) (X1–X8, X7 and the ship are done).
Decision: [ADR 0061](../adr/0061-qa-test-explore-skill.md). Spec:
[SPEC.md](../plans/2026-11-27-qa-test-explore/SPEC.md). Proof per slice:
[todo.md](../plans/2026-11-27-qa-test-explore/todo.md). Live log:
[results.md](../plans/2026-11-27-qa-test-explore/results.md) (attempt 3 is its first section).

## State

- **On main (the X9a PR, branch `feat/qa-test-explore-x9a`):** the whole skill (PR #1286), the attempt-1 record and
  the operator scripts in `docs/plans/2026-11-27-qa-test-explore/live/` (PR #1288), and three offline fixes:
  - **X9a:** the INV_RFR_RESETS_UNDO reading is taken. `spec/undoRules.ts` (pure, `pbtUndoRules.test.mjs`): a
    reading waits for the newest removal only. While it is pending, `explore` holds and `waitForUndo` offers only
    Wait, for at most `UNDO_HOLD_MS` (4 s, `config.ts`). The tracker counts how each reading ends: `undoChecked`,
    `undoUnapplied`, `undoDropped`, `undoReplaced`. Cause: a control click 37–400 ms after each "x" dropped it.
    Side effect: in report mode too, each "x" costs about 1 s of Waits.
  - **X9b:** `pbt/run.sh` creates the profile root, and stops Chrome by `--user-data-dir` when the pid file is missing.
  - **X9d:** `deps.mjs` gives Bombadil an absolute `--output-path` (`runSetup.mjs` `absOutputPath`;
    `depsBombadil.test.mjs` runs the real `liveDeps().bombadil` with a stand-in bombadil on PATH).
- **Attempt 3 (07:32–07:47Z), from `08d628c14`:** baseline clean, canary skipped (the spec changed only in
  comments). **The first valid 10-minute run** `PILOT-X9/20261127-073311`: status ok, 6 unknown classes (2 come
  about 5 s after the `failTemplateUpdate` seam; 4 are INV_GONE_STAYS_GONE), Undo readings taken (`undoChecked 5`),
  postflight clean. Two things are unexpected. (1) The one replay was INCONCLUSIVE within seconds: its child had no
  `--use-system-ca`, so the copier login failed on TLS. That is **X9e**, fixed offline and merged (PR #1290). (2) The 65 Save clicks never opened a Save dialog
  (`saveDialog` was false in every state) and no `xplSaveAs` ran.
- **Attempt 2 (07:08–07:15Z):** baseline clean; **canary PASS** (`canary-grid-F4-20261127T070822Z`: both planted
  rules broke, `undoChecked 6, undoDropped 0, undoReplaced 2`, lane safety clean). The explore run
  `PILOT-X9/20261127-071230` was **invalid** after 2.2 min: `run.bin` was never written (the X9d bug), so nothing
  was explored, saved or traced. Postflight clean (run folder deleted, F4 unchanged, sessions 0, no Chrome, scan 0,
  no STOP file).
- **Not yet proven live:** a replay end to end (login, fresh copy, `reduce.json`), the fenced Save As, the Save As editor
  readings and `#waitBox`, INV_SAVE_ROUNDTRIP after a Reload, the REST shapes (`rest/objects.mjs`; copy and folder
  calls did work in attempt 2), the browser token logout, the connection windows against the server clock, triage
  and improve on real classes. These are X9c steps 3–6.
- **Worktree:** `/Users/xuyin/Documents/Repository/qa-skills-formal-pilot` (a linked worktree). Code runs from here.
  Outputs and `.env` live in the primary checkout `/Users/xuyin/Documents/Repository/qa-skills` (`<main>`
  below). Do not change the primary checkout's branch.

## Session start

```bash
cd /Users/xuyin/Documents/Repository/qa-skills-formal-pilot
git fetch origin && git switch --detach origin/main && git status -sb   # expect clean
node -v                                             # use the default v25.x, not `nvm use` (.nvmrc 22.13): the
                                                    # TypeScript views need >= 22.18, and 22.13 refuses
                                                    # NODE_OPTIONS=--use-system-ca. Pass --use-system-ca on argv.
npx vitest run skills/qa-test-explore lib/task-metrics lib/tests   # expect green (105 files, 1261 tests at merge)
ls <main>/output/qa-test-explore/ | grep STOP       # expect nothing
```

For any code fix, branch from origin/main (`git switch -c feat/qa-test-explore-x9<letter> origin/main`). Never use
NODE_TLS_REJECT_UNAUTHORIZED=0, even where the older formal-integration README shows it.

## X9c (live, one session at a time; stop at the first unexpected result)

The owner gives the go-ahead for each live session. Operator scripts (they print no credential and read only
`<main>/.env`):
- `node --use-system-ca docs/plans/2026-11-27-qa-test-explore/live/baseline.mjs <reportId>…`: QA_EXPLORE_RUNS
  contents, the originals' dateModified and version, and the shared account's connection count (read-only).
- `bash docs/plans/2026-11-27-qa-test-explore/live/canary.sh`: the grid canary on the formal lane plus every lane
  safety check. Exit 0 only for canary PASS and clean safety. `DRY_RUN=1` runs no login.
- `node docs/plans/2026-11-27-qa-test-explore/live/scan.mjs <dir> <ENV_VAR>…`: password scan.

Steps:
1. **Baseline.** Run the gate from `<main>` (so it finds `.env`):
   `cd <main> && node --use-system-ca /Users/xuyin/Documents/Repository/qa-skills-formal-pilot/bin/strategy-test-account-gate --account QA_EXPLORE_TEC_L_1183620_LIBRARY --url "$(grep -E '^QA_ENV_TEC_L_1183620_LIBRARY_URL=' .env | cut -d= -f2-)" --allow-bypass QA_EXPLORE_TEC_L_1183620_LIBRARY --reason "ADR 0061 decision 7: the owner keeps the bypass privileges on this exploration account for now"`
   It must print `account gate: PASS`. Then `live/baseline.mjs 2077EB09EB4C62C849138E958B2DCC89` must show
   `runsContents: []` and F4 version `EE935E219F4B9B0224142B98AAB82A9A` (dateModified
   `2026-11-25T07:39:59.000+0000`). bxu has 93–154 connections, all other people's.
2. **Canary (optional):** it passed on this spec in attempt 2, and X9d touched only the explore run's output path.
   Run it again (`bash …/live/canary.sh`) if the spec changed since then. A FAIL with `undoChecked 0` reopens X9a;
   the counters say which rule ended each reading. Wait 60 s after it before the next run.
3. **Dry run, stamp, run, stamp, metrics** (SKILL.md steps 1–2):
   `node skills/qa-test-explore/scripts/explore.mjs run --env tec-l-1183620 --report 2077EB09EB4C62C849138E958B2DCC89 --key PILOT-X9 --runs 1 --minutes 10 --dry-run`
   prints `runId` and `exploreDir` (check: `save: true`, the run folder and `XPL_<runId>` prefix). Then
   `mkdir -p <main>/<exploreDir>`,
   `node lib/run-receipt/stamp.mjs --skill qa-test-explore --run-dir <main>/<exploreDir> --phase start`, the same run
   command with `node --use-system-ca`, without `--dry-run` and with `--run-id <runId>`. Watch
   `<main>/<exploreDir>/run-1/run.log` in the first minute: it must show actions, not
   `failed to create … run.bin`. Then `--phase end` and `node skills/qa-test-explore/scripts/explore.mjs metrics <exploreDir>`.
   Expect about 15 minutes wall time (setup, 10 min explore, trace, possible replays, postflight).
4. **Check the postflight yourself:** `summary.json` status, `stopReason` and `postflightErrors`;
   `live/baseline.mjs` again shows QA_EXPLORE_RUNS empty and F4 unchanged; no Chrome on
   `<main>/<exploreDir>/profiles` (`pgrep -fl -- "--user-data-dir=<main>/<exploreDir>"`);
   `live/scan.mjs <main>/<exploreDir> QA_LIBRARY_ADMINISTRATOR_PASS QA_EXPLORE_TEC_L_1183620_LIBRARY_PASS` (the
   exploration password is empty; record that); no STOP file. Check in run.log and the trace whether a Save and a
   fenced `xplSaveAs` happened, how the Save As readings and `#waitBox` behaved, and the tracker's Undo counters.
5. **Live facts to confirm or fix test-first:** the REST shapes (`rest/objects.mjs`), the browser token logout
   (204?), connection windows against the server clock (0–1 s skew measured in attempt 1), the gate wiring,
   INV_SAVE_ROUNDTRIP's read after a Reload.
   After the run, check `replay-<k>/replay.log` (X9e) and `reduce.json` for each replay.
6. **Record:** a new section in results.md, tick X9c and X9 in todo.md, then `explore.mjs triage` and `improve` if
   the run found classes (the owner gives the verdicts). Then the four new-feature pilots (the owner names the features).

## Lessons from attempts 1 and 2

- Offline flow tests use fakes for every live step, so a wrong path or argument at the I/O edge shows up only
  live. Test new I/O wiring through the real `liveDeps`/`local` functions with stand-in binaries on PATH, as
  `depsBombadil.test.mjs` does.
- The canary is a real gate: it caught a check that could never fire. Keep running it after any spec change.
- Replay a trace's snapshots offline (one JSON state per line in `trace.json`; the `tracker` snapshot's `stats`
  and `watch`, `featureTargets`, and each state's `metadata.action`) before guessing at a live cause.

## Known gaps

- With `liveCapMinutes` 90 and the 60-minute replay estimate (`flow.mjs` `ESTIMATE_MINUTES`), only one replay fits
  after a 10-minute run, so `maxClasses: 2` never gets its second replay. The owner decides whether to change that.
- Save in report mode saves the copy in place: no Save dialog, no `created` objects. Save As (`xplSaveAs`) did not
  run in 10 minutes. Find out offline (from the trace and `spec/save.ts`) whether it is reachable, before the next run.

- A postflight probe that throws reads as "not checked" and stops the account (F1). `openRest` throwing before
  anything is created still rejects with no summary.
- `makeSpec` or `browserLogin` throwing marks that run and the later ones `setup failed`.
- Replays that need a Save, and the two save checks, come back INCONCLUSIVE.
- The Undo hold is not tuned: if `undoUnapplied` or long Wait stretches show up in report-mode runs, revisit
  `UNDO_HOLD_MS`.
- An invalid run leaves its Chrome profile folder (`<exploreDir>/profiles/run-<n>`) on disk (no process).
- Full `npm test` in this worktree: 7 `fix-confirmation/domains/installed` tests and `credential-store storeIo`
  fail here and on main alike (node_modules symlink, /tmp vs /private/tmp).

## Never

File Jira issues or notify anyone; set triage for the owner; edit or save an original; close connections outside our
login windows on the shared exploration account (`bxu`); put credentials on argv or in logs; label CONFIRMED
without `--reduce`; start a live session, push or merge without the owner asking.
