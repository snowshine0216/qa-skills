# Base-model probes: rerun list

The live probes the base model rests on, as a checklist to rerun when the Library build changes (the drift check).
Full evidence, network detail and screenshots: [probes.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/probes.md) (tec-l-1183620, 2026-11-24). Source
rows S<n>: [sources.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/sources.md).

## How to rerun

1. Use the fixture copies in the lane account's My Reports, never a shared report: `RPT_BASE_PROBE_20261124`,
   `RPT_BASE_PROBE_PROMPTED_20261124` and `RPT_BASE_PROBE_SAVEAS_1..3` (or fresh copies of a Tutorial report).
2. Run each probe below at least twice, in a fresh browser context. Discard observations made during an outage
   (503, "no healthy upstream").
3. Compare with the observed column. When a verdict changes, update the cited action in
   `ReportWorkingInstance.tla`, rerun the base configs and the feature modules that use it, and say so in the
   plan's Open questions.
4. Record the build and the date in the module header's build stamp.

## Probes run on 2026-11-24

| Probe | Do | Observed 2026-11-24 | Model |
|---|---|---|---|
| P1 direct /edit with no consumption first | (1) new browser context, `goto /app/<proj>/<rpt>/edit` > login page (bare `/auth/ui/loginPage`) > log in. (2) after visiting Library Home, `goto .../edit` (P6 part 2, P10, P20). | direct /edit opens a paused editor, both straight after sign-in and after Home (2/2+). | `EditorReload`, `YouOpenTheEditorUrl` |
| P2 Edit entry and consumption manipulations | consumption on the plain fixture > Revenue header menu > sort descending icon > Year header > Move > To Page-by (a page-by element change was attempted and did not take, stayed 2020) > Edit face (`navbar-authoring-enter`). Then looked for the caret item "Edit with current selections". | the Edit face is the seamless path (renderMode on the live consumption instance, data on, page-by and sort carried). The caret path does not exist here. Only a direct /edit URL opens a new paused excludeData instance (4/4). | `YouChangeTheViewInConsumption`, `YouClickEdit` |
| P3 Close > Don't Save after an Edit-face edit, then reopen | (a) consumption > Edit face > one chip X (Custom Region1) > File > Close > Don't Save > Home > reopen consumption. Also run with several edits in P7 run 2. (b) caret path: not available (see P2). | Don't Save discards the edit. Close returns to wherever the editor was entered from (Edit face → consumption with a fresh instance, direct URL → Home). The reopened definition lacks the edit (2/2). | `Leave`, `YouChooseDontSave` |
| P4 Close > Cancel | paused editor with edits (add, drag, chip X, Undo) > File > Close > Cancel. Repeated with Undo on. Also once after Resume+Pause (P6). | Cancel is a pure no-op. The editor stays, edits and the Undo state are kept, and nothing is sent (3/3). | `YouChooseCancel` |
| P5 paused grid content | Open a saved report at `/edit` (paused). Read the report grid scoped by vizKey. | the paused grid shows XXX/1234 placeholders with real headers, not 0 cells (many reads). | none (no state in the model) |
| P6 does Pause dirty the report, and what does it do | fresh full-page `goto .../<rpt>/edit` (paused) > Resume > wait for data > Pause > File > Close. Separately: fresh /edit > Close with no action. Extra control: fresh /edit > Resume only > Close. | Pause by itself cannot be tested in isolation, because Pause is offered only after Resume. Resume marks the report dirty and Pause does not clear that (Close prompts 2/2). A never-resumed /edit closes with no prompt. Pause sends one excludeData GET and clears the grid to placeholders. | `YouResumeDataRetrieval`, `YouPauseDataRetrieval`, `YouCloseTheEditor` |
| P7 auto-execution on template edits with data on | consumption > Edit face (data on, Pause shown) > (a) object-browser right-click > Add to Rows (Subcategory) > (b) chip X on Subcategory > (c) drag the Year chip from Rows to Columns > (d) drag Year from Columns to PageBy > (e) look for swap axes. Run 1 at 01:31 to 01:34 (pre-outage), run 2 at 01:53 to 01:55 (post-restart). | with data on, every template edit fires `manipulations` and the grid refreshes by itself with no Re-Execute (2/2). Only an add that needs new data re-runs the query (Last Updated changes). Removes and pivots re-render without a new timestamp. No swap-axes action is offered. | `FeatureEditAs`, `YouAddToTheTemplate`, `YouRemoveOrMoveATemplateObject` |
| P9 Re-Execute | fresh /edit (paused) > click Re-Execute. Then Resume > two chip X > Re-Execute. | Re-Execute is disabled while paused and cannot un-pause. With data on it re-runs through manipulations and clears Undo (2/2). | `YouReExecuteInTheEditor` |
| P10 which actions arm Undo | data on and paused, separately. Object-browser right-click > Add to Rows (Subcategory). Drag Item from the object browser into the Rows zone. Chip X on the added Item. Undo. | adds (context menu or drag) never arm Undo. Removing a chip (including one you added) and pivots do arm it. So "undo an add" is only possible as undoing the removal of an added object. Identical with data on and paused (1 run each, plus P7 adds). | `FeatureEditAs`, `YouAddToTheTemplate`, `YouRemoveOrMoveATemplateObject` |
| P11 which commits reset the Undo stack | data on, two chip-X removals (Undo on), then each commit. | in-place Save, Re-Execute and Re-Prompt Apply clear Undo. Save As and Re-Prompt Cancel leave Undo enabled. Save As also clears the dirty flag (no Close prompt, 3/3). | `YouCancelThePrompts`, `YouSaveAs` |
| P12 Undo/Redo execution and depth | data on, chip X on Custom Region1 > Undo > Redo. Then 22 drag pivots of Year (Rows ↔ Columns) > click Undo until it disables. | each Undo/Redo replays through `manipulations` and refreshes the grid with no Re-Execute. The Undo stack holds at most 20 steps (2 runs, 1 clean). | `YouRemoveOrMoveATemplateObject`, `YouUndo` |
| P15 in-place Save with data on | Save As copy RPT_BASE_PROBE_SAVEAS_1 > fresh /edit on the copy > Resume > chip X edits (run 1: Custom Region1 + Country; run 2: Region + Year) > File > Save. | in-place Save keeps the grid populated and data on, and does not flip to paused. The instance id is unchanged and the dirty flag is cleared (2/2). | `YouSave` |
| P17 dirty markers | /edit on SAVEAS_1 > read chrome > chip X > read > File > Save (201) > read. | the editor chrome shows no dirty marker. The only dirty signal is the Close prompt (1/1). | none (no state in the model) |
| P18 Re-Prompt after an unsaved template edit | prompted consumption, answered (2020-2023, Revenue > 1, Electronics) > Edit face (seamless renderMode, data on; Rows Region, PageBy Month, Metrics Revenue + Profit Margin) > chip X on Profit Margin > toolbar Re-Prompt > add Books > Apply. Run 2: also chip X on Month (page-by) and Region > Re-Prompt > add Movies > Apply. | Re-Prompt Apply keeps unsaved template edits and does not reload the saved definition (2/2). The exception is objects placed by an object prompt, which the re-answer re-inserts. | `YouAnswerThePrompts` |
| P20 leaving with an unsaved edit | direct /edit, chip X on Custom Region1, then (a) the navbar Library Home link, (b) browser Back, (c) reload, (d) close the tab (in a second tab). Then reopen. | only the in-app Home link raises the save prompt. Back, reload and tab close leave silently and the edit is lost (1/1 each). | `YouCloseTheEditor`, `YouLeaveByBrowserBackOrReload` |

## Probes not run yet

They would settle an open question or an Inference in the model.

| Probe | Do | Settles | Model |
|---|---|---|---|
| P8 (S34) | (a) Paused: add a report-filter qualification (by ID), press Done, then Resume. (b) Live: add the same qualification and do not press Apply. | (a) Whether Resume applies the filter (row count). (b) Whether the grid changes before Apply. Undo state after each (W1 says the filter edit clears undo). | not modeled yet |
| P13 (S44) | Consumption on the copy: list every toolbar, menu and overflow item (including the "..." menu). | Whether any Save, Save As or Duplicate entry exists in report consumption, and where Duplicate saves. | not modeled yet |
| P14 (S45) | Create New > Report from a template copy (never the shared template). File > Save straight away. | Whether a Save As dialog ("New Report") opens or the template object is overwritten (network `instances/save` on the template oid vs `saveAs`). | `YouCreateAReportFromATemplate` |
| P16 (S55) | In the editor, add a view filter and choose a non-default page-by element. File > Save. Cold reopen in consumption and at `/edit`. | Whether the view filter and page-by selection persisted. Also whether a consumption-side sort or view filter persists for this user without any save (My Library instance, S4). | not modeled yet |
| P19 (S66) | Make an unsaved edit at `/edit`, delete JSESSIONID and iSession, click Resume, log in again. | Whether the restored editor shows the unsaved edit or the saved definition. Whether it is paused. | not modeled yet |
| P21 (S73) | Open a slow report (large result) in consumption and click the execution-cancel control while it runs. Repeat in the editor right after Resume. | Whether execution stops, what the grid shows, whether the editor returns to paused, and the resulting instance/network state. | not modeled yet |

The two CONSTANTS no probe settled: `CarriedIsUnsaved` (P2 could not apply a consumption view filter) and
`AddClearsUndo` (P10 saw adds never arm Undo, but not whether an add clears an armed history).
