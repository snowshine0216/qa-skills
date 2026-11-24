# B3 coverage table (fixture)

The base × feature arrows of `DerivedElementsOnBase`, from the full TLC state graph
(`node skills/qa-test-plan/scripts/check-model-coverage.mjs <this folder> --list`). B3 has no test plan, so every
arrow carries a disposition; in a real plan each arrow maps to TC ids or to `Not tested: <reason>`. The check's
subprocess test runs on this folder.

Reading note: B3's view labels the open DE editor without saying whether an unsaved DE already exists, so some
"cancel" arrows land on a state with an unsaved DE.

| From | Step | To | Covered by |
|---|---|---|---|
| Asked: save your report?, unsaved DE | you choose Don't Save | Consumption, saved report | Not tested: B3 is a sanity check with no test plan |
| Asked: save your report?, unsaved DE | you choose Don't Save | Report closed | Not tested: B3 is a sanity check with no test plan |
| Asked: save your report?, unsaved DE | you choose Save | Consumption, saved report | Not tested: B3 is a sanity check with no test plan |
| Asked: save your report?, unsaved DE | you choose Save | Report closed | Not tested: B3 is a sanity check with no test plan |
| DE editor open over matches saved | you cancel the DE editor | Editor live, matches saved | Not tested: B3 is a sanity check with no test plan |
| DE editor open over matches saved | you cancel the DE editor | Editor live, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| DE editor open over matches saved | you click OK in the DE editor | Editor live, matches saved | Not tested: B3 is a sanity check with no test plan |
| DE editor open over matches saved | you click OK in the DE editor | Editor live, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| DE editor open over unsaved change executed | you cancel the DE editor | Editor live, unsaved change executed | Not tested: B3 is a sanity check with no test plan |
| DE editor open over unsaved change executed | you cancel the DE editor | Editor live, unsaved change executed, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| DE editor open over unsaved change executed | you click OK in the DE editor | Editor live, unsaved change executed, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved | you delete the derived element | Editor live, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved | you start creating or editing a derived element | DE editor open over matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved | you undo or redo | Editor live, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved | you undo or redo | Editor live, unsaved change executed, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you change the template or a filter | Editor live, unsaved change executed, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you delete the derived element | Editor live, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you pause data retrieval | Editor paused, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you save or save as | Editor live, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you start creating or editing a derived element | DE editor open over matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you undo or redo | Editor live, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you undo or redo | Editor live, unsaved change executed | Not tested: B3 is a sanity check with no test plan |
| Editor live, matches saved, unsaved DE | you undo or redo | Editor live, unsaved change executed, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed | you start creating or editing a derived element | DE editor open over unsaved change executed | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed | you undo or redo | Editor live, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed | you undo or redo | Editor live, unsaved change executed, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you pause data retrieval | Editor paused, unsaved change, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you save or save as | Editor live, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you start creating or editing a derived element | DE editor open over unsaved change executed | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you undo or redo | Editor live, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you undo or redo | Editor live, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor live, unsaved change executed, unsaved DE | you undo or redo | Editor live, unsaved change executed | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved | you delete the derived element | Editor paused, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved | you undo or redo | Editor paused, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you change the template or a filter | Editor paused, unsaved change, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you delete the derived element | Editor paused, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you resume data retrieval | Editor live, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you save or save as | Editor paused, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you undo or redo | Editor paused, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor paused, matches saved, unsaved DE | you undo or redo | Editor paused, unsaved change, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, unsaved change, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, unsaved change, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: B3 is a sanity check with no test plan |
| Editor paused, unsaved change, unsaved DE | you resume data retrieval | Editor live, unsaved change executed, unsaved DE | Not tested: B3 is a sanity check with no test plan |
| Editor paused, unsaved change, unsaved DE | you save or save as | Editor paused, matches saved | Not tested: B3 is a sanity check with no test plan |
| Editor paused, unsaved change, unsaved DE | you undo or redo | Editor paused, matches saved, unsaved DE | Not tested: B3 is a sanity check with no test plan |

## Results

B3 has no test plan, so no result goes to a case. `check-model-coverage` reads this table here but checks it
against run records only in a feature folder (`<feature-dir>/model/`), so it does not check it for this folder.

| Result | Kind | Went to |
|---|---|---|
| INV_NOLOSS | base-rule | BG-11 |
| INV_ASK | base-rule | BG-10 |
| REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE | reach | none: B3 is a sanity check with no test plan |
| REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT | reach | none: B3 is a sanity check with no test plan |
