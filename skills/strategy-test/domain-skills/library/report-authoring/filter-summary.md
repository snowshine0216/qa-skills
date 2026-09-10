**Purpose:** The pinned **filter summary** panel in the Library report consumption view — pin/unpin, keyboard and mouse resize, viewport re-clamp, persistence, and the export-render gap.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [../consumption-view.md](../consumption-view.md), [../filter-panel.md](../filter-panel.md)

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
## Library report editor after Edit with current selections has no .mstrd-FilterSummaryBar; the persist oracle for view filters is FILTER > View Filter .view-filter-tab, not the consumption summary bar.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); const t=[...document.querySelectorAll('.tab-view-tab')].find(e=>(e.innerText||'').trim()==='View Filter'); t.click(); // oracle: document.querySelector('.view-filter-tab').innerText includes 'Category Books'; document.querySelector('.mstrd-FilterSummaryBar') === null; document.querySelector('.mstrPromptEditor') === null
```

Evidence: After Edit with current selections on 3F1269F1174613C42C4853BE491D0F98, the editor at /K53--K46/edit had .mstrd-FilterSummaryBar count 0 (querySelector null). FILTER tab (JS click .ant-tabs-tab-btn .tab-icon.filter-icon, no TDZ crash) showed Report Filter vs View Filter .tab-view-tab. View Filter active: .view-filter-tab innerText 'Filter Data Category Books', chip aria Attribute Qualification text Category Books. Report grid vizKey *kKFDA44F8A46D3E8CDC0DA87ADEADC8265* cells Books / $506,490 matching consumption VIEW FILTERS | Category (in list Books). .mstrPromptEditor absent.
