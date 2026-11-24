# DEMO-152 briefing for the QA owner

Companion to [test-plan.md](test-plan.md). Sources: synthetic fixture. Mark anything not stated in a source with *Inference:*.

## The feature in 2 minutes

- **Today:** derived elements are created in the report editor.
- **This feature:** synthetic.
- **Where the data lives:** the report definition.
- **Lifecycle:** saved with the report.
- **Out of scope:** dashboards.

## ★ Must-know

1. **Earlier unsaved edits matter.** A derived element is created on top of whatever the session already changed. TC-02.

## Align with developers

| # | Ask / compare | Why it matters | Plan link |
|---|---|---|---|
| 1 | Does the derived element survive Save after an unsaved executed template change? | Decides TC-02's expected result | Q1, TC-02 |

## ⚠ Risks to watch

- **Lost derived element.** Save after an unsaved executed template change and reopen. TC-02.

## Objects to provide

Pending environment. One saved report the cases may edit. TC-01, TC-02.

## State combinations (behavior model)

Copied unchanged from [model/coverage.md](model/coverage.md).

<details><summary>51 arrows: 3 covered by cases, 48 not tested</summary>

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

</details>
