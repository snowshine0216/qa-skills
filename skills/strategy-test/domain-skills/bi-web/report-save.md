**Purpose:** Save a new BI Web 2021 Design Mode report via the `force-save-as` feature flip — Design Mode has no File menu and the Save As toolbar button is hidden behind a visibleFeatures predicate.
**Related:** [./report-authoring.md](./report-authoring.md), [./object-browser.md](./object-browser.md), [./dashboard-save.md](./dashboard-save.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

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
