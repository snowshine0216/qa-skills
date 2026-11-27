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

### Probes (01:13–01:27Z, `r2-probe-*`, `infra/probe-close-path.mjs`)

- **Template update endpoint.** A report-mode "x" (direct `/edit` start under the app, F4, x on Region) sent
  `PUT api/model/reports/<id>` (200), then `POST .../manipulations` (200); Region left the grid and Report Objects.
  This is the seams' target.
- **Close path.** Under the report-mode app, consumption's Edit still drops `/app/config/<app>` (editor URL
  `/app/<project>/<id>/K53--K46/edit`) and the editor is then in **grid mode** (x on Region left it in Report
  Objects). So no consumption start tests a report-mode defect. After a direct `/edit` start, Close showed the save
  question (markup `.mstrmojo-ConfirmSave-Editor`, Don't Save `div.mstrmojo-Button.nosave[role=button]`; the T3.6
  selectors could never have matched it), Don't Save landed on the Library home `/MicroStrategyLibrary/app`, and
  Back reopened the editor (a fresh instance, Region back). Boundary chosen: the report's prefix plus the exact home
  path, with only Back offered on home. The home page itself sent 18 `DELETE api/dossierPersonalView` (500) of its
  own.
- A fresh profile on consumption shows a first-use tour (Filters, Bookmarks: "Skip"/"Got It") over the toolbar; the
  probe dismisses it. Not relevant to direct `/edit` runs.

### Task 1: error-dialog OK, F1 (`r2-F1-ok-20261126T013536Z`, 01:35–01:46Z)

FOCUS chipX, undoRedo, addBack, removeAll; 9,753 states in 465 s (it ended early on a 30 s Reload navigation
timeout). Actions: Wait 8,422, Click 1,245, DoubleClick 30, synthetic 43, Reload 10. Tracker: x 287 trusted + 43
synthetic, 375 tracked, 14 resets. **58 error-dialog OKs pressed, none left the boundary** (`okState`, every press
stayed on `/edit`). Violations: INV_ERR 59 onsets (52 "analytical engine failed", 7 "Cannot remove attribute …" =
the view-filter refusal), noUnhandledPromiseRejections 61, INV_GONE_STAYS_GONE 10 onsets (6 classes), and
**INV_PANELS_STAY 5 onsets in two episodes** (first at 110.7 s): (A) Re-Execute → analytical engine error → OK →
panels gone 18 s; (B) x on Category → analytical engine error → OK → panels gone 18 s. So the property is live: the
spec saw BCIN-10869's symptom by itself. In the other 50 OKs the spec's reading kept the panels (its reading also
counts the EDITOR tab and empty zones as "shown", so it is stricter than the replay's).

Replay of episode B (`replay/r2-F1-panels-x-category`, `--at 3331 --window 6`): session 1 valid, not reproduced (in a
fresh session x on Category gets the view-filter refusal, whose OK keeps the panels: the catalog's control), then
the lab host became unreachable (01:50Z, TLS reset at the client's proxy; sessions 2–6 invalid): **INCONCLUSIVE**.
The trigger the run used depends on state built earlier (F1's x on Category gives the analytical error only after
other edits). BCIN-10869 itself stays replay-confirmed from T3.6 (C3, 3/3 with `--then-ok`).

### Outage (01:50–02:12Z)

The lab host became unreachable from this machine (TLS reset at the local proxy; DNS gave the proxy's 198.18.x
address; the internet stayed up). The coordinator closed the 2 lane sessions left open (02:30Z) and found that after
the outage the lane's predefined My Reports resolves to a new, empty folder (`8B6C3822…`), so the old
`lane-fixture.mjs inventory` listed nothing; it now lists the RPT_FORMAL copies by search (merged before the next
live work). **Every round-2 inventory diff, before and after the outage, also read the 7 fixtures by id** (name,
dateModified, version, with the search ids: scratch `inventory.mjs`), so no diff here was trivially equal: all 7
kept their 2026-11-25 build `dateModified` and version in every batch.

### BCIN-10888 aim, F4 (`r2-F4-10888-20261126T023219Z`, 02:32–02:43Z)

`CLOSE_DONT_SAVE=1 FOCUS=chipX,failTemplateUpdate,closeDontSave`, 15,142 states, 597 s. Actions: Wait 12,775, Click
2,175, seam arms 81 (41 http500, 40 network), synthetic 27, Reload 74, Back 6. **Seams: 81 armed, 46 hit, each hit a
`PUT .../model/reports/<id>`** (the fetch/XHR wrap works; every failed update showed "Notification: An unknown error
has occurred", 45 INV_ERR onsets, all seam-made). The Close path worked: 10 states on the Library home, 6 Backs to
the editor, the boundary held. Two spec defects showed and were fixed test-first before the next run:
- an OK followed 4 s later by Close → home was blamed on the OK ("left"), so every later OK was blocked and Reload
  recovered (74 Reloads; 4 OKs pressed) (`25a417f8e`);
- INV_ASK broke 4 times, all artifacts: twice with changes carried across a Reload (a fresh instance), once on a
  page-by pick (a manipulation), once after Resume + a burst of "x" presses that sent no template update (only the
  Resume manipulation counted) (`fe3cbc731`: a change is now only a 2xx template update; a new page starts a fresh
  session).
So the BCIN-10888 sequence (failed update, OK, accepted "x", Close) was not exercised cleanly in this run.

### BCIN-10868 aim, F2 (`r2-F2-10868-20261126T024633Z`, 02:46–02:50Z)

`CLOSE_DONT_SAVE=1 FOCUS=chipX,removeAll,closeDontSave` (old INV_ASK reading). Ended after 120 s on Bombadil's 30 s
Reload navigation timeout. 2,953 states; x 72 trusted + 11 synthetic, 9 OKs (none left), 7 home states, 4 Backs.
INV_ERR 9 (all "analytical engine failed"), INV_GONE_STAYS_GONE 2, **INV_ASK 3 onsets**. Onset 1587 is the
catalog's shape: after a Reload, accepted removals (template updates 200), then x on Cost refused ("analytical engine
failed", the BCIN-10869 refusal), OK, Close → Library home with no save question. Onsets 2329/2582 are the same
shape or depend on the old reading.

### BCIN-10935 aim, F4 (`r2-F4-10935-20261126T032225Z`, 03:22–03:33Z)

`FOCUS=chipX,slowTemplateUpdate,rapidBurst` (all fixes in). 10,069 states, 597 s. Actions: Wait 7,671, Click 2,008,
synthetic 302, slow-seam arms 57 (3/5/8 s), Reload 29. Tracker x 355 trusted + 64 synthetic, 464 tracked, 18 resets;
5 OKs, none left. **Seams: 57 armed, 29 hit.** Violations: INV_GONE_STAYS_GONE 7 onsets ("stayed" in Report
Objects, several within a held update), INV_ERR 5 (4 "An unknown error has occurred" after held updates, 1 "error
while sending a server action"), noUncaughtExceptions 3 (`checkIsRowModelInfinite` null, as T3.6 C11; "Invalid
state"), noUnhandledPromiseRejections 2, and **CLICK_DROPPED once** (152 s): a 5 s hold hit the template update of a
burst (x on Metric Names, Region, Category at 141.5 s); x on Metric Names and x on Year at 142.0–142.1 s, during the
held update, sent no request and both chips were still in the grid 10 s later.

### Replay verdicts (2-of-3, `pbt/replay-window.mjs`)

> **Superseded by [round 3](#2026-11-26-round-3-automated-reduction)** for A1 (BCIN-10868) and D1 (BCIN-10935).
> Under the owner's evidence rule of 2026-11-26 the "reduced" rows below are *hand-reduced* (CONFIRMED 3/3
> hand-reduced): they stay in the record but no longer count as confirmations. A2 (BCIN-10888) had no raw window to
> reduce in round 3.

The run windows were noisy (bursts 100 ms apart, synthetic Undo presses, state built over minutes), so each class
was also replayed as a **reduced window**: the class's steps only, as a minimal trace made by
`output/formal-backtest/r2-reduced/reduce.mjs` (chip "x" by name, the run's own OK and Close clicks, the seam at the
same step), planned and replayed by the same tool, with a control that drops the defect's trigger.

| Class | Replay | Verdict | Control | Defect |
|---|---|---|---|---|
| A1 INV_ASK: accepted removal, refused removal, OK, Close → no save question (F2 onset 1587) | run window `--at 1587 --onset 1586 --window 16 --allow-home` | NOT_CONFIRMED 0/3: x on Cost was refused first and the panels vanished, so no later "x" could be pressed and no accepted change preceded the Close (the replay's change count also had a 5 s settle bug, fixed in `658e19b07`) | – | – |
| A1 reduced: x Region, x Cost (analytical engine refusal), OK, Close (F2) | `r2-F2-ask-reduced` | **CONFIRMED 3/3** (1 template update 200, no save question, Library home) | x Region, Close: save question 1/1 valid (`r2-F2-ask-control`; the other session found no Region chip) | **BCIN-10868** (refused-removal form; the refusal is BCIN-10869's engine error rather than the view-filter message) |
| A2 reduced: failTemplateUpdate/network, x Year ("An unknown error has occurred"), OK, x Region (200), Close (F4) | `r2-F4-10888-reduced` (seam re-armed at step 1, hit 3/3) | **CONFIRMED 3/3** | x Year, x Region, Close: save question 2/2 (`r2-F4-10888-control`) | **BCIN-10888** |
| D1 reduced: slowTemplateUpdate 8 s, x Region, x Category while held (F4, `--pace-ms 1000`) | `r2-F4-10935-reduced` (hit 3/3) | **CONFIRMED 3/3**: Region's update went out; Category sent no request and was still in the grid 10 s later | no seam: Category sent its update 2/2 (`r2-F4-10935-control`) | **BCIN-10935** |
| P1 INV_PANELS_STAY after an engine error OK (F1 episode B) | run window `--at 3331 --window 6` | INCONCLUSIVE (1 valid session, not reproduced; host outage) | – | BCIN-10869 (already confirmed in T3.6) |

Not replayed (time): the F4-10888 INV_ASK onsets (artifacts, see above), the F4-10935 "stayed" classes and the
"unknown error after a held update" (leads), `checkIsRowModelInfinite` / "Invalid state" exceptions (leads).

### Mapping and gate

| Defect | Round-2 result |
|---|---|
| BCIN-10868 | the property (INV_ASK) broke in the F2 run; reduced replay CONFIRMED 3/3, control holds |
| BCIN-10888 | the seam and the Close path worked in the F4 run, but the run's breaks were spec artifacts (fixed); the catalog trigger, replayed with the seam re-armed, CONFIRMED 3/3, control 2/2 holds |
| BCIN-10935 | CLICK_DROPPED broke in the F4 run during a held update; reduced replay CONFIRMED 3/3, control holds |
| BCIN-10869 | INV_PANELS_STAY now breaks in a run (F1, 2 episodes); its replay was cut by the outage |

Confirmed in round 2: BCIN-10868, BCIN-10888, BCIN-10935 (all Will Not Fix, all known). No new defect confirmed.
**Superseded:** round 3 relabels these three as "hand-reduced" (no CONFIRMED label); see the restated table there.
Caveat: the three confirmations come from reduced windows built by hand from the run's class (the run found the
property break; the reduction removed unrelated steps), not from the raw 8-step run windows.

### Live time and safety

Live work: probes 01:13–01:27, F1 01:35–01:46, replay 01:48–01:53, then (after the outage) 02:32–03:59: about
**2 h 5 min** of the 2.5 h budget. One live session at a time; after every run and replay batch
`close-lane-sessions.mjs` (0 connections left each time; the coordinator closed the 2 left by the outage), inventory
before/after identical (by id: 7 fixtures, unchanged 2026-11-25 `dateModified` and version; plus the coordinator's
fixed search-based `inventory` from 02:32), no Chrome left on the round's profile root, never Save/Save As. Seams
acted only in the lane's own page (in-page wrappers in the run, a Playwright route on the session's own page in the
replay); no request was crafted or sent by the tools. Password scan (both passwords read in-process): every `r2-*`
run and replay folder, `r2-reduced`, the scratch scripts and the changed repo folders: **0 hits** (528 files).
Observed product behaviour worth knowing: the Library home fires `DELETE api/dossierPersonalView` (500) on load.

### Limits

- Bombadil 0.8.0 ends a run on a 30 s Reload navigation timeout (F1 at 465 s, F2 at 120 s).
- INV_ASK's "change" is now only a 2xx template update; Resume, sort and page-by picks are not counted (their dirty
  semantics are unknown), so a Close after only those is not judged.
- CLICK_DROPPED's 10 s window is read when the next state comes, and only trusted presses count; the synthetic
  presses the run also made (302) are counted apart.
- The reduced windows are hand-built per class (documented commands above); a tool that reduces a window
  automatically is not built.
- F1's panels reading in the spec counts the EDITOR tab and empty zones as "shown", so it saw 2 of ~50 engine-error
  OKs as panels gone, where the T3.6 replay reading saw 3/3.

## 2026-11-26 round 3: automated reduction

Owner decision 2026-11-26: a confirmation may rest on a shortened replay only when the shortening is a mechanical
subsequence of the recorded run window. Built: `replay-window.mjs --reduce` (pre-pass, ddmin to 1-minimality or a
session budget, then the 2-of-3 gate on the result and on a control without the trigger; rule-based window anchors
for INV_ASK and CLICK_DROPPED; a seam still armed at the window start carried in). Design and labels:
[pbt/README.md](pbt/README.md#automatic-reduction-replay-windowmjs---reduce-round-3). Same lane, app, fixtures and
live rules as before. Evidence (gitignored, main checkout): `output/formal-backtest/replay/r3-*` (each with
`plan.json`, `reduce.json`, `reduce-sessions.jsonl`, screenshots, `inventory-before/after.txt`, `logout.json`).

### Per class

Budgets were lowered from the default 30 to fit the live budget (12–14 sessions); no run reached ddmin, so no
budget was used up.

| Class (run, onset) | Run window (states, steps) | Pre-pass (1 replay) | Window (1 replay) | ddmin | Final | Gate (3 fresh) | Control | Label |
|---|---|---|---|---|---|---|---|---|
| A1 BCIN-10868 INV_ASK (`r2-F2-10868`, `--at 1587`; anchor 1586 = the Close) | 1407–1586, 18 steps (16 actions) | dropped 2 Waits; **not reproduced** ("no change before the Close") | **not reproduced** | not started (no reproducing start) | the window | **NOT_CONFIRMED** 0/3 | skipped (gate did not confirm) | **NOT_CONFIRMED (window)** |
| A1 widened, `--window 24` | 1399–1586, 26 steps | dropped 2 Waits; **not reproduced** | **not reproduced** (first "x" on Category: F2's view-filter refusal) | not started | the window | **NOT_CONFIRMED** 0/3 | skipped | **NOT_CONFIRMED (window)** |
| A2 BCIN-10888 INV_ASK (`r2-F4-10888`) | **no raw window has the shape** (seam, x, OK, x, Close): see below | – | – | – | – | – | – | not run |
| D1 BCIN-10935 CLICK_DROPPED (`r2-F4-10935`, onset 2291; anchor 2256 = x on Metric Names 10.0 s earlier; `--pace-ms 1000`) | 2240–2256 + carried seam 2047 (slowTemplateUpdate 5 s), 18 steps | dropped 1 Wait; **not reproduced** ("x on Metric Names: sent") | **not reproduced** | not started | the window | **NOT_CONFIRMED** 0/3 | skipped | **NOT_CONFIRMED (window)** |
| Positive control: grid-mode INV_GONE_STAYS_GONE (`t32-grid-F4-r6`, "Year stayed (x)") | state 1, 1 step (x on Year) | nothing to drop | – (one unit: nothing to reduce) | – | the window | **CONFIRMED** 3/3 | none (dropping the only step leaves nothing) | **CONFIRMED (window)** |
| Negative control: same oracle, `--onset 39 --window 8` (no feature action) | 28–39, 11 steps | dropped 3 Waits; not reproduced ("no x on Year") | not reproduced | not started | the window | **NOT_CONFIRMED** 0/3 | skipped | **NOT_CONFIRMED (hand window)** (the end is hand-set by design) |

Why the raw windows did not reproduce, from the session step logs (`reduce-sessions.jsonl`):

- **A1.** In a fresh session the window's first "x" is refused, and the refusal dialog then covers every later chip
  "x" ("no x on top after 10 hovers"), so no change is accepted before the Close; the Close still leaves the editor
  with no save question, but with 0 changes the oracle (correctly) does not count it. At window 16 the first "x" is
  on Cost (the analytical-engine refusal); at window 24 it is on Category (F2's view-filter refusal). In the run, the
  page had state from earlier steps (accepted removals after a Reload) that a 16- or 24-action window does not
  rebuild. The round-2 hand reduction started with x on Region, a step that in the run window comes *after* the
  refusal, so no subsequence of the window reorders it.
- **D1.** The window's ALL OBJECTS clicks land on other rows in a fresh session (the folder tree differs), a FORMAT/
  THEMES tab click leaves the chips' "x" not on top, so the three "x" presses during the held update (2252–2254)
  are never made; the final "x" on Metric Names sends its own (held) update. The seam was re-armed and hit in every
  session.

### BCIN-10888: no raw window has the shape

The F4-10888 run has 4 INV_ASK onsets (4579, 7069, 8890, 9172; all read with the old INV_ASK reading, see round 2).
Their windows at 16, 32 and 64 actions contain seams (a failTemplateUpdate seam is armed at the start of every
16-action window, so it is carried in), chip "x" presses and Close presses, but **no OK press**: the 10888 run
blocked OK after the first misattributed "left" (round 2, `25a417f8e`). So the catalog shape (failed update, error,
OK, accepted "x", Close) is in no raw window; per the owner's rule no window was hand-built and nothing was replayed.
A new F4 run with the fixed OK rule is needed before 10888 can be confirmed.

### Defect table, restated with the evidence labels

> **Round 4** relabels BCIN-10870 CONFIRMED (auto-reduced): its window end is now a rule (the Undo reading's
> removal), see [round 4](#2026-11-26-round-4-window-rules-and-from-load-windows).

| Defect | Label | Evidence |
|---|---|---|
| BCIN-10869 | CONFIRMED (window) | T3.6 C3: the run window up to the onset, `--at 6621 --window 3` (its last 3 actions, x on Cost last), 3/3, panels gone after OK 3/3. The size 3 was chosen in T3.6; not re-run with `--reduce` |
| BCIN-10870 | CONFIRMED (hand window) | T3.6 C9: `--onset 9579 --window 1` (x on DMCost111), 2/3; control C10 0/3. The window end was set by hand (`--onset`, no anchor rule exists for INV_RFR_RESETS_UNDO), so under the rule it carries the hand-window label: open question for the owner |
| BCIN-10868 | NOT_CONFIRMED (window) | round 3 A1; round-2 CONFIRMED 3/3 is **hand-reduced, superseded** |
| BCIN-10888 | not confirmed (no raw window) | round 3; round-2 CONFIRMED 3/3 is **hand-reduced, superseded** |
| BCIN-10935 | NOT_CONFIRMED (window) | round 3 D1; round-2 CONFIRMED 3/3 is **hand-reduced, superseded** |
| BCIN-10867, BCIN-10911 | not observed | T3.6 |
| BCIN-10886 | lead | T3.6 |

Confirmed under the evidence rule: BCIN-10869 (Will Not Fix, known). BCIN-10870 (Will Not Fix, known) reproduced
2/3, but its window end was hand-set, so it is labelled "hand window" until the owner rules on it. The round-2 product
behaviour for 10868, 10888 and 10935 was real in the hand-reduced replays, but it is not a confirmation of what the
runs found: the runs' own windows do not reproduce it in a fresh session.

### Live time and safety

Live work 05:21–06:37Z (76 min of the ~2 h budget; 23 sessions, all valid): positive 5.1 min, A1 18.0 min, D1 12.9 min, negative 14.9 min, A1 window 24
22.8 min. One live session at a time (one batch at a time, each session a fresh profile). After every batch:
`close-lane-sessions.mjs` (connections before → after: 6 → 0, 19 → 0, 10 → 0, 10 → 0, 18 → 0; the sessions' own
logout leaves ~3–4 connections each, so long reductions should watch the session cap), `lane-fixture.mjs inventory`
before and after identical in every batch (7 `RPT_FORMAL_*`, 2026-11-25 `dateModified`), no Chrome left on the
round's profile root. Never Save or Save As (the replay's click guard; no save question was ever answered). Password
scan: both passwords read inside the scan script, never printed; every `r3-*` folder, the dry runs, the scratch scripts, the task logs and every file this round changed: 166 files, **0 hits**.

### Limits

- **ddmin never ran live**: no raw window reproduced in a fresh session, so the reduction stopped at its start
  check (by design: ddmin needs a reproducing start). The planner, units, trigger rule and flow are covered offline
  (`ddmin.test.mjs`, `reduceUnits.test.mjs`, `reduceRecord.test.mjs`, `reduceFlow.test.mjs`, `pbtReplayReduce.test.mjs`).
- A run window replays the run's steps without the page state the run built before it (accepted removals, an open
  folder, a selected tab). Windows of 16–24 actions were not enough for A1 and D1; the fix is upstream (shorter runs
  per fixture, or a recorded state prefix), not a hand reduction.
- One session per candidate: a flaky step can mislead ddmin; only the gate is 2-of-3.
- A carried seam binds to the first action of the window (the rule "the next action after the seam"), which need not
  be the action whose request it hit; a reduction then keeps that action too.
- The control of a single-step window is empty, so the positive control has no control replay.


## 2026-11-26 round 4: window rules and from-load windows

Owner evidence rule as in round 3. Built (test-first): rule anchors for INV_RFR_RESETS_UNDO (the last removal of an
object the Undo reading names), INV_PANELS_STAY (the error-dialog OK press; the window reaches back to the press
that raised the dialog) and INV_GONE_STAYS_GONE (the removal press the tracker names); every anchor rule now fails
loudly ("no anchor") instead of falling back to the onset; and `replay-window.mjs --from-load` (the window starts
at the first state after the last page load before the anchor). Design:
[pbt/README.md](pbt/README.md#round-4-window-rules-and---from-load). Same lane, app, fixtures and live rules. No
`--onset` and no `--window` was set on any run below: every window end is a rule, every window size the default (16
actions) or from-load. Evidence (gitignored, main checkout): `output/formal-backtest/replay/r4-*` (each with
`plan.json`, `reduce.json`, `reduce-sessions.jsonl`, screenshots, `app-check.json`, `inventory-before/after.txt`,
`inventory-diff.txt`, `logout.json`), the run `output/formal-backtest/r4-F4-10888-20261126T072906Z`, dry runs in
`replay/r4-dry`.

### Per class

| Class (run, onset) | Anchor (rule) | Window mode, size | Pre-pass (1 replay) | Base | ddmin sessions | Final | Gate (3 fresh) | Control | Label | Live |
|---|---|---|---|---|---|---|---|---|---|---|
| BCIN-10870 C9 INV_RFR_RESETS_UNDO (`t36-F5`, `--at 9614`) | 9579 = the last "x" on DMCost111 (the Undo reading's object; a later "x" on Profit at 9580 is not it). Round 3 had set this end by hand (`--onset 9579`) | actions, 16: 9419–9579, 19 steps | drops 3; **reproduced** | pre-pass (16 units) | 10 (1-minimal, budget 16 not used up; 11 valid, 0 invalid) | **1 step: state 9579, "x" on DMCost111** | **CONFIRMED 2/3** (session 3: the "x" never came on top) | none: dropping the only step leaves nothing (the T3.6 control C10, "x" on Year, 0/3, is another class) | **CONFIRMED (auto-reduced)** | 31 min, pace 3 s |
| BCIN-10869 C3 INV_ERR engine error (`t36-F1`, `--at 6621`) | 6621 = the onset (no rule: the dialog is the state the action made) | actions, 16: 6603–6621, 19 steps | drops 3; **reproduced** | pre-pass | 6 (1-minimal; 7 valid) | 1 step: state 6606, "x" on Category | **NOT_CONFIRMED 1/3** | skipped (gate did not confirm) | **NOT_CONFIRMED (auto-reduced)** | 22 min, pace 3 s |
| BCIN-10868 A1 INV_ASK (`r2-F2-10868`, `--at 1587`) | 1586 = the last Close | **from-load**: 1160–1586 (load 1159), 82 steps | drops 15; not reproduced ("no change before the Close") | none (window also not reproduced) | not started | the window | **NOT_CONFIRMED 0/3** | skipped | **NOT_CONFIRMED (window, from-load)** | 18 min, pace 1 s |
| BCIN-10888 A2 INV_ASK (`r4-F4-10888`, `--at 9992`) | 9991 = the last Close | **from-load**: 9748–9991 (load 9747) + carried seam 9592 (failTemplateUpdate/http500), 44 steps | drops 14; not reproduced | none | not started | the window | **NOT_CONFIRMED 0/3** | skipped | **NOT_CONFIRMED (window, from-load)** | 13 min, pace 1 s |
| BCIN-10935 D1 CLICK_DROPPED (`r2-F4-10935`, onset 2291) | 2256 = the last "x" on Metric Names 10 s before | **from-load**: 1815–2256 (load 1814), 208 steps (2 seams inside) | drops 41; not reproduced ("x on Metric Names: sent") | none (window also not reproduced) | not started | the window | **NOT_CONFIRMED 0/2 valid** (2 of 3 out of reach); session 3 invalid (login failed; the lane login worked right after), then stopped by hand, see below | skipped | **NOT_CONFIRMED (window, from-load)** | 33 min, pace 1 s |

Notes per class, from the session step logs:

- **BCIN-10870.** The rule gives the same window end the round-3 hand pick did, so the C9 window is now a rule
  window and ddmin, not a hand choice, cut it to the one "x" (10 candidates: 16 units down to 1). In 2 sessions
  that held the "x" on DMCost111 (one 2-step ddmin candidate and gate session 3) it never came on top (the editor
  curtain), so nothing was pressed; the oracle needs the press, so these count as not reproduced.
- **BCIN-10869.** Every candidate that kept "x" on Metric Names and "x" on Category reproduced, and "x" on
  Category alone reproduced once, so ddmin (one session per candidate) ended on it; the gate then saw the engine
  error in only 1 of 3. A flaky single session misled ddmin (round-3 limit). The flow gates only the final, so no
  larger reproducing candidate (the pre-pass, 16 steps, or the 2-step "x" on Metric Names, "x" on Category) was
  gated. BCIN-10869 keeps its T3.6 CONFIRMED (window) from `--at 6621 --window 3` (a hand-chosen size).
- **BCIN-10868, BCIN-10888 (INV_ASK, from-load).** Both windows start with title-bar Close presses that had no
  effect in the run (10868: 11 Closes at 1285–1332, 47 ms apart, while the page was still loading after the Reload;
  10888: 5 at 9773–9784): the run's `askReading.close` shows `dirty: false, asked: false` and the URL stayed on
  `/edit`. In a fresh session the first of them leaves the editor (no change yet, so no question; Library home),
  and every later chip step finds no chip ("no chip Category", ...), so no change precedes the final Close and the
  oracle correctly does not count it. The page-state problem of round 3 is solved (the window starts at the load),
  but these windows carry steps whose effect in the run depended on timing.
- **BCIN-10935 (from-load).** In the fresh sessions the window's folder-tree and tab clicks land elsewhere (most
  clicks note a fingerprint mismatch: the ALL OBJECTS tree differs from the run's), several chip steps find no
  chip, and the final "x" on Metric Names sends its (held) update: no drop. Both seams were re-armed. Gate session
  3 failed at the login page with no error text and the batch was then stopped by hand (its verdict could no longer
  change; the stop also killed the batch wrapper, so close-lane-sessions, the profile cleanup and the inventory were
  run by hand right after: 12 connections → 0, inventory identical, no Chrome). The lane's own REST login worked at
  once, so the account was not locked. `reduce.json` keeps `gate: "pending"`; the verdict is computed with the tool's
  `replayVerdict` from `reduce-sessions.jsonl` (gate: not reproduced, not reproduced, invalid, invalid).

### BCIN-10888: the catalog shape now occurs

Run `r4-F4-10888-20261126T072906Z` (07:29–07:41Z; `CLOSE_DONT_SAVE=1 FOCUS=chipX,failTemplateUpdate,closeDontSave`,
the fixed OK rule and INV_ASK reading): 11,225 states in 596 s; actions Click 1,372, Wait 9,499, seam arms 49
custom actions (39 armed, 21 hit), synthetic 37, PressKey 225, Reload 25, Back 12, TypeText 5; **27 error-dialog
OKs, none left the boundary**; 27 states on the Library home. Violation onsets: INV_ERR 27, noUnhandledPromiseRejections
42, INV_GONE_STAYS_GONE 9, **INV_ASK 5**, noUncaughtExceptions 2, INV_RFR_RESETS_UNDO 1. All 5 INV_ASK onsets
(6802, 8354, 9252, 9992, 10669) have the catalog shape in their from-load window (seam hit, "Notification: An
unknown error has occurred", OK, an accepted "x" with a 200 template update, Close with no save question; checked by
a scratch scan of each window). One run was enough. The class replayed is the one with the shortest from-load window
(9992: 44 steps; the others 59–118), a rule, not a pick.

### Defect table, restated with the evidence labels

| Defect | Label | Evidence |
|---|---|---|
| BCIN-10870 | **CONFIRMED (auto-reduced)** | round 4: rule anchor, default window, ddmin to the one "x" on DMCost111, gate 2/3; no control (single step; C10 is the T3.6 control) |
| BCIN-10869 | CONFIRMED (window) | T3.6 C3 `--at 6621 --window 3`, 3/3 (panels gone after OK 3/3). Round 4 `--reduce` with the default window: NOT_CONFIRMED (auto-reduced), 1/3 (ddmin misled by a flaky single session) |
| BCIN-10868 | NOT_CONFIRMED (window, from-load) | round 4; round 3 NOT_CONFIRMED (window) at 16 and 24 actions |
| BCIN-10888 | NOT_CONFIRMED (window, from-load) | round 4: the shape occurs in a run (5 classes), but its from-load window does not replay (early no-effect Closes) |
| BCIN-10935 | NOT_CONFIRMED (window, from-load) | round 4: from-load window (208 steps) did not replay; round 3 NOT_CONFIRMED (window) at 16 actions |
| BCIN-10867, BCIN-10911 | not observed | T3.6 |
| BCIN-10886 | lead | T3.6 |

Confirmed under the evidence rule: BCIN-10869 (window) and **BCIN-10870 (auto-reduced; it was "hand window" in round
3)**. Both Will Not Fix, both known. No new defect.

### Live time and safety

Live work 06:57–09:10Z, about **2 h 13 min** of the 3 h cap, in 6 batches, one live session at a time (each
replay session a fresh profile under one profile root): BCIN-10870 06:57–07:28 (11 reduction + 3 gate sessions),
the F4 run 07:29–07:41, BCIN-10868 07:41–08:00 (5), BCIN-10888 08:00–08:14 (5), BCIN-10869 08:14–08:36 (10),
BCIN-10935 08:37–09:10 (6, 2 of them invalid). 40 replay sessions, 38 valid. Before every batch the app check read
`APP_FORMAL_BACKTEST_ReportMode` (200, Remove from report on) and the lane inventory; after every batch
`close-lane-sessions.mjs` (connections before → after: 28 → 0, 5 → 0, 25 → 0, 25 → 0, 20 → 0, 12 → 0), no Chrome
left on the profile root, and `lane-fixture.mjs inventory` identical to the one before (7 `RPT_FORMAL_*`, the
2026-11-25 `dateModified`) in all 6 batches. Never Save or Save As (the run's and the replay's click guards; no save
question was answered). Password scan (both passwords read inside the scan script, never printed): every `r4-*`
folder, the F4 run (with `trace.json`), the dry runs, the Chrome profiles, the scratch scripts and logs, the task
logs and every file this round changed: 685 files, **0 hits**.

### Limits

- **No-effect steps in from-load windows.** A run step that did nothing in the run (a Close burst during a load) can
  act in a fresh session and derail everything after it. The pre-pass drops only steps proven inert by the recording
  (Waits, scrolls with no view change, empty fingerprints); a rule "drop a Close after which the run stayed on the
  same page with no save question" is the same kind of recorded-evidence rule and would make the 10868 and 10888
  windows replayable. Not built (`reduceUnits.mjs` was outside this round's scope): open question for the owner.
- **One session per ddmin candidate** misled BCIN-10869's reduction; the gate caught it (NOT_CONFIRMED), but the
  flow does not then gate a larger reproducing candidate. A 2-of-3 check per candidate, or a fallback that gates the
  smallest candidate that reproduced twice, would cost more sessions.
- From-load windows are long (44–208 steps); sessions took 3–15 min, so the live time, not `--reduce-budget`, bound
  this round; no reduction used up its budget.
- `--pace-ms 1000` on the from-load windows (as round 3's D1) to fit the time; the action windows used the default 3 s.
- The anchor-loss bug found on the F4 run (a Close whose state is already the Library home counted as the window's
  load, giving 1-state windows for 8354 and 10669) was fixed test-first before any from-load replay of that run.


## 2026-11-26 round 5: inert-Close pre-pass (BCIN-10868)

Owner pick: handoff option 1, one short round. Built test-first: `inertSteps.mjs` (a title-bar Close is inert when
the recorded run stayed on the same page, showed no save question and had no Reload, Back or Forward for 5 s after
the press; an acting Close shows its effect within about 200 ms in r2-F2-10868, r2-F4-10888 and r4-F4-10888),
`replayPlan` marks such steps and `prePass` drops them. Two tooling fixes came out of the first live batch (below):
an invalid-session stop now keeps ddmin's smallest reproducing candidate, and the live runner sweeps the lane's
connections after an invalid session and every 10 sessions (`replay-sweep.mjs`). Dry runs: the 10868 window drops
all 11 early Closes (82 → 56 steps), the 10888 window its 5 (44 → 25); the anchor Close stays in both.

| Batch | Window | Pre-pass | ddmin | Final | Gate | Control | Label | Live |
|---|---|---|---|---|---|---|---|---|
| `r5-F2-10868-fromload-inert` (`--at 1587`, from-load, budget 40, pace 1 s) | 1160–1586, 82 steps | drops 26 (11 Closes); **reproduced** (2nd attempt; the 1st was a "Server Error" at load) | reproducing candidates down to 14 steps (cand 15), then every session from cand 20 failed to load the editor ("Application Error") | 56 (the base: the flow did not keep the 14-step candidate, fixed after this batch) | 6 invalid of 6 | – | **INCONCLUSIVE (auto-reduced)** | 73 min |
| `r5-F2-10868-fromload-inert-b` (same flags, after both fixes) | same | **reproduced** (1st attempt) | 39 candidates, 40 valid sessions, 0 invalid, 4 sweeps (35, 32, 29, 27 connections → 0); budget reached, not 1-minimal | **6 steps**: 1388 x Region, 1497 x Revenue, 1500 hover-click Region, 1501 click, 1585 editor-menu click, 1586 Close | **CONFIRMED 2/3** | trigger = 1585 by the fallback rule (necessity untested): the 5-step control reproduced **3/3**, so the control does not hold | **CONFIRMED (auto-reduced)**, control does not isolate a trigger | 77 min |

Reading:

- **The round-4 failure was replay tooling, not flakiness.** With the run-proven inert Closes dropped, the 10868
  from-load window reproduced on the first valid session in both batches. Before, no session of it had reproduced in rounds 3 and 4.
- **The oracle discriminates.** Candidates 19 and 22 kept a change and the Close and got the save question, so
  "left the editor with no save question" is not just "Close never asks".
- **The control.** Because ddmin stopped at the budget, the trigger fell back to "the last step that is not the
  oracle's own action". That was the editor-menu click (1585), which is not needed: the control without it
  reproduced 3/3, so it is also a reproducing subsequence. The confirmation rests on the gate (2/3). A 1-minimal
  reduction (a larger budget, or a gate on the control) would isolate the trigger. Not run (time).
- **Lane connections.** Each replay session leaves about 3 lane connections that the per-session logout does not
  free. The first batch had 62 open at the end and its last 10 sessions could not load the editor. With the
  sweep, the second batch had 0 invalid sessions. Whether the pile-up caused the Application Errors is likely but
  not proven.

### Defect table after round 5

| Defect | Label | Change |
|---|---|---|
| BCIN-10868 | **CONFIRMED (auto-reduced)**, gate 2/3, control does not isolate a trigger | was NOT_CONFIRMED (window, from-load) |
| BCIN-10870 | CONFIRMED (auto-reduced) | – |
| BCIN-10869 | CONFIRMED (window) | – |
| BCIN-10888 | NOT_CONFIRMED (window, from-load) | not re-run; its window now drops 5 inert Closes (dry run): next candidate |
| BCIN-10935 | NOT_CONFIRMED (window, from-load) | – (its derailers are tree/tab clicks, not Closes) |

All Will Not Fix, all known. No new defect.

### Live time and safety

Live work 09:46–12:20Z, about **2 h 30 min** in 2 batches, one live session at a time, every session a fresh
profile under one profile root. Before each batch: app check (200, Remove from report on), lane inventory, lane
connections closed (2 → 0, 0 → 0), no Chrome on the profile root. After each batch: connections 62 → 0 and 30 → 0,
no Chrome, and the inventory identical to the one before (7 `RPT_FORMAL_*`, 2026-11-25 `dateModified`). Never Save or
Save As. One pre-check was redone: the inventory read ran in parallel with the connection sweep and got a 401 (its
session was closed under it). Nothing was touched, and it was re-run sequentially before the batch. Password scan
(the lane and admin passwords read inside the script, never printed) over both batch folders, the profile root, the
scratch files and the changed code: 240 files, **0 hits**.
