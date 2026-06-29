**Purpose:** Working with filters and the Filter Panel in the Library dossier editor — inserting in-canvas filters, enabling the Filter Panel sidebar, binding attributes, and configuring the Search Box selector style with Allow Multiple Selections / Allow Instant Search.
**Related:** [./dashboard-authoring/README.md](./dashboard-authoring/README.md), [./search-box-selector.md](./search-box-selector.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md)
**Cross-surface rules (read FIRST):**
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
## Pinned FilterSummaryPanel stays docked inline when dossier grid content is clicked; no auto-close, no popup transition, no curtain.

```text
document.querySelector('.mstrd-FilterSummaryPanel').className /* includes mstrd-FilterSummaryPanel--pinned */; pin button: .mstrd-FilterSummaryPanel-pinButton[aria-pressed='true'][aria-label='Unpin']
```

Evidence: On R02_Big Amount of Filters opened in Library Web consumption mode, the filter summary panel was already pinned (state persists per-user/per-dossier). Verified pin state via .mstrd-FilterSummaryPanel--pinned class and the pin button aria. After a real Playwright click on a grid data cell (.ag-center-cols-viewport .ag-cell) and a second click on the grid viewport, the panel retained --pinned, aria-pressed=true, aria-label=Unpin, height>0, isPopupMode=false, and the dim curtain (mstrmojo-VIDND-mask) stayed display:none. The clicked cell showed a blue selection border, confirming in-canvas grid affordance still works while pinned.
## Element-list grid sort is NOT page-scoped: clicking a column header sorts each page ascending and the sort PERSISTS across pagination (page 2 is re-sorted A->Z), so it DOES leak to neighbouring pages.

```text
document.querySelector('.ag-theme-mstr-rc-3-grid .ag-header-cell[col-id="col_0"] .ag-header-cell-label').click(); /* aria-sort flips to 'ascending'; .grid-pagination-info shows page; footer text /\d+-\d+ elements/ */
```

Evidence: customer report (id 49E50A402747EAA6365C33AD4439BAE7, project B7CA92F04B9FAE8D941C3E9B7E0CD754), Filter Data -> add filter -> Based On Customer -> Qualify On Elements. The .ag-theme-mstr-rc-3-grid element-list paginates the ~10000 Customer elements 1000 per page. BEFORE sorting, page 2 (footer '1001-2000 elements') began with 'Ivars / 3823 / Benevich'. Returned to page 1, clicked the First Name (col_0) header label -> aria-sort became 'ascending'; page 1 reordered to begin with 'Ada / 9382 / Aubin' and ran A->Z to 'Zachary' at row-index 998. Moved to page 2 AGAIN: First Name header still aria-sort='ascending' and page 2 now began with 'Abba / 9902 / Carara' (then Abe, Abe, Abner...), NOT the pre-sort 'Ivars / 3823 / Benevich'.
## Small attribute (Region, 7 elements) shows all elements on a single Filter element-list page (footer '1-7 elements', Next/Prev disabled) and a header sort reorders the entire list at once.

```text
document.querySelector(".ag-theme-mstr-rc-3-grid .ag-header-cell[col-id=name] .ag-header-cell-label").click(); /* 1st->aria-sort=ascending, 2nd->descending; button[aria-label='Next page'].disabled===true */
```

Evidence: Regional sales report (id 11AE49724A44DA8A411489B4BC264B47, project B7CA92F04B9FAE8D941C3E9B7E0CD754), Filter Data -> .icon-pnl_add-new -> Based On=Region (span.object-item-text click; no typing/Enter), Qualify On=Elements. The .ag-theme-mstr-rc-3-grid element list rendered all 7 region elements on ONE page: footer node text '1-7 elements', and BOTH button[aria-label='Next page'] and button[aria-label='Previous page'] present-but-disabled. Header cell col-id=name aria-sort started 'none'; first label click -> aria-sort='ascending' (Central..Web, order unchanged because already A-Z); second click -> aria-sort='descending', reordering the ENTIRE single page to Web,Southwest,Southeast,South,Northwest,Mid-Atlantic,Central. Left report unmodified via Cancel (button.mstrd-Button text 'Cancel', NOT Apply).
## Delete a single committed filter qualification via its 'Qualification Menu' -> 'Delete' menuitem, NOT by stripping element chips (which leaves an Apply-blocking incomplete qualification); Escape discards edits, Setting->Remove All Filters is global.

```text
playwright-cli click 'button=Qualification Menu: Hit Enter to open the menu.'; playwright-cli click 'menuitem=Delete'; playwright-cli click '.filter-apply-button'
```

Evidence: In the Filter Data editor (Regional sales report), removing all element chips from a committed qualification leaves an EMPTY/incomplete qualification (ant-select with .ant-select-status-error red border, generic aria 'Attribute Qualification, incomplete qualification') that DISABLES the dialog Apply button. Removing chips alone cannot revert. The per-qualification 'Qualification Menu' button (aria 'Qualification Menu: Hit Enter to open the menu.') opens a menu with Not / Create a Set / Edit / Delete; clicking Delete removes the whole qualification node and re-ENABLES Apply. The header Setting menu (.icon-pnl_more-option / aria 'Setting') offers only 'Remove All Filters' + 'Hide Filter Summary' — 'Remove All Filters' would also drop sibling qualifications, so do NOT use it for a targeted revert. Pressing Escape closes the editor WITHOUT applying (discards chip edits).
## Stuck pagination after a failed element fetch is recoverable WITHOUT page reload: a new successful element fetch (search type/clear, or re-paginate after removing the failure) un-sticks the grid and re-enables pagination in place.

```text
playwright-cli unroute '**/.../elements**'; playwright-cli fill 'input[placeholder="Search..."]' 'Aaby'; /* 200 */ playwright-cli fill 'input[placeholder="Search..."]' ''; /* 200, Next re-enabled */ playwright-cli click 'button[aria-label="Next page"]'; /* offset=2001 => 200, page 2 */
```

Evidence: After the silent element-fetch 500 left both pagination buttons disabled, removing the route (playwright-cli unroute) ALONE did NOT re-enable pagination — both buttons stayed disabled. Recovery required issuing a NEW successful element fetch: typed 'Aaby' into input[placeholder='Search...'] -> GET .../elements?...&searchTerm=Aaby => 200, grid showed '1-1 elements'. Clearing the search via fill('') re-fetched the full list (200), Next page button RE-ENABLED. Clicking Next page then succeeded: GET .../elements?...&offset=2001 => 200, footer advanced to '1001-2000 elements' page 2, both Next+Prev enabled. NO full page reload, reopen, or re-login was needed.
## Region single-form element-list header renders the attribute form's display name 'DESC' in BOTH English and French; the header is NOT a localizable UI 'Name' token - it is the metadata form-name, so it does not change with locale even though element values DO localize.

```text
document.querySelector('.ag-theme-mstr-rc-3-grid .ag-header-cell[col-id=name] .ag-header-cell-text').textContent /* 'DESC' in en AND fr */
```

Evidence: Switched session to French (locale 1036, htmlLang=fr, UI chrome localized: 'Filtrer les données', 'Basé sur', 'Qualifier sur', 'Éléments') via Account->Preferences->My Language->French(France)->Save then full Log Out + Log In (preference does NOT apply to active session per preferences.md). Opened Regional sales report (11AE49724A44DA8A411489B4BC264B47) Filter Data -> add-new -> Based On=Region (span.object-item-text) -> Qualify On=Elements. The .ag-theme-mstr-rc-3-grid element list rendered the 7 Region elements with French-translated element VALUES (Centre, Mid-Atlantique, Nord-Ouest, Sud, Sud-Est, Sud-Ouest, Web vs English Central/Mid-Atlantic/Northwest/South/Southeast/Southwest/Web). The single column header [col-id=name] read 'DESC' (.ag-header-cell-text) - IDENTICAL to the English run.
## Adding a Data-Explorer element from an attribute with NO existing filter creates a FRESH separate predicate AND-joined to existing ones (not merged into a different attribute's predicate).

```text
document.querySelector('.report-filter-container').innerText.replace(/\s+/g,' ') === 'Report Filters Customer Region Northeast AND Customer Country USA'  // two .mstr-qualification-panel-class predicate blocks + 'AND' operator badge between them
```

Evidence: Report Editor (template-test normal Tutorial report, project B7CA92F04B9FAE8D941C3E9B7E0CD754) FILTER tab > Report Filter. Pre-seeded one element predicate (Customer Region: Northeast via Data Explorer element right-click > Add to Report Filter). Then expanded a DIFFERENT attribute (Customer Country, no existing filter) and added its element USA the same way. The Report Filter rendered TWO distinct predicate blocks joined by an AND operator badge: 'Customer Region: Northeast AND Customer Country: USA'. report-filter-container.innerText = 'Report Filters Customer Region Northeast AND Customer Country USA'. The new attribute did NOT merge into the existing Region predicate; a fresh qualification was created and AND-joined.
## Insert an in-canvas filter

Click the filter toolbar button (stable `data-feature-id`) to open the dropdown:

```python
pc('eval', 'document.querySelector(\'[data-feature-id="authoring-toolbar-filter"]\').click()')
time.sleep(0.8)
```

Dropdown items and their `data-feature-id` values:

| Label | `data-feature-id` | When to use |
|---|---|---|
| Element / Value Filter | `authoring-toolbar-filter-element-value` | Attribute filter — the standard type for Search Box |
| Attribute / Metric Selector | `authoring-toolbar-filter-attribute-metric` | Selector for switching between attributes/metrics |
| Legend Selector | `authoring-toolbar-filter-legend-selector` | Visualization legend-driven filter |
| Panel Selector | `authoring-toolbar-filter-panel-selector` | Selects between panel stack panels |
| Parameter Selector | `authoring-toolbar-filter-parameter-selector` | Parameter-backed selector |

Click a filter type:

```python
pc('eval', 'document.querySelector(\'[data-feature-id="authoring-toolbar-filter-element-value"]\').click()')
time.sleep(1.5)
# Filter 1 widget is now placed on the canvas; right panel switches to filter properties
```

## Bind an attribute to the filter widget

> This is **Step 2 (Bind)** of the [4-step selector recipe](../_shared/selector-recipe.md). If both `playwright-cli drag` AND the pixel-coord mouse sequence fail, follow [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md) — do not loop.

After inserting, the filter widget shows "Drag objects here." and the Style combobox stays disabled until an attribute is bound.

**Step 1 — Add a dataset** (if none exists):

```python
# Use the Existing Dataset button in the Datasets panel
snap = snapshot()
existing_btn = re.findall(r'button "Existing Dataset" \[ref=(\w+)\]', snap)
pc('click', existing_btn[0])
time.sleep(1.5)
# Dialog: search for the report/cube, select row, click Select
snap2 = snapshot()
search_ref = re.findall(r'textbox "Search\.\.\." \[ref=(\w+)\]', snap2)[0]
pc('fill', search_ref, '<dataset name>')
time.sleep(1)
snap3 = snapshot()
row_ref = re.findall(r'cell "<dataset name>" \[ref=(\w+)\]', snap3)[0]
pc('click', row_ref)
snap4 = snapshot()
select_ref = re.findall(r'button "Select" \[active\] \[ref=(\w+)\]', snap4)[0]
pc('click', select_ref)
time.sleep(2)
```

**Step 2 — Drag attribute to filter widget**:

The filter widget's drag zone has `aria-label="Drag objects here."`. Find the attribute row in the left Datasets panel and drag it onto the filter widget. Use `playwright-cli drag`; if that fails, use the pixel-coordinate mouse sequence. If both fail, follow [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md) — ask the user to drag manually. Do not attempt DataTransfer injection.

```python
# Locate attribute in Datasets panel (left side, tree-list rows)
snap = snapshot()
attr_ref = re.findall(r'generic "Subcategory" \[ref=(\w+)\]', snap)
filter_zone = re.findall(r'generic "Drag objects here\." \[ref=(\w+)\]', snap)
pc('drag', attr_ref[0], filter_zone[0])
time.sleep(1)
```

**Gotcha:** The Style combobox remains disabled until an attribute is bound. All Selector Options (Style, Allow Multiple Selections, Allow Instant Search) are only editable after binding.

## Configure the filter as a Search Box

After binding, click the filter widget to select it. The right panel shows three sub-tabs:

```python
# Ensure Selector Options tab is active (it is by default when filter is first selected)
snap = snapshot()
sel_opts = re.findall(r'button "Selector Options" \[ref=(\w+)\]', snap)
pc('click', sel_opts[0])
time.sleep(0.5)
```

### Change Style to "Search Box"

The Style combobox is an ant-select with `aria-label="Style"`:

```python
snap = snapshot()
style_ref = re.findall(r'combobox "Style" \[ref=(\w+)\]', snap)[0]
pc('click', style_ref)
time.sleep(0.6)
# Dropdown opens — find "Search Box" option
snap2 = snapshot()
sb_ref = re.findall(r'option "Search Box" \[ref=(\w+)\]', snap2)
if not sb_ref:
    # Fallback: match by visible text in the open listbox
    sb_ref = re.findall(r'generic "Search Box" \[ref=(\w+)\]', snap2)
pc('click', sb_ref[0])
time.sleep(0.5)
```

**Known Style options** (visible after attribute is bound; exact option set varies by attribute type):
- `Dropdown` — default selector, shows a dropdown list
- `Search Box` — text search input with suggestion list; target style for BCDA-8653
- `Slider` — numeric range slider
- `Date` — date picker
- `Checkbox` — multi-select checkboxes

**Gotcha:** Some style options are unavailable for certain attribute types (e.g., restricted-access attributes cannot use Instant Search; Consolidation/Custom Group/NDE-derived attributes cannot use Search Box at all).

### Allow Multiple Selections

The checkbox is always visible in Selector Options regardless of Style. Default: checked.

```python
snap = snapshot()
multi_ref = re.findall(r'checkbox "Allow multiple selections" \[ref=(\w+)\]', snap)
# To CHECK (enable): only click if currently unchecked
# To UNCHECK (disable): only click if currently checked
# Verify state from snapshot: [checked] or no attribute
```

### Allow Instant Search

Appears directly below "Allow multiple selections" in the Selector Options list. Only present when Style = Search Box. Default: checked (enabled).

```python
snap = snapshot()
instant_ref = re.findall(r'checkbox "Allow instant search" \[ref=(\w+)\]', snap)
# Uncheck to disable instant search (forces OK/Cancel buttons to appear)
if instant_ref:
    pc('click', instant_ref[0])
    time.sleep(0.3)
```

**Gotcha:** "Allow Instant Search" is greyed out and forced off for restricted-access (RA) attributes — the checkbox is present but `[disabled]` in the snapshot. Do not attempt to click a disabled checkbox; verify the snapshot label first.

## Enable the Filter Panel sidebar

The Filter Panel is a collapsible sidebar shown in both edit and view mode. Toggle it via:

```python
pc('eval', 'document.querySelector(\'[data-feature-id="authoring-toolbar-view-filter-panel"]\').click()')
time.sleep(0.5)
# When ON: toolbar button class includes "filterPanel on"
# When OFF: class becomes "filterPanel" (no "on")
```

Check current state without clicking:

```python
state = pc('eval', '() => document.querySelector(\'[data-feature-id="authoring-toolbar-view-filter-panel"]\').className')
is_on = "on" in state
```

## Add a filter to the Filter Panel

When the Filter Panel is on, a **"Filter" tab** appears in the left CONTENTS panel (alongside "CONTENTS" and "Datasets"):

```python
snap = snapshot()
filter_tab = re.findall(r'generic \[ref=(\w+)\] \[cursor=pointer\]: Filter', snap)
pc('click', filter_tab[0])
time.sleep(0.3)
# Left panel now shows the Filter Panel editing area with "Drag objects here."
snap2 = snapshot()
fp_zone = re.findall(r'generic "Drag objects here\." \[ref=(\w+)\]', snap2)
# Drag an attribute from the Datasets panel to fp_zone[0]
```

**Gotcha:** The "Filter" tab only appears in the left CONTENTS panel when the Filter Panel toggle is ON. If the tab is not visible, first enable the panel via `authoring-toolbar-view-filter-panel`.

## Confirm search box filter is ready

After configuration, verify in the snapshot:

```python
snap = snapshot()
# Check filter widget shows the bound attribute name (not "Drag objects here.")
# Check right panel Style shows "Search Box"
# Check "Allow multiple selections" state
# Check "Allow instant search" state
```

The filter widget in the canvas should show the attribute name. In view mode the filter renders as a search input (no dropdown arrow).

## Evidence

BCDA-8653 BCDA-8653 exploration session 2026-05-03 — discovered toolbar feature-ids, Filter Panel toggle mechanism, Selector Options panel structure, and "Filter" tab in CONTENTS panel.
