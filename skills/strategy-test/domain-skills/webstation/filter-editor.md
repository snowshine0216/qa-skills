**Purpose:** Durable notes for filter editor on webstation.
**Related:** [./README.md](./README.md)

## Workstation Objects Create New Object opens a parent-document Create New dialog whose Filter tile mounts iframe#filterEditor at #/objects/new-filter?windowId=filterEditor. Save opens a parent-document .save-dialog; name is textbox Save As; click a folder label (not only Toggle) to set breadcrumbs and enable Save. An empty filter (0 qualifications) saves.

```text
playwright-cli goto https://<host>/MicroStrategyLibrary/apps/workstation/#/objects
# objectsBlade iframe: pick MicroStrategy Tutorial, Escape to close dropdown, then JS-click Apply inside contentDocument
playwright-cli click button named Create New Object
playwright-cli click getByRole('button', { name: 'Filter', exact: true })
# iframe#filterEditor: footer Untitled Filter|0 qualification; click Save
# parent .save-dialog: fill textbox Save As; expand Tutorial > Public Objects > Filters; click FLD_DupName_001 label; click dialog Save
```

Evidence: an earlier run FLT_Dup_001 Stage 5 on tec-l-1183620
## an earlier run legacy Workstation plugin save-filter is not-this-feature; Save as a Filter / Save All as a Filter are not in scope there. Do not open the legacy plugin or stand in modern embedding on this master unit.

```text
# null/null legacy Workstation plugin unit — do not open the plugin or Library as a stand-in
# Check action names the legacy plugin only to exclude it — do not inspect its filter menus
# Save as a Filter and Save All as a Filter are not in scope on the legacy plugin (not-this-feature)
# In-scope desktop host is modern Workstation embedding (unsupported/manual on other shards)
# showSaveFilter only when host is LibraryAuthoring or Workstation+isEmbedding
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude legacy Workstation plugin save-filter as not-this-feature
# Lens legacy-route-configuration: Legacy Workstation plugin is excluded
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude legacy Workstation plugin save-filter as not-this-feature. The Check action text is 'Open a report in the legacy Workstation plugin and inspect filter menus' but that names the host only to exclude it — do not inspect its filter menus in this lane. Expected: Save as a Filter and Save All as a Filter are not in scope on the legacy plugin (not-this-feature). Lens legacy-route-configuration: In-scope hosts are Library Authoring and modern Workstation plugin embedding; Legacy Workstation plugin is excluded. PR-1710: showSaveFilter only when host is LibraryAuthoring or Workstation+isEmbedding. This unit did not open the legacy plugin, did not open modern Workstation embedding as a stand-in, and did not open library.default.url to manufacture a legacy-plugin host.
