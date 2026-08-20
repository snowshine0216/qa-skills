**Purpose:** Durable notes for create snapshot on library.
**Related:** [./README.md](./README.md)

## Batch Create Snapshot on an expired session issues per-object POST /api/dossiers[/{id}]/instances, all reject with HTTP 401, no snapshot is created, and the app redirects to the login page instead of silently failing.

```text
POST /MicroStrategyLibrary/api/dossiers/<objectId>/instances -> 401 (per selected object); then redirect to /MicroStrategyLibrary/auth/ui/loginPage
```

Evidence: Deleted iSession + JSESSIONID cookies via `playwright-cli cookie-delete` (no UI logout, no reload) with 3 objects multi-selected, then clicked the Create Snapshot batch trigger. Browser console captured: three `401` responses on POST `/api/dossiers/{objectId}/instances` and `/api/dossiers/instances` (one per selected object), each followed by `[ERROR] Error adding to history: i`, then a `401` on `/api/auth/logout`, and the page redirected to `/auth/ui/loginPage` (title 'Log in - Library'). No 'Creating snapshots' toast fired. No snapshot rows attributable to this click appeared.
## Library File/Share cannot save a folder-resident report snapshot (frozen executed results). Consumption Duplicate opens .mstrmojo-SaveAsEditor.LibConsumption with Name/Description/Save-in plus only Certify Report — no snapshot-results checkbox. The editor File menu is New Report, Save, Save As..., Export*, Set as Template, Report Properties, Close — no Save as Snapshot. Report Properties tabs are Calculation/Drilling/Prompt/Browsing Options/Export Options/Library/Object Alias/Advanced Properties with no snapshot control. Share is Share Report, Manage Access, Export*, Subscribe. The only snapshot action on either surface is History List (Library Create Snapshot / BI Web Add to History List), which is not a Shared Reports folder object. BI Web executed-view Save As (force-save-as) is the same definition copy: Name/Description/folder, zero checkboxes.

```text
playwright-cli click '[data-feature-id="navbar-duplicate"]'
# => .mstrmojo-Editor.mstrmojo-SaveAsEditor.LibConsumption ; checkboxes = [Certify Report] only
# editor File visible items (data-feature-id report-authoring-menubar-file-*):
# New Report, Save, Save As..., Export to Excel/Google Sheets/CSV/Plain Text/PDF, Set as Template, Report Properties, Close
# BI Web executed report: #tbAddToHistoryList title='Add to History List' (History List, not a folder object);
# Save As dialog #SaveReport has #saveAsReportName + description + oeFolderID and NO input[type=checkbox]
```

Evidence: an earlier run Stage 5 object RPT_LIB_SNAPSHOT, Library 26.08 / BI Web on tec-l-1183620
## Stage 6 confirms Library still cannot save a folder-resident report snapshot (frozen executed results) via File/Share. Consumption Share has no snapshot-save item; Duplicate Save As has only Certify Report; editor File has no Save as Snapshot; Report Properties has no snapshot control. History List Create Snapshot remains the only snapshot action and is the wrong fixture for Shared Reports/an earlier run.

```text
playwright-cli click '[data-feature-id=navbar-share]'
# menuText: Share Report, Manage Access, Export*, Subscribe to Report — no snapshot save
playwright-cli click '[data-feature-id=navbar-duplicate]'
# .mstrmojo-SaveAsEditor.LibConsumption; checks = [Certify Report] only
# editor File data-feature-id report-authoring-menubar-file-*: new-report, save, save-as, export-*, set-as-template, report-properties, close
```

Evidence: an earlier run Stage 6 scenario-08, Library consumption+editor on tec-l-1183620. Committed search RPT_LIB_SNAPSHOT exists:false. Share menu items: Share Report, Manage Access, Export to Excel/Google Sheets/CSV/Plain Text/PDF, Subscribe to Report. Duplicate Save As .mstrmojo-SaveAsEditor.LibConsumption checkboxes=[Certify Report] only, snapshotInEditor:false. Editor File visible items: New Report, Save, Save As..., Export*, Set as Template, Report Properties, Close — no Save as Snapshot. Report Properties tabs Calculation/Drilling/Prompt/Browsing Options/Export Options/Library/Object Alias/Advanced Properties, snapshot:false. Did not use library-item-context-menu-create-multi-snapshots.
