**Purpose:** Verified workflows for creating and configuring reports in Library report editor — blank template creation, object placement, view filter, save dialog, and sort.
**Related:** [./report-editor.md](./report-editor.md), [./consumption-view.md](./consumption-view.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md)

This file is the **entry point**: the end-to-end authoring workflows below are the core flow. The
deeper specifics gathered from live runs — save/Save-As mechanics, prompts, the object browser, Data
Explorer, filters, export macros — live in the sibling [`./report-authoring/`](./report-authoring/README.md)
sub-folder, indexed by [`./report-authoring/README.md`](./report-authoring/README.md).
## Object-browser Columns tool panel only renders 1 entry until its 'Columns' side-button is clicked; must open the panel before counting/asserting available columns.

```text
const col = Array.from(document.querySelectorAll('.ag-side-button-button')).find(b => b.textContent.trim() === 'Columns'); col.click(); // then read .ag-column-select-column (7). Locked col: .ag-column-select-column-readonly + input.disabled + wrapper 'ag-checked ag-disabled'
```

Evidence: In the report-editor object browser (ag-Grid, .ag-root index 0), the ag side bar can be PRESENT (.ag-side-bar exists) while the Columns tool panel is COLLAPSED. In that collapsed state only ONE .ag-column-select-column renders (Name), so a naive query returns columnSelectCount=1 and would falsely conclude 'only 1 column is offerable'. After clicking the side-button `.ag-side-button-button` whose text is 'Columns', the tool panel opens (.ag-tool-panel-wrapper:not(.ag-hidden)) and all 7 .ag-column-select-column entries render (Name/Type/Owner/Access granted/Creation Time/Modification Time/Description).
## Report Editor object-browser default column set (localStorage null, admin ai-admin-1): Owner is VISIBLE here, contradicting the earlier scenario-06 probe where Owner was HIDDEN. Only Description still diverges from the design contract (design=hidden, observed=visible).

```text
Array.from(document.querySelectorAll('.ag-column-select-column')).map(c=>({t:c.innerText.trim(),checked:!!c.querySelector('.ag-checkbox-input-wrapper.ag-checked'),readonly:c.classList.contains('ag-column-select-column-readonly')})) // requires the Columns side-button opened first: click '.ag-side-buttons .ag-side-button:first-child button'
```

Evidence: scenario-29, RPT_MixedTypes report editor, localStorage 'mstr.report.objectBrowserGridColumnOptions' cleared + confirmed null. Object-browser ag-Grid Columns tool panel checkbox states read directly from DOM (.ag-column-select-column + .ag-checkbox-input-wrapper.ag-checked). Default VISIBLE = Name(locked/readonly), Type, Owner, Modification Time, Description; HIDDEN = Access granted, Creation Time.
## Topics

- [filter-summary.md](./report-authoring/filter-summary.md) — the pinned filter-summary panel in the consumption view: pin button a11y, keyboard/mouse resize, viewport re-clamp, localStorage persistence, frontend-only behavior, and the export-render gap.
- [export-macros.md](./report-authoring/export-macros.md) — export header/footer macros: `{&ReportSQL}` (a superset of the REST sqlView), Excel banner-cell placement and grid offset, Text-Assistant macro insertion, and graceful degradation with no filter/prompt.
- [report-filter.md](./report-authoring/report-filter.md) — the Report Filter / View Filter predicate model: the `Based On` rc_select, the element grid (`/elements`, distinct from `dataExplorer`), predicate merging, the 500 surface, and the Intelligent-Cube filter model (Cube Filter + View Filter, no Report Filter).
- [object-browser.md](./report-authoring/object-browser.md) — the ALL OBJECTS / REPORT OBJECTS panel: Create New > Report (two-level menu), tree/list toggle, parent-folder walking, search + empty states, context-menu scoping, and the `.object-item-container` / `N Object` reads that silently lie.
- [data-explorer.md](./report-authoring/data-explorer.md) — Data Explorer element browsing: the `dataExplorer` endpoint, tree-mode pagination, single- vs multi-select semantics, drag-to-commit, right-click, cube scoping, and the fetch-failure + recovery surface.
- [panels-and-grid.md](./report-authoring/panels-and-grid.md) — editor panel dividers and width transfer, the two-node `.vis-dropzone` trap, what does and does not enter the undo stack, drill-out, and mstrmojo cell Links.
- [save-and-save-as.md](./report-authoring/save-and-save-as.md) — the **two commit paths** and their asymmetry — `File > Save` is a two-click commit (User Comments `.mstrmojo-Button.okBtn`), `Save As` is one-click; menu actuation via `data-feature-id`; SaveAsEditor dialog fields; Confirm Overwrite; the Save-As **dirty-flag defect** and its in-place-Save control; instance reuse; session-invalidation data loss.
- [template-and-certify.md](./report-authoring/template-and-certify.md) — **Set as Template** and **Certified Report**: the inline Save-As checkboxes (NBSP label trap), the File-menu and title-bar oracles, and the two *different* follow-up requests that apply them (`PUT /api/objects/<id>?type=3 {"template":true}` vs `PUT /api/objects/<id>/certify?...`).
- [prompts.md](./report-authoring/prompts.md) — prompted-report behavior: editor vs consumption re-prompt controls, the **fresh-nav + Resume** rule for reading a saved default (the toolbar re-prompt only echoes the live instance), Save-As prompt options and `saveAsWithAnswers`, element-list/object/chained prompts, personal saved answers.
- [report-identity.md](./report-authoring/report-identity.md) — proving report-vs-cube identity and resolving an object id — `GET /api/model/reports/<id>` (sourceType/subType) and the Global Search Reports-vs-Data tab split.

## Workflows

## Create a blank report

From Library home: Create New → Report → select "Blank" in the template grid → "Create".

```bash
# New Report dialog opens after clicking Create New → Report
playwright-cli click e<blank-ref>      # generic "Blank" — first item in the template grid
playwright-cli click e<create-ref>     # button "Create"
```

**Gotcha:** The Blank template has no visible text label in the DOM — the accessible name is exactly `"Blank"` (not `"Blank Report"`). The project dropdown defaults to the user's last used project; verify before clicking Create.

### 26.x: "Report" is a click-triggered flyout, not a plain menuitem

On Library 26.x (verified stg-env 2026-06-10) the Create New menu's "Report" row opens a flyout
submenu (Report / Freeform SQL Report / Python Query Report) whose items are conditionally rendered —
unlike "Dashboard", which is a directly-clickable menuitem. Naive clicks fail: the row's
`a[role=menuitem]`, its center point, synthetic hover dispatch, and the anchor's React `onClick` all
leave the flyout closed. The trigger zone is the row's **text side** — real-pointer click the
`.mstrd-CreateDossierDropdownMenuContainer-text-wrapper` (own-text `Report`) at roughly **left+30% of
its width**, and retry if the menu dismissed (a missed click closes it):

```js
// 1. trigger point (left+30%, vertical center) of the Report row's text-wrapper
const r = [...document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-text-wrapper')]
  .find(e => e.textContent.trim() === 'Report').getBoundingClientRect();
// real-pointer click at { x: r.x + r.width*0.3, y: r.y + r.height/2 }

// 2. flyout open == `.…-report-submenu` exists. The option accepts a plain DOM .click() (React):
[...document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-submenu-item-title')]
  .find(t => t.textContent.trim() === 'Report')
  .closest('.mstrd-CreateDossierDropdownMenuContainer-report-submenu-item').click();

// 3. template picker renders SLOWLY (~3s) — wait for `button.blank-dossier-btn`, then click it
//    (same stable class as the dashboard "Blank Dashboard" modal). Editor URL gains `isNew=true`.
```

**Gotcha:** the editor body can intermittently render blank (File/Format/View chrome only, no
panels) — one page reload recovers it; wait for the ALL OBJECTS `"Shortcut, Attributes."` button as
the rendered signal.

## Add attributes/metrics to rows and columns

Use the ALL OBJECTS panel search box, press Enter, then right-click → context menu.

```bash
# Navigate to Attributes shortcut first to scope the search
playwright-cli click e<attributes-shortcut-ref>    # button "Shortcut, Attributes."
playwright-cli fill e<searchbox-ref> "Year" && playwright-cli press "Enter"
playwright-cli click e<year-button-ref> right       # button "Attribute, Year."
playwright-cli click e<add-to-rows-ref>             # menuitem "Add to Rows"

# For metrics: navigate back to project root, click Metrics shortcut, then search
playwright-cli click e<go-to-parent-ref>            # button "Go to parent folder"
playwright-cli click e<metrics-shortcut-ref>        # button "Shortcut, Metrics."
playwright-cli fill e<searchbox-ref> "Revenue" && playwright-cli press "Enter"
playwright-cli click e<revenue-ref> right           # button "Metric, Revenue."
playwright-cli click e<add-to-columns-ref>          # menuitem "Add to Columns"
```

**Gotcha:** Drag-and-drop to the Rows/Columns sections is blocked by a context menu appearing on release. Right-click → Add to Rows/Columns is the reliable path. Metrics added to Columns also appear in the Metrics panel (count tracks separately).

### Synthetic-input fallback (CDP runtimes, e.g. agent-browser)

The right-click path above works under playwright-cli (trusted input). Under synthetic CDP input,
right-click only yields the report-level File menu and drag stays dead. Working fallback (verified
stg-env 2026-06-10): search the panel, then invoke the row's React `onDoubleClick` prop directly —
same effect as a user double-click (attribute → Rows, metric → Metrics):

```js
const e = document.querySelector('.object-item-container[aria-label="Attribute, Year."]');
const pk = Object.keys(e).find(k => k.startsWith('__reactProps$'));
e[pk].onDoubleClick({ preventDefault(){}, stopPropagation(){}, currentTarget: e, target: e, detail: 2 });
```

Related quirks from the same walk:
- **Resume Data Retrieval is a TOGGLE** — exactly ONE real-pointer click on the `.btn-wrapper`
  enclosing `.single-icon-library-resume`; a DOM `.click()` followed by a real click re-pauses it.
- **Toolbar Save opener is `button.save-btn`** (React), but the dialog it opens is the same mstrmojo
  SaveAsEditor as the dashboard editor (`input.mstrmojo-SaveAsEditor-nameInput` + `.okButton`); the
  okButton needs a REAL pointer click and the first click can no-op while the dialog settles — retry
  until the dialog closes.
- **Editor → Library home** is `.mstrd-LibraryNavItem-link` ("Go to your Library home"); the report
  editor has no `.item.btn.library` (that's dashboard-editor chrome).

## Add a view filter in design mode (Data Retrieval Paused)

The View Filter panel is on the FILTER tab, sub-tab "View Filter". The + button opens a "Based On" dropdown listing current report objects.

```bash
playwright-cli click e<filter-tab-ref>         # tab whose accessible id contains "filter"
playwright-cli click e<view-filter-menuitem>   # menuitem "View Filter"
playwright-cli click e<plus-button-ref>        # new-qualification-button (+ icon)
playwright-cli click e<attr-year-option>       # generic "Attribute, Year" in Based On dropdown
# In design mode, Elements list is locked — switch Qualify On to ID
playwright-cli click e<qualify-on-dropdown>    # Qualify On dropdown (shows "Elements")
playwright-cli click e<id-option>              # generic "ID" in the qualifier list
playwright-cli fill e<value-input> "2020"      # textbox "Enter a value"
playwright-cli click e<done-button>            # button "Done" — enabled only after value filled
```

**Gotcha:** When the report has never been executed (Data Retrieval Paused), the Element list is locked and "Done" stays disabled. Switch "Qualify On" from `Elements` to `ID` and enter a numeric ID value. This creates a valid filter definition that works once the report runs. The + button's CSS path for fallback: `.filter-qualification-container.collapse > .mode-authoring > .qualification-panel-header > .qualification-panel-header-buttons > .new-qualification-button`.

## Save to a specific folder

The Save button in the toolbar opens "Save Report" dialog for new (unsaved) reports.

```bash
playwright-cli click e<save-toolbar-ref>       # button "Save" in toolbar
playwright-cli fill e<name-input-ref> "my-report-name"   # textbox in Name row
playwright-cli click e<browse-folder-btn>      # button "&amp;nbsp;" next to Save in cell
playwright-cli dblclick e<folder-row-ref>      # row "_strategy-test" (double-click navigates in)
playwright-cli click e<dialog-save-btn>        # button "Save" inside the dialog (not toolbar)
```

**Gotcha:** The browse button is labelled with an HTML entity (`&nbsp;`) — do not confuse with the toolbar Save button. After double-clicking a folder, "Save in" cell updates to the folder name. Confirm the correct path before clicking the dialog Save.

## Sort a metric column in execution (view) mode

Sorting does NOT require switching to edit mode. Right-click the column header in view mode.

```bash
# After navigating to view URL (/app/<app-id>/<report-id>/<k-path> without /edit)
playwright-cli click e<profit-columnheader-ref> right
playwright-cli click e<sort-ascending-ref>    # menuitemcheckbox "Sort Ascending"
# or
playwright-cli click e<sort-descending-ref>   # menuitemcheckbox "Sort Descending"
```

**Gotcha:** The columnheader accessible name is long — it ends with "Press Shift + F10 to open column menu Press Shift + Arrow keys to reorder columns." Use `playwright-cli snapshot` to get the exact ref rather than matching by name. The view mode URL drops the `/edit` suffix: `/app/<app-id>/<report-id>/K53--K46`.

## Evidence

strategy-test session 2026-04-25 — report `strategy-test-report-001` (ID: 8886D568D341F163F6BDF7BD8CDD7F6A) in MicroStrategy Tutorial > Shared Reports > _strategy-test.
