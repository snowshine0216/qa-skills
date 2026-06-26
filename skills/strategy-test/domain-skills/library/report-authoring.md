**Purpose:** Verified workflows for creating and configuring reports in Library report editor — blank template creation, object placement, view filter, save dialog, and sort.
**Related:** [./report-editor.md](./report-editor.md), [./consumption-view.md](./consumption-view.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md)
## Filter summary pinned-panel keyboard resize: ArrowUp shrinks, ArrowDown grows; height persists exactly across page reload (computed/inline/aria-valuenow all 240px).

```text
const rh=document.querySelector('.mstrd-FilterSummaryPanel-resizeHandle'); rh.focus(); /* press ArrowUp to shrink, ArrowDown to grow, 20px step */
```

Evidence: On R02_Big Amount of Filters, after pinning the filter summary, the resize handle .mstrd-FilterSummaryPanel-resizeHandle exposes role=separator with aria-valuenow/min/max. Focusing it and pressing ArrowUp SHRINKS the panel (490->240 over 14 steps of 20px); ArrowDown GROWS it and clamps at aria-valuemax (490->520). Default pinned height on this 1400x900-ish viewport was 490 (valuemin 98, valuemax 520). After playwright-cli reload, panel restored pinned=true at exactly 240px (computed+inline style 240px, aria-valuenow 240), no dim curtain.
## Pinned filter summary resize handle is a role=separator with live aria-valuenow; mouse drag must start from its CURRENT getBoundingClientRect y (stale coords silently no-op the drag).

```text
.mstrd-FilterSummaryPanel-resizeHandle[role=separator] | .mstrd-FilterSummaryPanel-pinButton | .mstrd-FilterSummaryPanel--pinned
```

Evidence: On R02_Big Amount of Filters (report consumption mode), the pinned filter summary panel exposed: panel .mstrd-FilterSummaryPanel.mstrd-FilterSummaryPanel--pinned (style.height tracks live), pin button .mstrd-FilterSummaryPanel-pinButton (aria-label Pin/Unpin, aria-pressed true/false), resize handle .mstrd-FilterSummaryPanel-resizeHandle (role=separator, aria-valuenow/min/max). Fresh re-pin landed at 670px then natural ~490; mouse drag on the handle (mousemove->mousedown->mousemove->mouseup) produced 506px on shrink and clamped at 700px (aria-valuemax) on grow. Every sampled height was a valid clamped number in [200,800], never NaN/negative.
## Pinned filter-summary height re-clamps DOWN on viewport shrink (panel<=innerHeight-200) but is left unchanged on viewport grow; aria-valuemax tracks innerHeight-200.

```text
handle: .mstrd-FilterSummaryPanel-resizeHandle (role=separator); focus()+press ArrowDown = +20px; read aria-valuenow/aria-valuemax; resize via 'playwright-cli resize 1400 600'
```

Evidence: Pinned filter-summary panel at innerHeight=1000: resizeHandle aria-valuenow grew 300->800 via 25x ArrowDown (20px/press), aria-valuemax=800 (=innerHeight-200, MIN_CONTENT_HEIGHT_BELOW_PANEL). Resizing viewport to height 600: panel re-clamped DOWN to 400, aria-valuemax updated to 400, reserve stayed exactly 200px. Resizing back to height 1000: aria-valuenow STAYED 400 (no auto-expand), aria-valuemax restored to 800. Used 'playwright-cli resize <w> <h>' (page.setViewportSize).
## Filter-summary pin button is an accessible native button: keyboard-operable (Enter/Space), localized aria-label Pin/Unpin synced to aria-pressed, 24x24 hit area, aria-hidden glyph.

```text
.mstrd-FilterSummaryPanel-pinButton  (toggle via keyboard Enter/Space; aria-label Pin|Unpin; aria-pressed false|true; child span.mstr-icons-lib-icon[aria-hidden=true])
```

Evidence: On R02_Big Amount of Filters consumption view, clicking .mstrd-FilterSummaryBar-viewAll opens the FilterSummaryPanel. The pin button .mstrd-FilterSummaryPanel-pinButton is a native <button> that is keyboard-reachable via Tab (after each per-filter .mstrd-ReportFilterView-editButton). Verified Enter and Space both toggle it: aria-label cycles Pin<->Unpin, aria-pressed cycles false<->true, focus is retained, hit area is exactly 24x24px, and the inner glyph span.mstr-icons-lib-icon carries aria-hidden=true.
## Filter summary pin/expand/scroll selectors + pinned-state class and grid-reflow contract for Library report consumption view

```text
.mstrd-FilterSummaryBar-viewAll (expand); .mstrd-FilterSummaryPanel-pinButton (pin/unpin); .mstrd-FilterSummaryPanel-items (scroll container); .mstrd-FilterSummaryPanel--pinned (docked state class)
```

Evidence: On R02_Big Amount of Filters, the filter summary bar exposes .mstrd-FilterSummaryBar-viewAll to expand; expanding mounts .mstrd-FilterSummaryPanel with a .mstrd-FilterSummaryPanel-pinButton (title 'Pin'/'Unpin') and a scrollable .mstrd-FilterSummaryPanel-items container (scrollHeight 1387 > clientHeight ~440). After clicking pin the panel gains class mstrd-FilterSummaryPanel--pinned and the grid (mstrmojo-VIMainVizPanel) repositions to top = panel.bottom (538px) with no overlap.
## Filter-summary pin/resize/unpin actions are 100% frontend-only: each fires zero network/backend/iServer requests; height/pin state persists to localStorage usersPreferences.

```text
playwright-cli network --clear; <action>; playwright-cli network  # => '### Result' empty. Persistence key: localStorage['/MicroStrategyLibrary/appusersPreferences']
```

Evidence: On R02_Big Amount of Filters (consumption mode), cleared the playwright-cli network log immediately before each of pin, drag-resize, keyboard-resize, and unpin, then listed requests after each action. Every action returned an empty network list (0 requests, static included). Pin/unpin toggled aria-pressed and the --pinned class; drag/keyboard changed panel height (670->556->536). Persistence lives in localStorage key '/MicroStrategyLibrary/appusersPreferences', not a REST call.
## Export-to-PDF (Export Engine) render path emits no filter-summary pin button; default export renders only the grid, never an interactive pin control.

```text
playwright-cli click <ExportSettings Export ref>  // -> POST /api/documents/<docId>/instances/<instId>/pdf 200; grep -i pinButton file.pdf == empty
```

Evidence: Share menu (button[aria-label=Share], .mstr-nav-icon.icon-tb_share_n) -> 'Export to PDF' menu item expands an inline EXPORT SETTINGS dialog (heading 'EXPORT SETTINGS') with an 'Export' button. Clicking Export fires POST /api/documents/<id>/instances/<inst>/pdf => 200 and downloads <ReportName>.pdf. The rendered 1-page PDF shows only the grid visualization (Year/Cost/Profit/Profit Margin/Revenue), contains no .mstrd-FilterSummaryPanel-pinButton and no 'pin' token; the Export Engine render path supplies no pin callback so no pin affordance is emitted.
## {&ReportSQL} export-header macro emits the FULL SQL view (execution statistics + every query pass), a superset of the REST sqlView endpoint.

```text
Header DIV.mstrd-TextAssistant-textbox value {&ReportSQL}; verify export via unzip xlsx -> xl/sharedStrings.xml first <si><t>
```

Evidence: Share -> Export to Excel -> EXPORT SETTINGS dialog -> expand MORE SETTINGS (button 'Expand', heading 'MORE SETTINGS') -> 'Customize header and footer' checkbox -> Header field is a DIV.mstrd-TextAssistant-textbox (NOT an <input>, value read via textContent). With Header = {&ReportSQL} and Header Location 'Display before standard headers', clicking Export (getByRole button name 'Export' exact) downloads daniel-sql.xlsx. Unzipping, xl/sharedStrings.xml first <si><t> holds the full SQL view banner: Query Engine timings, Number of Rows/Columns Returned, Total Number of Passes:2, Number of Datasource Query Passes:2, DB User/Instance, then Pass0 (the SELECT) and Pass1 ([Populate Report Data]) and [Analytical engine calculation steps]. SQL lines use CRLF inside the Excel cell whereas REST sqlView uses LF.
## Excel export header/footer macros render as out-of-band banner cells (header top A1, footer bottom A10); with Header Location 'Display before standard headers' the header banner is PREPENDED above the grid, offsetting the whole grid down by 2 rows, but first-data-row stays immediately under the column-header row (relative position preserved). Footer never offsets the grid.

```text
Header DIV.mstrd-TextAssistant-textbox[0]={&ReportSQL}; Footer textbox[1]={&ReportDetails}; verify: unzip xlsx; A1=SQL banner, A<lastdata+1>=Report Details footer; data cells contain neither macro string.
```

Evidence: Exported daniel sql (E8DCF814.../9D3F0406...) to Excel three times: (a) header={&ReportSQL} only, (b) header={&ReportSQL}+footer={&ReportDetails}, (c) customize-header-footer UNCHECKED (true no-macro). Unzipped each, resolved xl/sharedStrings.xml indices against xl/worksheets/worksheet1.xml cells. No-macro: col-headers at row1, first data row (40245/business/Books/50) at row2, 6 data rows ending row7. Header+footer macro: {&ReportSQL} SQL banner occupies A1 (top), blank row2, col-headers shift to row3, first data row to A4, footer {&ReportDetails} = 'Report Filter:\nEmpty Filter' at A10 (bottom). Neither macro's text leaks into any data cell (A4:D9).
## Footer macro insertion = focus .mstrd-TextAssistant-textbox[1] + keyboard.press('{') to open picker + click leaf with exact own-text 'Report Details' (=> {&ReportDetails}). Customize-header-footer toggle is div[role=checkbox].mstrd-Checkbox-main (aria-checked), not a native checkbox. Header/footer values are session-sticky.

```text
footer=page.locator('.mstrd-TextAssistant-textbox').nth(1); await footer.click(); await page.keyboard.press('{'); /* click leaf where childNode text==="Report Details" */ ; toggle=page.locator('.mstrd-Checkbox-main[role=checkbox]')
```

Evidence: On the EXPORT SETTINGS > MORE SETTINGS > Customize header and footer panel, the Footer field is .mstrd-TextAssistant-textbox[1] (contentEditable=true, role=textbox). Clicking it then page.keyboard.press('{') (NOT typing the literal brace) opens the macro picker dropdown listing Execution Date/Time, Filter Details, Page-by, Project Name, Prompt Details, Prompt N, Report Description, Report Details, Report SQL, View Filter Details. Clicking the leaf element whose OWN text === 'Report Details' inserted the token {&ReportDetails} into the footer textbox. The Customize checkbox is a div[role=checkbox].mstrd-Checkbox-main with aria-checked true/false (no input[type=checkbox]); unchecking it hides all 3 textboxes. Dialog state is STICKY across reopen and across the whole shared playwright session: header={&ReportSQL} persisted from a prior unit's run.
## A no-filter/no-prompt report with footer={&ReportDetails} degrades gracefully on Excel export: footer renders the minimal 'Report Filter: Empty Filter' block, no error, valid xlsx.

```text
footer=page.locator('.mstrd-TextAssistant-textbox').nth(1); click; keyboard.press('{'); click leaf own-text==='Report Details' => {&ReportDetails}; Export. Verify: unzip xlsx -> xl/sharedStrings.xml last <si><t> === 'Report Filter:\nEmpty Filter'
```

Evidence: BaseReport (B7CA92F04B9FAE8D941C3E9B7E0CD754/A74B3E90984298DA8CF62F90FF993096), a report with FILTERS (0) / 'No filter selections' and no prompt/description, exported to Excel with footer={&ReportDetails}. Unzipped BaseReport.xlsx (4548 bytes, 'Microsoft Excel 2007+', unzip -t clean). sharedStrings.xml uniqueCount=28; the {&ReportDetails} macro resolved to the LAST shared string si[27] = 'Report Filter:\nEmpty Filter'. worksheet1.xml dimension A1:F36: row1=col headers, rows2-34=33 data rows, row35 cell A35=si[27] footer block at bottom in its own out-of-band cell (no leak into data cells). grep for error|exception|failed|stacktrace across all xl/*.xml = zero hits; literal '{&ReportDetails}' token NOT present (macro resolved, not raw).
## Report Filter 'Based On' rc_select: options are zero-width until ArrowDown; select via mousemove/mousedown/mouseup on rect, never Enter; add-control is .icon-pnl_add-new

```text
playwright-cli click '.ant-select.mstr-searchable-pulldown-select'; playwright-cli press ArrowDown; mousemove X Y; mousedown; mouseup
```

Evidence: In the report Filter Data dialog, after clicking the add-control header .icon-pnl_add-new (NOT .new-qualification-button which is display:none), the 'Based On' combo is .ant-select.mstr-searchable-pulldown-select. Its options render zero-width (getBoundingClientRect 0x0) until the panel is keyboard-activated. Recipe that worked: click the combo, press 'ArrowDown' (capitalized key name; 'arrowdown' errors as Unknown key), re-read the option rect (now 729,130 324x26), then mousemove+mousedown+mouseup on its center. Never press Enter (closes panel). Selection .ant-select-selection-item then read 'Customer'.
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
