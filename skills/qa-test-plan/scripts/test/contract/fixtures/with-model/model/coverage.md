# DEMO-152 coverage table (fixture)

Synthetic: the B3 derived-elements module plus one feature rule (`INV_DE_MODAL_IN_AUTHORING`), so that
`check-model-coverage` and `check-briefing` run on a real model. `formal/runs.jsonl` holds the pointers that
`run-feature.sh` wrote for the check run and the able-to-fail run on 2026-11-24.

| From | Step | To | Covered by |
|---|---|---|---|
| Asked: save your report?, unsaved DE | you choose Don't Save | Consumption, saved report | Not tested: fixture; only the DE-creation arrows map to cases |
| Asked: save your report?, unsaved DE | you choose Don't Save | Report closed | Not tested: fixture; only the DE-creation arrows map to cases |
| Asked: save your report?, unsaved DE | you choose Save | Consumption, saved report | Not tested: fixture; only the DE-creation arrows map to cases |
| Asked: save your report?, unsaved DE | you choose Save | Report closed | Not tested: fixture; only the DE-creation arrows map to cases |
| DE editor open over matches saved | you cancel the DE editor | Editor live, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| DE editor open over matches saved | you cancel the DE editor | Editor live, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| DE editor open over matches saved | you click OK in the DE editor | Editor live, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| DE editor open over matches saved | you click OK in the DE editor | Editor live, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| DE editor open over unsaved change executed | you cancel the DE editor | Editor live, unsaved change executed | Not tested: fixture; only the DE-creation arrows map to cases |
| DE editor open over unsaved change executed | you cancel the DE editor | Editor live, unsaved change executed, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| DE editor open over unsaved change executed | you click OK in the DE editor | Editor live, unsaved change executed, unsaved DE | TC-02 |
| Editor live, matches saved | you delete the derived element | Editor live, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved | you start creating or editing a derived element | DE editor open over matches saved | TC-01 |
| Editor live, matches saved | you undo or redo | Editor live, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved | you undo or redo | Editor live, unsaved change executed, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you change the template or a filter | Editor live, unsaved change executed, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you delete the derived element | Editor live, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you pause data retrieval | Editor paused, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you save or save as | Editor live, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you start creating or editing a derived element | DE editor open over matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you undo or redo | Editor live, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you undo or redo | Editor live, unsaved change executed | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, matches saved, unsaved DE | you undo or redo | Editor live, unsaved change executed, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed | you start creating or editing a derived element | DE editor open over unsaved change executed | TC-02 |
| Editor live, unsaved change executed | you undo or redo | Editor live, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed | you undo or redo | Editor live, unsaved change executed, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you pause data retrieval | Editor paused, unsaved change, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you save or save as | Editor live, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you start creating or editing a derived element | DE editor open over unsaved change executed | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you undo or redo | Editor live, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you undo or redo | Editor live, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor live, unsaved change executed, unsaved DE | you undo or redo | Editor live, unsaved change executed | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved | you delete the derived element | Editor paused, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved | you undo or redo | Editor paused, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you change the template or a filter | Editor paused, unsaved change, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you delete the derived element | Editor paused, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you resume data retrieval | Editor live, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you save or save as | Editor paused, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you undo or redo | Editor paused, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, matches saved, unsaved DE | you undo or redo | Editor paused, unsaved change, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, unsaved change, unsaved DE | you close the editor or click Home | Asked: save your report?, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, unsaved change, unsaved DE | you press Back, reload or close the tab | Report closed | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, unsaved change, unsaved DE | you resume data retrieval | Editor live, unsaved change executed, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, unsaved change, unsaved DE | you save or save as | Editor paused, matches saved | Not tested: fixture; only the DE-creation arrows map to cases |
| Editor paused, unsaved change, unsaved DE | you undo or redo | Editor paused, matches saved, unsaved DE | Not tested: fixture; only the DE-creation arrows map to cases |

Able to fail: a copy without the `Live` guard on opening the DE editor (so it opens over a closed report) broke
`INV_DE_MODAL_IN_AUTHORING` in 1 step (`run-feature.sh --purpose able-to-fail --feature-dir <feature-dir>`).

## Results

| Result | Kind | Went to |
|---|---|---|
| INV_NOLOSS | base-rule | BG-11 |
| INV_ASK | base-rule | BG-10 |
| REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE | reach | TC-02 |
| REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT | reach | TC-02 |
