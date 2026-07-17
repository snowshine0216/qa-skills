**Purpose:** Save a new BI Web 2021 Design Mode report via the `force-save-as` feature flip — Design Mode has no File menu and the Save As toolbar button is hidden behind a visibleFeatures predicate.
**Related:** [./report-authoring.md](./report-authoring.md), [./object-browser.md](./object-browser.md), [./dashboard-save.md](./dashboard-save.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)
## The `force-save-as` flip documented in report-save.md is NOT needed on MSTR 11.6.0700, and its hardcoded widget id `id_mstr66` does not exist there (mstr.$obj('id_mstr66') returns null, so the documented snippet dies before opening any dialog). This build exposes a directly visible Save As toolbar button: `#tbSaveAs` (title='Save as', cmdid='dmSaveAs'), alongside `#tbSaveReport` (cmdid='menuDirectSave') and `#tbRunReport` (cmdid='dmRun'). A plain `playwright-cli click '#tbSaveAs'` opens the Save Report dialog. CONFIRMED STILL TRUE: the two-OK-button gotcha -- submit via the type=submit button id='26003'; the other `#ok` is an unrelated msgbox handler parked at (276,72). Note `#26003` is an INVALID CSS selector (leading digit) -- use '[id="26003"]' or getElementById.

```text
// Stale on 11.6.0700 -> 'save widget id_mstr66 not found'
// microstrategy.bones.UniqueReportID.features['force-save-as'] = true;
// mstr.$obj('id_mstr66').fireCommands();

// Works:
playwright-cli click "#tbSaveAs"          // title='Save as', cmdid='dmSaveAs'
playwright-cli fill "#saveAsReportName" "MyReport"
// retarget folder via select[name=oeFolderID]; then submit:
playwright-cli click '[id="26003"]'       // NOT '#26003' (invalid selector), NOT '#ok'
```

Evidence: mstr.$obj('id_mstr66') -> null on Blank Report Design Mode. DOM scan for [cmdid] returned tbRunReport/dmRun, tbSaveReport/menuDirectSave, tbSaveAs/dmSaveAs all with offsetHeight>0. click #tbSaveAs -> title 'Save Report. Strategy' with #saveAsReportName + select[name=oeFolderID]. OK buttons resolved to id=26003 (type=submit, at 1009,380) and id=ok (type=button, at 276,72); clicking 26003 saved RPT_MetricQualPrompt successfully.
## Save report (Save As) — force-save-as flip

BI Web 2021 Design Mode has **no File menu**. The toolbar `Save` button (`id=tbSave`, `$obj id_mstr66`) is disabled while there are no unsaved changes, and the separate `Save As` button (`id=tbSaveAs`, sharing `cmdid='dSave'`) is hidden by the `visibleFeatures` predicate `!check-design-mode;is-viewable-report;…;force-save-as`.

To open the Save As dialog from Design Mode: flip the report bone's `force-save-as` feature to `true`, then fire the regular Save command.

```javascript
// 1. Force Save As mode on the report bone
microstrategy.bones.UniqueReportID.features['force-save-as'] = true;
// 2. Enable + fire the Save button (model.props.enabled is the source of truth;
//    the view-layer enabled may be stale).
const v = mstr.$obj('id_mstr66');
v.set('enabled', true);
v.fireCommands();
```

The Save As dialog then opens with the folder navigator. Fill the name and submit:

```bash
# 3. Fill the report name
playwright-cli fill '#saveAsReportName' 'MyReport'
# 4. Navigate to a folder via a visible folder link in the dialog
playwright-cli click "text=_strategy-test"
# 5. Submit via input[id=26003] — the type=submit OK button.
#    DO NOT click "#ok" — that targets a generic mstrMsgBox handler and does NOT submit the dialog.
playwright-cli click 'role=button[name="OK"]'
```

> **Why:** Firing Save without flipping `force-save-as` overwrites the underlying template (and can corrupt OOB templates). The Save dialog has two OK buttons that collide on text matching — only `id=26003` (type=submit) actually submits; `#ok` belongs to a generic message-box handler.

The ObjectBrowser dialog used for Save As follows the same pagination pattern as the dataset picker — see [./object-browser.md](./object-browser.md) § 50-item pagination.

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
