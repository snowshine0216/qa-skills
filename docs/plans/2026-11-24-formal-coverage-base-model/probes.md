# Base-model behavior probes: report working instance

Date: 2026-11-24 (runs 01:28 to 03:09 UTC)
Environment: tec-l-1183620 Library, project MicroStrategy Tutorial (B7CA92F04B9FAE8D941C3E9B7E0CD754)
Account: lane slot QA_LANE_1. `bin/strategy-test-account-gate --account QA_LANE_1` returned PASS (no bypass privilege).
Build: not shown in the UI. The editor Help menu has only Online Help, and the Library account menu has Take a Tour, Manage My Learnings, Help and Log Out, with no About entry. REST `/api/status` was not called (browser-only rule).
Driver: playwright-cli session `probe-base`, Chrome, 1680x1050.
Fixtures:
- plain grid: RPT_BASE_PROBE_20261124 (FBE21A49A144BA8947088790BD41B547). Rows: Category, Quarter, Country, Region, Year, Custom Region1. Columns: Metric Names. Metrics: Cost2, Profit, Revenue. Report filter: Year in 2020-2023. View filter: Region. 192 rows. Never saved in place (only Save As from it).
- prompted: RPT_BASE_PROBE_PROMPTED_20261124 (3DE87AE7F543136CD61A329A6D39CE63). It has 5 required prompts: an object prompt (Time grouping, default Month, which lands in Page-by), a date value, an end date, a Category element list, and Revenue greater than. Rows Region, metrics Revenue and Profit Margin. The default answers (2016 dates) return 0 rows. Answers 1/1/2020 to 12/31/2023 with Revenue > 1 return 2 rows. Never saved.

Evidence directory (screenshots): `/private/tmp/claude-975594374/-Users-xuyin-Documents-Repository-qa-skills--claude-worktrees-glimmering-wondering-thompson/202850bd-3c49-43d2-9b32-e339eec5629b/scratchpad/probes/`

Glossary for the state columns below. Undo/Redo values are `aria-disabled` of `[data-feature-id=report-authoring-toolbar-undo|redo]`: "Undo on" means aria-disabled=false. "Pause shown" means `report-authoring-toolbar-pause` is present (data on). "Resume shown" means `report-authoring-toolbar-resume` is present (paused). Grid counts are scoped to the `*k<vizKey>*` ag-grid. The footer is the status bar "N Rows, M Columns (Last Updated: ...)". Network rows are `/MicroStrategyLibrary/api/...` with ids shortened.

## Environment outages (observations in these windows are discarded)

1. 01:35:15 to about 01:44 UTC. The first symptom was `POST .../manipulations => 503` on a grid Move. Then came "no healthy upstream" on every route. The coordinator reports a server restart at 01:42:28 UTC. The two observations in this window, P7 grid "Move > To Columns" and the Close that followed it, are invalid and not counted. After recovery I started a fresh browser context and logged in again.
2. About 02:19 to 02:32 UTC. A Close at about 02:19 hit 503s, followed by "no healthy upstream" from 02:21 to 02:27, then "Configuration Error: The Intelligence Server is not connected" on the login page from 02:28 to 02:31. Recovered at 02:32. The first P12 depth run ended at 02:18:40, right before the first observed 503, so it is treated as confounded and was re-run cleanly at 02:56 to 03:04. I started a fresh context and logged in again.

The toolbar differed after the first restart and before the second. From 01:45 to 02:19 the toolbar lacked `report-authoring-toolbar-report-properties` and `convert-to-datamart`, the footer had no "OLAP" suffix, and object search returned 500. Before 01:35 and after 02:32 all of these were present or worked. The server may have run a different build between the two restarts. No probe verdict depends on these controls.

---

## P7: auto-execution on template edits with data on (S32)
Steps: consumption > Edit face (data on, Pause shown) > (a) object-browser right-click > Add to Rows (Subcategory) > (b) chip X on Subcategory > (c) drag the Year chip from Rows to Columns > (d) drag Year from Columns to PageBy > (e) look for swap axes. Run 1 at 01:31 to 01:34 (pre-outage), run 2 at 01:53 to 01:55 (post-restart).
Observations (identical across both runs):
- (a) `PUT /api/model/reports/<rpt>?showExpressionAs=tree => 200`, `POST /api/documents/<rpt>/instances/<inst>/manipulations => 200`, then GET model. The grid refreshed with no Re-Execute: footer 192 → 1152 rows, and **Last Updated changed** (9:29:20 → 9:31:57; run 2: 9:29:20 → 9:53:33). Undo stayed off.
- (b) `POST .../manipulations => 200` (plus metadataSearches). The grid refreshed to 192 rows. Last Updated **unchanged**. Undo on.
- (c) `POST .../manipulations => 200`. Grid cells 584 → 1016, footer "192 Rows, 9 Columns". Last Updated unchanged. Undo on.
- (d) `POST .../manipulations => 200`. Footer "64 Rows, 3 Columns", PageBy (1) Year. Last Updated unchanged.
- (e) No swap-axes command exists in File, Format or View, or in the grid header context menu (Sort Asc/Desc, Advanced Sort, Drill, Filter On, Show Totals, Display Attribute Forms, Thresholds, Create Contextual Link, Move [To Columns | To Page-by | Left | Right], Add Attributes, Remove from Grid, Remove from Report).
- All edits stayed data on (Pause shown throughout).
Verdict: with data on, every template edit fires `manipulations` and the grid refreshes by itself with no Re-Execute (2/2). Only an add that needs new data re-runs the query (Last Updated changes). Removes and pivots re-render without a new timestamp. No swap-axes action is offered.
Screenshots: P7-a-*.png, P7-b-*.png, P7-c-*.png, P7-d-*.png, P7-e-*.png, P7r2-*.png.

## P6: does Pause dirty the report, and what does it do (S20, S28)
Steps: fresh full-page `goto .../<rpt>/edit` (paused) > Resume > wait for data > Pause > File > Close. Separately: fresh /edit > Close with no action. Extra control: fresh /edit > Resume only > Close.
Observations:
- Fresh /edit is paused. Resume is shown and `report-authoring-toolbar-pause` is absent, so Pause is not offered while paused.
- Resume: `POST .../manipulations => 200`. The grid fills (584 cells, footer 192 rows). Pause shown.
- Pause: one request only, `GET /api/dossiers/<rpt>/instances/<inst>?...excludeData=true&checkPrompted=true&reportEditorPreview=true => 200`. The grid **clears** back to the placeholder row (10 cells, no footer). Resume shown again.
- Close after Resume then Pause: the ConfirmSave modal appears, "Do you want to save your report?" with buttons Don't Save / Save (hot) / Cancel (2/2).
- Close after Resume only: modal appears (1/1).
- Close on a fresh paused /edit with no action: **no modal**. Lands on Home `/app`. `DELETE /api/documents/<rpt>/instances/<inst> => 204` (1/1, plus P15/P17-style closes after a save).
Verdict: Pause by itself cannot be tested in isolation, because Pause is offered only after Resume. Resume marks the report dirty and Pause does not clear that (Close prompts 2/2). A never-resumed /edit closes with no prompt. Pause sends one excludeData GET and clears the grid to placeholders.
Screenshots: P6-1-fresh-edit.png … P6-8-close-after-resume-only.png.

## P15: in-place Save with data on (S48)
Steps: Save As copy RPT_BASE_PROBE_SAVEAS_1 > fresh /edit on the copy > Resume > chip X edits (run 1: Custom Region1 + Country; run 2: Region + Year) > File > Save.
Observations (2/2):
- No User Comments dialog. The save committed in one click.
- Network: `POST /api/model/reports/<copy>/instances/save => 201`, `PUT /api/documents/<copy>/instances/<inst>/refresh => 204`, `GET /api/dossiers/<copy>/instances/<inst>?...resultFlag=1 => 200`, `POST /api/library => 204`. The instance id is the same before and after.
- Grid immediately after the 201 and again 5 s later: still populated (472 and 200 cells), Pause shown, no "Data Retrieval Paused" text, Last Updated unchanged.
- Undo on before the save, **off after** it.
- Close right after: no modal (2/2).
Verdict: in-place Save keeps the grid populated and data on, and does not flip to paused. The instance id is unchanged and the dirty flag is cleared (2/2).
Screenshots: P15-*.png, P15-r2-*.png.

## P11: which commits reset the Undo stack (S42, S63)
Steps: data on, two chip-X removals (Undo on), then each commit.
| Commit | Undo after | Redo after | Runs |
|---|---|---|---|
| in-place File > Save | off | off | 2/2 (P15 runs) |
| File > Save As (new copy) | **on** (unchanged) | off | 2/2 (SAVEAS_2, SAVEAS_3) |
| Re-Execute (data on) | off | off | 2/2 |
| Re-Prompt > Apply (prompted, seamless editor) | off | off | 2/2 (P18 runs) |
| Re-Prompt > Cancel | **on** (unchanged) | off | 1/1 |
Other observations:
- Save As: `POST /api/model/reports/<src>/instances/saveAs => 201`, `GET /api/objects/<new>?type=3`, `POST /api/library => 204`. The URL rebinds to `/app/<proj>/<new>/edit`. Grid and data-on state unchanged.
- Close right after Save As showed **no** modal (3/3: SAVEAS_1, which was dirty only from Resume, plus SAVEAS_2 and SAVEAS_3). On that Close the jsonCache/DELETE calls named the **source** report id with the instance id from before the Save As.
- Re-Prompt Cancel: `POST .../<inst>/rePrompt => 200` creates a temporary instance, which is `DELETE`d with 204 on Cancel. Then `POST .../<inst>/manipulations => 200`. The edits remain.
Verdict: in-place Save, Re-Execute and Re-Prompt Apply clear Undo. Save As and Re-Prompt Cancel leave Undo enabled. Save As also clears the dirty flag (no Close prompt, 3/3).
Screenshots: P11-*.png, P9-2-after-reexecute-live.png, P18-3-*.png, P18-4-*.png.

## P12: Undo/Redo execution and depth (S43)
Steps: data on, chip X on Custom Region1 > Undo > Redo. Then 22 drag pivots of Year (Rows ↔ Columns) > click Undo until it disables.
Observations:
- Undo: `POST .../manipulations => 200`. The grid refreshes (495 → 584 cells) and the chip returns. Last Updated unchanged. Redo on.
- Redo: `POST .../manipulations => 200`. The chip is removed again. Undo on, Redo off.
- A drag pivot arms Undo and clears Redo.
- Depth: after 22 undoable pivots, Undo disabled after exactly **20** undos. The final state is the state after move 2 (moves 1 and 2 dropped). Clean run (03:04): 22 manipulation POSTs for the moves and 20 for the undos, all 2xx. The confounded run at 02:18 gave the same count.
- In P10, Undo of a chip-X removal that needed new data (Item) re-ran the query (Last Updated changed).
Verdict: each Undo/Redo replays through `manipulations` and refreshes the grid with no Re-Execute. The Undo stack holds at most 20 steps (2 runs, 1 clean).
Screenshots: P12-1-after-undo.png, P12-2-after-redo.png, P12-r2-after-undo-exhausted.png.

## P10: which actions arm Undo (S40)
Steps: data on and paused, separately. Object-browser right-click > Add to Rows (Subcategory). Drag Item from the object browser into the Rows zone. Chip X on the added Item. Undo.
| Action | Data on | Paused |
|---|---|---|
| Add to Rows (context menu) | Undo stays off (3/3 incl. P7) | Undo stays off |
| Drag from object browser into Rows | Undo stays off | Undo stays off |
| Chip X on an added object (Item) | Undo on | Undo on |
| Undo of that removal | Item comes back (re-query: Last Updated changed) | Item comes back (placeholder grid, still paused) |
| Drag pivot between zones (P12) | Undo on | not run |
Network while paused: an add sends `PUT /api/model/reports/<rpt> => 200` and `POST .../manipulations => 200`. The grid stays a placeholder (10 → 12 → 13 cells) and Resume stays shown.
Verdict: adds (context menu or drag) never arm Undo. Removing a chip (including one you added) and pivots do arm it. So "undo an add" is only possible as undoing the removal of an added object. Identical with data on and paused (1 run each, plus P7 adds).
Screenshots: P10-*.png.

## P2: Edit entry and consumption manipulations (S10, S12)
Steps: consumption on the plain fixture > Revenue header menu > sort descending icon > Year header > Move > To Page-by (a page-by element change was attempted and did not take, stayed 2020) > Edit face (`navbar-authoring-enter`). Then looked for the caret item "Edit with current selections".
Observations:
- Edit face from consumption: `PUT /api/dossiers/<rpt>/instances/<consumptionInst>/renderMode => 204`, `GET .../instances/<same>?...resultFlag=3&checkPrompted=true => 200`, `POST .../manipulations => 202`. No `newDocumentInstance`, no `excludeData`. Data on (Pause shown, grid populated). The editor kept Year in PageBy and the sorted row order (same first cells as consumption). Seen 4/4 times (plain at 01:30, 01:47 and 02:41, prompted at 02:47).
- No caret or dropdown exists. Consumption has a single Edit item (`mstrd-EditNavItemContainer`) with no `.icon-v-down.edit-nav-arrow`, and hovering opens nothing. "Edit with current selections" is not offered on this build or configuration.
- A view filter was not applied in consumption (not run).
- Contrast: a full-page `goto .../edit` gives `POST /api/model/reports/<rpt>/instances?newDocumentInstance=true&isNewReport=false&useDocumentInstance=true => 201`, then `GET ...?excludeData=true` and `GET ...?excludeData=true&reportEditorPreview=true`. Paused.
Verdict: the Edit face is the seamless path (renderMode on the live consumption instance, data on, page-by and sort carried). The caret path does not exist here. Only a direct /edit URL opens a new paused excludeData instance (4/4).
Screenshots: P2-*.png, 01-edit-face-plain.png.

## P3: Close > Don't Save after an Edit-face edit, then reopen (S18, S67)
Steps: (a) consumption > Edit face > one chip X (Custom Region1) > File > Close > Don't Save > Home > reopen consumption. Also run with several edits in P7 run 2. (b) caret path: not available (see P2).
Observations (2/2):
- Close shows the ConfirmSave modal. Don't Save lands on the **consumption URL** `/app/<proj>/<rpt>/K53--K46`, not Home.
- Network: `DELETE /api/documents/<rpt>/instances/<editorInst> => 204`, `POST /api/dossiers/instances => 201`, `POST /api/model/reports/<rpt>/instances?newDocumentInstance=false&isNewReport=false&useDocumentInstance=true => 201`, `POST .../instances?useDocumentInstance=true&messageId=<id> => 201`, `GET .../instances/<new>?resultFlag=3&checkPrompted=true => 200`. A new consumption instance is created.
- The consumption after Close and after a cold reopen shows the saved definition (Custom Region1 present, 192 rows).
- Edit face then Close with **no** edit: no modal. Lands on consumption with a new instance. The consumption sort and page-by applied before Edit were **gone** (base grid, 192 rows).
- By contrast, closing an editor that was opened by a direct /edit URL lands on Home `/app` (P6, P15).
Verdict: Don't Save discards the edit. Close returns to wherever the editor was entered from (Edit face → consumption with a fresh instance, direct URL → Home). The reopened definition lacks the edit (2/2).
Screenshots: P3-*.png, P7r2-close-modal.png, P7r2-after-close-dontsave.png, P2-5-close-from-editface.png.

## P4: Close > Cancel (S22)
Steps: paused editor with edits (add, drag, chip X, Undo) > File > Close > Cancel. Repeated with Undo on. Also once after Resume+Pause (P6).
Observations (3/3): the modal closes. The URL stays `.../edit`. Template chips are unchanged, and Undo/Redo states are the same as before Close (run 1: Undo off, Redo on; run 2: Undo on, Redo off). Zero network requests, no save or saveAs.
Verdict: Cancel is a pure no-op. The editor stays, edits and the Undo state are kept, and nothing is sent (3/3).
Screenshots: P4-1-close-modal.png, P4-2-close-modal.png, P4-3-after-cancel.png, P6-4-close-after-resume-pause.png.

## P9: Re-Execute (S35)
Steps: fresh /edit (paused) > click Re-Execute. Then Resume > two chip X > Re-Execute.
Observations (2/2): while paused, `report-authoring-toolbar-re-execute` has aria-disabled=true and class `disabled`. Clicking sends nothing and the editor stays paused. With data on it is enabled. Clicking sends `POST .../manipulations => 200`, Last Updated changes (to 10:07:57, run 2 11:07:37), the grid stays populated, Pause stays shown, and Undo goes off.
Verdict: Re-Execute is disabled while paused and cannot un-pause. With data on it re-runs through manipulations and clears Undo (2/2).
Screenshots: P9-1-after-reexecute-paused.png, P9-2-after-reexecute-live.png.

## P18: Re-Prompt after an unsaved template edit (S63)
Steps: prompted consumption, answered (2020-2023, Revenue > 1, Electronics) > Edit face (seamless renderMode, data on; Rows Region, PageBy Month, Metrics Revenue + Profit Margin) > chip X on Profit Margin > toolbar Re-Prompt > add Books > Apply. Run 2: also chip X on Month (page-by) and Region > Re-Prompt > add Movies > Apply.
Observations:
- Apply network: `POST .../<inst>/promptsAnswers => 204`, `GET ...?excludeData=true`, `DELETE` of the old instance (204), `POST /api/model/reports/<rpt>/instances?useDocumentInstance=true&messageId=<new> => 201`, `POST .../manipulations => 200`. Run 2 also showed `rePrompt => 200` first. Last Updated changed. Data on.
- Run 1: Profit Margin stayed removed. The report filter showed the new answer (Category in Books, Electronics).
- Run 2: Profit Margin and Region stayed removed, but **Month came back in PageBy**. Month is the object-prompt answer (Time grouping), so it is re-inserted by the prompt.
- Undo off after Apply (2/2).
Verdict: Re-Prompt Apply keeps unsaved template edits and does not reload the saved definition (2/2). The exception is objects placed by an object prompt, which the re-answer re-inserts.
Screenshots: P18-*.png, PR-*.png.

## P20: leaving with an unsaved edit (S68)
Steps: direct /edit, chip X on Custom Region1, then (a) the navbar Library Home link, (b) browser Back, (c) reload, (d) close the tab (in a second tab). Then reopen.
Observations:
- (a) The in-app ConfirmSave modal appears (Don't Save / Save / Cancel). Cancel keeps the editor.
- (b) No dialog of any kind. The page navigated to the previous history entry (the prompted consumption).
- (c) No dialog. The editor reloads paused (Resume shown) on the **saved** definition (Custom Region1 back), with Undo off.
- (d) No dialog reported. The tab closed.
- After (b) to (d), reopening at /edit and in consumption shows the saved definition.
- Caveat: playwright closes tabs without running beforeunload, so (d) cannot show a `beforeunload` prompt in this harness. For (b) and (c) no dialog event or modal state was reported.
Verdict: only the in-app Home link raises the save prompt. Back, reload and tab close leave silently and the edit is lost (1/1 each).
Screenshots: P20-a-home-link.png, P20-b-browser-back.png, P20-c-after-reload.png.

## P1: direct /edit with no consumption first (S8)
Steps: (1) new browser context, `goto /app/<proj>/<rpt>/edit` > login page (bare `/auth/ui/loginPage`) > log in. (2) after visiting Library Home, `goto .../edit` (P6 part 2, P10, P20).
Observations: no Server Error in either case. The URL redirects to `/app/<proj>/<rpt>/K53--K46/edit`. The editor is paused (Resume shown, placeholder grid). Network as in P2's contrast row (newDocumentInstance=true, excludeData=true).
Verdict: direct /edit opens a paused editor, both straight after sign-in and after Home (2/2+).
Screenshots: P1-1-fresh-signin-direct-edit.png, P6-1-fresh-edit.png.

## P5: paused grid content (S24)
Observation: a fresh paused /edit grid shows one placeholder row, "XXX" in each of the 7 attribute cells and "1234" in each of the 3 metric cells. Headers render (Category … Revenue). There is no "Data Retrieval Paused" text and no footer. After Pause the same placeholder returns. Adds while paused extend the placeholder row (12, then 13 cells).
Verdict: the paused grid shows XXX/1234 placeholders with real headers, not 0 cells (many reads).
Screenshot: P6-1-fresh-edit.png.

## P17: dirty markers (S56)
Steps: /edit on SAVEAS_1 > read chrome > chip X > read > File > Save (201) > read.
Observations: the title bar reads "<name> ( Editing)" at all three points. `document.title` stays the report name. The toolbar Save button keeps class `save-btn save-btn-main`, has no aria-disabled, and stays enabled throughout. No asterisk.
Verdict: the editor chrome shows no dirty marker. The only dirty signal is the Close prompt (1/1).
Screenshots: P17-1-before-edit.png, P17-2-after-edit.png, P17-3-after-save.png.

## Not run
P8 and P16 (time). P13, P14, P19, P21 (skipped by instruction). P2 view filter: not applied.

---

## Summary

| Probe | Question | Answer | Runs | Confidence |
|---|---|---|---|---|
| P7 | Do template edits auto-execute with data on? | Yes: every add, remove, pivot and page-by sends `manipulations` and the grid refreshes with no Re-Execute. Only adds re-query (Last Updated changes). No swap-axes command. | 2 | High |
| P6 | Does Pause dirty? What does Pause do? | Pause is offered only after Resume. Resume dirties and Pause does not clear it (Close prompts). Pause sends one excludeData GET and clears the grid to placeholders. A never-resumed editor closes with no prompt. | 2 | High |
| P15 | Does in-place Save flip to paused? | No. The grid stays populated and data on, same instance id (save 201, refresh 204). Dirty cleared, Undo cleared. No User Comments dialog. | 2 | High |
| P11 | Which commits reset Undo? | Save, Re-Execute and Re-Prompt Apply clear it. Save As and Re-Prompt Cancel keep it. Save As also clears dirty (no Close prompt). | 1–3 per row | High (Cancel: Medium) |
| P12 | Does Undo re-execute? Depth limit? | Undo/Redo replay via `manipulations` with a grid refresh (re-query only when data is missing). Depth is 20. | 2 (1 clean for depth) | High |
| P10 | Which actions enable Undo? | Adds (context menu or drag) never do. Chip-X removals (including of added objects) and pivots do. Same with data on and paused. | 1–3 | Medium-High |
| P2 | What does Edit do with consumption state? | The Edit face is seamless (renderMode 204 on the live instance, data on, carries sort and page-by). "Edit with current selections" does not exist here. Direct /edit opens a new paused excludeData instance. | 4 | High |
| P3 | Where does Close > Don't Save land? Edit discarded? | Back to the entry point (Edit face → consumption with a new instance, direct URL → Home). Edit discarded on reopen. | 2 | High |
| P4 | Close > Cancel | Stays at /edit, edits and Undo unchanged, no request. | 3 | High |
| P9 | Re-Execute while paused or live | Disabled while paused (no un-pause). Live: manipulations, new Last Updated, Undo cleared. | 2 | High |
| P18 | Do unsaved edits survive Re-Prompt Apply? | Yes. The saved template is not reloaded. Object-prompt answers (Month) are re-inserted. Undo cleared. | 2 | High |
| P20 | Prompt on leaving with unsaved edit? | Home link: ConfirmSave modal. Back, reload, tab close: silent, edit lost (tab-close beforeunload untestable in harness). | 1 each | Medium |
| P1 | Direct /edit without consumption | Paused editor, URL → /K53--K46/edit, no Server Error. | 2+ | High |
| P5 | Paused grid content | One placeholder row (XXX / 1234) with headers. | many | High |
| P17 | Dirty marker in chrome? | None. Title, tab title and Save button do not change. | 1 | Medium |

## Save As objects created (all in My Reports)
| Name | Object id | Source and state saved |
|---|---|---|
| RPT_BASE_PROBE_SAVEAS_1 | 6D1B42705C4BFADC022A4EA41CA802BA | from RPT_BASE_PROBE_20261124 after Resume, no edits. Later saved in place 3 times by P15/P17 (now Rows: Category only) |
| RPT_BASE_PROBE_SAVEAS_2 | F0B485ED53474C97DDF0EBA6AC4A6E1A | from RPT_BASE_PROBE_20261124, data on, Custom Region1 and Country removed |
| RPT_BASE_PROBE_SAVEAS_3 | 4EB9CAA84F454A817EC950A5D17C2F86 | from RPT_BASE_PROBE_20261124, data on, Custom Region1, Country, Year and Region removed (Re-Execute in between) |
Each Save As also added the copy to My Library (`POST /api/library => 204`). Nothing was deleted, shared or exported.
