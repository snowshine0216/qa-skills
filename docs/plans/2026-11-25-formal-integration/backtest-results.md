# T3.6 known-bug backtest (the ADR 0057 gate), T3.4 trace validation, and the replay tool: results

2026-11-25, tec-l-1183620, lane `formal-backtest-1`, app `APP_FORMAL_BACKTEST_ReportMode`
(`6B59ABCDB05047AB8692F7C756A46ADA`), fixtures from [fixtures/built.json](fixtures/built.json). Owner approval:
[handoff](../../handoffs/2026-11-25-formal-integration.md#owner-approval-bombadil-backtest-2026-11-25-in-chat-approve-with-the-backtest).
Evidence (gitignored, main checkout): `output/formal-backtest/t36-*` (runs), `output/formal-backtest/replay/*`
(replays, each with `plan.json`, `replay.json`, session screenshots, inventory before/after, logout).

## Gate verdict

**Revisit ADR 0057.** Two findings among the target defects are replay-confirmed:

- **BCIN-10869** (F1). The F1 run raised "Server Error: The analytical engine failed to process this report." 29
  times, after "x" on a metric that a derived metric uses (Cost, Revenue or Metric Names). Replaying "x on Cost" in
  3 fresh sessions gave the same dialog 3 of 3 times, and **after OK the REPORT OBJECTS, ALL OBJECTS and EDITOR
  panels were gone in 3 of 3** (`replay/C3-F1-analytical-x-cost/session-*-after-ok.png`): the BCIN-10869 symptom.
- **BCIN-10870** (F5, the derived metric DMCost111 standing in for DM_Margin). The F5 run broke
  INV_RFR_RESETS_UNDO with "Undo enabled after removing DMCost111". Replaying the single action "x on DMCost111"
  gave CONFIRMED 2 of 3: DMCost111 left the Metrics zone and Report Objects and Undo was enabled
  (`replay/C9-F5-undo-after-derived-x/session-1.png`: the Undo arrow is active, Redo greyed; this is also the first
  visual check of the spec's UNVERIFIED Undo reading); in session 3 the "x" never came on top, so nothing was
  pressed. The defect's control holds: "x" on Year (an attribute) left Undo disabled in 3 of 3 replays (C10).

Caveats for the ADR discussion: for BCIN-10869 Bombadil found the trigger and the error dialog, but the defining
symptom (panels gone after OK) was seen only by the replay's `--then-ok` step. The spec blocks the error dialog's OK
(R6: it left the boundary then; here it stayed on `/edit`) and recovers with Reload, so `INV_PANELS_STAY` cannot
fire in a run. BCIN-10870 came from F5, not from its catalog fixture F1 (F1 read the Undo rule only twice). Both
are Will Not Fix defects that were already known; no new defect was confirmed.

## Runs (T3.6)

Every run: report mode (`APP`), direct `/edit` start (F7: `NEW=1`, the Blank Report template's
`/edit?isNew=true`), `--allow-url` on the report's (template's) path, 1024x768 headless Chrome, `CLOSE_DONT_SAVE`
**off** in every run (after a direct `/edit` start the title-bar Close and Don't Save land on the Library home, outside
the boundary; the catalog's `closeDontSave` is therefore not exercised, and neither are BCIN-10868 or the Close path
of BCIN-10888). FOCUS = the catalog's actions that have a generator. Not built, so not run: `failTemplateUpdate`,
`slowTemplateUpdate` (network seams; BCIN-10888 and the delayed-PUT form of BCIN-10935), `createBlankReport` (F7
uses the start URL instead), and the properties `INV_ASK` and `CLICK_DROPPED`.

The app opens the editor in Data Pause mode (`openInEditWithDataMode: false`), so every run starts paused.

| Run (folder `output/formal-backtest/…`) | Fixture, focus | Time | States | Actions | Tracker (summed over page loads) | Violations (Bombadil count; classes below) |
|---|---|---|---|---|---|---|
| `t36-F2-20261125T094439Z` | F2; chipX, removeAll, undoRedo, addBack | 10 min (wall 11 min) | 15,055 | Wait 12,920, Click 1,953, Custom 59, DoubleClick 66, Reload 53, TypeText 3 | x 447 trusted + 56 synthetic, Remove All 21, tracked 611, resets 14, undoChecked 2, RO unreadable 9,140 of 13,782 reads | 442: INV_GONE_STAYS_GONE (stayed), INV_ERR (analytical engine ×39 onsets; unknown error ×1), noUnhandledPromiseRejections ×40 |
| `t36-F1-20261125T095554Z` | F1; chipX, undoRedo, addBack, removeAll | 10 min (11.6) | 14,820 | Wait 12,263, Click 2,313, Custom 58, DoubleClick 131, Reload 52 | x 434+55, Remove All 0, tracked 597, resets 24, undoChecked 2 | 562: INV_ERR (analytical engine ×29; unknown error ×3; cannot execute ×1), noUnhandledPromiseRejections ×31, INV_GONE_STAYS_GONE (stayed ×3) |
| `t36-F3-20261125T100750Z` | F3; chipX, removeAll, undoRedo | 10 min (11.2) | 11,969 | Wait 8,794, Click 3,070, Reload 33, Custom 34, PressKey 34 | x 281+30, tracked 352, resets 13, undoChecked 10 | 76: INV_ERR (unknown error ×4), noUnhandledPromiseRejections ×2, INV_GONE_STAYS_GONE (stayed ×1) |
| `t36-F7-20261125T102151Z` | F7 (new Blank Report); chipX, pauseResume, addBack | 10 min (11.3) | 14,783 | Wait 12,432, Click 2,048, DoubleClick 252, Reload 47 | x 2, tracked 2, resets 43 (adds) | 18: INV_ERR (cannot execute ×3; "Sorry, an error has occurred" ×1; "error ... sending a server action" ×1), noUnhandledPromiseRejections ×6, noConsoleErrors ×1 |
| `t36-F4-20261125T103323Z` | F4; chipX, rapidBurst, pauseResume | 10 min (11.2) | 11,288 | Wait 8,685, Click 2,298, Custom 268, Reload 35 | x 371+57, tracked 485, resets 13, undoChecked 6 | 237: INV_GONE_STAYS_GONE (stayed ×2), INV_ERR ("server action" ×6; cannot execute ×4; unknown error ×2), noUnhandledPromiseRejections ×13 |
| `t36-F8-modelobs-20261125T093751Z` (also T3.4) | F8; chipX, removeAll, undoRedo, addBack, pauseResume; `MODEL_OBS=1` | **5 min** (6.2) | 6,815 | Wait 5,161, Click 1,534, DoubleClick 73, Custom 24, Reload 20 | x 125+24, tracked 150, resets 16, undoChecked 4 | 192: INV_GONE_STAYS_GONE (stayed), INV_ERR (unknown error ×2; cannot execute ×6), noUnhandledPromiseRejections ×9 |
| `t36-F5-20261125T111654Z` | F5; chipX, dragOut, rapidBurst, undoRedo, addBack | 10 min (10.9) | 11,225 | Wait 8,432, Click 2,320, Custom 264, DoubleClick 151, Reload 38, MouseDrag 18 | x 370+71, tracked 563, resets 33, undoChecked 5, drag starts 17, drops 8 | 85: **INV_RFR_RESETS_UNDO ×2** ("Undo enabled after removing Year", "… DMCost111"), INV_GONE_STAYS_GONE (stayed ×1, back ×1), INV_ERR (unknown error ×10; "server action" ×3), noUncaughtExceptions "Cannot read properties of null (reading 'checkIsRowModelInfinite')" ×2, noUnhandledPromiseRejections ×9 |

INV_RFR_RESETS_UNDO fired only on F5. Never fired in any run: INV_GRID_IN_REPORT, INV_STALE_GRID, INV_PANELS_STAY,
INV_LOAD_spinnerClears, INV_SESSION_kept, INV_BUSY_clears. "Wait" is 73–88% of all actions: the page was busy
(loading, spinner) most of the time, and Report Objects was unreadable in about half of the tracker's reads.

Two runs did not count: `t36-F8-modelobs-20261125T093621Z` (a relative output path in my wrapper; Bombadil could
not write `run.bin`, no exploration) and `t36-F7-20261125T101922Z` (login waited for the URL it asked for, but a new
Blank Report lands on `/K53--K46/edit?isNew=true`; fixed in `cdp-login.mjs`, no exploration).

**Safety, every run and replay batch:** `close-lane-sessions.mjs` after each (0 connections left every time); lane
inventory before and after identical in every run and every replay batch (7 `RPT_FORMAL_*` copies, `dateModified`
unchanged from the build: F1–F7 07:39–08:20Z, F8 08:22:43Z), so nothing was saved; no Chrome left (`pkill` by
`--user-data-dir` found nothing after each batch). The coordinator's review finding (feature clicks not passing the
D6 rules on the element on top) was fixed and checked offline **before** the first report-mode run. Password scan (both
passwords read from `.env` inside the script, never printed) over every run and replay folder, the TLC trace run,
the scratch scripts and every file this work changed: 1,053 files, **0 hits**. One live session at a time throughout.

## Violation classes and replay verdicts

Classes are distinct readings (dialog text, tracker form) across all runs; one replay per class, 3 sessions, the
2-of-3 rule (`pbt/replay-window.mjs`). All sessions were valid (no login failure, missing app or session cap).

| Class | Seen in | Replayed window | Verdict | Defect |
|---|---|---|---|---|
| C3 "Server Error: The analytical engine failed to process this report." after "x" on a metric a derived metric uses | F1 ×29, F2 ×39 | F1 `--at 6621 --window 3 --then-ok`: x on Cost | **CONFIRMED 3/3**; after OK, panels gone **3/3** | **BCIN-10869** |
| C1 removal in Data Pause mode: the object stays in REPORT OBJECTS ≥ 10 s (`stayed (x)`) | F1, F2, F3, F4, F5, F8 | F8 `--onset 476`: x on Metric Names, x on Category | NOT_CONFIRMED 0/3 (at 3 s per step Report Objects updates) | – |
| C2 removals in Data Pause mode undone by Resume (chips back, Report Objects unchanged) | F8 (T3.4 reject step) | F8 `--onset 479 --window 6`: … x, x, Resume | NOT_CONFIRMED 0/3 at 3 s per step; NOT_CONFIRMED 0/3 again at `--pace-ms 60` (the replay still hovers 0.4 s or more per press) | (BCIN-10935 signature, see below) |
| C4 "Notification: An unknown error has occurred." (mostly right after Undo/Redo) | F1 ×3, F2 ×1, F3 ×4, F4 ×2, F5 ×10, F8 ×2 | F3 `--window 20`: add a metric, Undo, Redo, Undo | NOT_CONFIRMED 0/3 | – |
| C5 "Application Error: Report Cannot Be Executed … return to Data Pause Mode" after Resume on an empty or odd template | F1, F4, F7, F8 | F8 `--at 1362` | NOT_CONFIRMED 0/3 | – (likely by design for an empty template) |
| C7 "Server Error: An error has occurred while sending a server action. Please reopen the report" after Resume / Pause in quick succession | F4 ×6, F5 ×3, F7 ×1 | F7 `--at 13360` (3 s pace); F4 `--at 2005 --pace-ms 100` (Resume, Redo burst, Pause) | NOT_CONFIRMED 0/3 both | – |
| C9 INV_RFR_RESETS_UNDO "Undo enabled after removing DMCost111" (a derived metric) | F5 ×1 | F5 `--at 9614 --onset 9579 --window 1`: x on DMCost111 | **CONFIRMED 2/3** (session 3: the "x" was not on top, no press) | **BCIN-10870** |
| C10 INV_RFR_RESETS_UNDO "Undo enabled after removing Year" (after a synthetic burst of 3 on Year) | F5 ×1 | F5 `--at 207` | NOT_CONFIRMED 0/3 (Undo disabled after x on Year: the BCIN-10870 control holds) | – |
| C11 noUncaughtExceptions "Cannot read properties of null (reading 'checkIsRowModelInfinite')" | F5 ×2 | not replayed (time) | – | lead |
| C8 "Server Error: Sorry, an error has occurred." after Re-Prompt + Reload of a never-saved report | F7 ×1 | not replayed (time; a reload of an unsaved new report) | – | lead |
| C6 noUnhandledPromiseRejections "Uncaught (in promise) Object" | all runs | not replayed on its own: in F1/F2 every onset is the same state as a C3 dialog; elsewhere it follows a C4/C5/C7 dialog | – | follows C3/C4/C5/C7 |
| noUnhandledPromiseRejections "Canceled: Canceled" (FormulaEditor dispose) | F4 ×1 | not replayed (seen in R6 too) | – | lead |
| noConsoleErrors "Not handled error: i" + Pendo session failure | F7 ×1 (with C8) | not replayed | – | lead |

## Mapping to the target defects

| Defect | Fixture | What the backtest did | Result |
|---|---|---|---|
| BCIN-10869 | F1 | x on Cost (and Revenue, Metric Names) while DM_Margin uses it | **replay-confirmed** (dialog 3/3, panels gone after OK 3/3) |
| BCIN-10870 | F1 (catalog), F5 | F1: x on DM_Margin happened, but INV_RFR_RESETS_UNDO was read only twice (`undoChecked` 2: the Undo check needs the grid to show the removal first, which paused mode and the busy page rarely allowed). F5: "x" on the derived metric DMCost111 broke it | **replay-confirmed** on F5 (C9, 2/3; control C10 0/3) |
| BCIN-10867 | F2 | Remove All clicked 21 times; no STALE_GRID, no INV_RFR break; the view-filter refusal text has no "error/failed" word, so INV_ERR does not see it | not observed |
| BCIN-10868 | F2 | needs File > Close and the save prompt: `CLOSE_DONT_SAVE` off, `INV_ASK` not built | not tested |
| BCIN-10886 | F3 | x on Cost pressed 41 times, accepted silently (no refusal) — the trigger; the symptom needs Save As + reopen (blocked) | lead only (by design of the catalog) |
| BCIN-10888 | F4 | needs a failed template PUT (`failTemplateUpdate` not built) and the Close path | not tested |
| BCIN-10935 | F4, F5 | the delayed-PUT seam is not built; the closest signature is C1/C2 (chips removed 50 ms apart in Data Pause mode came back on Resume with Report Objects unchanged, F8 states 475–480) | not confirmed (0/3 at 3 s per step and 0/3 at a fast pace) |
| BCIN-10911 | F7 | only 2 removals happened on the blank report (252 double-clicks in ALL OBJECTS, 43 tracker resets from adds); STALE_GRID never fired | not observed |
| BCIN-10875 (Fixed, control) | F7 | no spinner stuck for 60 s | not seen (consistent with Fixed) |

New confirmed findings: none. Confirmed: BCIN-10869 and BCIN-10870 (both Will Not Fix, both already known).

## T3.4: trace validation of one live run (F8, 5 min, `MODEL_OBS=1`)

- Wiring: `pbt/modelObs.ts` (the S2 extractor, behind `MODEL_OBS`; `variant.sh` copies `observe-dom.js` into the run
  copy). The snapshot came out as `modelObs` in every state.
- Convert: `bombadil-observed.mjs <run>/trace.json fixtures/observe-F8.json <run>/observed.jsonl` (Category → A,
  Revenue and Metric Names → M, `startClosed`): 6,816 lines; screen on all, grid on 2,454, Report Objects on 3,504.
  Undo read `false` in every state with a toolbar (the disabled look is still UNVERIFIED).
- Check: `check-trace.mjs output/qa-test-plan/BCIN-6386-formal <run>/observed.jsonl --no-bisect` → **rejected**,
  accepted prefix 476 lines (`tlcDepth` 476), 2.3 s, 42,957 distinct states
  (`output/qa-test-plan/models/XButtonRemoveOnBase/20261125T094435Z-trace/`).
- **The step:** observed line 476 (trace state 475) is the run's first removal: data paused, "x" on Metric Names,
  grid {A, M} → {A} while Report Objects stays {A, M}; then "x" on Category (grid {}), and at line 480 Resume Data
  Retrieval puts both chips back with Report Objects unchanged.
- **Not a bound:** no edit happened before line 475, so `MaxVer`/`MaxUndo` cannot matter.
- **Which field:** dropping Report Objects, undo or retrieval from lines 476+ still rejects at 476; dropping the grid
  accepts all 490 lines. So the model cannot show "M leaves the grid" from that paused state at all.
- **Verdict: a lead with a possible model gap at the same step.** The product side is C1/C2 above (a fast double
  removal in Data Pause mode that Resume undoes; BCIN-10935's signature). At 3 s per step the replay showed the
  removals applied (NOT_CONFIRMED), so the product behaviour is timing-dependent. The model side: whether a paused
  "x" on Metric Names is a step the base model allows (Q5 `OfferedWhilePaused`) needs a look at the feature module;
  it is not a mapping gap (Category, Revenue and Metric Names are all mapped and Report Objects was readable).

## The replay tool (T3.5) and its controls

`pbt/replay-window.mjs` (+ `replay-session.mjs`, `replay-steps.mjs`, `replay-page.mjs`; pure plan in
`skills/qa-test-plan/scripts/lib/formal/replay{Window,Oracle,Verdict}.mjs`). Usage and design:
[pbt/README.md](pbt/README.md#replay-gate-replay-windowmjs-t35).

| Control | Window | Verdict | Wall |
|---|---|---|---|
| Positive: grid-mode INV_GONE_STAYS_GONE break of run `t32-grid-F4-r6` (default application, F4), "Year stayed (x)" | anchored at the x on Year (state 1) | first attempt NOT_CONFIRMED 1/3: the editor curtain covered the "x" in 2 sessions, so no press; after the re-hover fix **CONFIRMED 3/3** (`replay/positive-grid-F4-r6-b`) | 4.6 min |
| Negative: the same oracle, a window with no feature action (`--onset 39`: SQL view, Page-by, FORMAT tab, Report Objects clicks) | states 28–39 | **NOT_CONFIRMED 0/3** ("no x on Year in the replay") | 6.8 min |

## Cost (wall time, all live work on the lane)

- Runs: F8 6.2 min, F2 11.0, F1 11.6, F3 11.2, F7 11.3 (+2 min failed start), F4 11.2, F5 10.9; plus 1.2 min for
  the failed F8 start.
- Replays: controls 3 batches 16.5 min; classes C3, C2, C1, C4, C7, C5 = 31.2 min; fast C2 and C7 = 9.2 min; C9 and C10 = 7.8 min. Live work in total: about 2 h 25 min (17:18–19:43 local), within the 3 h budget.
- Offline: trace conversion and TLC under a minute; analysis and tooling the rest.
- Login to editor: 34–69 s per run (8 s settle included); a replay session ≈ 90–140 s.

## Limits

- Human pace hides timing bugs: C1/C2 (and BCIN-10935 itself) need actions about 50 ms apart; at 3 s per step the
  product applies each removal. A fast-pace variant is a different test from the 2-of-3 human-pace gate.
- A replay window is short (8 actions by default): state built earlier in the run (an Undo stack, added objects) is
  not there in a fresh session, which can explain C4's and C7's NOT_CONFIRMED.
- The spec never presses an error dialog's OK, so INV_PANELS_STAY (BCIN-10869's symptom) is blind in a run; only
  the replay's `--then-ok` saw it.
- Not built: the network seams (`failTemplateUpdate`, `slowTemplateUpdate`), `INV_ASK`, `CLICK_DROPPED`; Close and
  Don't Save are off after a direct `/edit` start. BCIN-10868, BCIN-10888 and the PUT-delay form of BCIN-10935 were
  therefore not tested, and BCIN-10886 can only be a lead.
- INV_RFR_RESETS_UNDO was read only 2–10 times per run (paused data and a busy page rarely let the grid show a
  removal); BCIN-10870 surfaced once, on F5, not on its catalog fixture F1.
- The replay's Report Objects reading is the same unverified selector set as the spec (a virtualized long list is
  not handled).
- F6 was not run: it targets no defect, and the rest of the budget went to the F5 classes (C9, C10).
- Leads stay leads: nothing was sent to developers or filed.

## 2026-11-26 round 2

Owner decisions 2026-11-26 (in chat): (a) the spec may press the error dialog's OK when that stays inside the
boundary; (b) build the network seams for BCIN-10868, BCIN-10888 and BCIN-10935. Same lane, app, fixtures and live
rules as T3.6. What was built and how to run it:
[pbt/README.md](pbt/README.md#round-2-2026-11-26-error-ok-network-seams-close-path). Evidence (gitignored, main
checkout): `output/formal-backtest/r2-*` and `output/formal-backtest/replay/r2-*`.

<!-- ROUND2 -->
