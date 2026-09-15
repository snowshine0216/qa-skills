**Purpose:** Library consumption (view-mode) mechanics — reopen a saved object, Share/export, bookmarks, and the Auto Narratives text contract. Verified live on Library 26.x (stg-env, 2026-06).
**Related:** [./dashboard-authoring/README.md](./dashboard-authoring/README.md), [./report-authoring.md](./report-authoring.md), [../../interaction-skills/downloads.md](../../interaction-skills/downloads.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)
## Default-unpinned filter summary panel renders as a floating overlay (position:absolute, dim DossierViewCurtain backdrop) with a visible Pin button (title='Pin'); pinned state would add a --pinned modifier.

```text
bar '.mstrd-FilterSummaryBar'; expand '.mstrd-FilterSummaryBar-viewAll'; panel '.mstrd-FilterSummaryPanel'; pin '.mstrd-FilterSummaryPanel-pinButton' (title='Pin' when unpinned); curtain '.mstrd-DossierViewCurtain' (overlay-mode signal)
```

Evidence: On R02_Big Amount of Filters opened in presentation/consumption mode, clicking .mstrd-FilterSummaryBar-viewAll ('View all') expanded the panel. eval reported panel computed position:absolute z-index:99, class 'mstrd-FilterSummaryPanel mstrd-FilterSummaryPanel--reportFilters' (NO --pinned modifier), a visible .mstrd-DossierViewCurtain backdrop rgba(0,0,0,0.15), and a visible .mstrd-FilterSummaryPanel-pinButton with title='Pin'. Screenshot 003 shows the panel floating over the report with a dim grey curtain over the content area and a 'Pin' tooltip/affordance.
## Pinned FilterSummaryPanel resize clamps at FLOOR=98px (NOT documented MIN=200) and CEILING=min(800,innerHeight-200); keyboard step=20px; default-on-pin = natural content height clamped, re-measured on each fresh expand->pin.

```text
.mstrd-FilterSummaryPanel-resizeHandle[role=separator][aria-valuemin][aria-valuemax][aria-valuenow]; keyboard ArrowUp/ArrowDown step 20; floor 98 ceiling min(800,innerHeight-200)
```

Evidence: On R02_Big Amount of Filters (report, presentation/consumption mode, innerHeight=720), expanded .mstrd-FilterSummaryBar-viewAll then pinned via .mstrd-FilterSummaryPanel-pinButton (aria-label Pin->Unpin, aria-pressed false->true). Pinned panel: position static, --pinned class, no DossierViewCurtain. resizeHandle role=separator aria-orientation=horizontal tabIndex=0 aria-valuemin=98 aria-valuemax=520 aria-valuenow=490. Keyboard: ArrowDown +20px, ArrowUp -20px. Drove ArrowUp x30 -> floor held at 98px; ArrowDown x40 -> ceiling held at 520px. Mouse drag of handle below y=60 clamped at 98px; drag below window bottom clamped at 520px. Both drag and keyboard enforce the SAME bounds. innerHeight 720: effective max = min(800, 720-200) = 520, matches aria-valuemax. Unpin->re-pin restored 490 (natural content height re-measured), not the last-dragged 520 nor documented DEFAULT 400.
## Library report grid columns sort via the Shift+F10 column menu (Sort Ascending/Descending/Within/Advanced + Drill), NOT via a plain header click; ag-grid aria-sort is not updated by MicroStrategy's server-side sort.

```text
playwright-cli click <header-ref>; playwright-cli press 'Shift+F10'; // menu [role=menu] -> menuitemcheckbox 'Sort Descending' / menuitem 'Drill'
```

Evidence: R02_Big Amount of Filters report grid (ag-grid) in consumption mode. A plain click on a column header only SELECTS the column (header gains [selected], aria-sort stays 'none'); it does not sort. Sort is applied via the per-column menu opened with Shift+F10 on the focused header.
## While the filter summary is pinned, the report grid reflows below the docked panel and ALL in-canvas grid affordances remain reachable and un-occluded: column-menu Sort (Shift+F10), right-click cell Drill, and the col-resize handle. Per-viz Maximize is structurally absent on a single-visualization report (only one .ag-root-wrapper / one viz), unrelated to pin state.

```text
document.elementFromPoint(handleCx, handleCy).closest('.ag-header-cell') !== null && getComputedStyle(handle).cursor==='col-resize'  // proves resize handle un-occluded by pinned panel
```

Evidence: R02_Big Amount of Filters (report, consumption mode) with FilterSummaryPanel pinned (panelBottom=538). Grid (.ag-root-wrapper) reflowed to gridTop=553, sitting entirely below the docked panel, no DossierViewCurtain. All in-canvas grid affordances verified reachable below the panel: (1) column Sort via Shift+F10 column menu -> Sort Descending applied (menu re-open showed [checked] + a new 'Clear Sort' item); (2) column resize handle hit-tested topmost at its center (elementFromPoint == grid header cell), cursor=col-resize, coveredByPinnedPanel=false; (3) Drill via both the Shift+F10 column menu and a right-click cell context menu (Drill/Number Format/Copy Cell) - both opened full drill-target submenus below the panel.
## A report's page-by (paging) axis is INVISIBLE in the editor and only mounts in consumption view as `.mstrmojo-ReportPageBySelector-Box`; PRESENCE IS NOT FUNCTION — drive a selector and diff `.ag-cell` values (headers are identical across pages)

Assert one `.mstrmojo-ReportPageBySelector-Box` per page-by attribute (each = a `.mstrmojo-Label[aria-label=<attr>]` + a `.mstrmojo-ui-SearchablePulldown`). The option list is PORTALED to the id in the combobox's aria-controls/aria-owns; items are `div.item[role=menuitem]` each wrapping a `<span class=sp-highlight>`, so a leaf-node filter (`children.length===0`) finds ZERO options and falsely reads as an empty list. The widget fully REBUILDS after every selection — data-qa tags die and the popup id changes — so re-find the popup by visibility+content each interaction, never by a cached id. (Editor-side, the axis is only assertable via the template panel `.template-editor-content-pageby`; the page-by selectors do not render in the editor.)

```text
# consumption-view: one Box per page-by attribute
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-ReportPageBySelector-Box")].map(b => b.querySelector(".mstrmojo-Label").getAttribute("aria-label"))'  # => ['Category','Subcategory','Year']
# FUNCTIONAL proof: drive a selector, diff .ag-cell values (re-tag every time — widget rebuilds)
playwright-cli --raw eval '() => { const p=[...document.querySelectorAll(".mstrmojo-ReportPageBySelector-Box")][2].querySelector(".mstrmojo-ui-Pulldown"); p.setAttribute("data-qa-pull","1"); }'
playwright-cli click '[data-qa-pull="1"]'
# options are PORTALED: find the popup by visibility+content, NOT a cached id
playwright-cli --raw eval '() => { const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).display!=="none";}; const norm=s=>(s||"").replace(/\s+/g," ").trim(); const pop=[...document.querySelectorAll(".mstrmojo-PopupList")].filter(vis).find(p=>[...p.querySelectorAll(".item")].some(i=>norm(i.textContent)==="2021")); [...pop.querySelectorAll(".item")].find(i=>norm(i.textContent)==="2021").setAttribute("data-qa-opt","1"); }'
playwright-cli click '[data-qa-opt="1"]'
# verify on CELLS: Total row Profit1 $5,293,624 (Total) -> $1,740,085 (2021); round-trip back restores it
```

Evidence: object unit 'With-page-by structure' (Save-As of subtotals_pageby_biweb -> RPT_BCIN8337_WithPageByStructure), MicroStrategy Tutorial, Library 26.07. Only counting page-by widgets (or screenshotting a saved copy) cannot distinguish a real paging axis from a dead one.
## Filter Data flyout pin affordance is .mstrd-IconButton.icon-pin / .icon-unpin (aria-label Pin/Unpin), distinct from .mstrd-FilterSummaryPanel-pinButton

```text
document.querySelector('.icon-pin') // aria-label='Pin'; after click -> '.icon-unpin' aria-label='Unpin'
```

Evidence: On R02 in consumption mode as consumer aexpm, the toolbar filter funnel ([class*=icon-tb_filter]) opens a 'Filter Data' flyout whose header carries a pin affordance: div.mstrd-IconButton.mstrd-DropdownMenu-headerIcon.icon-pin (aria-label='Pin'). A single click toggled it to .icon-unpin (aria-label='Unpin'); clicking again reverted to .icon-pin. No privilege prompt at any point.
## Excel export header/footer macros render as merged banner cells in the worksheet body (A1 header, A10 footer), not into the .xlsx <headerFooter> print element

```text
unzip daniel.xlsx -d x; xl/worksheets/worksheet1.xml row r=1 mergeCell A1:D1 t=s v=0 (header); row r=10 mergeCell A10:D10 t=s v=13 (footer); resolve via xl/sharedStrings.xml <si> index
```

Evidence: On the Export-to-Excel 'Customize header and footer' panel, the Header field = {&ReportSQL} and Footer field = {&ReportDetails}. The downloaded daniel-sql.xlsx (unzipped) places these NOT in the worksheet <headerFooter> print element but as merged banner cells in sheetData: header -> A1:D1 (shared string [0], tall row ht=712.8 holding the full Query Engine stats + 'SQL Statements:' + 'SELECT id, category, subcateogry, price FROM public.test_products;'); footer -> A10:D10 (shared string [13] = 'Report Filter:\nEmpty Filter'). With 'Display before standard headers' the header banner sits above the column headers (row 3).
## Excel-export Header/Footer are contenteditable .mstrd-TextAssistant-textbox divs; open the auto-text macro picker with `press {` (NOT `type {`, which crashes); macros = {&ReportSQL},{&ReportDetails},{&Date},{&Project},{&User},{&ReportName} etc.

```text
playwright-cli click '[data-qa=hf-header]'; playwright-cli press '{'; click '.mstrd-TextAssistant-suggestion' with textContent 'Report SQL'  // -> div now textContent='{&ReportSQL}'
```

Evidence: Export-to-Excel -> MORE SETTINGS (div.mstrd-Collapse-header--clickable) -> check 'Customize header and footer' (div.mstrd-ExportForm-checkboxArea:has-text(...)) reveals Header + Footer fields. Both are contenteditable DIVs class 'mstrd-TextAssistant-textbox' (contenteditable=plaintext-only, NOT <input>). Typing '{' via `playwright-cli type` CRASHED the CLI (Node stream error, brace likely parsed as a fill template); the brace did NOT register. Workaround: click the field (it focuses), then `playwright-cli press '{'` -> the macro picker opens. Picker options are '.mstrd-TextAssistant-suggestion' elements; clicking 'Report SQL' inserts token {&ReportSQL}, 'Report Details' inserts {&ReportDetails}. Field order: textbox[0]=Header (label top 364/box 401), textbox[1]=Footer (label 457/box 494), textbox[2]=File Name.
## Excel-export Customize-header/footer placement persists across closing the Export Settings panel without exporting and reopening it within the same session; reopen re-renders pre-expanded with the remembered token and no duplicate/stray placement.

```text
close panel: playwright-cli click '[aria-label=Close].icon-pnl_close'  // then reopen Share -> Export to Excel; .mstrd-TextAssistant-textbox[0].textContent === '{&ReportSQL}' (count 1)
```

Evidence: On daniel sql report: placed {&ReportSQL} in the Excel export Header (textbox[0]), then closed the Export-to-Excel settings via the panel's Close icon (div.mstrd-IconButton.icon-pnl_close[aria-label=Close]) WITHOUT clicking the hot Export button (network log cleared first showed zero excel/xlsx requests). Reopened Share -> Export to Excel: the dialog re-rendered ALREADY EXPANDED with the 3 header/footer/filename textboxes visible (no need to re-check 'Customize header and footer'), and Header still showed exactly one {&ReportSQL} token (headerTokenCount=1, footer/filename empty). Committing the export from that remembered state produced daniel sql.xlsx whose worksheet1.xml A1:D1 merged banner (ht=712.8) = sharedString[0] holding the generated 'SELECT id, category, subcateogry, price FROM public.test_products;' query.
## Google Sheets export reuses the Excel ExportForm + TextAssistant macro picker; new Report SQL/Report Details macros are offered and insertable from the Google Sheets entry point

```text
share -> '.mstrd-ExportGoogleSheetsItemContainer'; expand '.mstrd-Collapse-header--clickable:has-text(MORE SETTINGS)'; click '.mstrd-ExportForm-checkboxArea:has-text(Customize header and footer) .mstrd-Checkbox-label'; tb=[...document.querySelectorAll('.mstrd-TextAssistant-textbox')]; tb[0].focus(); press '{'; click .mstrd-TextAssistant-suggestion 'Report SQL'; commit '.mstrd-Button--hot.mstrd-Button--lg'
```

Evidence: On Library 26.x (tec-l-1183620), Share menu -> 'Export to Google Sheets' (item class .mstrd-ExportGoogleSheetsItemContainer) opens the SAME mstrd-ExportForm dialog as Excel. Expand 'MORE SETTINGS' (.mstrd-Collapse-header--clickable), enable 'Customize header and footer' by real-clicking the .mstrd-Checkbox-label inside that .mstrd-ExportForm-checkboxArea (aria-checked goes true; 3 .mstrd-TextAssistant-textbox appear: [0]=Header [1]=Footer [2]=File Name). Focus textbox[0], 'playwright-cli press {' opens the macro picker (.mstrd-TextAssistant-suggestion). The 12-item list INCLUDES the new 'Report SQL' and 'Report Details' macros (also Execution Date/Time, Filter Details, Page-by, Project Name, Prompt Details, Prompt N, Report Description, User Name, View Filter Details). Clicking 'Report SQL' inserts {&ReportSQL}; 'Report Details' inserts {&ReportDetails}. Export commit button = .mstrd-Button--hot.mstrd-Button--lg (NOT nested under .mstrd-ExportForm). After Export a toast 'View exported file in your Google Drive' confirmed success with NO Google OAuth interstitial (Drive integration pre-configured in this env).
## Switching Report Details from footer to header in the Excel export header/footer settings is honored end-to-end: header banner lands at A1 (merged A1:D1) and the footer leaves no remnant row; the prior footer placement (A10:D10) is fully cleared.

```text
// clear footer: click '.mstrd-TextAssistant-textbox >> nth=1'; press 'Meta+a'; press 'Delete' (textContent -> ''). set header: click '.mstrd-TextAssistant-textbox >> nth=0'; press '{'; click .mstrd-TextAssistant-suggestion 'Report Details'. verify xlsx: header banner at mergeCell A1:D1 (v=0), no A10 footer row, dimension A1:D9
```

Evidence: On daniel sql report Excel export Customize-header/footer: placed {&ReportDetails} in Footer (textbox[1]), then SWITCHED it to Header by clearing the footer contenteditable (click field -> Meta+a -> Delete, confirmed textbox[1].textContent='') and re-inserting {&ReportDetails} into Header (textbox[0]) via press '{' -> click 'Report Details' suggestion. Exported. Unzipped daniel sql.xlsx: worksheet1.xml has the Report Details banner ONLY at A1 (mergeCell A1:D1, tall row ht=26.4, t=s v=0 = sharedString[0] 'Report Filter:\nEmpty Filter'), sitting above standard column headers in row 3 ('Display before standard headers'). dimension=A1:D9, last data row r=9, NO A10 footer banner. Exactly one occurrence of sharedString[0]; footer had zero leftover copy.
## Excel-export Footer {&ReportDetails} on an answered-prompt report renders as a merged banner cell directly below the data (A3:B3 for a 2-col/1-row result) holding 'Report Filter:\n<attr> = <answered element>'; description omitted when the report has none.

```text
footer = .mstrd-TextAssistant-textbox[1]; click + press '{' + click .mstrd-TextAssistant-suggestion 'Report Details' -> '{&ReportDetails}'; verify xlsx mergeCell A(n):B(n) sharedString contains 'Report Filter:' + answered element
```

Evidence: On QA-ElemList-Prompt-Report (Library 26.x, tec-l-1183620) exported to Excel with {&ReportDetails} placed in the FOOTER (textbox[1], answered prompt = Electronics). Unzipped QA-ElemList-Prompt-Report.xlsx: worksheet1.xml dimension A1:B4, footer banner is a merged cell A3:B3 (ht=26.4) carrying sharedString[2] = 'Report Filter:\nCategory = Electronics', placed BELOW the column-header row (r=1) and data row (r=2). For a report with NO authored description, {&ReportDetails} resolves to ONLY the 'Report Filter:' line listing the answered prompt value; no description/template line is emitted.
## {&ReportDetails} footer for an element-list prompted report renders 'Report Filter:\nCategory = <e1>, <e2>' preserving the Selected-cart add order; the report only HAS one prompt so this is multi-ELEMENT (not multi-PROMPT) ordering.

```text
footer merged cell A3:B3 t=s v=2; sharedString[2]='Report Filter:\nCategory = Electronics, Books'
```

Evidence: On QA-ElemList-Prompt-Report answered with Category in-list {Electronics, Books}, Excel export with {&ReportDetails} in the Footer produced QA-ElemList-Prompt-Report.xlsx. Unzipped: sharedStrings.xml uniqueCount=3, si[2] = 'Report Filter:\nCategory = Electronics, Books'. worksheet1.xml: dimension A1:B4, data row r=2, footer banner merged A3:B3 (ht=26.4) t=s v=2 = that filter string. The footer lists BOTH answered element-list values in the same order they were added to the Selected cart (Electronics first, then Books).
## Enable 'Customize header and footer' by clicking the inner .mstrd-Checkbox-shape glyph, not the label/main/wrapper

```text
playwright-cli click '.mstrd-ExportForm-checkboxArea .mstrd-Checkbox-shape'  // the icon-checkmark span; label/main/Space all no-op
```

Evidence: On the Export-to-Excel MORE SETTINGS panel, clicking the 'Customize header and footer' row via .mstrd-Checkbox-main[role=checkbox], its .mstrd-Checkbox-label, or the wrapper .mstrd-Checkbox all silently NO-OPped (aria-checked stayed false, textbox count stayed 1). Only a real Playwright click on the inner checkmark glyph .mstrd-Checkbox-shape (icon-checkmark) toggled aria-checked->true and revealed the 3 .mstrd-TextAssistant-textbox fields (Header[0], Footer[1], File Name[2]). Focus()+Space also failed (focus jumped to a sibling icon-menu-arrow).
## Footer-only {&ReportDetails} lands as a single merged banner BELOW the data (A8:D8 here); empty Header produces NO top banner and zero macro leakage into header row or data body

```text
footer=.mstrd-TextAssistant-textbox[1]; header[0] left empty; verify: grep -c '<v>N</v>' worksheet1.xml ==1 at the post-data merged row; sharedString[N] is the only macro string
```

Evidence: daniel sql report (E8DCF814A44EEC23C5EB77A32C59716B/9D3F04067E42E947CFD2DDAC43A0C243), Excel export with {&ReportDetails} in Footer ONLY (Header textbox left empty). Unzipped daniel sql.xlsx: sharedStrings uniqueCount=13, si[12]='Report Filter:\nEmpty Filter'. worksheet1.xml dimension A1:D9; row1 = data column headers si[0..3] only; rows 2-7 = 6 data rows (si[4..11]+numerics); the Report Details banner is a SINGLE merged cell A8:D8 (ht=26.4, t=s v=12) placed BELOW the last data row. grep '<v>12</v>' count==1, located only at A8. NO v=12 in row1 (header) and NONE among data cells. No top (A1) banner exists when header is empty.
## Certify oracle must be run per-row/per-surface against a known-certified positive control in the SAME pass; a global badge count is meaningless because unrelated home cards carry badges.

```text
[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.offsetHeight>0).map(e=>({
  name:(e.querySelector('.mstrd-GlobalSearchResultListItem-link')||{}).textContent,
  cert: e.querySelectorAll('.mstrd-CertifiedIcon[aria-label="Certified"]').length
}))
```

Evidence: Discriminating oracle for certify Save-As variants, run two ways in one session. (A) Editor title bar, same surface back-to-back: goto <src>/edit -> .mstrd-CertifiedIcon[aria-label='Certified'] count = 1 (RPT_CertifiedSource); goto <new>/edit -> count = 0 (BCIN8324_S17_CertifiedOff). (B) Library global search listing, PER ROW in a single render pass: RPT_CertifiedSource=1, BCIN8324_S16_CertifiedOn=1 (sibling's checked variant), BCIN8324_S17_CertifiedOff=0, S14_TemplateOn/S15_TemplateOff/S13/S12/S11/S10/S01=0. Row scope = .mstrd-GlobalSearchResultListItem; name via .mstrd-GlobalSearchResultListItem-link.
## Library-FolderBrowsing 'consumption' mobile scenarios are not browser-executable — they require a native mobile app environment (ENV_MobileLibrary) the playwright-cli desktop session cannot provide.

```text
body.innerText after search 'DSH_FolderLinkText' -> 'Dashboards (7) ... DSH_FolderLinkText By aexpm Modified 5min ago DSH_FolderLinkText By Administrator Modified 19hr ago'
```

Evidence: Scenario steps 2-4 require 'a mobile device running ENV_MobileLibrary', tapping a folder link, and observing native-app symptoms (ANR dialog, crash-to-home-screen, app force-close). These are native Android/iOS MicroStrategy Library app behaviors. The qa-browser-test executor drives only a desktop playwright-cli Chrome session; a mobile-emulation viewport cannot reproduce ANR/force-close/home-screen-crash outcomes, so any 'pass' from viewport emulation would be false. Verified DSH_FolderLinkText prerequisite exists via Global Search (2 hits: aexpm 5min ago, Administrator 19hr ago).

**Update (2026-07-25, product-owner):** the correct path is DEVICE testing, not a browser dead-end. The product owner ran these on the real Library Mobile app, found the issue, and logged it separately. So: mark such scenarios blocked in the browser executor AND route them to device/manual mobile QA (do NOT fake via viewport emulation, and do NOT treat the browser block as final coverage).
## The Library navbar search type-ahead panel echoes whatever you typed back as a 'Related Suggestions' row, even when NO object of that name exists - the panel simultaneously read '1 Related Suggestions DSH_SnapshotCapable' and 'No related content found'. A [role=option]/suggestion scan therefore returns an exact-looking name match for a non-existent object. Only the committed search (press Enter -> Global Search page) distinguishes them: it exposes per-type counts 'All (n) My Library (n) Dashboards (n) Reports (n) ...' and result rows carrying 'By <owner> Modified <when>'. Before creation the committed search returned Dashboards (11) with NO DSH_SnapshotCapable row (it fuzzy-matched the other DSH_* dashboards); after creation the same search returned Dashboards (12) with 'DSH_SnapshotCapable By mstr1 Modified Just Now' as the top row.

```text
# WRONG - the type-ahead echoes the query as a 'suggestion'; proves nothing about existence
# playwright-cli fill '[data-feature-id="navbar-search-input"]' 'DSH_SnapshotCapable'
# => '1 Related Suggestions DSH_SnapshotCapable' AND 'No related content found'

# RIGHT - commit the search, then assert on an owner/modified-bearing result row
playwright-cli click '[data-feature-id="navbar-search-input"]'
playwright-cli fill '[data-feature-id="navbar-search-input"]' 'DSH_SnapshotCapable'
playwright-cli press Enter
sleep 10
playwright-cli --raw eval '() => {
  const b=(document.body.innerText||"").replace(/\s+/g," ");
  return { counts: (b.match(/All \(\d+\).*?Data \(\d+\)/)||[""])[0],
           exists: /DSH_SnapshotCapable\s+By \S+/.test(b) };
}'

# The committed Global Search row also carries an info toggle whose panel is the cheapest
# LIVE location oracle - object id + full path, no folder-tree drilling:
#   [data-feature-id=library-item-info-toggle]
#   => 'DSH_SnapshotCapable Dashboard mstr1 Modified 6min ago 8B00C5A1... MicroStrategy Tutorial > Shared Reports > an earlier run'
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit DSH_SnapshotCapable; typed 'DSH_SnapshotCapable' into [data-feature-id=navbar-search-input] BEFORE the object existed
## After pressing Enter, Library Global Search result rows are `.mstrd-GlobalSearchResultListItem`. Open via the name `.mstrd-GlobalSearchResultListItem-link` (row/thumbnail click does not navigate). `.mstrd-QuickSearchShortcutItem` is only the uncommitted type-ahead panel. Consumption has no search box — go home first.

```text
# consumption navbar has no navbar-search-input; go home then search
playwright-cli click 'a[data-feature-id=navbar-go-to-home]'
playwright-cli click '[data-feature-id="navbar-search-input"]'
playwright-cli fill '[data-feature-id="navbar-search-input"]' 'QA-BCDA8653-Category-Revenue'
playwright-cli press Enter
playwright-cli --raw eval '() => {
  const row = [...document.querySelectorAll(".mstrd-GlobalSearchResultListItem")]
    .filter(e => e.className.trim() === "mstrd-GlobalSearchResultListItem" && e.offsetHeight > 0)
    .find(e => /QA-BCDA8653-Category-Revenue/.test((e.querySelector(".mstrd-GlobalSearchResultListItem-link")||{}).textContent||""));
  row && row.setAttribute("data-qa-gs","1");
}'
playwright-cli click '[data-qa-gs="1"] .mstrd-GlobalSearchResultListItem-link'
playwright-cli tab-list
# tab-select the NEW consumption tab from tab-list (leftover unit tabs shift the index)
```

Evidence: After Enter, `.mstrd-QuickSearchShortcutItem` count is 0. Clicking the enclosing row hits `.mstrd-GlobalSearchResultListItem-imageContainer` and stays on Global Search. The name link opens a new tab. Shared lanes almost always have leftover tabs, so `tab-list` then the new index is the recipe — not a hardcoded `1`.
## Library report consumption mounts footer.report-footer inside .report-wrapper.consumption-mode. The left half (.report-footer__left) is nav.mstrd-FolderBreadcrumbFooter[aria-label=Path][data-feature-id=library-folder-breadcrumb-footer]. The right half (.report-footer__right) is a LEAF text node — no child elements, no role/aria-label/aria-live/tabindex — holding both size and Last Updated as one string, e.g. '4 Rows, 1 Columns (Last Updated: 08/19/2026 2:24:59 PM)'. This is not the editor status-bar oracle in report-authoring.md, and there is no separate Last Updated widget.

```text
playwright-cli --raw eval '() => {
  const right = document.querySelector(".report-footer__right");
  const left = document.querySelector(".mstrd-FolderBreadcrumbFooter");
  return {
    wrapper: document.querySelector(".report-wrapper") && document.querySelector(".report-wrapper").className,
    breadcrumb: left && (left.innerText||"").replace(/\s+/g," ").trim(),
    status: right && (right.innerText||"").replace(/\s+/g," ").trim(),
    rightIsLeaf: !!(right && right.children.length === 0),
    aria: right && { role: right.getAttribute("role"), ariaLabel: right.getAttribute("aria-label"), ariaLive: right.getAttribute("aria-live") }
  };
}'
# => { wrapper:"report-wrapper consumption-mode", breadcrumb:"MicroStrategy Tutorial > Shared Reports > BCDA-8653", status:"4 Rows, 1 Columns (Last Updated: …)", rightIsLeaf:true, aria:{role:null,ariaLabel:null,ariaLive:null} }
```

Evidence: an earlier run Stage 5 object RPT_LIB_NORMAL, run 20260819T054010Z-011416a8; live open of QA-BCDA8653-Category-Revenue (3EBE90B019489952A5DF3F82023037A8) in Library consumption
## Library consumption page-by popup options expose the element label on div.item[role=menuitem] textContent. Each Year option (Total/2020/2021/2022) has nChildren===1 but span.sp-highlight textContent is empty, so a span.sp-highlight or children.length===0 probe reports an empty list. After selecting 2021 the widgets rebuild (Year text becomes 'Year 2021') and Last Updated stays on the same leaf .report-footer__right, advancing 2:33:33 PM -> 2:35:41 PM while Profit Total $5,293,624 -> $1,740,085.

```text
playwright-cli --raw eval '() => { const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).display!=="none";}; const norm=s=>(s||"").replace(/\s+/g," ").trim(); const pop=[...document.querySelectorAll(".mstrmojo-PopupList")].filter(vis)[0]; return [...pop.querySelectorAll(".item")].map(i=>({text:norm(i.textContent), nChildren:i.children.length, highlight:norm((i.querySelector("span.sp-highlight")||{}).textContent)})); }'
# => [{text:'Total',nChildren:1,highlight:''},{text:'2020',...},{text:'2021',...},{text:'2022',...}]
# match norm(i.textContent) on .item — never span.sp-highlight. Re-find boxes after click; they rebuild.
```

Evidence: an earlier run Stage 5 object RPT_LIB_PAGED, run 20260819T054010Z-011416a8; live consumption of subtotals_pageby_biweb (8C67190FBE426867D8298FA5E8CA47B5)
## Library report consumption Filter Data flyout ([aria-label=Filter] / [class*=icon-tb_filter]) is a VIEW FILTER editor, not an editor of authored report filters. On QA-BCIN7624-PromptCreation-Hierarchy-Report the flyout opened empty ('Click + to create a new filter') even though .mstrd-FilterSummaryBar already showed REPORT FILTERS | Customer (in list Aagesen:Bink) AND Country (in list USA). Adding via .icon-pnl_add-new (NOT the hidden .new-qualification-button) committed a VIEW FILTERS | Region (in list Central) section on the same summary bar. The flyout panel carries .mstrd-FilterPanel--isInReportEditor plus .view-filter-tab even in consumption-mode. After Apply, Last Updated stayed on the same leaf .report-footer__right (stamp 08/19/2026 2:46:28 PM did not drop).

```text
playwright-cli click '[aria-label="Filter"]'
# same Filter icon as [class*=icon-tb_filter]; prefer aria-label so the click is unique
playwright-cli --raw eval '() => ({
  bar: (document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText,
  flyout: (document.querySelector(".mstrd-DropdownMenu")||{}).innerText,
  add: !!document.querySelector(".icon-pnl_add-new"),
  hiddenAdd: getComputedStyle(document.querySelector(".new-qualification-button")||document.body).display
})'
# => bar: 'REPORT FILTERS | Customer … AND Country …'
# => flyout: 'Filter Data Click + to create a new filter. Apply'
# add via .icon-pnl_add-new -> Based On Region -> tick element -> Done -> .filter-apply-button button Apply
# after Apply, bar gains 'VIEW FILTERS | Region (in list Central)'; footer .report-footer__right still has Last Updated
```

Evidence: an earlier run Stage 5 object RPT_LIB_FILTER, run 20260819T054010Z-011416a8; live consumption of QA-BCIN7624-PromptCreation-Hierarchy-Report (73DE93C2714A8509474395A083CBB141) after Country prompt USA
## Library consumption Last Updated on inventory subset report (capabilities cube+prompt+report-filter) is NOT a stable cube-publish stamp. First isolated-tab open wrote .report-footer__right '2 Rows, 24 Columns (Last Updated: 08/19/2026 3:02:45 PM)' matching browser-local Asia/Shanghai open time (07:02:45Z). Close-tab + reopen ~15s later without Re-execute advanced the same leaf to 'Last Updated: 08/19/2026 3:05:44 PM' (07:05:44Z). Both stamps equal that open's clock, not a stored cube update time that survives reopen.

```text
playwright-cli tab-new '<library>/app/<projectId>/CDECB1F1A74CC0DBF66DE1960E0D096C/'
# wait for .report-wrapper.consumption-mode
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# => '2 Rows, 24 Columns (Last Updated: 08/19/2026 3:02:45 PM)'  // == this open
playwright-cli tab-close
sleep 15
playwright-cli tab-new '<same url>'  # do NOT click Re-execute
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# => '2 Rows, 24 Columns (Last Updated: 08/19/2026 3:05:44 PM)'  // jumped; still == this open
```

Evidence: an earlier run Stage 5 object RPT_LIB_SUBSET, run 20260819T054010Z-011416a8; inventory 'subset report' CDECB1F1A74CC0DBF66DE1960E0D096C opened twice in isolated tabs without Re-execute
## Library report consumption has no Pause / Data Retrieval Pause control. .report-toolbar, .btn-wrapper, and span.single-icon-library-resume are editor-only; the consumption navbar next to Re-Execute is Page-by / Bookmarks / Reset / Re-Execute / Undo / Redo, with no pause counterpart.

```text
playwright-cli --raw eval '() => ({
  href: location.href,
  consumption: !!(document.querySelector(".report-wrapper") && /consumption/.test(document.querySelector(".report-wrapper").className)),
  reportToolbar: !!document.querySelector(".report-toolbar"),
  resume: !!document.querySelector("span.single-icon-library-resume"),
  reexecEditor: !!document.querySelector(".single-icon-library-re-execute"),
  reexecNav: !!document.querySelector("[data-feature-id=navbar-reexecute]"),
  nav: [...document.querySelectorAll(".mstr-nav-icon[role=button]")].map(e => e.getAttribute("aria-label"))
})'
# => reportToolbar:false, resume:false, reexecEditor:false, reexecNav:true
# nav includes Re-Execute, not Pause. A scenario that requires pause/resume in consumption is UI_CONTROL_ABSENT — record fail/blocked. Stay on the consumption URL; do not open /edit to manufacture pause.
```

Evidence: On QA-BCDA8653-Category-Revenue consumption URL .../3EBE90B019489952A5DF3F82023037A8/K53--K46 (no /edit), .report-wrapper.consumption-mode, 8 .ag-cell, footer .report-footer__right '4 Rows, 1 Columns (Last Updated: 08/19/2026 4:37:20 PM)' then after Re-execute '4:40:05 PM'. DOM: .report-toolbar count 0, .btn-wrapper 0, span.single-icon-library-resume 0, span.single-icon-library-re-execute 0, [class*=pause]/[class*=resume]/[data-feature-id*=pause] 0 even when hidden. Accessibility snapshot left toolbar buttons: Page-by, Bookmarks, Reset, Re-Execute, Undo (disabled), Redo (disabled), Add to Favorites. Hover Re-Execute showed only tooltip 'Re-Execute'. Click [data-feature-id=navbar-reexecute] refreshed Last Updated but never mounted a Pause/Resume control across 12 one-second polls. URL never contained /edit. A resume-then-reappear check has no paused state to leave; Last Updated stays on the leaf the whole time.
## Library consumption 'Go to home' is two nested [data-feature-id=navbar-go-to-home] nodes; the bare attribute is a strict-mode violation. Click the outer a.mstrd-LibraryNavItem-link, not the inner logo div.

```text
playwright-cli click 'a.mstrd-LibraryNavItem-link[data-feature-id="navbar-go-to-home"]'
# WRONG: playwright-cli click '[data-feature-id="navbar-go-to-home"]'  # strict mode: 2 elements
```

Evidence: On QA-BCDA8653-Category-Revenue consumption, playwright-cli click '[data-feature-id=navbar-go-to-home]' failed strict mode with 2 elements at the same 32x32 box (x=18,y=8): (1) a.mstrd-LibraryNavItem-link[data-feature-id=navbar-go-to-home][aria-label='Go to your Library home'] href=/MicroStrategyLibrary/app; (2) nested div.mstr-nav-icon.app-theme-webLogo[data-feature-id=navbar-go-to-home]. Clicking a.mstrd-LibraryNavItem-link[data-feature-id=navbar-go-to-home] navigated this tab to Library home (title Library, search input present).
## Library report consumption Re-execute is [data-feature-id=navbar-reexecute], not editor .single-icon-library-re-execute. playwright-cli click on a missing selector prints Error but exits 0.

```text
playwright-cli click '[data-feature-id="navbar-reexecute"]'
# WRONG in consumption: .single-icon-library-re-execute (count 0)
# Do not gate on click exit code: missing-selector still exits 0
```

Evidence: On QA-BCDA8653-Category-Revenue consumption-mode, document.querySelector('.single-icon-library-re-execute') was null (count 0, including hidden). [data-feature-id=navbar-reexecute] was visible (aria-label Re-Execute, aria-disabled false, class mstr-nav-icon icon-reexecute). playwright-cli click '.single-icon-library-re-execute' printed 'Error: does not match any elements' and still exited 0, so a shell if/then treated it as success. Click [data-feature-id=navbar-reexecute] refreshed the same leaf .report-footer__right from 'Last Updated: 08/19/2026 5:09:50 PM' to '5:11:57 PM' with 8 .ag-cell still present and no extra Last Updated widget.
## Library consumption reopen of RPT_LIB_NORMAL via home then committed search (no Re-execute) creates a NEW instance (POST 201) and still renders Last Updated with this-open clock. The BCIN-9488 cache-hit omit (rows/columns only) did not reproduce on this 26.09 build.

```text
playwright-cli click 'a.mstrd-LibraryNavItem-link[data-feature-id="navbar-go-to-home"]'
# search QA-BCDA8653-Category-Revenue, Enter, click .mstrd-GlobalSearchResultListItem-link, tab-select new tab
# wait until .ag-cell count>0 — do NOT assert on the transient '0 Rows, 0 Columns' loading footer
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# observed: '4 Rows, 1 Columns (Last Updated: MM/DD/YYYY h:mm:ss PM)' not rows-and-columns-only
# network: POST .../api/model/reports/<id>/instances?... => 201
```

Evidence: RPT_LIB_NORMAL QA-BCDA8653-Category-Revenue first open (new tab after committed search) footer '.report-footer__right' = '4 Rows, 1 Columns (Last Updated: 08/19/2026 5:03:38 PM)', 8 .ag-cell. Then a.mstrd-LibraryNavItem-link navbar-go-to-home, same search, click .mstrd-GlobalSearchResultListItem-link, tab-select new tab, NO Re-execute. Network: POST /api/dossiers/instances => 201; POST /api/model/reports/3EBE90.../instances?newDocumentInstance=false&isNewReport=false&useDocumentInstance=true => 201. Footer after cells: '4 Rows, 1 Columns (Last Updated: 08/19/2026 5:06:22 PM)'. Recovery: second search-open while first report tab still live -> Last Updated 5:07:51 PM. Recovery: go-back from home onto the report URL showed '0 Rows, 0 Columns' until cells hydrated, then Last Updated 5:09:50 PM. Navbar Re-execute then advanced the same leaf to 5:11:57 PM. .single-icon-library-re-execute count 0 throughout.
## A fresh consumption Re-execute of a normal report writes Last Updated as the browser-local clock of that execution (Asia/Shanghai MM/DD/YYYY h:mm:ss AM/PM), within seconds of the click; the footer does not remap to Figma or Webstation clocks.

```text
playwright-cli click '[data-feature-id="navbar-reexecute"]'
# wait until .ag-cell count>0 and footer is not '0 Rows, 0 Columns'
playwright-cli --raw eval '() => ({ footer: (document.querySelector(".report-footer__right")||{}).innerText, nowLocal: new Date().toLocaleString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone })'
# => footer '4 Rows, 1 Columns (Last Updated: MM/DD/YYYY h:mm:ss PM)' ~= nowLocal
```

Evidence: Fresh Re-execute of RPT_LIB_NORMAL (QA-BCDA8653-Category-Revenue) on Library consumption. Click [data-feature-id=navbar-reexecute] at browser-local Asia/Shanghai 8/19/2026, 5:28:55 PM (2026-08-19T09:28:55.703Z). First post-click poll with 8 .ag-cell: .report-footer__right '4 Rows, 1 Columns (Last Updated: 08/19/2026 5:29:02 PM)' at 5:29:18 PM. Delta click-to-stamp = 7s. Stamp is MM/DD/YYYY h:mm:ss AM/PM, not a raw key, not Figma 3/18/2026 5:39:54 PM, not Webstation 09/07/26 04:27:12. Same leaf as row/column counts; rightIsLeaf true. Cache-hit omit (BCIN-9488, rows/columns only) did not reproduce on reopen without Re-execute: POST instances still 201 and Last Updated is this-open clock. That arm is not numeric-zero (scenario-13).
## Library consumption Last Updated on inventory subset report (cube+prompt+report-filter) is this-open execution clock, not a stable cube-publish stamp. Reopen without Re-execute POSTs a new instance and the footer jumps to now.

```text
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# first open => '2 Rows, 24 Columns (Last Updated: 08/19/2026 5:56:06 PM)'  // == this open
# home + committed search reopen, do NOT click Re-execute
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# => '2 Rows, 24 Columns (Last Updated: 08/19/2026 5:59:49 PM)'  // jumped; still == this open
# network: POST .../api/model/reports/<id>/instances => 201
```

Evidence: scenario-07 RPT_LIB_SUBSET inventory 'subset report' CDECB1F1A74CC0DBF66DE1960E0D096C. First committed-search open (no Re-execute): 28 .ag-cell, leaf .report-footer__right '2 Rows, 24 Columns (Last Updated: 08/19/2026 5:56:06 PM)' at browser-local Asia/Shanghai 5:56:30 PM (delta ~24s). Home then same search reopen without Re-execute: POST /api/dossiers/instances 201 and POST /api/model/reports/CDECB1F1A74CC0DBF66DE1960E0D096C/instances?... 201; footer jumped to 'Last Updated: 08/19/2026 5:59:49 PM' at local 6:00:17 PM. Both stamps equal that open's clock, not a stored cube update time. No .mstrPromptEditor. Screenshots 002/003 first-open, 004/005 reopen footer.
## Committed Global Search for inventory name 'subset report' returns multiple same-name reports; pick the row whose link href contains the inventory object id. Owner text can be yaqzhu even when the inventory owner field says mstr1. After Enter, .mstrd-QuickSearchShortcutItem is absent.

```text
playwright-cli --raw eval '() => {
  const want = "CDECB1F1A74CC0DBF66DE1960E0D096C";
  const row = [...document.querySelectorAll(".mstrd-GlobalSearchResultListItem")].filter(e => e.className.trim() === "mstrd-GlobalSearchResultListItem" && e.offsetHeight > 0).find(e => ((e.querySelector(".mstrd-GlobalSearchResultListItem-link")||{}).getAttribute("href")||"").toUpperCase().includes(want));
  row && row.setAttribute("data-qa-gs","1");
}'
playwright-cli click '[data-qa-gs="1"] .mstrd-GlobalSearchResultListItem-link'
playwright-cli tab-select <new tab>
```

Evidence: Committed navbar search 'subset report' then Enter: 0 .mstrd-QuickSearchShortcutItem, 14 top-level .mstrd-GlobalSearchResultListItem. Exact name 'subset report' matched four rows (By bxu / yaqzhu / mstr1 / mstr1-template). Inventory object id CDECB1F1A74CC0DBF66DE1960E0D096C is the yaqzhu row href /app/B7CA92F04B9FAE8D941C3E9B7E0CD754/CDECB1F1A74CC0DBF66DE1960E0D096C, not the mstr1 10/24/2025 row. Clicking .mstrd-GlobalSearchResultListItem-link opened a new tab; tab-select was required.
## After a Library consumption instance is already open, changing page-by still shows Last Updated as a formatted date/time on the leaf .report-footer__right together with row and column counts; the stamp advances rather than dropping.

```text
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# first open: '204 Rows, 2 Columns (Last Updated: 08/19/2026 6:28:44 PM)'
# tag Year pulldown, click, then tag pop item by textContent==='Total' (NOT span.sp-highlight)
# after settle: '564 Rows, 2 Columns (Last Updated: 08/19/2026 6:29:47 PM)' ; cells $1,740,085 -> $5,293,624
```

Evidence: scenario-09 Stage 6 on RPT_LIB_PAGED inventory subtotals_pageby_biweb (8C67190FBE426867D8298FA5E8CA47B5). First consumption open (no Re-execute) footer leaf .report-footer__right '204 Rows, 2 Columns (Last Updated: 08/19/2026 6:28:44 PM)' with Year 2021 and Profit cell $1,740,085. After opening .mstrmojo-ui-SearchablePulldown on the Year box and clicking portaled div.item[role=menuitem] text Total, widgets rebuilt to 'Year Total', cells became $5,293,624, rows 204->564, and the SAME leaf footer read '564 Rows, 2 Columns (Last Updated: 08/19/2026 6:29:47 PM)'. Stamp is MM/DD/YYYY h:mm:ss AM/PM Asia/Shanghai this-execution clock, not omitted.
## First consumption open of inventory subtotals_pageby_biweb may already be Year=2021 or Year=Total (page-by is per-user; sibling lanes share the account). Read the current Year text and pick a different portaled .item so .ag-cell values change. After Enter, wait past Loading... before asserting search rows.

```text
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-ReportPageBySelector-Box")].map(b => (b.innerText||"").replace(/\s+/g," ").trim())'
# match div.item[role=menuitem] by textContent (Total/2020/2021/2022); span.sp-highlight is empty
# pick a value DIFFERENT from the current Year text
# After Enter, poll until title==='Global Search - Library'; first 10s may still be 'Library' / 'Loading...'
```

Evidence: scenario-09 first committed-search open of subtotals_pageby_biweb: three .mstrmojo-ReportPageBySelector-Box labels Category/Subcategory/Year with texts 'Category Total', 'Subcategory Total', 'Year 2021'. Popup items Total/2020/2021/2022. Driving Total (not 2021) was required to change .ag-cell values. Last Updated was already present on first open so navbar-reexecute was not clicked. Search Enter needed ~18s for Global Search title (early poll still showed Library + Loading...).
## First search-open of RPT_LIB_NORMAL already carries a truthy Last Updated; Re-execute only if the footer is rows-and-columns only, and then click [data-feature-id=navbar-reexecute] not the editor icon.

```text
playwright-cli click '[data-feature-id=navbar-reexecute]'
```

Evidence: First consumption open of RPT_LIB_NORMAL QA-BCDA8653-Category-Revenue (no Re-execute) already showed Last Updated on .report-footer__right: '4 Rows, 1 Columns (Last Updated: 08/19/2026 6:40:27 PM)'. Stamp is MM/DD/YYYY h:mm:ss AM/PM, not rows-and-columns-only, not numeric zero. [data-feature-id=navbar-reexecute] was visible; .single-icon-library-re-execute count 0. Did not click Re-execute because the stamp was already truthy. Network POST /api/dossiers/instances 201 and POST /api/model/reports/3EBE90B019489952A5DF3F82023037A8/instances?... 201.
## After a Library consumption instance is already open, applying a Filter Data view-filter still shows Last Updated as a formatted date/time on the leaf .report-footer__right together with row and column counts; the stamp does not drop.

```text
playwright-cli click '[aria-label="Filter"]'
# flyout is VIEW FILTERS; authored predicates stay on .mstrd-FilterSummaryBar
playwright-cli click '.icon-pnl_add-new'
# Based On Region -> tick element -> Done -> .filter-apply-button button Apply
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# after Apply: '1 Rows, 1 Columns (Last Updated: MM/DD/YYYY h:mm:ss PM)' still present; rightIsLeaf true
```

Evidence: scenario-10 Stage 6 on RPT_LIB_FILTER QA-BCIN7624-PromptCreation-Hierarchy-Report (73DE93C2714A8509474395A083CBB141). After Country=USA prompt Apply, first-open leaf .report-footer__right was '1 Rows, 1 Columns (Last Updated: 08/19/2026 6:42:13 PM)' with 3 .ag-cell Central/USA/$2,580. Clicked [class*=icon-tb_filter], added VIEW FILTER Region in list Central via .icon-pnl_add-new (not Data Explorer), Done, .filter-apply-button Apply. After settle, same leaf still '1 Rows, 1 Columns (Last Updated: 08/19/2026 6:42:13 PM)'; rightIsLeaf true; stamp did not drop. Bar gained VIEW FILTERS | Region (in list Central). Network PUT model/reports + POST .../manipulations 200.
## Library report consumption Filter Data flyout is a VIEW FILTER editor, not an editor of authored report filters. On a Country=USA open of this hierarchy report the Region picker offers only Central, so a view-filter apply may leave .ag-cell values unchanged; prove the change via the VIEW FILTERS chip / manipulations POST, not a cell delta.

```text
playwright-cli click '[aria-label="Filter"]'
playwright-cli --raw eval '() => ({ bar: (document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText, flyout: (document.querySelector(".mstrd-DropdownMenu")||{}).innerText, add: !!document.querySelector(".icon-pnl_add-new") })'
# => bar: 'REPORT FILTERS | Customer … AND Country …'
# => flyout: 'Filter Data Click + to create a new filter. Apply'
# add via .icon-pnl_add-new -> Based On Region -> tick Central -> Done -> .filter-apply-button button Apply
# after Apply, bar gains 'VIEW FILTERS | Region (in list Central)'; cells may stay Central/USA/$2,580
```

Evidence: On QA-BCIN7624-PromptCreation-Hierarchy-Report consumption after Country prompt USA, [class*=icon-tb_filter] opened 'Filter Data Click + to create a new filter. Apply' even though .mstrd-FilterSummaryBar already showed REPORT FILTERS | Customer (in list Aagesen:Bink) AND Country (in list USA). Panel class included mstrd-FilterPanel--isInReportEditor. Added via .icon-pnl_add-new. Based On options Country/Customer/Region/Revenue. Region element picker listed only Central (Country=USA already restricts the dataset). Ticking Central then Apply did not change .ag-cell values (still Central/USA/$2,580) but DID add VIEW FILTERS | Region (in list Central) and POST .../manipulations 200. Did not use report editor Data Explorer.
## Library has no SE-labeled numeric-zero last-update (zero-stamp) fixture. Exact committed searches 'zero-stamp' and 'zero stamp' return All (0). Fuzzy SE/zero/update/an earlier run hits are unrelated name matches and are not a zero-stamp payload. Without operator-confirmed injection, stop blocked DEPENDENCY_BLOCKED — do not substitute a cache-hit missing-field open of RPT_LIB_NORMAL (that is scenario-12).

```text
playwright-cli click '[data-feature-id=navbar-search-input]'
playwright-cli fill '[data-feature-id=navbar-search-input]' 'zero-stamp'
playwright-cli press Enter
# poll title==='Global Search - Library'; .mstrd-QuickSearchShortcutItem count is 0
playwright-cli --raw eval '() => {
  const b=(document.body.innerText||"").replace(/\s+/g," ");
  const rows=[...document.querySelectorAll(".mstrd-GlobalSearchResultListItem")].filter(e=>e.className.trim()==="mstrd-GlobalSearchResultListItem"&&e.offsetHeight>0);
  return { counts: (b.match(/All \\(\\d+\\).*?Data \\(\\d+\\)/)||[""])[0], rowCount: rows.length };
}'
# => counts All (0)... Data (0), rowCount 0
# Do NOT open RPT_LIB_NORMAL / QA-BCDA8653-Category-Revenue here — that is the missing-field arm (scenario-12), not numeric zero.
```

Evidence: scenario-13 lane qa-an earlier run-w4, run 20260819T054010Z-011416a8. Committed navbar Global Search (Enter, 0 .mstrd-QuickSearchShortcutItem) for SE-labeled numeric-zero last-update fixtures: 'zero-stamp' All (0) rows 0; 'zero stamp' All (0) rows 0. Fuzzy queries returned unrelated names only: 'SE zero' SeasontestReport/SearchMe/selector; 'lastUpdate 0' 0.3.0 Retail / MDXBaseFilter_0; 'last update time' and 'zero last updated' Update Survey / test-updated / Last Year reports; 'an earlier run' other BCIN-* tickets, seish:[]. Inventory query keywords zero/stamp/SE empty. Operator had not confirmed network-injection; did not call REST or patch Response.prototype.json; did not open RPT_LIB_NORMAL as a missing-field substitute.
## Library consumption Last Updated on first-open and after incremental page-by is a resolved localized template on the leaf .report-footer__right beside row/column counts, not a raw key and without &amp;/&#x2F; HTML-escape artifacts.

```text
playwright-cli --raw eval '() => { const r=document.querySelector(".report-footer__right"); const t=(r&&r.innerText||"").replace(/\s+/g," ").trim(); const h=r&&r.innerHTML||""; return { t, htmlEscapes:/&amp;|&#x2F;/.test(t)||/&amp;|&#x2F;/.test(h), looksLikeRawKey:/mstr\.|nls\.|\{0\}/.test(t) }; }'
# first-open: '4 Rows, 1 Columns (Last Updated: MM/DD/YYYY h:mm:ss PM)'
# after page-by: same shape, stamp advances, looksLikeRawKey false, htmlEscapes false
```

Evidence: scenario-15 first-open of RPT_LIB_NORMAL QA-BCDA8653-Category-Revenue: leaf .report-footer__right '4 Rows, 1 Columns (Last Updated: 08/19/2026 6:55:38 PM)', looksLikeRawKey false, htmlEscapes false (innerText and innerHTML both lack &amp;/&#x2F;), breadcrumb Shared Reports. After page-by Year Total->2021 on RPT_LIB_PAGED subtotals_pageby_biweb the SAME leaf shape remained: '204 Rows, 2 Columns (Last Updated: 08/19/2026 6:58:55 PM)', parsed label 'Last Updated', stamp MM/DD/YYYY h:mm:ss AM/PM, looksLikeRawKey false, htmlEscapes false, rightIsLeaf true. Stamp advanced from first paged open 6:57:52 PM.
## A second Library tab of the same subset report can surface the React Server Error dialog (title Library | Login, no login form). Dismiss OK, wait, retry from a healthy tab; do not treat it as logout.

```text
const ok=[...document.querySelectorAll('.mstrd-ActionLinkContainer')].find(e=>(e.innerText||'').trim()==='OK');
ok && ok.setAttribute('data-qa-ok','1');
playwright-cli click '[data-qa-ok="1"]'
# wait 8-10s; if still empty, tab-select a Global Search tab that still has navbar-search-input and retry the search-open once. Do NOT reload. Title 'Library | Login' plus loginForm:false is this error, not a real login wall.
```

Evidence: While tab 3 still held a live subset-report consumption instance (CDECB1F1A74CC0DBF66DE1960E0D096C), a committed-search reopen opened tab 4 titled 'Library | Login' with no #loginForm. Body: 'Server Error Sorry, an error has occurred. OK Send Email'. OK is .mstrd-ActionLinkContainer with text OK (not .mstrmojo-Button). Dismiss + 10s left 'Page 1 of 0' empty. Retry from a still-authed Global Search tab succeeded and showed the prompt. Did not reload. Did not close leftover tabs.
## Library consumption Last Updated on leaf .report-footer__right follows Playwright contextOptions.timezoneId set at session open, not a stored Figma or Webstation clock.

```text
cat > "$SCRATCH/pw-ny.json" <<'EOF'
{
  "browser": {
    "contextOptions": { "ignoreHTTPSErrors": true, "viewport": { "width": 1680, "height": 1050 }, "timezoneId": "America/New_York" },
    "launchOptions": { "channel": "chrome", "args": ["--ignore-certificate-errors"] }
  }
}
EOF
unset TMPDIR
playwright-cli -s=qa-s19-ny --config="$SCRATCH/pw-ny.json" open
playwright-cli --raw eval '() => ({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, footer: (document.querySelector(".report-footer__right")||{}).innerText })'
# tz America/New_York; footer Last Updated MM/DD/YYYY h:mm:ss AM. Repeat with timezoneId Asia/Tokyo for PM JST.
```

Evidence: Fresh playwright-cli sessions opened with private configs (ignoreHTTPSErrors true, viewport 1680x1050, timezoneId America/New_York then Asia/Tokyo). Intl timezone matched the config. RPT_LIB_NORMAL QA-BCDA8653-Category-Revenue consumption footer .report-footer__right was '4 Rows, 1 Columns (Last Updated: 08/19/2026 6:58:28 AM)' in NY (nowLocal 8/19/2026, 7:00:05 AM, tz America/New_York) then '4 Rows, 1 Columns (Last Updated: 08/19/2026 8:02:52 PM)' in Tokyo (nowLocal 8/19/2026, 8:03:28 PM, tz Asia/Tokyo). Shared Reports breadcrumb visible both times. Stamps are not Figma 3/18/2026 5:39:54 PM or Webstation 09/07/26 04:27:12. Tokyo wall clock is ~13h ahead of NY (EDT vs JST).
## Subset-report Last Updated is this-open execution clock and jumps on reopen without Re-execute. Probe `.mstrPromptEditor` on every open (see prompt-answering-ui.md); Apply defaults only when that editor is visible.

```text
playwright-cli --raw eval '() => (document.querySelector(".report-footer__right")||{}).innerText'
# first open after Apply defaults => '1 Rows, 2 Columns (Last Updated: 08/19/2026 7:00:11 PM)'
# home + committed search reopen, Apply defaults, do NOT click Re-execute
# => '1 Rows, 2 Columns (Last Updated: 08/19/2026 7:05:02 PM)'  // jumped
# network: POST .../api/model/reports/CDECB1F1A74CC0DBF66DE1960E0D096C/instances => 201
```

Evidence: RPT_LIB_SUBSET inventory subset report CDECB1F1A74CC0DBF66DE1960E0D096C (By yaqzhu). First open showed visible .mstrPromptEditor (Subcategory element list, Selected: Art & Architecture). Apply defaults via div.mstrPromptEditorButtonRun. Leaf .report-footer__right '1 Rows, 2 Columns (Last Updated: 08/19/2026 7:00:11 PM)' at local 7:00:26 PM. Reopen without Re-execute: first new tab hit Server Error (dismissed OK, waited 10s); retry open showed the same prompt. Apply defaults again. Footer jumped to 'Last Updated: 08/19/2026 7:05:02 PM' at local 7:05:16 PM. POST dossiers/instances 201 and model/reports/CDECB.../instances 201. Stamp is this-open clock, not a stable cube-publish time.
## RPT_LIB_SNAPSHOT still does not exist in Library search; snapshot Last Updated vs saved-result-time waits on that Stage 5 object.

```text
playwright-cli fill '[data-feature-id=navbar-search-input]' 'RPT_LIB_SNAPSHOT'
playwright-cli press Enter
# poll title==='Global Search - Library'
playwright-cli --raw eval '() => {
  const rows=[...document.querySelectorAll(".mstrd-GlobalSearchResultListItem")].filter(e=>e.className.trim()==="mstrd-GlobalSearchResultListItem"&&e.offsetHeight>0);
  const exact=rows.filter(e=>((e.querySelector(".mstrd-GlobalSearchResultListItem-link")||{}).textContent||"").trim()==="RPT_LIB_SNAPSHOT");
  return { exactCount: exact.length, shortcut: document.querySelectorAll(".mstrd-QuickSearchShortcutItem").length };
}'
# => exactCount 0. Do NOT substitute a live RPT_LIB_NORMAL re-run.
```

Evidence: Committed navbar search exact name RPT_LIB_SNAPSHOT then Enter: title Global Search - Library, 0 .mstrd-QuickSearchShortcutItem, exact-name rows 0, exists:false. Counts All (137) Reports (100). Visible rows were fuzzy Library/Snapshot hits (Contextual Libk, mdxReport_library, DSH_SnapshotCapable, ...). Did not open RPT_LIB_NORMAL as a substitute. Stage 5 already recorded OPERATION_ABSENT for this object.
## Library consumption a11y tree exposes Last Updated as a nameless generic beside Path navigation; Pause/Resume/Data Retrieval Paused never appear because those controls do not mount.

```text
playwright-cli --raw snapshot
# toolbar: button 'Re-Execute' — no button 'Pause' / 'Resume'
# footer: navigation 'Path' + generic: '4 Rows, 1 Columns (Last Updated: MM/DD/YYYY h:mm:ss PM)'
# DOM oracle: .report-footer__right is a leaf text node (children.length===0, role/aria-label/aria-live null)
```

Evidence: playwright-cli --raw snapshot on QA-BCDA8653-Category-Revenue consumption: toolbar buttons Page-by/Bookmarks/Reset/Re-Execute/Undo/Redo/Add to Favorites (no Pause/Resume). Footer: navigation 'Path' with Shared Reports breadcrumb plus generic [ref=e140] '4 Rows, 1 Columns (Last Updated: 08/19/2026 7:16:56 PM)'. Count Pause=0 Resume=0 Data Retrieval=0. DOM leaf .report-footer__right has no role/aria-label/aria-live/tabindex. Last Updated stayed visible; there is no paused-footer a11y state to snapshot.
## Library consumption Last Updated is real text on leaf .report-footer__right and appears in the accessibility snapshot as a generic node with the date-time string; no hover and no image-only graphic. Accessible name is empty; readable text is the oracle.

```text
playwright-cli snapshot --filename=a11y.yml
playwright-cli snapshot ".report-footer__right" --filename=a11y-right.yml
# snapshot line: generic [ref=e140]: "4 Rows, 1 Columns (Last Updated: MM/DD/YYYY h:mm:ss PM)"
playwright-cli --raw eval '() => { const r=document.querySelector(".report-footer__right"); return { text:(r.innerText||"").replace(/\s+/g," ").trim(), leaf:r.children.length===0, ariaLabel:r.getAttribute("aria-label"), imgs:r.querySelectorAll("img,canvas,svg").length }; }'
```

Evidence: scenario-21 accessibility snapshot of RPT_LIB_NORMAL with no pointer hover. playwright-cli snapshot of page, .report-footer, and .report-footer__right all contain generic [ref=e140]: "4 Rows, 1 Columns (Last Updated: 08/19/2026 7:17:16 PM)". DOM: rightIsLeaf true, firstChild nodeType 3, innerHTML is that same string, 0 img/canvas/svg inside .report-footer__right, role/aria-label/aria-live/title all null. The only footer svg is the breadcrumb folder icon. Shared Reports breadcrumb visible.
## Report footer does not trap keyboard focus: breadcrumb spans wrap to Skip to main content. Last Updated on .report-footer__right is not focusable. Natural Tab from navbar can stall in .ag-root, so reach the footer by focusing a crumb.

```text
playwright-cli --raw eval '() => { const c=[...document.querySelectorAll(".mstrd-FolderBreadcrumbFooter__clickable")]; c[0]&&c[0].focus(); }'; playwright-cli press Tab; playwright-cli press Tab; playwright-cli press Tab; playwright-cli --raw eval '() => ({ label:(document.activeElement.getAttribute("aria-label")||""), inFooter:!!document.activeElement.closest(".report-footer") })'
```

Evidence: Tab from Skip to Main through navbar entered Visualization 1 panel then .ag-root and stayed on .ag-root for 16 further Tabs (grid swallows Tab). Footer left crumbs .mstrd-FolderBreadcrumbFooter__clickable (tabindex=0) are in tab order: MicroStrategy Tutorial -> Shared Reports -> BCDA-8653 -> .mstrd-SkipToMainButton. Focusing the first crumb then Tab left the footer after 3 keys (trappedInFooter false). .report-footer__right never received focus (no tabindex). Consumption navbar has no navbar-search-input, so focusing that selector times out.
## Library Last Updated analytics/Pendo tracking is not verifiable without approved event names or an explicit no-tracking decision; do not invent names and do not attach fixture values to window.telemetry.

```text
playwright-cli --raw eval '() => ({ pendoType: typeof window.pendo, telemetryType: typeof window.telemetry, analyticsScripts: [...document.querySelectorAll("script[src]")].map(s => s.src).filter(s => /pendo|analytics|segment|mixpanel|amplitude/i.test(s)) })'
# => { pendoType:"undefined", telemetryType:"object", analyticsScripts:[] }
# Do not invent Last Updated event names. Do not dump telemetry.recordsBuffer. Do not attach report/filter/recipient/cell values. Record that analytics tracking is not verified.
```

Evidence: scenario-29 on qa-an earlier run-w5 at Library /app Home. window.pendo was undefined, document script[src] matching pendo|analytics|segment|mixpanel|amplitude was []. window.telemetry existed as an object with keys winId, recordsBuffer, enabledProjects, isTelemetrySettingFetched, isStarted, isDBInited, isPageFetched. No approved Last Updated Pendo/analytics event names and no explicit no-tracking decision were in the scenario or strategy-test topics. Did not invent event names. Did not dump telemetry.recordsBuffer. Did not open RPT_LIB_NORMAL or any other fixture. Did not attach report, filter, recipient, or cell values to a tracker.
## Library report consumption footer oracle is the leaf .report-footer__right holding live row/column counts plus Last Updated. Ignore Figma example '43 Rows, 4 Columns' and any green NEW overlay — those are annotations, not timestamp oracles.

```text
playwright-cli --raw eval '() => { const right = document.querySelector(".report-footer__right"); const t = (right && right.innerText || "").replace(/\s+/g, " ").trim(); return { status: t, rightIsLeaf: !!(right && right.children.length === 0), figma43x4: /43\s+Rows?,\s*4\s+Columns?/i.test(t), hasLastUpdated: /Last Updated/i.test(t) }; }'
```

Evidence: RPT_LIB_NORMAL QA-BCDA8653-Category-Revenue consumption on qa-an earlier run-w4: .report-wrapper.consumption-mode, 8 .ag-cell, leaf .report-footer__right innerText '4 Rows, 1 Columns (Last Updated: 08/19/2026 7:40:53 PM)' at nowLocal 8/19/2026, 7:42:21 PM Asia/Shanghai. rightIsLeaf true, no role/aria. Breadcrumb 'MicroStrategy Tutorial > Shared Reports > BCDA-8653'. DOM/body had no Figma '43 Rows, 4 Columns' and no visible green NEW overlay. Live counts differ from the Figma example; the product Last Updated text is the oracle.
## Library report consumption Last Updated lives on the leaf .report-footer__right together with row/column counts; at the standard 1680x1050 desktop size the stamp is fully visible and is not clipped into an empty control.

```text
playwright-cli --raw eval '() => { const right = document.querySelector(".report-footer__right"); const r = right && right.getBoundingClientRect(); return { status: right && (right.innerText||"").replace(/\s+/g," ").trim(), rightIsLeaf: !!(right && right.children.length === 0), box: r && {y:Math.round(r.y), h:Math.round(r.height), bottom:Math.round(r.bottom)}, vw: innerWidth, vh: innerHeight }; }'
```

Evidence: On RPT_LIB_NORMAL consumption at viewport 1680x1050, footer.report-footer sat at y=1019 h=31 (flush with window bottom 1050). Left .mstrd-FolderBreadcrumbFooter text 'MicroStrategy Tutorial > Shared Reports > BCDA-8653'. Right leaf .report-footer__right x=1275 w=385 h=18 children=0, overflow visible, opacity 1, innerText '4 Rows, 1 Columns (Last Updated: 08/19/2026 7:41:54 PM)'. clippedEmpty false. Full-window screenshot 002 and footer crop 003 show the stamp not clipped into an empty control. Last Updated already present on first open so navbar-reexecute was not clicked.
## Reopen a saved object from Library home type-ahead — do not press Enter
## Library item-info Recommendations panel Add description is [data-feature-id=library-item-info-edit-description] with class icon-add_description and aria-label Add description; do not click sibling aria-label=Edit (icon-info_edit) which opens Authoring.

```text
playwright-cli click '[data-feature-id=library-item-info-toggle]'; playwright-cli click '[data-feature-id=library-item-info-edit-description]'; // NOT [aria-label=Edit]
```

Evidence: Opened [data-feature-id=library-item-info-toggle] on CubeReport from Global Search My Library tab. Panel class mstrd-RecommendationsMainInfo showed path Shared Reports > 02_Users > xuyin > report and an Add description control. Edit is a separate icon-info_edit control.
## Library Home description editor is a native textarea plus save/cancel feature-ids; it does not open Authoring.

```text
playwright-cli click '[data-feature-id=library-item-info-edit-description]'; playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'text'; playwright-cli click '[data-feature-id=library-item-info-save-description]'
```

Evidence: On Library Home Recommendations panel, clicked Add description. A textarea.mstrd-RecommendationsMainInfo-descriptionInput (aria-label Edit description) appeared with Save [data-feature-id=library-item-info-save-description] and Cancel [data-feature-id=library-item-info-cancel-description]. Native fill worked. URL stayed on /MicroStrategyLibrary/app.
## Library Home description textarea is React-controlled; assigning .value does not clear it. Use playwright fill or select-all + Backspace before Save.

```text
playwright-cli click '[data-feature-id=library-item-info-edit-description]'; playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' ''; playwright-cli press Meta+a; playwright-cli press Backspace; playwright-cli click '[data-feature-id=library-item-info-save-description]'
```

Evidence: Clearing textarea.mstrd-RecommendationsMainInfo-descriptionInput via ta.value='' + input/change events left React state unchanged; Save persisted the previous description. playwright-cli fill '' then Meta+a and Backspace, then Save, restored the empty Add description state.
## Scrolling Library Home's ReactVirtualized grid unmounts the item-info description editor and silently drops an unsaved draft — no save/discard dialog.

```text
playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'draft'; /* do not click save */ document.querySelector('.ReactVirtualized__Grid').scrollTop=500; /* textarea gone, no dialog */; playwright-cli click '[aria-label="Open info window for AllVizTest Dashboard."]'
```

Evidence: CubeReport item-info description editor had an unsaved textarea value 'an earlier run abandoned CubeReport draft' with Save still visible. Setting .ReactVirtualized__Grid.scrollTop from ~24400 to 500 to reach AllVizTest unmounted the CubeReport tile; the textarea disappeared, .mstrd-RecommendationsContainer-dossierShell innerText became empty, and no [role=dialog]/ant-modal/mojoAlert appeared. Reopening AllVizTest then CubeReport item-info showed Add description with no draft leak.
## Target the exact CubeReport home tile via aria-label 'Open info window for CubeReport Report.' — a substring match on CubeReport also hits 'Cube Report' / 'Cube Report HH' family tiles.

```text
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'
```

Evidence: At Sort By Name scrollTop ~24750 the grid mounted both 'Cube Report' (with space) and exact 'CubeReport'. The unique info-toggle aria-label for the exact tile is 'Open info window for CubeReport Report.' Clicking that opened .mstrd-RecommendationsContainer-dossierShell titled CubeReport (id 0368EE7E4A40D6122366C5B0B6A5025A) without navigating to /edit.
## A failed item-info description persist exits edit mode and shows an Application Error, but does not roll the panel text back to the prior description.

```text
playwright-cli click '[data-feature-id=library-item-info-save-description]'; playwright-cli --raw eval '() => ({desc: document.querySelector(".mstrd-RecommendationsMainInfo-description").innerText, dialog: !!document.querySelector(".mstrd-MessageBox")})'
```

Evidence: After PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 was fulfilled as HTTP 500, .mstrd-MessageBox showed Application Error / Internal Server Error. Dismissing OK left .mstrd-RecommendationsMainInfo-description text an earlier run CubeReport persist-fail, edit mode closed (no textarea/save), and edit-description aria-label=Edit description instead of Add description.
## Global Search item-info toggles omit the type suffix that Library Home tiles include in aria-label.

```text
playwright-cli click '[data-feature-id=library-search-mylibrary-tab]'; playwright-cli click '[aria-label="Open info window for CubeReport."]'
```

Evidence: Global Search My Library tab for CubeReport exposed [aria-label="Open info window for CubeReport."] (no type suffix). Home-grid docs use Open info window for CubeReport Report. Clicking the Global Search toggle opened .mstrd-RecommendationsContainer-main without navigating to /edit.
## A Library Global Search Server Error overlay can swallow OK and block all clicks until a fresh goto /MicroStrategyLibrary/app; do not treat the empty My Library (0) as a missing shortcut.

```text
playwright-cli goto 'https://<host>/MicroStrategyLibrary/app'; sleep 10; playwright-cli --raw eval '() => ({dialog: !!document.querySelector(".mstrd-MessageBox"), infos: document.querySelectorAll("[data-feature-id=library-item-info-toggle]").length})'
```

Evidence: After the injected PUT 500 and a later goto /app, the first CubeReport Global Search showed .mstrd-MessageBox Server Error Sorry, an error has occurred with .mstrd-MessageBox-overlay intercepting every click (search input, My Library tab, Home). GET /api/sessions/userInfo had returned 503. JS click on OK reported clicked:true but the dialog stayed; force-click on .mstrd-ActionLinkContainer-text also left remaining=1. A second goto /app cleared it; a later search returned All (10) / My Library (1) with no dialog.
## navbar-go-to-home is duplicated on Global Search (logo link + back icon); scope to a[data-feature-id=navbar-go-to-home] or dismiss .mstrd-MessageBox first.

```text
playwright-cli click 'a[data-feature-id="navbar-go-to-home"]'
```

Evidence: playwright-cli click '[data-feature-id=navbar-go-to-home]' failed with strict mode violation: 2 elements (a.mstrd-LibraryNavItem-link and div.icon-back-lib), both aria-label Go to your Library home. Clicking the unique a[data-feature-id=navbar-go-to-home] still timed out when .mstrd-MessageBox-overlay was present.
## Browse Folders description add/edit is opened from More options via [data-feature-id=library-item-info-edit-description]; do not wait for a stable panel .icon-edit_description.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'
playwright-cli click '[data-feature-id=library-item-info-edit-description]'
playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'text'
playwright-cli click '[data-feature-id=library-item-info-save-description]'
# restore empty: fill '' ; press Meta+a ; press Backspace ; save
# oracle: .ag-cell[col-id=description] on the selected .ag-row
```

Evidence: On Browse Folders item-info for BCDA-7755-AutoStyle and ABAInsight, description add/edit was never a stable panel icon. Empty objects: More options listed Add description. After save, .icon-edit_description flashed on the panel then vanished on reopen; More options listed Edit description. Both share [data-feature-id=library-item-info-edit-description]. Grid .ag-cell[col-id=description] updated without folder reload. Clearing used fill '' + Meta+a + Backspace then save.
## Browse Folders item-info silently drops an unsaved description draft when another folder-grid item is selected — no save/discard dialog, no leak to the next object, and the original description is unchanged.

```text
playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'draft'; /* do not save */
playwright-cli --raw eval '() => document.querySelector("[aria-label=\"Open info window for BCDA-7755-AutoStyle.\"]").click()'
# => no dialog; AutoStyle has no textarea and no draft text; CubeReport reopened still Add description
```

Evidence: On Browse Folders item-info for CubeReport, filled textarea.mstrd-RecommendationsMainInfo-descriptionInput with 'an earlier run CubeReport folder abandoned' and left Save visible. Clicked BCDA-7755-AutoStyle name cell then [aria-label='Open info window for BCDA-7755-AutoStyle.']. No [role=dialog]/ant-modal/mstrd-MessageBox/mojoAlert. AutoStyle panel title BCDA-7755-AutoStyle, desc null, no textarea, edit-description aria-label Add description, gridDesc empty, draftLeak false. Reselecting CubeReport: desc null, no textarea, Add description, gridDesc empty, bodyHasDraft false.
## Browse Folders item-info toggles omit the type suffix; target the exact aria-label so BCDA-7755-AutoStyle is not confused with AutoStyle2/AutoStyle3.

```text
playwright-cli --raw eval '() => document.querySelector("[aria-label=\"Open info window for BCDA-7755-AutoStyle.\"]").click()'
# NOT [aria-label*=AutoStyle] — that also hits AutoStyle2 and AutoStyle3---
```

Evidence: Browse Folders report grid mounted CubeReport, BCDA-7755-AutoStyle, BCDA-7755-AutoStyle2, and BCDA-7755-AutoStyle3---. Info toggles use aria-label 'Open info window for <exactName>.' with no type suffix. A substring selector for AutoStyle also matches AutoStyle2/3. JS click on the exact aria-label opened the named object's item-info (id 89C5EAC64C458DDA0CEA8CBFCE56094C) even when getBoundingClientRect was 0x0.
## A failed Browse Folders description persist exits edit mode and shows Application Error; the item-info panel keeps the optimistic text while the folder-grid Description column stays at the prior value.

```text
playwright-cli click '[data-feature-id=library-item-info-save-description]'; playwright-cli --raw eval '() => ({desc: (document.querySelector(".mstrd-RecommendationsMainInfo-description")||{}).innerText, grid: (([...document.querySelectorAll(".ag-row")].find(r=>((r.querySelector(".ag-cell[col-id=name],.ag-cell[col-id=n]")||{}).innerText||"").trim()==="CubeReport")||{}).querySelector(".ag-cell[col-id=description]")||{}).innerText, dialog: !!document.querySelector(".mstrd-MessageBox")})'
```

Evidence: After PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 returned 500, .mstrd-MessageBox showed Application Error / Internal Server Error. Edit mode exited (no textarea/save). After OK, .mstrd-RecommendationsMainInfo-description stayed 'an earlier run CubeReport folder persist-fail' and edit-description aria-label became Edit description, but selected .ag-row CubeReport .ag-cell[col-id=description] stayed empty.
## Reselecting another folder-grid item then CubeReport refetches item-info from the server and drops the optimistic persist-fail description.

```text
document.querySelector('[aria-label="Open info window for BCDA-7755-AutoStyle."]').click(); document.querySelector('[aria-label="Open info window for CubeReport."]').click();
```

Evidence: After the injected 500 left CubeReport item-info showing 'an earlier run CubeReport folder persist-fail', clicking Open info window for BCDA-7755-AutoStyle then Open info window for CubeReport. cleared the optimistic text: desc null, aria-label Add description, failText false, gridDesc empty. No restore save was needed.
## Library Home item-info has no More options kebab; Add/Edit description is the panel descEditBtn, and the info icon is a toggle.

```text
playwright-cli click '[aria-label="Open info window for BCDA-7755-AutoStyle Report."]'; /* if panel already open this CLOSES it — click again */; playwright-cli click '[data-feature-id=library-item-info-edit-description]'; /* NOT [aria-label=Edit] */
```

Evidence: On Library Home item-info for BCDA-7755-AutoStyle, library-item-info-context-menu-trigger was absent. Add description was [data-feature-id=library-item-info-edit-description] with class mstrd-RecommendationsMainInfo-descEditBtn icon-add_description. Sibling aria-label=Edit class icon-info_edit is Authoring. After save the same fid flipped aria-label to Edit description. A second click on the tile info toggle closed the panel (toggle).
## Escape in the Library Home description editor cancels the draft and can retarget the selected Home tile via the virtualized grid.

```text
# dismiss tooltip without Escape: playwright-cli hover '.mstrd-RecommendationsMainInfo-name'
```

Evidence: With AutoStyle item-info description textarea open, playwright-cli press Escape dismissed the editor (textarea gone) and the virtualized Home grid jumped from scrollTop ~16748 (BCDA-7755-AutoStyle) to ~10910, selecting ABAInsight item-info instead. Do not use Escape to dismiss ant-tooltip while the description editor is open.
## Library Home description tests must be in Grid View; List View has no ReactVirtualized tile grid. Switch via [data-feature-id=navbar-tile-view].

```text
playwright-cli click '[data-feature-id=navbar-tile-view]'
```

Evidence: After leftover Browse Folders, Home was in List View: .ReactVirtualized__Grid was absent and .mstrd-DossiersListAGGridList was mounted. playwright-cli click '[data-feature-id=navbar-tile-view]' (aria-label Grid View) remounted .ReactVirtualized__Grid (scrollHeight ~122112) with tiles including BCDA-7755-AutoStyle. data-feature-id is navbar-tile-view, not navbar-grid-view.
## Library Home item-info toggle requires a Playwright click on the exact aria-label; a DOM element.click() is a silent no-op.

```text
playwright-cli click '[aria-label="Open info window for BCDA-7755-AutoStyle Report."]'
```

Evidence: On Library Home Grid View, element.click() on [aria-label='Open info window for BCDA-7755-AutoStyle Report.'] returned clicked:true with a 32x32 rect, but .mstrd-RecommendationsMainInfo did not mount. playwright-cli click on the same exact aria-label opened the panel (title BCDA-7755-AutoStyle, data-feature-id=library-item-info-edit-description aria-label Add description). JS click is a silent no-op on Home tiles.
## Browse Folders AllVizTest info toggle must use the exact aria-label Open info window for AllVizTest. so sibling AllVizTest - weilin / AllVizTest_Tyin_* are not selected.

```text
document.querySelector('[aria-label="Open info window for AllVizTest."]').click()
```

Evidence: xuyin folder grid mounted AllVizTest_Tyin_ApplyImpact_AutoNarrative, AllVizTest - weilin, and exact AllVizTest. Info toggles are Open info window for <exactName>. with no type suffix. JS click on [aria-label="Open info window for AllVizTest."] opened the Dashboard id 26A1DCAB854EF6EB1DF573BC5667AD82 without Authoring.
## Browse Folders description add/edit: playwright-cli click on [data-feature-id=library-item-info-edit-description] fails actionability (not visible); JS click the same node immediately after opening More options works.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'
sleep 1
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=library-item-info-edit-description]").click()'
playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'text'
playwright-cli click '[data-feature-id=library-item-info-save-description]'
```

Evidence: Browse Folders item-info More options listed Add description with data-feature-id=library-item-info-edit-description. playwright-cli click timed out: locator resolved but 'element is not visible'. Immediate JS el.click() after opening the kebab opened textarea.mstrd-RecommendationsMainInfo-descriptionInput. Clicking sibling aria-label=Edit (icon-info_edit) was not used; Authoring stayed closed (/edit absent).
## After a Browse Folders description exists, library-item-info-edit-description matches the hidden panel descEditBtn; click the visible More options menuitem 'Edit description' immediately.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'
# then immediately, no extra sleep:
playwright-cli --raw eval '() => { const t=[...document.querySelectorAll("[role=menuitem]")].find(e=>{const r=e.getBoundingClientRect(); const x=(e.innerText||"").trim(); return r.width>10 && (x==="Edit description"||x==="Add description");}); if(!t) return {err:"no item"}; t.click(); return {clicked:true,text:t.innerText.trim()}; }'
# NOT playwright-cli click '[data-feature-id=library-item-info-edit-description]' after save (hidden panel btn)
# NOT menuitem text 'Edit' (Authoring)
```

Evidence: After saving BCDA-7755-AutoStyle description, More options listed Edit description. playwright-cli click '[data-feature-id=library-item-info-edit-description]' timed out: locator resolved to the panel .mstrd-RecommendationsMainInfo-descEditBtn.icon-edit_description which is not visible (0x0). The open ant dropdown's [role=menuitem] text 'Edit description' is a separate li (fid null on the li; nested button may carry the fid). JS-clicking that visible menuitem immediately opened textarea.mstrd-RecommendationsMainInfo-descriptionInput without navigating to /edit. A 1s delay before playwright click let the dropdown close and the tagged li became not visible. Do not click the sibling menuitem labelled exactly 'Edit' (Authoring).
## Browse Folders row info toggle is 0x0 until you hover the visible favorite icon; name-cell hover is intercepted by the Open overlay.

```text
playwright-cli hover '[data-feature-id=library-item-info-favorite]'  # on the target row
playwright-cli click '[aria-label="Open info window for BCDA-7755-AutoStyle."]'
# NOT hover/click the name cell: a[data-feature-id=library-item-open] intercepts
# NOT [aria-label=Edit] / library-item-info-authoring-enter (opens Authoring)
```

Evidence: Browse Folders report grid row BCDA-7755-AutoStyle: [data-feature-id=library-item-info-toggle] aria-label Open info window for BCDA-7755-AutoStyle. had getBoundingClientRect 0x0. playwright-cli hover on the name cell timed out because a[data-feature-id=library-item-open] overlay intercepts pointer events. Hovering the visible [data-feature-id=library-item-info-favorite] (38x45) revealed the info toggle at 42x50; playwright-cli click on the exact aria-label then opened item-info. Same hover-then-click worked for ABAInsight. Authoring [data-feature-id=library-item-info-authoring-enter] aria-label Edit stayed unclicked; URL remained /app.
## Library Home item-info description textarea has no maxlength; Save stays enabled at exactly 250 characters for both Report and Dashboard, and the 250-char value persists across item-info close/reopen.

```text
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; playwright-cli click '[data-feature-id=library-item-info-edit-description]'; playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' "$(python3 -c 'print("d"*250)')"; playwright-cli --raw eval '() => ({len: document.querySelector("textarea.mstrd-RecommendationsMainInfo-descriptionInput").value.length, saveDisabled: document.querySelector("[data-feature-id=library-item-info-save-description]").disabled})'; playwright-cli click '[data-feature-id=library-item-info-save-description]'
```

Evidence: Library Home item-info on CubeReport Report and AllVizTest Dashboard. textarea.mstrd-RecommendationsMainInfo-descriptionInput getAttribute('maxlength') was null. After playwright-cli fill of exactly 250 letter-d characters, Save [data-feature-id=library-item-info-save-description] had disabled=false, aria-disabled=null, pointer-events=auto, opacity=1. After save, close/reopen of the exact info toggle showed .mstrd-RecommendationsMainInfo-description innerText length 250 all-d. URL stayed on /MicroStrategyLibrary/app (Authoring closed). Restore used fill '' + Meta+a + Backspace then Save, returning aria-label Add description.
## Library Home description editor does not reject 251 characters: no maxlength, string 7476 is not shown, and Save stays enabled for Report and Dashboard.

```text
playwright-cli click '[data-feature-id=library-item-info-edit-description]'; playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' "$(python3 -c 'print("d"*251)')"; playwright-cli --raw eval '() => ({len: document.querySelector("textarea.mstrd-RecommendationsMainInfo-descriptionInput").value.length, savePe: getComputedStyle(document.querySelector("[data-feature-id=library-item-info-save-description]")).pointerEvents, has7476: /7476/.test(document.querySelector(".mstrd-RecommendationsMainInfo").innerText)})'; playwright-cli click '[data-feature-id=library-item-info-cancel-description]'
```

Evidence: Library Home item-info on CubeReport Report and AllVizTest Dashboard. After playwright-cli fill of 251 letter-d characters into textarea.mstrd-RecommendationsMainInfo-descriptionInput, getAttribute('maxlength') was null, ta.value.length was 251, [data-feature-id=library-item-info-save-description] remained a DIV role=button with aria-disabled=null, pointer-events=auto, opacity=1 and no disabled class, and neither .mstrd-RecommendationsMainInfo innerText nor visible leaves contained 7476. Cancel via library-item-info-cancel-description restored Add description with no persist. Authoring stayed closed (/MicroStrategyLibrary/app).
## Browse Folders item-info Add/Edit description: Playwright getByRole('menuitem') after More options is reliable; a delayed JS click on [role=menuitem] can report success without opening the textarea.

```text
await page.locator('[data-feature-id=library-item-info-context-menu-trigger]').click();
const item = page.getByRole('menuitem', { name: /^Add description$|^Edit description$/ });
await item.first().waitFor({ state: 'visible', timeout: 3000 });
await item.first().click();
# then fill textarea.mstrd-RecommendationsMainInfo-descriptionInput and click [data-feature-id=library-item-info-save-description]
# NOT a 200ms-delayed JS click on [role=menuitem] after kebab click — that returned clicked:true without mounting the textarea
# NOT sibling menuitem text 'Edit' (Authoring)
```

Evidence: On Browse Folders item-info for DOC_BaseReport, Playwright locator click of library-item-info-context-menu-trigger plus a 200ms wait then document.querySelectorAll('[role=menuitem]') JS click reported clicked:true text Add description but textarea.mstrd-RecommendationsMainInfo-descriptionInput never mounted (ta:false after 2s). Immediate Playwright getByRole('menuitem', { name: /^Add description$|^Edit description$/ }).waitFor({state:'visible'}) then click opened the textarea (ta:1) without navigating to /edit.
## Intelligent Cube info is mstrd-DatasetInfoWindow (model preview), not Recommendations item-info; its kebab has no Add/Edit description.

```text
# Cube/Data info: .mstrd-DatasetInfoWindow with [data-feature-id=library-item-context-menu-trigger]
# Visible menuitems: Open, Open in New Tab, Add to Library, Favorite, New Group, Move to Group, Get Info, Share, Manage Access, Certify
# NOT library-item-info-edit-description / textarea.mstrd-RecommendationsMainInfo-descriptionInput
# NOT sibling aria-label=Edit (Authoring) — do not click it if it appears on other object types
```

Evidence: Global Search Data tab Open info window for New Cube. expanded an in-flow mstrd-DatasetInfoWindow (Overview / Dependent Objects) with id A5CB38802141F6973192AE985AB1D11C and path Shared Reports > 02_Users > xuyin. .mstrd-RecommendationsMainInfo and textarea.mstrd-RecommendationsMainInfo-descriptionInput were absent; [data-feature-id=library-item-info-edit-description] was absent. More options used library-item-context-menu-trigger (not library-item-info-context-menu-trigger) and listed Open, Open in New Tab, Add to Library, Favorite, New Group, Move to Group, Get Info, Share, Manage Access, Certify — no Add description / Edit description. Get Info left the same DatasetInfoWindow. URL stayed /MicroStrategyLibrary/app (no /edit).
## Cube DatasetInfoWindow Overview hosts a Mosaic model-preview panel that 400s dataModels/*/dataSources because the object is not a Mosaic model.

```text
# After Open info / Get Info on an Intelligent Cube, expect:
# GET /api/model/dataModels/<cubeId>/dataSources -> 400 code 8004e457 'Given object is not a Mosaic model.'
# Console: Failed to get model data sources ... from shared-model-preview-panel.js
# Do not treat this 400 as a failed description save or a missing object; the DatasetInfoWindow Overview still paints.
```

Evidence: Opening DatasetInfoWindow on Intelligent Cube New Cube (A5CB38802141F6973192AE985AB1D11C) produced network 400 on GET /api/model/dataModels/A5CB38802141F6973192AE985AB1D11C/dataSources and console error Failed to get model data sources {statusCode: 400, code: 8004e457, message: Given object 'A5CB38802141F6973192AE985AB1D11C' is not a Mosaic model.}. A sibling 400 for DBC25BC12442BE1FEDFD3F950510B724 appeared in the same window. The Overview panel still rendered (path, id, Category attribute). This is console/network noise from the Mosaic preview host, not a missing cube.
## Browse Folders Filter rows have no favorite icon, so the hover-favorite recipe cannot reveal the 0x0 info toggle; JS click on the exact Open info window aria-label still opens item-info.

```text
document.querySelector('[aria-label="Open info window for FLT_BCIN8324_CatBooks."]').click();
# Filter rows: [data-feature-id=library-item-info-favorite] is absent
# NOT hover name cell (library-item-open intercepts)
# NOT [aria-label=Edit] / library-item-info-authoring-enter (opens Authoring)
```

Evidence: Browse Folders grid row FLT_BCIN8324_CatBooks (Type Filter, object id 393B455FDB49AF5A449B32920A8AAA08): [data-feature-id=library-item-info-favorite] was absent (fav=null). Info toggle [aria-label='Open info window for FLT_BCIN8324_CatBooks.'] existed at 0x0. JS element.click() on that exact aria-label mounted .mstrd-RecommendationsMainInfo titled FLT_BCIN8324_CatBooks without navigating to /edit. Sibling aria-label=Edit (library-item-info-authoring-enter) was present and was not clicked.
## Library Filter item-info Add/Edit description is the visible panel descEditBtn; More options does not list those items (unlike Report/Document).

```text
playwright-cli click '[data-feature-id=library-item-info-edit-description]'
playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'text'
playwright-cli click '[data-feature-id=library-item-info-save-description]'
# Filter More options after a description exists: Delete, Create Shortcut — no Add/Edit description menuitem
# NOT getByRole('menuitem') Add/Edit description on Filters
# NOT sibling aria-label=Edit (Authoring)
```

Evidence: On Browse Folders item-info for Filter FLT_BCIN8324_CatBooks, [data-feature-id=library-item-info-edit-description] was a visible 28x28 panel btn (icon-add_description then icon-edit_description). playwright-cli click on that fid opened textarea.mstrd-RecommendationsMainInfo-descriptionInput both for Add and Edit. After a description existed, clicking library-item-info-context-menu-trigger listed only Delete and Create Shortcut; getByRole('menuitem', { name: /^Add description$|^Edit description$/ }) matched nothing. Escape closed the kebab; the panel Edit description click then opened the textarea. Authoring stayed closed (/edit absent). Sibling aria-label=Edit was never clicked.
## Folder Browsing Rename is More options menuitem library-item-info-rename, which edits the grid-row inline input.mstr-rc-input in .mstrd-DossierItemRow-folderObjectRename and commits on Enter — not the Home title pencil.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'; playwright-cli click "getByRole('menuitem', { name: /^Rename$/ })"; playwright-cli fill '.mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input' 'CubeReport-BCED5250-folder'; playwright-cli press Enter
```

Evidence: Browse Folders item-info on CubeReport (oid 0368EE7E4A40D6122366C5B0B6A5025A) at Shared Reports/02_Users/xuyin/report. Panel title is .mstrd-RecommendationsMainInfo-name (no library-item-info-rename pencil). More options [data-feature-id=library-item-info-context-menu-trigger] listed Rename as [role=menuitem] data-feature-id=library-item-info-rename. Clicking that menuitem (not sibling Edit/library-item-info-authoring-enter) opened inline grid rename input.mstr-rc-input inside .mstrd-DossierItemRow-folderObjectRename. playwright-cli fill then Enter committed CubeReport-BCED5250-folder; grid name updated; URL stayed /app.
## Library Home inline Rename is the visible title pencil [data-feature-id=library-item-info-rename] on Home item-info; commit with .mstrd-RecommendationsMainInfo-nameInput + [data-feature-id=library-item-info-save-name], not the Folder Browsing kebab.

```text
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; playwright-cli click '[data-feature-id=library-item-info-rename]'; playwright-cli fill '.mstrd-RecommendationsMainInfo-nameInput' 'CubeReport-BCED5250-shortcut'; playwright-cli click '[data-feature-id=library-item-info-save-name]'
```

Evidence: On Library Home item-info for CubeReport (oid 0368EE7E4A40D6122366C5B0B6A5025A), a visible 14x14 title pencil [data-feature-id=library-item-info-rename] aria-label=Rename (class mstrd-RecommendationsMainInfo-nameEditBtn) opened input.mstrd-RecommendationsMainInfo-nameInput. Fill CubeReport-BCED5250-shortcut then click [data-feature-id=library-item-info-save-name] (aria-label Save, class mstrd-RecommendationsMainInfo-nameSaveBtn) committed the Home shortcut name. URL stayed /MicroStrategyLibrary/app with no /edit. Sibling aria-label=Edit / library-item-info-authoring-enter was not clicked. Folder Browsing item-info for the same oid has no title pencil (rename:null); its Rename is the More options menuitem.
## A single Library report exposes exactly one Rename entry point per surface: Home uses the title pencil, Folder Browsing uses the More options menuitem; the other control is absent on that surface.

```text
/* Home */ document.querySelector('[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn'); document.querySelectorAll('[data-feature-id=library-item-info-context-menu-trigger]').length === 0;
/* Folder */ playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'; [...document.querySelectorAll('[role=menuitem]')].find(e=>e.querySelector('[data-feature-id=library-item-info-rename]')); /* do not click — inspect only */ document.querySelectorAll('.mstrd-RecommendationsMainInfo-nameEditBtn').length === 0;
```

Evidence: Library Home item-info for CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A showed a visible 14x14 title pencil [data-feature-id=library-item-info-rename].class=mstrd-RecommendationsMainInfo-nameEditBtn and zero [data-feature-id=library-item-info-context-menu-trigger] nodes. Folder Browsing item-info for the same oid at Shared Reports/02_Users/xuyin/report had no nameEditBtn and a visible More options trigger; opening it listed menuitem Rename whose child is [data-feature-id=library-item-info-rename]. Rename was not committed. Screenshots 002 and 006.
## Browse Folders CubeReport info toggle stays 0x0 until the name cell is scrolled into view and that row's favorite is hovered; unscoped favorite hover is a strict-mode miss and off-screen coordinates do not reveal the toggle.

```text
const cell=[...document.querySelectorAll('.ag-cell[col-id=name]')].find(e=>e.textContent.trim()==='CubeReport');
cell.scrollIntoView({block:'center'});
const fav=cell.closest('[role=row]').querySelector('[data-feature-id=library-item-info-favorite]');
const r=fav.getBoundingClientRect();
playwright-cli mousemove Math.round(r.x+r.width/2) Math.round(r.y+r.height/2);
playwright-cli click '[aria-label="Open info window for CubeReport."]'
```

Evidence: Browse Folders grid at Shared Reports > 02_Users > xuyin > report listed CubeReport but the row was below the 1400x900 viewport (favorite centre y=1026, vh=900). Unscoped playwright-cli hover '[data-feature-id=library-item-info-favorite]' failed strict mode (18 matches). mousemove to the off-screen favorite left the info toggle at 0x0 and Playwright click of Open info window for CubeReport. timed out as not visible. cell.scrollIntoView({block:'center'}) moved the row to y=519 / favorite y=542 / 38x45 visible; mousemove then revealed the info toggle at 42x50 and Playwright click opened item-info titled CubeReport.
## Library Home item-info Save of an unchanged empty description closes edit mode without issuing PUT /api/objects/{oid}?type=3.

```text
playwright-cli click '[data-feature-id=library-item-info-edit-description]'
playwright-cli --raw eval '() => document.querySelector("textarea.mstrd-RecommendationsMainInfo-descriptionInput").value'
# => ""  (leave unchanged)
playwright-cli click '[data-feature-id=library-item-info-save-description]'
# page.on requestfinished PUT/PATCH/POST to /api/objects/0368EE7E4A40D6122366C5B0B6A5025A => 0 events
# textarea gone; [data-feature-id=library-item-info-edit-description] aria-label=Add description
# NOT sibling aria-label=Edit / library-item-info-authoring-enter
```

Evidence: Library Home CubeReport item-info (oid 0368EE7E4A40D6122366C5B0B6A5025A) opened Add description, textarea.mstrd-RecommendationsMainInfo-descriptionInput value was empty (len 0), then library-item-info-save-description. After save: textarea gone, edit-description aria-label Add description, descText null, URL still /MicroStrategyLibrary/app with no /edit. page.on requestfinished tracker for PUT/PATCH/POST containing that oid recorded 0 events after the pre-save watermark; delayed re-read 6s later still 0. Description left empty; no restore needed.
## playwright-cli network is a shared-session lifetime buffer; historical CubeReport type=3 PUTs from earlier units remain visible and must not be used as this step's persist oracle.

```text
# WRONG for a per-step no-op assert (session-wide, no watermark):
# playwright-cli --raw network | grep 'PUT.*0368EE7E4A40D6122366C5B0B6A5025A?type=3'
# RIGHT: page.on('requestfinished') installed this unit, watermark event count, then act, then read events after watermark.
# Expected no-op: 0 PUT/PATCH/POST containing that oid.
```

Evidence: After an unchanged CubeReport description save, page.on requestfinished (installed this unit, watermark 0) recorded 0 PUT/PATCH/POST to oid 0368EE7E4A40D6122366C5B0B6A5025A. The same shell's playwright-cli network dump still listed five historical [PUT] /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 => [200] at buffer indexes 136,354,401,491,527 of 576. The last 25 buffer lines were library GETs, historyList, searches, dossierPersonalView PUTs, and sessions/lifetime — no type=3 PUT. Treating the CLI dump as this step's persist log would false-fail a true no-op.
## Library Home item-info Save of an unchanged shortcut name closes edit mode without issuing PUT/PATCH/POST /api/objects/{oid}.

```text
playwright-cli click '[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn'
playwright-cli --raw eval '() => document.querySelector(".mstrd-RecommendationsMainInfo-nameInput").value'
# => "CubeReport"  (leave unchanged)
playwright-cli click '[data-feature-id=library-item-info-save-name]'
# page.on requestfinished PUT/PATCH/POST to /api/objects/0368EE7E4A40D6122366C5B0B6A5025A => 0 events
# nameInput gone; title CubeReport; pencil visible; Authoring closed
# NOT sibling aria-label=Edit / library-item-info-authoring-enter
# NOT playwright-cli network (session-lifetime buffer)
```

Evidence: Library Home CubeReport item-info (oid 0368EE7E4A40D6122366C5B0B6A5025A) opened title pencil [data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn; .mstrd-RecommendationsMainInfo-nameInput value was CubeReport (len 10). Clicked [data-feature-id=library-item-info-save-name] without changing the value. After save: nameInput gone, title CubeReport, pencil visible again, URL still /MicroStrategyLibrary/app with no /edit. page.on requestfinished tracker for PUT/PATCH/POST containing that oid recorded 0 events after the pre-save watermark; delayed re-read 6s later still 0. Shortcut name left CubeReport; no restore needed for the unchanged path.
## Library Home item-info empty-description persist is PUT /api/objects/{oid}?type=3 with body {"description":""}; watch that via page.on, not the CLI network buffer.

```text
page.on('requestfinished') filter method PUT/PATCH/POST and url includes oid; after save empty, expect status 200 and postData '{"description":""}'. Then probe: document.querySelector('.mstrd-RecommendationsMainInfo-description') is null and [data-feature-id=library-item-info-edit-description] aria-label is Add description. Reopen: click the exact Home info aria-label twice (toggle close then open).
```

Evidence: After fill '' + Meta+a + Backspace then library-item-info-save-description on BCDA-7755-AutoStyle Home item-info, page.on requestfinished recorded PUT /MicroStrategyLibrary/api/objects/89C5EAC64C458DDA0CEA8CBFCE56094C?type=3 status 200 postData {"description":""}. Panel then had desc node absent, aria-label Add description, icon-add_description. Close+reopen of Open info window for BCDA-7755-AutoStyle Report. (no full reload) still showed Add description and no description text. Authoring stayed closed.
## Library Home item-info Cancel of a filled description draft restores the prior empty Add description and issues no PUT/PATCH/POST /api/objects/{oid}.

```text
playwright-cli click '[data-feature-id=library-item-info-edit-description]'; playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'an earlier run CubeReport cancel-me'; playwright-cli click '[data-feature-id=library-item-info-cancel-description]'
# page.on requestfinished PUT/PATCH/POST to /api/objects/0368EE7E4A40D6122366C5B0B6A5025A => 0 events
# textarea gone; title CubeReport; [data-feature-id=library-item-info-edit-description] aria-label=Add description; cancel-me absent
# Prefer Cancel feature-id, not Escape (Escape retargets the virtualized Home grid)
# NOT sibling aria-label=Edit / library-item-info-authoring-enter
# NOT playwright-cli network (session-lifetime buffer)
```

Evidence: Library Home CubeReport item-info (oid 0368EE7E4A40D6122366C5B0B6A5025A) opened Add description, filled textarea.mstrd-RecommendationsMainInfo-descriptionInput with 'an earlier run CubeReport cancel-me', then clicked [data-feature-id=library-item-info-cancel-description]. After Cancel: textarea/save/cancel gone, title CubeReport, desc node absent, aria-label Add description, bodyHasCancelMe false. page.on requestfinished PUT/PATCH/POST to that oid: 0 events at Cancel and still 0 after a 6s delay and after close+reopen of the Home info toggle. URL stayed /MicroStrategyLibrary/app with no /edit. Escape was not used.
## Library Home item-info description persist is PUT /api/objects/{oid}?type=3; intercept that method+path, not a method-blind CLI route on **/api/objects/**.

```text
await page.route('**/*', async route => { const r=route.request(); if ((r.method()==='PUT'||r.method()==='PATCH') && /\/api\//.test(r.url()) && !/\/api\/auth\//.test(r.url())) { await route.fulfill({status:500, contentType:'application/json', body: JSON.stringify({code:'ERR001', message:'Internal Server Error'})}); return; } await route.continue(); });
```

Evidence: Library Home CubeReport save with a method-filtered page.route fulfilled PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 as HTTP 500. page.__qaIntercepted length 1. C3 requestfinished status=500 on the same URL. playwright-cli route-list does not list run-code routes.
## A failed Library Home item-info description persist exits edit mode and shows Application Error, but does not roll the panel text back to the prior description.

```text
playwright-cli click '[data-feature-id=library-item-info-save-description]'; playwright-cli --raw eval '() => ({desc: document.querySelector(".mstrd-RecommendationsMainInfo-description").innerText, dialog: !!document.querySelector(".mstrd-MessageBox"), editAria: document.querySelector("[data-feature-id=library-item-info-edit-description]").getAttribute("aria-label")})'
```

Evidence: After PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 was fulfilled as HTTP 500, .mstrd-MessageBox showed Application Error / Sorry, an error has occurred. Dismissing OK left .mstrd-RecommendationsMainInfo-description text 'an earlier run CubeReport desc-fail', edit mode closed (no textarea/save), and edit-description aria-label=Edit description instead of Add description. Prior empty description did not return in the open panel.
## Closing and reopening Library Home CubeReport item-info refetches description from the server and drops the optimistic persist-fail text.

```text
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; /* closes */; playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; /* reopens from server */
```

Evidence: After the injected 500 left CubeReport item-info showing 'an earlier run CubeReport desc-fail', Playwright-clicking [aria-label="Open info window for CubeReport Report."] closed the panel (bodyHasDescFail false). Clicking the same toggle again reopened item-info: desc null, aria-label Add description, oid 0368EE7E4A40D6122366C5B0B6A5025A. No restore save was needed; Authoring stayed closed.
## Library Home inline shortcut rename persist is PUT /api/dossierPersonalView with {sourceObjID, targetName}, not PUT /api/objects/{catalogOid}?type=3.

```text
await page.route('**/*', async route => { const r=route.request(); if ((r.method()==='PUT'||r.method()==='PATCH') && /\/api\//.test(r.url()) && !/\/api\/auth\//.test(r.url())) { await route.fulfill({status:500, contentType:'application/json', body: JSON.stringify({code:'ERR001', message:'Internal Server Error'})}); return; } await route.continue(); }); // observed PUT /api/dossierPersonalView
```

Evidence: Library Home CubeReport shortcut rename save with a method-filtered page.route fulfilled PUT /MicroStrategyLibrary/api/dossierPersonalView as HTTP 500. postData was {"sourceObjID":"E5A5A777894432BA09085B94C38D9BEB","targetName":"an earlier run CubeReport rename-fail"}. page.__qaIntercepted length 1. C3 requestfinished status=500 on the same URL. Catalog oid 0368EE7E4A40D6122366C5B0B6A5025A was not in the persist URL. playwright-cli route-list does not list run-code routes.
## A failed Library Home shortcut rename persist exits edit mode and shows Application Error, but does not roll the item-info title back to the prior shortcut name.

```text
playwright-cli click '[data-feature-id=library-item-info-save-name]'; playwright-cli --raw eval '() => ({itemTitle: document.querySelector(".mstrd-RecommendationsMainInfo-name,.mstrd-RecommendationsMainInfo-title").innerText.trim(), nameInput: !!document.querySelector(".mstrd-RecommendationsMainInfo-nameInput"), pencil: !!document.querySelector("[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn"), dialog: !!document.querySelector(".mstrd-MessageBox")})'
```

Evidence: After PUT /api/dossierPersonalView was fulfilled as HTTP 500, .mstrd-MessageBox showed Application Error / Internal Server Error. Dismissing OK left item-info title .mstrd-RecommendationsMainInfo-name as 'an earlier run CubeReport rename-fail', edit mode closed (no nameInput/save, pencil visible). Home tile .mstrd-DossierItem-name-text stayed CubeReport (exact count 1). Prior CubeReport name did not return in the open panel.
## Closing and reopening Library Home CubeReport item-info refetches the shortcut name from the server and drops the optimistic rename-fail title.

```text
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; /* closes */; playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; /* reopens from server */
```

Evidence: After the injected 500 left CubeReport item-info titled 'an earlier run CubeReport rename-fail', Playwright-clicking [aria-label="Open info window for CubeReport Report."] closed the panel (bodyHasRenameFail false, tile still CubeReport). Clicking the same toggle again reopened item-info: itemTitle CubeReport, oid 0368EE7E4A40D6122366C5B0B6A5025A, rename-fail absent. No restore save was needed; Authoring stayed closed.
## Library Home shortcut-name Enter commits one PUT /api/dossierPersonalView; the following editor unmount/blur does not fire a second persist.

```text
playwright-cli fill '.mstrd-RecommendationsMainInfo-nameInput' 'an earlier run CubeReport enter-once'; /* install page.on requestfinished for PUT /api/dossierPersonalView BEFORE Enter */ playwright-cli press Enter; /* expect 1 PUT status 200; wait 6s; still 1 */
```

Evidence: Library Home CubeReport item-info title pencil; filled .mstrd-RecommendationsMainInfo-nameInput with an earlier run CubeReport enter-once; page.on requestfinished tracker installed before Enter. playwright-cli press Enter issued one PUT /MicroStrategyLibrary/api/dossierPersonalView status 200 postData {sourceObjID:E5A5A777894432BA09085B94C38D9BEB, targetName:an earlier run CubeReport enter-once}. Editor unmounted (nameInput gone, panel gone). Delayed re-read 6s later still count 1; no second PUT from blur. Description type=3 PUT count 0. CLI network buffer was not used.
## A Playwright click on a Library Home item-info toggle can no-op while the ant-tooltip Info is showing; hover then click, or a second click, opens the panel.

```text
playwright-cli hover '[aria-label="Open info window for CubeReport Report."]'; sleep 3; playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; /* if .mstrd-RecommendationsMainInfo still absent, click the same aria-label once more */
```

Evidence: After mounting an earlier run CubeReport enter-once at scrollTop 16894, info toggle rect 32x32 y=352, elementFromPoint hitOk true on SPAN.mstr-icons-lib-icon. First playwright-cli click of the exact aria-label Open info window for an earlier run CubeReport enter-once Report. left recCount 0. Hover then a second Playwright click opened .mstrd-RecommendationsMainInfo titled an earlier run CubeReport enter-once oid 0368EE7E4A40D6122366C5B0B6A5025A. After restore, screenshot 008 showed an ant-tooltip Info over the CubeReport info icon; that hover+click also left panel closed until a subsequent click opened it.
## Browse Folders description save reloads the folder grid via GET /api/folders/{parentOid}?extraInclusion=BULK_EXPORT after a successful PUT /api/objects/{oid}?type=3.

```text
page.on('requestfinished') after library-item-info-save-description: PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 then GET /api/folders/2AF674FCA44DBE7684763BAC98F69C2B?type=3,8,55,18,14084,10,1024,257,256&extraInclusion=BULK_EXPORT
```

Evidence: After Browse Folders CubeReport description Save, page.on requestfinished recorded PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 200 postData {"description":"an earlier run CubeReport info-vs-grid"}, then GET /MicroStrategyLibrary/api/folders/2AF674FCA44DBE7684763BAC98F69C2B?type=3,8,55,18,14084,10,1024,257,256&extraInclusion=BULK_EXPORT&hidden=false&includeUnsupportedReportsInLibrary=false. The folder-contents access-check documented elsewhere uses extraInclusion=CARDS; this reload used BULK_EXPORT.
## A failed Browse Folders folder-list reload after a successful description persist leaves item-info showing the new text while the folder-grid Description column stays at the prior value, and surfaces Application Error.

```text
playwright-cli click '[data-feature-id=library-item-info-save-description]'; playwright-cli --raw eval '() => ({desc: (document.querySelector(".mstrd-RecommendationsMainInfo-description")||{}).innerText, grid: (([...document.querySelectorAll(".ag-row")].find(r=>((r.querySelector(".ag-cell[col-id=name]")||{}).innerText||"").trim()==="CubeReport")||{}).querySelector(".ag-cell[col-id=description]")||{}).innerText, dialog: !!document.querySelector(".mstrd-MessageBox")})'
```

Evidence: After PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 returned 200 and GET /api/folders/2AF674FCA44DBE7684763BAC98F69C2B?...extraInclusion=BULK_EXPORT returned 500, .mstrd-MessageBox showed Application Error / Sorry, an error has occurred. Edit mode exited (no textarea/save). .mstrd-RecommendationsMainInfo-description was 'an earlier run CubeReport info-vs-grid' and edit-description aria-label became Edit description, but selected .ag-row CubeReport .ag-cell[col-id=description] stayed empty. After OK, the same disagreement remained (itemDesc new, gridDesc empty). Restore PUT {"description":""} status 200 cleared the panel.
## Folder Browsing catalog Rename persist is PUT /api/objects/{oid}?type=3 with JSON body {name}, not PUT /api/dossierPersonalView.

```text
page.on('requestfinished'); /* Enter on .mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input */
// PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3  body {"name":"CubeReport-session-draft"}
```

Evidence: Browse Folders item-info More options Rename on CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A. Filled .mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input with CubeReport-session-draft (unsaved). After cookie-delete JSESSIONID+iSession, Enter issued PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 with postData {"name":"CubeReport-session-draft"} status 401. page.on requestfinished tracker recorded that one object-update; dossierPersonalView count 0.
## An already-open Browse Folders item-info panel does not live-update description after another tab persists PUT /api/objects/{oid}?type=3.

```text
/* tab 0: leave item-info open, record desc */ playwright-cli tab-select 0; /* after tab 1 save */ playwright-cli --raw eval '() => ({desc:(document.querySelector(".mstrd-RecommendationsMainInfo-description")||{}).innerText||null, bodyHasExternal:/an earlier run CubeReport external/.test(document.body.innerText||"")})' # => desc null, bodyHasExternal false
```

Evidence: Tab 0 Browse Folders CubeReport item-info showed empty description (no .mstrd-RecommendationsMainInfo-description, Modified 3 hours ago). Tab 1 saved PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 200 postData {"description":"an earlier run CubeReport external"}; tab 1 panel and .ag-cell[col-id=description] showed that text. Returning to tab 0 without leaving the item: still no description node, bodyHasExternal false, Modified still 3 hours ago.
## Browse Folders item-info close+reopen does not refetch /api/objects/{oid}?type=3, so an externally saved description stays at the tab's first-render cache.

```text
page.on('requestfinished') filter url includes '0368EE7E4A40D6122366C5B0B6A5025A'; after Close + click [aria-label="Open info window for CubeReport."] expect GET /api/v2/historyList only — not GET /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3. Oracle: .mstrd-RecommendationsMainInfo-description stays at the pre-external value.
```

Evidence: After tab 1 PUT type=3 200 with description an earlier run CubeReport external (tab 1 panel still showed that text, Modified Just Now), tab 0 closed item-info via icon-pnl_close then reopened CubeReport. page.on requestfinished for URLs containing oid 0368EE7E4A40D6122366C5B0B6A5025A recorded only GET /api/v2/historyList?targetInfo.objectId=... status 200; no GET/PUT /api/objects/{oid}. Reopened panel: desc null, bodyHasExternal false, Modified 6 minutes ago. Sibling JS-click leave to BCIN-7829 then Playwright/JS reopen CubeReport behaved the same.
## Browse Folders item-info is a sidebar closed by icon-pnl_close, not by a second click on the row info toggle.

```text
playwright-cli click '[aria-label="Close"].mstrd-InfoPanelSidebarContainer-topBar-icon'; /* panel gone */ playwright-cli hover the row favorite; playwright-cli click '[aria-label="Open info window for CubeReport."]'
```

Evidence: Browse Folders CubeReport item-info. Playwright click on [aria-label="Open info window for CubeReport."] while the sidebar was already open left .mstrd-RecommendationsMainInfo titled CubeReport (did not toggle closed). A visible div[aria-label=Close].mstrd-InfoPanelSidebarContainer-topBar-icon.icon-pnl_close closed the panel (itemTitle null). Reopen then required hover-favorite plus Playwright click on the same info aria-label.
## Browse Folders CubeReport empty description: Add description lives in More options; the tagged descEditBtn uses icon-add_description, not a stable panel glyph.

```text
playwright-cli click '[aria-label="Open info window for CubeReport."]'; playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'; /* menuitem text Add description; nested [data-feature-id=library-item-info-edit-description].icon-add_description */
```

Evidence: Browse Folders CubeReport item-info (oid 0368EE7E4A40D6122366C5B0B6A5025A) had empty description (no .mstrd-RecommendationsMainInfo-description; grid Description cell empty). Panel had no visible standalone add-icon. After clicking library-item-info-context-menu-trigger, More options listed Add description (not Edit description). Nested [data-feature-id=library-item-info-edit-description] was DIV.mstrd-RecommendationsMainInfo-descEditBtn.text.mstr-menu-icon.icon-add_description aria-label Add description, 148x28 visible inside the dropdown. Sibling aria-label=Edit (icon-info_edit) was not clicked; href stayed /MicroStrategyLibrary/app.
## Browse Folders description Enter commits one PUT /api/objects/{oid}?type=3; editor unmount/blur does not fire a second persist.

```text
page.on('requestfinished'); playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'text'; playwright-cli press Enter; /* expect 1 PUT /api/objects/{oid}?type=3 status 200; wait 6s; still 1 */
```

Evidence: Browse Folders CubeReport item-info. Filled textarea.mstrd-RecommendationsMainInfo-descriptionInput with s39-folder-enter CubeReport. page.on requestfinished watermark then playwright-cli press Enter. One PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 200 postData {"description":"s39-folder-enter CubeReport"}, then GET /api/folders/2AF674FCA44DBE7684763BAC98F69C2B?...extraInclusion=BULK_EXPORT status 200. Delayed re-read 6s later still that one PUT. No second persist from blur. Panel desc and .ag-cell[col-id=description] both showed the new text. Authoring closed.
## Browse Folders Add/Edit description must be opened with Playwright getByRole menuitem click; a JS click on the leftover or current menuitem li can be a silent no-op.

```text
await page.locator('[data-feature-id=library-item-info-context-menu-trigger]').click(); const item=page.getByRole('menuitem', { name: /^Add description$|^Edit description$/ }); await item.first().click();
```

Evidence: After leftover closed kebab left 0x0 [role=menuitem] nodes in the DOM, JS click of the visible Add description li reported clicked:true but textarea.mstrd-RecommendationsMainInfo-descriptionInput never mounted and the dropdown stayed open. Playwright getByRole('menuitem', { name: /^Add description$|^Edit description$/ }).first().click() immediately after opening library-item-info-context-menu-trigger mounted the textarea (count 1). playwright-cli fill then worked.
## When a Browse Folders report description exists, the action reads Edit description and uses icon-edit_description; the visible control is the More options menuitem, not a stable panel icon.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'; page.getByRole('menuitem', { name: /^Edit description$/ }).click(); /* class icon-edit_description; NOT menuitem Edit / icon-info_edit */
```

Evidence: Browse Folders item-info for BCDA-7755-AutoStyle (oid 89C5EAC64C458DDA0CEA8CBFCE56094C). After PUT type=3 200 with a non-empty description, [data-feature-id=library-item-info-edit-description] had aria-label Edit description and class mstrd-RecommendationsMainInfo-descEditBtn text mstr-menu-icon icon-edit_description. With kebab closed that node was 0x0. Opening library-item-info-context-menu-trigger showed a visible 170x28 menuitem text Edit description whose nested control used the same fid and icon-edit_description (147x28). Sibling menuitem Edit / icon-info_edit / library-item-info-authoring-enter was not clicked; href stayed /MicroStrategyLibrary/app.
## Folder CubeReport info after Authoring close: mousemove the CubeReport-row favorite center, then Playwright-click aria-label Open info window for CubeReport. (no type suffix); do not hover the generic favorite fid.

```text
C=$(playwright-cli --raw eval '() => { const row=[...document.querySelectorAll(".ag-row")].find(r=>((r.querySelector(".ag-cell[col-id=name]")||{}).innerText||"").trim()==="CubeReport"); const r=row.querySelector("[data-feature-id=library-item-info-favorite]").getBoundingClientRect(); return Math.round(r.x+r.width/2)+" "+Math.round(r.y+r.height/2); }'); playwright-cli mousemove $C; sleep 3; playwright-cli click '[aria-label="Open info window for CubeReport."]'
```

Evidence: After File>Close from CubeReport Authoring, Browse Folders was already on Tutorial > Shared Reports > 02_Users > xuyin > report. playwright-cli hover '[data-feature-id=library-item-info-favorite]' failed strict mode (21 nodes). CubeReport row favorite rect center 1578,1026; mousemove there revealed info 42x50 and authoring-enter 38x45. Playwright click aria-label Open info window for CubeReport. opened .mstrd-RecommendationsMainInfo titled CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A with no textarea. URL stayed /app.
## Parallel lanes 39-43 can overwrite CubeReport description between Authoring saveAs 201 and the later object-info read; item-info still renders whatever description is current, without entering the inline editor.

```text
playwright-cli --raw eval '() => ({desc:(document.querySelector(".mstrd-RecommendationsMainInfo-description")||{}).innerText, ta:!!document.querySelector("textarea.mstrd-RecommendationsMainInfo-descriptionInput"), href:location.href})'
# expect ta:false and /edit absent; do not require the calling lane's save-time string while siblings also mutate the same oid
```

Evidence: This lane POST saveAs overwrite:true description an earlier run authoring save-time => 201 at CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A. Seconds later, folder item-info read view (no textarea, URL /app, sibling aria-label=Edit unclicked) showed descText s39-folder-enter CubeReport and grid .ag-cell[col-id=description] matched. bodyHasSaveTime false. Parallel scenario-39 also writes CubeReport description.
## A failed item-info description persist on Library Home and Browse Folders exits edit mode and shows Application Error, but does not roll the open panel text back to the prior description.

```text
await page.route('**/*', async route => { const r=route.request(); if ((r.method()==='PUT'||r.method()==='PATCH') && /\/api\//.test(r.url()) && !/\/api\/auth\//.test(r.url())) { await route.fulfill({status:500, contentType:'application/json', body: JSON.stringify({code:'ERR001', message:'Internal Server Error'})}); return; } await route.continue(); }); playwright-cli click '[data-feature-id=library-item-info-save-description]'
```

Evidence: Folder Browsing CubeReport: method-filtered page.route fulfilled PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 as HTTP 500. .mstrd-MessageBox Application Error / Sorry, an error has occurred. After OK, panel .mstrd-RecommendationsMainInfo-description stayed s39-folder-fail CubeReport (prior s39-folder-enter CubeReport did not return) while selected .ag-row CubeReport .ag-cell[col-id=description] stayed at the prior text. Home CubeReport: same intercept, same Application Error, panel kept s39-home-fail CubeReport instead of prior s39-home-enter CubeReport. Edit mode exited on both surfaces. Close+reopen dropped optimistic text from the server. Authoring stayed closed. Restored with page.unroute('**/*').
## Browse Folders CubeReport description persist is the existing object-update PUT /api/objects/{oid}?type=3, not a new IServer endpoint and not Home-shortcut PUT /api/dossierPersonalView.

```text
page.on('requestfinished') filter method PUT and url includes oid 0368EE7E4A40D6122366C5B0B6A5025A; after library-item-info-save-description expect PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 200 postData {"description":"..."}. Do not treat playwright-cli network as this step's oracle.
```

Evidence: Browse Folders CubeReport item-info Save issued PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 200 postData {"description":"an earlier run CubeReport object-update"}. page.on('requestfinished') recorded that one object-update; no PUT /api/dossierPersonalView and no other IServer persist URL. After save, .mstrd-RecommendationsMainInfo-description and selected .ag-row CubeReport .ag-cell[col-id=description] both showed the text. Close via icon-pnl_close left the Description column populated; reopen of Open info window for CubeReport. still showed the same panel text. Restore Save issued the same PUT type=3 with {"description":""} status 200.
## Browse Folders item-info description renders saved HTML markup as a single escaped text node (no bold, img, or script; no alert).

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-RecommendationsMainInfo-description"); return {text:d.innerText, html:d.innerHTML, children:d.children.length, b:d.querySelectorAll("b,strong").length, img:d.querySelectorAll("img").length, script:d.querySelectorAll("script").length}; }'
# expect text === '<b>an earlier run</b> & <img src=x onerror=alert(1)>', html entity-escaped, children 0, b/img/script 0; page.on('dialog') stays empty
```

Evidence: Browse Folders CubeReport item-info oid 0368EE7E4A40D6122366C5B0B6A5025A. After PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 200 postData {"description":"<b>an earlier run</b> & <img src=x onerror=alert(1)>"}, close via icon-pnl_close then hover-favorite + Playwright click Open info window for CubeReport. reopened the panel. .mstrd-RecommendationsMainInfo-description innerText was the literal markup, innerHTML was &lt;b&gt;an earlier run&lt;/b&gt; &amp; &lt;img src=x onerror=alert(1)&gt;, children.length 0, querySelectorAll('b,strong,img,script') all 0. Grid .ag-cell[col-id=description] .ag-cell-value used the same escaped entities. page.on('dialog') recorded 0 alerts. Authoring stayed closed (/app, no /edit).
## Library 2.61.93 description glyphs are dossier-font ::before content U+EA42 (icon-add_description) and U+EA41 (icon-edit_description); the package version string is not in stylesheet text.

```text
const add=getComputedStyle(document.querySelector('.icon-add_description'),'::before'); const edit=getComputedStyle(document.querySelector('.icon-edit_description'),'::before');
// add.content / edit.content are "\uea42" / "\uea41"; fontFamily dossier; emptyContent and tofu must be false
// CSS: .icon-add_description::before { content: "\uea42" }; .icon-edit_description::before { content: "\uea41" }
// [class*=" icon-"]::before, [class^="icon-"]::before { font-family: dossier }
```

Evidence: Library DossierReact dossier-common CSS ships .icon-add_description::before { content: U+EA42 } and .icon-edit_description::before { content: U+EA41 }. [class*=" icon-"]::before,[class^="icon-"]::before uses font-family dossier (embedded @font-face woff2), not mstr-library-icons. Live More options on CubeReport (empty desc) showed nested library-item-info-edit-description class icon-add_description 148x28 vis=visible emptyContent=false tofu=false codes=[U+EA42]. AutoStyle with leftover an earlier run scenario-43 edit-icon showed icon-edit_description 147x28 emptyContent=false tofu=false codes=[U+EA41]. Bundled CSS contains neither the literal string 2.61.93 nor 2.61.92; empty ::before / tofu is the 2.61.92 missing-glyph fail.
## In a Japanese Library locale, Browse Folders info-toggle aria-labels become '{name} の情報ウィンドウを開きます。' and the item-info close button is aria-label 閉じる, not the English Close / Open info window for {name}. strings.

```text
playwright-cli hover the row favorite; playwright-cli click '[aria-label="CubeReport の情報ウィンドウを開きます。"]'; playwright-cli click '[aria-label="閉じる"].mstrd-InfoPanelSidebarContainer-topBar-icon'
```

Evidence: Japanese Library UI (html lang=ja, messages/ja.js) Browse Folders item-info toggles used aria-label 'CubeReport の情報ウィンドウを開きます。' and 'BCDA-7755-AutoStyle の情報ウィンドウを開きます。'. English selector Open info window for CubeReport. matched zero elements. Hover favorite then Playwright click of the localized aria opened item-info. Close control was aria-label 閉じる on .mstrd-InfoPanelSidebarContainer-topBar-icon.icon-pnl_close; JS click of the inner span.icon-pnl_close left the panel open.
## Library strings 7473/7474 resolve in Japanese as 説明を追加 (empty, icon-add_description) and 説明を編集 (populated, icon-edit_description) on the More options menuitem sharing data-feature-id=library-item-info-edit-description; they are not English placeholders and not raw keys.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'; then match [role=menuitem] with .icon-add_description or .icon-edit_description (text 説明を追加 / 説明を編集). Do not getByRole name /^Add description$|^Edit description$/ in a JA session. Never click sibling 編集 / library-item-info-authoring-enter.
```

Evidence: On empty CubeReport item-info More options, library-item-info-edit-description menuitem text/aria was 説明を追加 with class icon-add_description (not Add description, not 7473). On populated BCDA-7755-AutoStyle (leftover 'an earlier run scenario-43 edit-icon') the same fid was 説明を編集 with icon-edit_description (not Edit description, not 7474). Sibling Authoring menuitem stayed 編集 / icon-info_edit and was not clicked. html lang=ja and DossierReact/dist/messages/ja.js were loaded.
## Library Home description Shift+Enter inserts a newline; Enter commits one PUT /api/objects/{oid}?type=3 that includes the newline

```text
playwright-cli click 'textarea.mstrd-RecommendationsMainInfo-descriptionInput'; playwright-cli type 'line1'; playwright-cli keydown Shift; playwright-cli press Enter; playwright-cli keyup Shift; playwright-cli type 'line2'; /* ta.value has \n */; playwright-cli press Enter; /* PUT /api/objects/{oid}?type=3 status 200 postData {"description":"line1\nline2"} */
```

Evidence: Library Home CubeReport item-info textarea.mstrd-RecommendationsMainInfo-descriptionInput. After typing s51-nl-a, playwright-cli keydown Shift + press Enter + keyup Shift, then typing s51-nl-b, ta.value was "s51-nl-a\ns51-nl-b" (hasNl true). playwright-cli press Enter issued PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 200 postData {"description":"s51-nl-a\ns51-nl-b"}. Editor unmounted (textarea/save gone). .mstrd-RecommendationsMainInfo-description innerHTML retained the newline; innerText collapsed it to a space. Authoring stayed closed (/app).
## Escape with Home description textarea focused cancels the draft and dismisses item-info without a persist PUT; the virtualized Home grid does not jump

```text
playwright-cli click 'textarea.mstrd-RecommendationsMainInfo-descriptionInput'; playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' 'draft'; /* activeElement is the textarea */ playwright-cli press Escape; /* ta gone, item-info unmounted, 0 PUT /api/objects/{oid}?type=3 */
```

Evidence: Library Home CubeReport item-info textarea.mstrd-RecommendationsMainInfo-descriptionInput was focused with draft 'an earlier run CubeReport escape'. playwright-cli press Escape: textarea/save gone, .mstrd-RecommendationsMainInfo unmounted, ReactVirtualized__Grid scrollTop stayed 590, CubeReport tile remained visible. page.on requestfinished PUT/PATCH/POST to oid 0368EE7E4A40D6122366C5B0B6A5025A: 0 events. Reopen via Playwright click aria-label Open info window for CubeReport Report. showed .mstrd-RecommendationsMainInfo-description innerHTML s51-nl-a\ns51-nl-b and body lacked the escape draft. URL stayed /MicroStrategyLibrary/app.
## Library Home item-info name and description editors expose aria-labels on the name field (Rename), add/edit description (Add description / Edit description), and icon-only Save and Cancel (Save / Cancel).

```text
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'; playwright-cli click '[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn'; /* nameInput aria-label=Rename; save-name aria-label=Save; cancel-name aria-label=Cancel */; playwright-cli click '[data-feature-id=library-item-info-cancel-name]'; playwright-cli click '[data-feature-id=library-item-info-edit-description]'; /* textarea aria-label=Edit description; save-description aria-label=Save; cancel-description aria-label=Cancel */; playwright-cli click '[data-feature-id=library-item-info-cancel-description]'
```

Evidence: Library Home item-info for CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A as ai-admin-2. Title pencil [data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn aria-label=Rename; after click, input.mstrd-RecommendationsMainInfo-nameInput aria-label=Rename value=CubeReport, Save [data-feature-id=library-item-info-save-name] aria-label=Save class mstrd-RecommendationsMainInfo-nameSaveBtn, Cancel [data-feature-id=library-item-info-cancel-name] aria-label=Cancel class mstrd-RecommendationsMainInfo-nameCancelBtn. Add description [data-feature-id=library-item-info-edit-description] aria-label=Add description; after click, textarea.mstrd-RecommendationsMainInfo-descriptionInput aria-label=Edit description, Save [data-feature-id=library-item-info-save-description] aria-label=Save (hover tooltip Save), Cancel [data-feature-id=library-item-info-cancel-description] aria-label=Cancel (hover tooltip Cancel). Cancelled both editors; name left CubeReport; description left empty; Authoring closed.
## Browse Folders description editor does not reject 251 characters: no maxlength, string 7476 is not shown, and Save stays enabled.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'; playwright-cli click "getByRole('menuitem', { name: /^Add description$|^Edit description$/ })"; playwright-cli fill 'textarea.mstrd-RecommendationsMainInfo-descriptionInput' "$(python3 -c 'print("d"*251)')"; playwright-cli --raw eval '() => ({len: document.querySelector("textarea.mstrd-RecommendationsMainInfo-descriptionInput").value.length, savePe: getComputedStyle(document.querySelector("[data-feature-id=library-item-info-save-description]")).pointerEvents, has7476: /7476/.test(document.querySelector(".mstrd-RecommendationsMainInfo").innerText)})'; playwright-cli click '[data-feature-id=library-item-info-cancel-description]'
```

Evidence: Browse Folders item-info on CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A at MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report. After Playwright getByRole menuitem Add description and fill of 251 letter-d characters, textarea.mstrd-RecommendationsMainInfo-descriptionInput getAttribute('maxlength') was null, ta.value.length was 251, [data-feature-id=library-item-info-save-description] remained a DIV role=button with aria-disabled=null, pointer-events=auto, opacity=1 and class mstrd-RecommendationsMainInfo-descSaveBtn icon-pnl_check-thin. Neither .mstrd-RecommendationsMainInfo innerText nor visible body leaves contained 7476; no popover/alert. Blur and Tab recovery left the same state. Cancel via library-item-info-cancel-description restored Add description with empty grid description and no PUT /api/objects. Authoring stayed closed (/MicroStrategyLibrary/app). Lane qa-an earlier run-w1 as ai-admin-1.
## Library Home Add/Edit description focuses textarea.mstrd-RecommendationsMainInfo-descriptionInput (document.activeElement === the textarea) without opening Authoring.

```text
playwright-cli click '[data-feature-id=library-item-info-edit-description]'; // NOT [aria-label=Edit]
playwright-cli --raw eval '() => { const t=document.querySelector("textarea.mstrd-RecommendationsMainInfo-descriptionInput"); return {focused: document.activeElement===t, aria:t.getAttribute("aria-label")}; }'
playwright-cli click '[data-feature-id=library-item-info-cancel-description]'
```

Evidence: On Library Home CubeReport item-info with an existing description leftover (s51-nl-a / s51-nl-b), Playwright click [data-feature-id=library-item-info-edit-description] (aria-label=Edit description, class mstrd-RecommendationsMainInfo-descEditBtn icon-edit_description) mounted textarea.mstrd-RecommendationsMainInfo-descriptionInput. document.activeElement was that textarea (focus-visible, aria-label=Edit description). Cancel library-item-info-cancel-description and Save library-item-info-save-description were present. Cancel restored the panel without persisting. Authoring stayed closed. Sibling aria-label=Edit (icon-info_edit / library-item-info-authoring-enter) was not clicked.
## Library Home Rename pencil focuses input.mstrd-RecommendationsMainInfo-nameInput (document.activeElement === the input) without opening Authoring.

```text
playwright-cli click '[data-feature-id=library-item-info-rename]';
playwright-cli --raw eval '() => { const i=document.querySelector(".mstrd-RecommendationsMainInfo-nameInput"); return {focused: document.activeElement===i, value:i.value, aria:i.getAttribute("aria-label")}; }'
# {focused:true, value:"CubeReport", aria:"Rename"}
playwright-cli click '[data-feature-id=library-item-info-cancel-name]'
```

Evidence: On Library Home CubeReport item-info, Playwright click [data-feature-id=library-item-info-rename] (class mstrd-RecommendationsMainInfo-nameEditBtn icon-mstrd_rename, aria-label=Rename, 14x14) mounted input.mstrd-RecommendationsMainInfo-nameInput with value CubeReport. document.activeElement was that input (class included focus-visible, aria-label=Rename). Cancel [data-feature-id=library-item-info-cancel-name] and Save [data-feature-id=library-item-info-save-name] were present. Clicking cancel restored title CubeReport, pencil visible, nameInput gone. URL stayed /MicroStrategyLibrary/app with no /edit. Sibling aria-label=Edit / library-item-info-authoring-enter was not clicked.
## RISK-018: Authoring in-editor object properties, Workstation, BI Web, History List, other Library chrome, and new IServer endpoints have no implementation PRs and are explicit design exclusions — do not add browser steps for them.

```text
Confirm Environment Pool has only library.default. Grep frozen test_progress.md / qa_plan_final.md ### scenario-NN steps for Workstation, BI Web, History List, IServer, and Authoring in-editor properties. Allowed exception: scenario-40 File > Save As textarea.mstrmojo-SaveAsEditor-descInput then Close; do not reopen /edit here. At Library URL, skip #loginForm when absent (lane user ai-admin-1). Never click sibling aria-label=Edit / [data-feature-id=library-item-info-authoring-enter]. Leave Authoring closed; do not close the lane session.
```

Evidence: Frozen qa_plan_final.md Out of Scope / RISK-018 and test_progress.md Environment Pool (library only; webstation and bi_web not configured). Audited ### scenario-01 through scenario-53: all Library Home / Browse Folders item-info except scenario-40 File > Save As description (allowed save-time regression). Committed results 01-53 do not drive Workstation, BI Web, History List, or new IServer endpoints. Lane 1 session qa-an earlier run-w1 was already on https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app as ai-admin-1; #loginForm absent; pathname had no /edit; sibling aria-label=Edit / library-item-info-authoring-enter was not clicked; CubeReport was listed but not mutated. Screenshot 001-library-signed-in-ai-admin-1.png.
## Workstation, iOS, and Android have no shipped description-edit or rename-shortcut behavior for an earlier run; this plan stays on Library Home and Folder Browsing and must not invent native-client scenarios.

```text
Confirm Environment Pool has only library.default (webstation/bi_web not configured; no iOS/Android slots). Do not goto /apps/workstation, do not emulate iOS/Android, and do not click [data-feature-id=library-sidebar-admin-link]. Stay on /MicroStrategyLibrary/app: click [data-feature-id=library-sidebar-all] (Home) and [data-feature-id=library-sidebar-content-discovery] (Browse Folders). Skip #loginForm when absent (lane user ai-admin-2). Never click sibling aria-label=Edit / [data-feature-id=library-item-info-authoring-enter]. Do not mutate CubeReport. Leave Authoring closed; do not close the lane session.
```

Evidence: Environment Pool is library.default only (webstation and bi_web not configured; no iOS/Android slots). Frozen qa_plan_final.md Platform / Workstation and mobile records Workstation, iOS, and Android as unimplemented and says do not invent native-client scenarios. Confluence Feature surfaces table in-scopes only Library Home and Folder Browsing item-info; Authoring / Workstation / backend IServer is out of scope with no new endpoint. github_diff_an earlier run.md: Platform branches Library web only (web-dossier + Library strings + Library icon font); exact-key search found no Workstation, WebStation, Android, or iOS implementation PRs. Lane 2 session qa-an earlier run-w2 stayed on https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app as ai-admin-2; #loginForm absent; single tab; Home and Browse Folders both reachable; library-sidebar-admin-link Workstation present and not clicked; no iOS/Android chrome; CubeReport listed on Home and not mutated; Authoring closed. Screenshots 001-library-signed-in-ai-admin-2.png, 002-library-home.png, 003-browse-folders.png.
## Library 26.09 (Version 11.6.0900.01170, September 2026) ships description glyphs as dossier-font ::before U+EA42 (icon-add_description) and U+EA41 (icon-edit_description). The @mstr/mstr-icons 2.61.93 version string is not in stylesheet text and package.json is not a public static URL; empty ::before or tofu is the 2.61.92 missing-glyph fail.

```text
playwright-cli click '[data-feature-id=navbar-account]'
# menu: Version 11.6.0900.01170 (September 2026)
const add=getComputedStyle(document.querySelector('.icon-add_description'),'::before');
const edit=getComputedStyle(document.querySelector('.icon-edit_description'),'::before');
# add.content / edit.content codes U+EA42 / U+EA41; fontFamily dossier; empty and tofu must be false
```

Evidence: Lane 3 session qa-an earlier run-w3 as ai-admin-3. Account menu text Version 11.6.0900.01170 (September 2026). dossier-common CSS contains .icon-add_description:before{content:"\ea42"} and .icon-edit_description:before{content:"\ea41"}. Dummy span computed style font-family dossier, content U+EA42 / U+EA41, empty false, tofu false. Live Home CubeReport Add description 38x38 U+EA42; Browse Folders More options CubeReport Add description 148x28 U+EA42; AutoStyle Edit description 147x28 U+EA41. CSS text does not contain the strings 2.61.93 or 2.61.92. Same-origin fetches of @mstr/mstr-icons/package.json at javascript/, DossierReact/node_modules/, dist/assets/, and staticWeb/ all returned HTTP 404.
## Library Home item-info close is [data-feature-id=library-item-info-close] (aria-label Close Recommendations). The folder-info closer [aria-label=Close].mstrd-InfoPanelSidebarContainer-topBar-icon is absent on Home.

```text
playwright-cli click '[data-feature-id=library-item-info-close]'
# Home only. Folder item-info:
playwright-cli click '[aria-label=Close].mstrd-InfoPanelSidebarContainer-topBar-icon'
# do NOT click .mstrd-folderPanel-closeButton
```

Evidence: On Library Home CubeReport item-info, [aria-label=Close].mstrd-InfoPanelSidebarContainer-topBar-icon matched zero elements (probe missing:true). Visible close was SPAN[data-feature-id=library-item-info-close] aria-label=Close Recommendations class icon-clearsearch 31x29. Playwright click of that fid unmounted .mstrd-RecommendationsMainInfo. Later on Browse Folders item-info the documented close [aria-label=Close].mstrd-InfoPanelSidebarContainer-topBar-icon (class mstrd-IconButton mstrd-InfoPanelSidebarContainer-topBar-icon icon-pnl_close 14x20) did close the folder panel. A second Close 16x15 mstrd-folderPanel-closeButton is the Browse Folders pane closer and must not be used to dismiss item-info.
## On 26.09 Browse Folders, empty CubeReport description is More options Add description + icon-add_description U+EA42; populated AutoStyle is More options Edit description + icon-edit_description U+EA41. Home empty CubeReport exposes the add glyph on the panel, not the kebab.

```text
playwright-cli hover '[data-feature-id=library-item-info-favorite]'
playwright-cli click '[aria-label="Open info window for CubeReport."]'
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'
# menuitem Add description nested .icon-add_description ::before U+EA42
playwright-cli click '[aria-label="Open info window for BCDA-7755-AutoStyle."]'
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'
# menuitem Edit description nested .icon-edit_description ::before U+EA41
# Home: click '[aria-label="Open info window for CubeReport Report."]' then panel [data-feature-id=library-item-info-edit-description].icon-add_description
```

Evidence: Browse Folders at MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report. CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A had empty description; More options listed Add description with nested [data-feature-id=library-item-info-edit-description].icon-add_description 148x28 codes [U+EA42] font dossier empty=false tofu=false. BCDA-7755-AutoStyle oid 89C5EAC64C458DDA0CEA8CBFCE56094C showed leftover description an earlier run scenario-43 edit-icon; More options listed Edit description with nested icon-edit_description 147x28 codes [U+EA41] empty=false tofu=false. Sibling menuitem Edit / library-item-info-authoring-enter was present (0x0 until hovered) and was not clicked. href stayed /MicroStrategyLibrary/app. Home CubeReport used a visible panel Add description icon-add_description 38x38 instead of More options. AutoStyle had no Home shortcut for ai-admin-3.
## Browse Folders item-info has no panel splitter; default .mstrd-InfoPanelSidebarContainer width is already 340px (below the 400px description-editor stack breakpoint).

```text
const p=document.querySelector('.mstrd-InfoPanelSidebarContainer'); const r=p.getBoundingClientRect(); /* r.width===340; handlers at 235 and 575 only */ [...document.querySelectorAll('.mstrd-resizable-handler')].map(e=>Math.round(e.getBoundingClientRect().x))
```

Evidence: Browse Folders CubeReport item-info on session qa-an earlier run-w5 as ai-admin-5. .mstrd-InfoPanelSidebarContainer measured 340x1002 at x=1340 in a 1680x1050 viewport (computed width 340px, no inline width). Two .mstrd-resizable-handler col-resize bars existed at x=235 (sidebar) and x=575 (folder tree); none sat on the info-panel left edge (x=1340). Panel already below the 400px stacking threshold without dragging.
## The description editor stacks via a 400px container query on .mstrd-RecommendationsMainInfo-description: textarea above Save/Cancel, which stay inside the 340px Browse Folders item-info panel.

```text
playwright-cli click '.mstrd-InfoPanelSidebarContainer [data-feature-id=library-item-info-context-menu-trigger]'; playwright-cli click "getByRole('menuitem', { name: /^Add description$|^Edit description$/ })"; /* editor flex-direction:column; Save/Cancel below textarea, fullyInside the 340px panel */; playwright-cli click '[data-feature-id=library-item-info-cancel-description]'
```

Evidence: CubeReport Browse Folders item-info at natural 340px. .mstrd-RecommendationsMainInfo-description had container-type:inline-size and width 292px. CSS @container (width < 400px) { .mstrd-RecommendationsMainInfo-descriptionEditor { flex-direction: column; } }. After Playwright getByRole menuitem /^Add description$|^Edit description$/, editor computed flex-direction:column (display:block under --useSideBarStyle). textarea y=480 h=64; Save library-item-info-save-description at y=557 x=1611 fully inside panel; Cancel library-item-info-cancel-description at y=557 x=1642 fully inside; elementFromPoint hit both. Cancel discarded draft 'an earlier run scenario-63 stack-draft' with 0 persist.
## Inline-forcing InfoPanelSidebarContainer width does not reflow the description container-query box; Save/Cancel then overflow. Use the natural 340px Browse Folders width.

```text
/* DO NOT: panel.style.width='280px' — description stays 292px and Save/Cancel clip */ const p=document.querySelector('.mstrd-InfoPanelSidebarContainer'); /* natural getBoundingClientRect().width is 340 */
```

Evidence: Setting .mstrd-InfoPanelSidebarContainer style.width/maxWidth/minWidth/flex to 280px changed the panel rect to 280px but left .mstrd-RecommendationsMainInfo-description at 292px. Save moved to x=1671 and Cancel to x=1702 (viewport 1680), both clipped on the panel right edge; elementFromPoint returned null. Clearing the inline styles restored 340px with Save/Cancel fullyInside and hit-testable.
## Library Home item-info rename pencil is gated by showRenameDossierIcon, not by canRenameOrEditDescription; CubeReport Home can hide the pencil while Add description remains.

```text
/* pencil renders only when !showRenameOption && showRenameDossierIcon */
playwright-cli click '[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn'; /* may be absent */
/* recovery when nameContainer has no nameEditBtn: */
const rec=document.querySelector('.mstrd-RecommendationsMainInfo');
const fiber=rec[Object.keys(rec).find(k=>k.startsWith('__reactFiber'))];
let f=fiber; while(f){ const n=f.stateNode; if(n&&typeof n.handleEditNameClick==='function'){ n.handleEditNameClick(); break;} f=f.return; }
/* then */ playwright-cli click '[data-feature-id=library-item-info-cancel-name]'
```

Evidence: Library Home CubeReport item-info (oid 0368EE7E4A40D6122366C5B0B6A5025A, shortcut 5CBDE650FD427983BB3E8E9F81CF10D7) as ai-admin-2. React props canRenameOrEditDescription=true, showRenameOption=false, showRenameDossierIcon=false. .mstrd-RecommendationsMainInfo-nameContainer innerHTML was only #dossierName CubeReport — no [data-feature-id=library-item-info-rename].nameEditBtn after hover and name click. renderNameWithEdit shows the pencil only when !showRenameOption && showRenameDossierIcon. Instance handleEditNameClick() set isNameEditing and mounted nameInput plus library-item-info-save-name / library-item-info-cancel-name. Add description library-item-info-edit-description stayed visible. URL /MicroStrategyLibrary/app, no /edit.
## Browse Folders CubeReport item-info at the default 340px already overflows Add/Edit description into More options; confirm with Playwright getByRole menuitem /^Add description$|^Edit description$/, never the sibling Edit authoring item, and do not inline-force panel width.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'; page.getByRole('menuitem', { name: /^Add description$|^Edit description$/ }).first(); /* visible Add description fid library-item-info-edit-description */ /* NOT menuitem Edit / library-item-info-authoring-enter */ /* do not set .mstrd-InfoPanelSidebarContainer.style.width */
```

Evidence: Browse Folders CubeReport item-info oid 0368EE7E4A40D6122366C5B0B6A5025A at Tutorial > Shared Reports > 02_Users > xuyin > report. Natural .mstrd-InfoPanelSidebarContainer width 340px; no resize handles on the info panel. Visible primary feature-ids: library-item-info-favorite, library-item-info-share-dashboard, library-item-info-manage-subscription, library-item-info-export-excel, library-item-info-export-google-sheets, library-item-info-export-csv, library-item-info-context-menu-trigger (More options). library-item-info-edit-description was not visible in the primary row. Playwright page.getByRole('menuitem', { name: /^Add description$|^Edit description$/ }) after clicking More options returned count=1 visible text Add description fid library-item-info-edit-description. Sibling menuitem Edit fid library-item-info-authoring-enter was present and not clicked. Description body empty; textarea not opened; URL stayed /app.
## Dismissing the consumption unknown-error MessageBox OK navigates the tab to Library home instead of leaving the failed report open.

```text
const ok=[...document.querySelectorAll('.mstrd-MessageBox-actionContainer .mstrd-ActionLinkContainer')].find(e=>(e.innerText||'').trim()==='OK'); ok.setAttribute('data-qa-msg-ok','1');
# playwright-cli click '[data-qa-msg-ok="1"]'
# after click: location.href is /MicroStrategyLibrary/app, report tab is gone. Capture FilterSummaryBar/footer BEFORE OK, or tab-new the consumption URL again.
```

Evidence: RPT_MultiQual_001 and RPT_MultiQual_001_s07 consumption both showed mstrd-MessageBox Notification An unknown error has occurred (empty template SQLEngine). Clicking .mstrd-MessageBox-actionContainer .mstrd-ActionLinkContainer text OK replaced the report tab with Library home /MicroStrategyLibrary/app (title Strategy-Default). Same on two attempts.
## Committed search for Product sales1 returns two same-name reports; pick the row whose link href contains 1C4ED59D8140F80760839EB433F42B5A, not the first name match.

```text
const want='1C4ED59D8140F80760839EB433F42B5A'; const row=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.className.trim()==='mstrd-GlobalSearchResultListItem'&&e.offsetHeight>0).find(e=>((e.querySelector('.mstrd-GlobalSearchResultListItem-link')||{}).getAttribute('href')||'').toUpperCase().includes(want)); row&&row.setAttribute('data-qa-gs','1');
```

Evidence: Committed Global Search 'Product sales1' returned All (112) Reports (76). Two exact-name Product sales1 rows: href .../C24B10119F45FDF3FFD984B26B6CDBE4 and .../1C4ED59D8140F80760839EB433F42B5A. Tagged the row whose href contains 1C4ED59D8140F80760839EB433F42B5A (RPT_NestedEmbedded_001). Opened authoring via tab-new .../1C4ED59D8140F80760839EB433F42B5A/edit.
## Library consumption unknown-error Show details is DIV.mstrd-MessageBox-detailsBtn; do not gate the dialog on outer .mstrd-MessageBox offsetHeight (it is 0) and do not look for a button named Show Details.

```text
const btn=document.querySelector('.mstrd-MessageBox-detailsBtn'); btn.click(); // then read .mstrd-MessageBox-errorDetails.innerText. Outer .mstrd-MessageBox getBoundingClientRect().height===0; inner .mstrd-MessageBox-main--modal is the visible box.
```

Evidence: On RPT_MultiQual_s66 consumption, .mstrd-MessageBox outer rect is 1680x0 at y=1050 so offsetHeight gates report msgVis=false while inner .mstrd-MessageBox-main--modal is 420x318 at y=366 with title Notification / An unknown error has occurred. Show details is DIV.mstrd-MessageBox-detailsBtn (102x36), not a button. JS click of that DIV expanded .mstrd-MessageBox-errorDetails with SQLEngine empty-template -2147212797. OK remains .mstrd-ActionLinkContainer and was not clicked.
## A File-saved report created from an empty-template Set-as-Template source (RPT_s30a_fromTpl / RPT_TemplateSource_001 lineage) still fails Library consumption execute; File Save does not make the template resolvable, so .mstrd-FilterSummaryBar never mounts and the shortcut-filter consumption oracle is unobservable without /edit.

```text
playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<proj>/5ADEFB9DA049C0E9692133BD70FB93B4'
# wait: .report-wrapper.consumption-mode AND not /edit
# oracle miss: document.querySelector('.mstrd-FilterSummaryBar') === null; .ag-cell count 0; footer '0 Rows, 0 Columns'
# dialog: .mstrd-MessageBox-main--modal (outer .mstrd-MessageBox height 0); Show details is DIV.mstrd-MessageBox-detailsBtn
# details: DSSSQLEngine converting Report : The template in report is empty ... Error Code= -2147212797
# do NOT click .mstrd-MessageBox-actionContainer .mstrd-ActionLinkContainer OK (tab becomes /app)
# do NOT click [data-feature-id=navbar-authoring-enter] when the unit forbids /edit
# [data-feature-id=navbar-reexecute] is absent while the error dialog is up — there is no run-it recovery
```

Evidence: RPT_s30a_fromTpl oid 5ADEFB9DA049C0E9692133BD70FB93B4 opened twice in consumption (committed-search link then tab-new of the same URL, neither path contains /edit). Both times: .report-wrapper.consumption-mode, footer 0 Rows 0 Columns, 0 .ag-cell, .mstrd-FilterSummaryBar absent, [data-feature-id=navbar-reexecute] absent, .mstrd-MessageBox-main--modal Notification An unknown error has occurred. DIV.mstrd-MessageBox-detailsBtn expanded to DSSSQLEngine empty-template Error Code= -2147212797 (Job 373 then Job 379). POST .../api/model/reports/5ADEFB9DA049C0E9692133BD70FB93B4/instances => 500. Did not click navbar-authoring-enter. Did not click MessageBox OK (that navigates the tab to /app).
## Save-As copy RPT_TplShortcut_SaveAll_s31 of empty-template RPT_TemplateSource_001 fails Library consumption execute; FilterSummaryBar never mounts so Shortcut-to chips cannot be read.

```text
const btn=document.querySelector('.mstrd-MessageBox-detailsBtn'); btn.click();
// .mstrd-MessageBox-errorDetails includes SQLEngine empty-template -2147212797
// document.querySelector('.mstrd-FilterSummaryBar') === null
# do NOT click .mstrd-MessageBox-actionContainer .mstrd-ActionLinkContainer text OK — that replaces the report tab with /app
```

Evidence: Committed-search open of RPT_TplShortcut_SaveAll_s31 (oid 34D6E19BBD468899726AED88BB571B4B) landed /app/<proj>/<oid>/K53--K46 with .report-wrapper.consumption-mode, footer 0 Rows, 0 Columns, .mstrd-FilterSummaryBar count 0. .mstrd-MessageBox-main--modal Notification An unknown error has occurred. JS click of DIV.mstrd-MessageBox-detailsBtn expanded .mstrd-MessageBox-errorDetails: DSSSQLEngine converting Report : The template in report is empty ... Error Code= -2147212797. POST /api/model/reports/<oid>/instances?useDocumentInstance=true&messageId=... => 500. Did not click OK.
## Empty-template consumption error chrome omits [data-feature-id=navbar-reexecute]; a setup step that says Re-Execute for a fresh run has no control to click.

```text
document.querySelector('[data-feature-id=navbar-reexecute]') // null while .mstrd-MessageBox-main--modal is up and footer is 0 Rows, 0 Columns
# do not click [data-feature-id=navbar-authoring-enter] to manufacture /edit
```

Evidence: On RPT_TplShortcut_SaveAll_s31 consumption after empty-template MessageBox, document.querySelector('[data-feature-id=navbar-reexecute]') was null and querySelectorAll('[data-feature-id=navbar-reexecute], .icon-reexecute, [class*=reexecute]') length 0. Visible navbar fids: navbar-go-to-home, navbar-page-by, navbar-bookmarks, navbar-undo, navbar-redo, library-item-info-favorite, navbar-report-filter, navbar-share, navbar-account, navbar-authoring-enter (Edit), navbar-duplicate. Healthy consumption docs list Re-Execute next to Reset; both were absent in this hasError chrome.
## Opening Global Search item-info unmounts the exact-name result link; open the report via the in-flow Recommendations imageHolder instead of re-querying .mstrd-GlobalSearchResultListItem-link.

```text
playwright-cli click '[data-feature-id=library-item-info-toggle]'; // path appears in .mstrd-RecommendationsMainInfo
playwright-cli click 'a.mstrd-RecommendationsMainInfo-imageHolder[aria-label="RPT_MultiQual_001"]'; playwright-cli tab-list; playwright-cli tab-select <new>
```

Evidence: Global Search committed-search of RPT_MultiQual_001: exact-name row link existed. After clicking that row's library-item-info-toggle, the in-flow mstrd-RecommendationsMainInfo replaced the first result row; a.mstrd-GlobalSearchResultListItem-link for exact name RPT_MultiQual_001 unmounted (0 matches). Item-info showed path MicroStrategy Tutorial > Shared Reports > an earlier run. a.mstrd-RecommendationsMainInfo-imageHolder[aria-label=RPT_MultiQual_001] still had target=_blank href .../19428C7F7D4AD9C7738449A11C7E973A and opened tab 1.
## Committed Global Search for exact name 'normal report, object prompt' returns two same-name report rows. The operator-specified source is the mstr1 row whose link href contains 3F1269F1174613C42C4853BE491D0F98, not the bxu row 65C097E7214AB58F86E550B1A9D0A6EF. Info-toggle aria-label is also duplicated, so click the tagged row's [data-feature-id=library-item-info-toggle], not the bare aria-label.

```text
const want='3F1269F1174613C42C4853BE491D0F98'; const row=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.className.trim()==='mstrd-GlobalSearchResultListItem'&&e.offsetHeight>0).find(e=>((e.querySelector('.mstrd-GlobalSearchResultListItem-link')||{}).getAttribute('href')||'').toUpperCase().includes(want)); row.setAttribute('data-qa-gs','1'); const toggle=row.querySelector('[data-feature-id=library-item-info-toggle]'); toggle.setAttribute('data-qa-info','1');
# playwright-cli click '[data-qa-info="1"]'
# NOT playwright-cli click '[aria-label="Open info window for normal report, object prompt."]' (strict-mode: mstr1 + bxu)
```

Evidence: an earlier run RPT_NormalObjectPrompt committed Global Search 'normal report, object prompt'
## On Library 26.10 (Version 11.6.1000.00549, October 2026), a live report consumption instance can omit the documented footer Path breadcrumb. footer.report-footer held only the leaf .report-footer__right status string; .report-footer__left and nav.mstrd-FolderBreadcrumbFooter were absent. Folder path and object id were still readable from Global Search item-info (.mstrd-RecommendationsMainInfo).

```text
playwright-cli --raw eval '() => ({ footer: (document.querySelector(".report-footer")||{}).innerText, left: document.querySelector(".report-footer__left"), crumb: document.querySelector(".mstrd-FolderBreadcrumbFooter") })'
# expected older 26.x: left nav.mstrd-FolderBreadcrumbFooter[aria-label=Path]
# observed 26.10: left null, crumb null, footer only '24 Rows, 1 Columns (Last Updated: ...)'
# location oracle instead: committed search -> click the row's [data-feature-id=library-item-info-toggle] (scope to the href that contains the object id) -> .mstrd-RecommendationsMainInfo innerText includes object id and 'MicroStrategy Tutorial > Shared Reports > BCDA-9155'
```

Evidence: an earlier run RPT_NormalObjectPrompt consumption of 3F1269F1174613C42C4853BE491D0F98 on Library 11.6.1000.00549 (October 2026)
## Library report consumption outline-compact is a single .ag-header-cell[col-id=ag-Grid-AutoColumn] (header text Year). Group rows carry row-id containing OUTLINE_SPLITTER and class ag-row-group-contracted with a visible .ag-group-contracted / .ag-icon-tree-closed expander. A real click on that expander sets aria-expanded true and renders children as ag-row-level-1 in the SAME auto-column (Category Books $510,239 and Electronics $4,970,513 under 2020) — Category is not a separate column header. Expand did not enable navbar Reset (still 'original status') and did not navigate to /edit.

```text
const row=[...document.querySelectorAll('.ag-row')].find(r=>(r.getAttribute('row-id')||'').includes('OUTLINE_SPLITTER;2020'));
row.querySelector('.ag-group-contracted').setAttribute('data-qa-expand-2020','1');
# playwright-cli click '[data-qa-expand-2020="1"]'
# after: aria-expanded true; children ag-row-level-1 text 'Books $510,239' / 'Electronics $4,970,513' in col-id ag-Grid-AutoColumn; headers remain Year, Cost
```

Evidence: an earlier run RPT_OutlineCompact live-verify of normalReportOutlineMode 977C11C542DA039CFFC2129C8FD6F0ED on tec-l-1183620 Library consumption; screenshots 003-consumption-grid.png 004-outline-expanded.png
## Library Global Search result list scrolls on .mstrd-SearchResultsListContainer-content, not on ReactVirtualized__Grid.

```text
const content=document.querySelector('.mstrd-SearchResultsListContainer-content');
content.scrollTop += 1800;
const names=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem-link')].map(a=>(a.textContent||'').trim());
// do not scroll .ReactVirtualized__Grid — overflowY is visible and height===scrollHeight
```

Evidence: Committed Global Search for RPT_FlatGrid on Library 26.10 tec-l-1183620: All (129) Reports (129). Only 14 .mstrd-GlobalSearchResultListItem-link nodes were in the DOM at scrollTop 0. .ReactVirtualized__Grid.ReactVirtualized__List measured 1200x30514 with overflowY visible (scrollTop never moves). The actual scroller is .mstrd-SearchResultsListContainer-content (overflowY auto, clientHeight 960, scrollHeight 30517). Stepping that node's scrollTop by 1800 collected 128 unique names; exact name RPT_FlatGrid stayed 0.
## Report consumption Edit is a split control; the caret is .icon-v-down.edit-nav-arrow and needs a real pointer click. Do not click navbar-authoring-enter for Edit with current selections.

```text
playwright-cli mousemove 1613 24; playwright-cli mousedown; playwright-cli mouseup  # .icon-v-down.edit-nav-arrow centre; then click .mstrd-EditItemContainer 'Edit with current selections'. NEVER click [data-feature-id=navbar-authoring-enter] for the seamless path.
```

Evidence: On Library 26.10 consumption of normal report, object prompt (3F1269F1174613C42C4853BE491D0F98), the Edit control is a split button: primary face [data-feature-id=navbar-authoring-enter].icon-info_edit (25x25) plus sibling DIV.icon-v-down.edit-nav-arrow (24x25, aria-label=Edit, aria-expanded). Parent LI has class has-arrow. playwright-cli click '.icon-v-down.edit-nav-arrow' returned success but left aria-expanded=false and no menu. Real-pointer mousemove+mousedown+mouseup at the caret centre opened .mstrd-DropdownMenu--dockRight whose only visible item is .mstrd-EditItemContainer text 'Edit with current selections' (no Edit without data).
## Library report consumption Edit caret is .icon-v-down.edit-nav-arrow; playwright-cli click no-ops, real-pointer opens a menu whose only item is Edit with current selections.

```text
const a=document.querySelector('.icon-v-down.edit-nav-arrow'); const r=a.getBoundingClientRect(); const cx=Math.round(r.x+r.width/2), cy=Math.round(r.y+r.height/2); // playwright-cli mousemove cx cy; mousedown; mouseup. Do NOT click [data-feature-id=navbar-authoring-enter] (ordinary Edit / saved base load). Menu: .mstrd-DropdownMenu text 'Edit with current selections'. Tag span.mstr-menu-content then click.
```

Evidence: On normal report, object prompt 3F1269F1174613C42C4853BE491D0F98 consumption after Add to Library, Edit is a split control: primary face [data-feature-id=navbar-authoring-enter] 25x25 at x=1575 (ordinary Edit) plus sibling DIV.icon-v-down.edit-nav-arrow aria-label=Edit role=button 24x25 at x=1601. playwright-cli click of the tagged caret left aria-expanded=false and no menu. Real-pointer mousemove 1613,24 then mousedown/mouseup opened .mstrd-DropdownMenu with only item 'Edit with current selections'. Choosing that item navigated this tab to .../K53--K46/edit without .mstrPromptEditor.
## Library report consumption Add to Library is [data-feature-id=navbar-add-to-library-report], not library-item-context-menu-add-to-library.

```text
playwright-cli click '[data-feature-id=navbar-add-to-library-report]' // after click the fid is gone; [data-feature-id=library-item-context-menu-add-to-library] stays absent
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption after answering the object prompt, [data-feature-id=library-item-context-menu-add-to-library] was absent. Visible Add to Library was [data-feature-id=navbar-add-to-library-report] aria-label 'Add to library: Use this option to add this report to your library'. Clicking it hid the control (addStillVis false) and left the tab on the same consumption URL. CS-5 then proceeded to view-filter + Edit with current selections.
## Report consumption Add to Library is navbar-add-to-library-report, not library-item-context-menu-add-to-library.

```text
playwright-cli click '[data-feature-id=navbar-add-to-library-report]'
# after click: document.querySelector('[data-feature-id=navbar-add-to-library-report]') is gone (already a shortcut)
```

Evidence: Library 26.10 consumption of 3F1269F1174613C42C4853BE491D0F98. Visible toolbar control was [data-feature-id=navbar-add-to-library-report] aria-label 'Add to library: Use this option to add this report to your library' with innerText 'Add to Library'. [data-feature-id=library-item-context-menu-add-to-library] was absent. After playwright-cli click of navbar-add-to-library-report the control unmounted (addGone true).
## Consumption Filter Data element-list ticks are native input[type=checkbox]; use playwright-cli check, because click toggles and .ag-checked is absent.

```text
const grid=document.querySelector('.element-grid-custom');
const row=[...grid.querySelectorAll('.ag-row')].find(r=>/^\s*Electronics\s*$/.test((r.innerText||'').trim()));
const inp=row.querySelector('input[type=checkbox]'); inp.setAttribute('data-qa-elinp','1');
playwright-cli check '[data-qa-elinp="1"]'
# assert inp.checked===true; do not wait for .ag-checked
```

Evidence: Filter Data view-filter element picker (.element-grid-custom) for Category listed Books/Electronics/Movies/Music. Each row has a class-less input[type=checkbox] in .ag-column-first. playwright-cli click on that input reported success but a later click on the first cell toggled it off (checked true then false). playwright-cli check on the tagged input set Electronics.checked true and wrapper class ant-checkbox-wrapper was not used here (native ag-grid checkbox).
## An open Show Subtotals ReactModal curtain intercepts navbar-authoring-enter until Done/Cancel.

```text
document.querySelector('.ReactModal__Overlay.mstr-rc-dialog-curtain')
playwright-cli click 'button:has-text("Cancel")'
# then playwright-cli click '[data-feature-id=navbar-authoring-enter]'
```

Evidence: Show Totals opened ReactModal Show Subtotals with overlay class ReactModal__Overlay mstr-rc-dialog-curtain. playwright-cli click [data-feature-id=navbar-authoring-enter] then timed out: that overlay intercepts pointer events. Dismiss via button text Done or Cancel before Edit.
## Library report consumption Add to Library is navbar-add-to-library-report, not library-item-context-menu-add-to-library.

```text
playwright-cli click '[data-feature-id=navbar-add-to-library-report]'
```

Evidence: On source 3F1269F1174613C42C4853BE491D0F98 consumption, [data-feature-id=library-item-context-menu-add-to-library] was absent. Visible Add to Library was BUTTON [data-feature-id=navbar-add-to-library-report] aria-label 'Add to library: Use this option to add this report to your library'. After click the button unmounted; URL stayed /K53--K46 without /edit.
## Committed Global Search for exact name RPT_WithPageBy ranks inventory object RPT_BCIN8337_WithPageByStructure first; opening the first row silently substitutes the unresolved fixture.

```text
const rows=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.className.trim()==='mstrd-GlobalSearchResultListItem'&&e.offsetHeight>0);
const exact=rows.filter(e=>((e.querySelector('.mstrd-GlobalSearchResultListItem-link')||{}).textContent||'').trim()==='RPT_WithPageBy');
// exact.length===0 on this env. Do NOT click the first row (RPT_BCIN8337_WithPageByStructure). Block fixture/DEPENDENCY_BLOCKED.
```

Evidence: Committed Global Search query RPT_WithPageBy on Library 26.10 tec-l-1183620: title Global Search - Library, counts All (129) Reports (129), 0 .mstrd-QuickSearchShortcutItem. First visible .mstrd-GlobalSearchResultListItem-link was RPT_BCIN8337_WithPageByStructure (By mstr1). Exact-name rows with textContent === RPT_WithPageBy: 0. Stepping .mstrd-SearchResultsListContainer-content scrollTop by 1800 collected 124 unique names; RPT_WithPageBy stayed 0; RPT_BCIN8337_WithPageByStructure was the only WithPageBy-ish name. Did not click the first row. Screenshot 002-search-rpt-withpageby-missing.png.
## Report consumption Edit caret needs hover then playwright-cli click; split CLI mousedown/mouseup at the caret centre can no-op even when elementFromPoint hits the arrow.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'; sleep 2; playwright-cli click '.icon-v-down.edit-nav-arrow'; then click .mstrd-EditItemContainer 'Edit with current selections'. NEVER click [data-feature-id=navbar-authoring-enter] for the seamless path. Split CLI mousemove/mousedown/mouseup at the caret centre may leave aria-expanded=false.
```

Evidence: On Library 26.10 consumption of operator subtotal 6AEC78726846331E768A9FAEC827AA3B, split CLI mousemove 1613 24 then mousedown/mouseup (with and without a 1s gap) left .icon-v-down.edit-nav-arrow aria-expanded=false and 0 .mstrd-DropdownMenu. elementFromPoint at the caret centre hit the caret (hitOk true, no tooltip). hover '.icon-v-down.edit-nav-arrow' then playwright-cli click of the same selector opened .mstrd-DropdownMenu whose only item was .mstrd-EditItemContainer 'Edit with current selections'. Did not click navbar-authoring-enter.
## When Edit-caret mousemove+mousedown/up no-ops, playwright-cli hover on .icon-v-down.edit-nav-arrow opens Edit with current selections.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'; then tag .mstrd-EditItemContainer / span.mstr-menu-content 'Edit with current selections' and click. Do NOT click [data-feature-id=navbar-authoring-enter].
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption after Add to Library and Cost descending sort, isolated playwright-cli mousemove 1613 24 then mousedown/mouseup (caret centre, elementFromPoint hit .icon-v-down.edit-nav-arrow) left aria-expanded=false and no .mstrd-DropdownMenu. A later playwright-cli hover '.icon-v-down.edit-nav-arrow' opened .mstrd-DropdownMenu--dockRight whose only visible item was .mstrd-EditItemContainer text 'Edit with current selections'. The caret locator then unmounted (run-code getAttribute timed out). Tagging the LI and clicking it navigated this tab to .../K53--K46/edit without .mstrPromptEditor.
## Library report consumption Add Attributes is the xtab header menu .mnu--add-attr; it is disabled until an unused template attribute exists, then Before/After opens a CheckList MenuEditor committed with OK.

```text
playwright-cli click '.ag-header-cell[col-id=category0]' right
# Add Attributes disabled when no unused attrs: .mnu--add-attr.disabled
# after Remove of an attr, hover Add Attributes -> Before/After; hover After:
# .mstrmojo-ui-MenuEditor .mstrmojo-ui-CheckList .item.unit  (click -> .selected)
# then playwright-cli click '.mstrmojo-ui-MenuEditor .mstrmojo-Button.hot'  # OK
# verify consumption headers include the added name; axis is After the right-clicked header
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption, Category+Subcategory already on the grid made header-RMC Add Attributes class 'item non-int mnu--add-attr disabled'. After Remove of Subcategory, the same item became 'item pop mnu--add-attr'. Hover opened Before/After; After hover opened .mstrmojo-ui-MenuEditor with .mstrmojo-ui-CheckList .item.unit 'Subcategory' plus .mstrmojo-Button.hot OK. Clicking the unit selected it (class 'selected'); OK restored headers Category, Subcategory, Cost and 6 Books rows.
## Report consumption Edit caret real-pointer can no-op on the first down/up; hover the tagged caret then mousedown/mouseup with no pause between them.

```text
const a=document.querySelector('.icon-v-down.edit-nav-arrow'); a.setAttribute('data-qa-caret','1');
playwright-cli hover '[data-qa-caret="1"]'
# then mousemove 1613 24; mousedown; mouseup  (no sleep between down/up)
# NOT playwright-cli click '.icon-v-down.edit-nav-arrow' and NOT [data-feature-id=navbar-authoring-enter]
# menu: .mstrd-DropdownMenu--dockRight .mstrd-EditItemContainer text 'Edit with current selections'
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption after Add Attributes, .icon-v-down.edit-nav-arrow centre was 1613,24 and elementFromPoint hitOk true. First real-pointer mousemove+mousedown+mouseup (0.2s between down/up) left aria-expanded false and 0 .mstrd-DropdownMenu. Recovery: tag caret, playwright-cli hover, mousemove 1613 24, mousedown then mouseup with no pause — opened .mstrd-DropdownMenu--dockRight whose only item is .mstrd-EditItemContainer 'Edit with current selections'.
## Canonical recipe

Keep Only/Exclude absence is context-bound (this Library report consumption object/menu). Do not declare the whole Library report surface unsupported. Next section is the cell/header menu evidence; later copies add Shift+F10/navbar/seamless-editor probes.

Postcondition: `UI_CONTROL_ABSENT` for the missing Keep Only/Exclude check in that context. Do **not** substitute Filter Data / VIEW FILTER. If ordinary Edit (`navbar-authoring-enter`, new paused excludeData instance) fired, do not call that Keep Only absence; record the misclick, do not File > Save over the source, and recover on the caret path ([report-authoring.md](./report-authoring.md) `.mstrd-EditItemContainer` evidence).

## Library report consumption cell and header menus do not expose Keep Only or Exclude (dashboard-only gesture).

```text
playwright-cli click '.ag-cell[col-id=category0]' right
# menu: Drill, Copy Cell, Copy Cell with Header — no Keep Only/Exclude
playwright-cli click '.ag-header-cell[col-id=category0]' right
# menu: Sort Ascending/Descending, Advanced Sort ..., Drill, Show Totals, Display Attribute Forms, Move, Add Attributes, Remove
```

Evidence: On source 3F1269F1174613C42C4853BE491D0F98 Library report consumption (clean 4-row Category/Cost after Reset+prompt Apply Category + Region Northeast): right-click Books .ag-cell[col-id=category0] opened .mstrmojo-xtab-menu mnu--xtab-cell with only Drill / Copy Cell / Copy Cell with Header. Right-click Category header opened Sort Ascending/Descending, Advanced Sort ..., Drill, Show Totals, Display Attribute Forms, Move, Add Attributes, Remove. No Keep Only or Exclude item, including hidden. Same absence on leftover Electronics+Subcategory grid (Cameras cell: Sort/Drill/Number Format/Copy; Category header: Sort/Drill/Hide All Totals/Edit Totals/Display Attribute Forms/Move/Add Attributes disabled/Remove). Shift+F10 on Cameras matched the cell menu. mstrmojo VIBox menuCfg empty; no keep/exclude/include across menuBtnInfo. Visualization Options hover-btn 0x0. Body text had no Keep Only/Exclude. Screenshots 005/006/007/011/012.
## Library report consumption Reset is an inline Yes/No confirm; Yes re-prompts instead of restoring the live executed instance.

```text
playwright-cli click '[aria-label=Reset].icon-tb_reset'
# inline Reset? Yes / No (not .mstrd-MessageBox)
playwright-cli click 'button.mstrd-Button:has-text("Yes")'
# then .mstrPromptEditor visible; footer 0 Rows, 0 Columns
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption, [aria-label=Reset].icon-tb_reset was aria-disabled=true while VIEW FILTERS Category Electronics plus totals were showing (treated as original status). After later enabling, click opened an inline Reset? Yes/No bar (BUTTON.mstrd-Button Yes at x=231 y=12; No at x=276). Yes did not restore the executed grid: it re-opened .mstrPromptEditor at 0 Rows, 0 Columns with Selected:(none) and Region Northeast pre-filled. Apply after adding Category returned the clean 4-row Category/Cost grid. Screenshot 008/009.
## Library report consumption Display Attribute Forms is .mnu--xtab-attr-forms opening .report-attr-forms-dialog; uncheck the default-forms box before ID/DESC can be changed.

```text
playwright-cli click '.ag-header-cell[col-id=callCenter1]' right
playwright-cli click '.item.mnu--xtab-attr-forms'
# dialog: .ReactModal__Content.report-attr-forms-dialog
playwright-cli uncheck '.report-attr-forms-default input.ant-checkbox-input'
# then check the ID wrapper; skip Hyperlink if unused
playwright-cli click '.report-attr-forms-dialog button.ant-btn-primary:has-text("Done")'
# oracle: extra .ag-header-cell[col-id=callCenter1_1] plus numeric ID cells
```

Evidence: On Revenue per Customer 2DA151E14F2F906EBBDC2F8F4546D032 consumption, right-click .ag-header-cell[col-id=callCenter1] opened .mstrmojo-xtab-menu with item .mnu--xtab-attr-forms 'Display Attribute Forms'. Click opened ReactModal .report-attr-forms-dialog titled Attribute Forms - Call Center. 'Use the attribute default list of forms' was checked and .report-attr-forms-selection had class disabled, so DESC/ID/Hyperlink checkboxes were ant-checkbox-wrapper-disabled. Unchecking .report-attr-forms-default input.ant-checkbox-input enabled the list. Checking ID then Done added col-id callCenter1_1 with IDs 8/14/5/17/11 beside DESC Milwaukee/Fargo. Hyperlink left unchecked. Did not File > Save.
## playwright-cli check on report-attr-forms-dialog ant-checkbox can Error 'did not change its state' while the React wrapper is already checked.

```text
const wrap=[...document.querySelectorAll('.report-attr-forms-dialog .ant-checkbox-wrapper')].find(e=>(e.innerText||'').trim()==='ID');
const inp=wrap.querySelector('input');
inp.setAttribute('data-qa-form-id','1');
playwright-cli check '[data-qa-form-id="1"]'
# ignore CLI Error; re-probe wrap.className includes ant-checkbox-wrapper-checked and inp.checked===true
```

Evidence: In .report-attr-forms-dialog after unchecking default-forms, tagged the ID input.ant-checkbox-input and ran playwright-cli check. CLI printed Error: Clicking the checkbox did not change its state, but a follow-up probe showed the ID .ant-checkbox-wrapper with checked:true. Done then added callCenter1_1 ID cells. Native input.checked is not the React oracle here.
## Updating an existing consumption view-filter element list is Qualification Menu Edit plus native checkbox uncheck/check, then Done and Apply — adding a first filter is not enough for this CS-2 extra-manipulation check.

```text
playwright-cli click '[data-feature-id=navbar-report-filter]'
# tag button.predicate-context-menu on the Category card, click, then Edit
# .element-grid-custom rows have native input[type=checkbox]; click toggles
playwright-cli uncheck '[data-qa-el-books="1"]'
playwright-cli check '[data-qa-el-elec="1"]'
playwright-cli click '[data-qa-vf-done="1"]'
playwright-cli click '.filter-apply-button button'
# oracle: .mstrd-FilterSummaryBar includes 'VIEW FILTERS | Category (in list Electronics)' and not Books
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption leftover VIEW FILTERS Category (in list Books) / grid Books $506,490. Opened Filter Data via [data-feature-id=navbar-report-filter] (bare aria-label=Filter is a 2-element miss). Qualification Menu Edit opened .element-grid-custom with Books checked. playwright-cli uncheck Books then check Electronics enabled Done. After Apply, bar VIEW FILTERS | Category (in list Electronics) and grid Electronics $4,909,404. After Edit with current selections, FILTER > View Filter chip Category Electronics; .mstrd-FilterSummaryBar count 0 in editor.
## Hover on the consumption Edit caret can open Edit with current selections and unmount the caret, so a subsequent click of .icon-v-down.edit-nav-arrow fails even though the menu is already open.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'; then if .mstrd-EditItemContainer 'Edit with current selections' is visible, click that LI (tag span.mstr-menu-content). Do not require a second click of the caret; it may already be gone. NEVER click [data-feature-id=navbar-authoring-enter].
```

Evidence: On Library 26.10 consumption of operator-confirmed advanced sort FB98AE216C4E7C2620956FAF7FBD5FC1, .icon-v-down.edit-nav-arrow was 24x25 at 1601,11 (centre 1613,24) and elementFromPoint hit the caret. playwright-cli hover opened .mstrd-DropdownMenu--dockRight whose only item was .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. The follow-up playwright-cli click '.icon-v-down.edit-nav-arrow' then printed Error: does not match any elements (exit 0). Tagging the already-open LI and clicking [data-qa-seamless=1] navigated this tab to .../K53--K46/edit. Did not click navbar-authoring-enter.
## Committed Global Search for exact name RPT_NormalElementPrompt returns 0 exact-name rows while ranking unrelated RPT_* first and listing RPT_PromptFilter_001 / RPT_AttributeElementPrompt; opening those silently substitutes the unresolved element-prompt fixture.

```text
const rows=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.className.trim()==='mstrd-GlobalSearchResultListItem'&&e.offsetHeight>0);
const exact=rows.filter(e=>((e.querySelector('.mstrd-GlobalSearchResultListItem-link')||{}).textContent||'').trim()==='RPT_NormalElementPrompt');
// exact.length===0 on this env. Do NOT click RPT_PromptFilter_001 or RPT_AttributeElementPrompt. Block fixture/DEPENDENCY_BLOCKED.
```

Evidence: Committed Global Search query RPT_NormalElementPrompt on Library 26.10 tec-l-1183620: title Global Search - Library, counts All (130) Reports (130), 0 .mstrd-QuickSearchShortcutItem. First visible .mstrd-GlobalSearchResultListItem-link was RPT_GrossRevenue. Exact-name rows with textContent === RPT_NormalElementPrompt: 0. Stepping .mstrd-SearchResultsListContainer-content collected 129 unique names; RPT_NormalElementPrompt stayed 0. The same list DID include RPT_PromptFilter_001 and RPT_AttributeElementPrompt. Did not click either substitute. Screenshot 002-search-rpt-normalelementprompt-missing.png.
## Library report consumption header Move is a.mnu--move-unit; hover opens To Columns (.mnu--move-columns) / To Page-by (.mnu--move-page-by) when the object is already on rows.

```text
playwright-cli click '.ag-header-cell[col-id=category0]' right
playwright-cli hover '.mnu--move-unit'
playwright-cli click '.mnu--move-columns'
# submenu when object is on rows: To Columns / To Page-by (no To Rows). Classes: a.mnu--move-columns, a.mnu--move-page-by.
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption, Category was on rows (headers Category+Cost, 4 Rows 1 Columns). playwright-cli click '.ag-header-cell[col-id=category0]' right opened .mstrmojo-xtab-menu with item a.item.pop.mnu--move-unit text Move. playwright-cli hover '.mnu--move-unit' opened a sibling .mstrmojo-ui-Menu with a.mnu--move-columns 'To Columns' and a.mnu--move-page-by 'To Page-by' (no To Rows because Category was already on rows). Click .mnu--move-columns flipped Category onto columns: group headers Books/Electronics/Movies/Music, footer 1 Rows 4 Columns. After Edit with current selections, editor .template-editor-content-columns chips were Category + Metric Names and Rows (0).
## Library report consumption Number Format is .mstrmojo-vi-ui-editors-NumberFormatterEditor; change category via .nf-shortcut-percentage (or currency/fixed) then click .nf-editor-btn-apply, which is disabled until a change.

```text
playwright-cli click '.ag-header-cell[col-id=cost2]' right
# tag a.mstrmojo-ui-Menu-item text 'Number Format' then click
playwright-cli click '.mstrmojo-Button.nf-shortcut-percentage'
# oracle: .nf-category text Percentage; .nf-editor-btn-apply no longer disabled
playwright-cli click '.nf-editor-btn-apply'
# cells ,065 -> 5806452.60%
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption, right-click .ag-header-cell[col-id=cost2] opened .mstrmojo-xtab-menu with Number Format as a.item.mstrmojo-ui-Menu-item (no mnu-- class). Click opened .mstrmojo-Editor.mstrmojo-vi-ui-editors-NumberFormatterEditor.modal titled Number Format. Category is .mstrmojo-ui-Pulldown.nf-PullDown.nf-category (initial Automatic). Shortcuts .mstrmojo-Button.nf-shortcut-currency / .nf-shortcut-percentage / .nf-shortcut-fixed. Apply .nf-editor-btn-apply starts with class disabled until the category changes. Clicking .nf-shortcut-percentage set category Percentage and enabled Apply. After Apply, Cost cells ,065.. became 5806452.60%.. Dialog then unmounted.
## A My Library shortcut consumption open of a prompted report can skip the first-run prompt and reopen the last executed instance; use navbar-reprompt to record Selected.

```text
playwright-cli click '[data-feature-id=navbar-reprompt]'; # then read .mstrPromptEditor Selected cart; Apply via div.mstrPromptEditorButtonRun
```

Evidence: Lane qa-an earlier run-w4 as ai-admin-4 tab-new of 3F1269F1174613C42C4853BE491D0F98 (no /edit). Add to Library was already absent. First hydrate skipped .mstrPromptEditor and rendered 24 Rows, 1 Columns Category/Subcategory/Cost with REPORT FILTERS Region (DESC)=Northeast (Last Updated 09/10/2026 3:05:46 PM). navbar-reprompt then showed Selected: Category Subcategory and Region Northeast. Apply left the same grid.
## Hover on the consumption Edit caret can open Edit with current selections and unmount the caret; click the already-open LI, never navbar-authoring-enter.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# if .mstrd-EditItemContainer 'Edit with current selections' is visible, tag and click it.
# Do not click .icon-v-down.edit-nav-arrow again; it may already be gone.
# NEVER click [data-feature-id=navbar-authoring-enter].
```

Evidence: After Remove of Subcategory on 3F1269F1174613C42C4853BE491D0F98, hover of tagged .icon-v-down.edit-nav-arrow (centre 1613,24) opened .mstrd-DropdownMenu whose only item was .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Clicking [data-qa-seamless=1] navigated this tab to .../K53--K46/edit. PUT renderMode 204 twice on instance E07C469DCE4A684601A08D8EFC5A475E. Did not click navbar-authoring-enter. Did not File > Save.
## On an object-prompted report, consumption Add Attributes stays disabled until the unused attribute is in the prompt Selected list; re-prompt and Add it before Remove can leave one attribute plus one metric.

```text
playwright-cli click '[data-feature-id=navbar-reprompt]'
# Available Subcategory, Selected Category; click row then:
playwright-cli click '.mstrPromptEditor span.mstrBGIcon_tbAdd[title="Add"]'
playwright-cli click 'div.mstrPromptEditorButtonRun'
# then:
playwright-cli click '.ag-header-cell[col-id=subcategory1]' right
playwright-cli click 'a.mnu--xtab-remove'
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption leftover Category+Cost (4 rows), header-RMC Add Attributes was class 'item non-int mnu--add-attr disabled' even though Subcategory exists in the project. navbar-reprompt opened the object prompt with Available: Subcategory and Selected: Category. Adding Subcategory then Apply produced headers Category, Subcategory, Cost (24 rows). Header-RMC a.mnu--xtab-remove on .ag-header-cell[col-id=subcategory1] restored Category+Cost (4 rows).
## A Library report consumption open can be a live executed instance even at 0 Rows, 0 Columns when the authored report filter excludes all data; do not treat the empty-view message as a failed load or invent a prompt.

```text
playwright-cli --raw eval '() => ({ footer: (document.querySelector(".report-footer__right")||{}).innerText, empty: /No data returned for this view/.test(document.body.innerText||""), prompt: !!document.querySelector(".mstrPromptEditor") })'
# empty+Last Updated+prompt false => live instance; proceed to Add to Library then Edit with current selections
```

Evidence: Same live instance 2557EA053549CB652470309F37A9F9E3 executed with 0 .ag-cell and body text 'No data returned for this view. This might be because the applied filter excludes all data.' Footer still had Last Updated 09/10/2026 3:30:12 PM. POST .../instances?useDocumentInstance=true&messageId=2557EA... => 201 then GET checkPrompted=true => 200. Seamless Edit PUT renderMode 204 twice on that same instance; Last Updated unchanged.
## After the operator_confirmed_reuse Save-As copy exists, committed Global Search for exact name RPT_FlatGrid returns oid 8737134C9949032C8EEDDB9BB4D7DAC3 as the first Reports row; pick that href, not a fuzzy RPT_* substitute.

```text
const want='8737134C9949032C8EEDDB9BB4D7DAC3'; const row=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.className.trim()==='mstrd-GlobalSearchResultListItem'&&e.offsetHeight>0).find(e=>((e.querySelector('.mstrd-GlobalSearchResultListItem-link')||{}).getAttribute('href')||'').toUpperCase().includes(want)); row.setAttribute('data-qa-gs','1'); playwright-cli click '[data-qa-gs="1"] .mstrd-GlobalSearchResultListItem-link'
```

Evidence: Committed navbar search RPT_FlatGrid then Enter on qa-an earlier run-w4: title Global Search - Library, 0 .mstrd-QuickSearchShortcutItem, counts All (155) Reports (155). First visible .mstrd-GlobalSearchResultListItem-link was exact name RPT_FlatGrid href /app/B7CA92F04B9FAE8D941C3E9B7E0CD754/8737134C9949032C8EEDDB9BB4D7DAC3 By ai-admin-2. Clicking that name link opened consumption .../8737134C9949032C8EEDDB9BB4D7DAC3/K53--K46 (no /edit). Screenshot 002-search-rpt-flatgrid.png.
## Unprompted report consumption Edit dropdown is still one item only (Edit with current selections); hover opens it and unmounts the caret; choosing it is isSeamlessEditing true via PUT renderMode 204 on the live instance.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'; if .mstrd-EditItemContainer 'Edit with current selections' is visible, tag and click it. Do not click .icon-v-down.edit-nav-arrow again (caret may already be gone). NEVER click [data-feature-id=navbar-authoring-enter]. Oracle: PUT .../instances/{id}/renderMode 204, span.single-icon-library-resume absent, [data-feature-id=report-authoring-toolbar-pause] present, .mstrPromptEditor absent.
```

Evidence: On unprompted RPT_FlatGrid consumption 8737134C9949032C8EEDDB9BB4D7DAC3, Edit face [data-feature-id=navbar-authoring-enter] 25x25 at x=1575 plus sibling .icon-v-down.edit-nav-arrow 24x25 at 1601,11 (centre 1613,24) aria-expanded=false. playwright-cli hover of the caret opened .mstrd-DropdownMenu whose only visible item was .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Edit without data absent. Clicking the tagged LI navigated this tab to .../K53--K46/edit. PUT .../instances/4CADFF64494B668184C5219E066EE693/renderMode 204 twice body {"mode":"edit"}; zero excludeData=true; zero new instance POST. .mstrPromptEditor absent; resume absent; report-authoring-toolbar-pause present; footer Last Updated stayed 09/10/2026 7:42:44 PM with 234 vizKey cells. Did not click navbar-authoring-enter. Did not File > Save. Did not open a dossier.
## Library report consumption Edit caret is present on RPT_FlatGrid even while Add to Library is still visible; Add to Library is not a prerequisite for the split Edit dropdown.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'; // menu .mstrd-DropdownMenu--dockRight .mstrd-EditItemContainer 'Edit with current selections'. Add to Library [data-feature-id=navbar-add-to-library-report] may still be visible. NEVER click [data-feature-id=navbar-authoring-enter].
```

Evidence: RPT_FlatGrid consumption 8737134C9949032C8EEDDB9BB4D7DAC3/K53--K46 on qa-an earlier run-w5. .icon-v-down.edit-nav-arrow was 24x25 at 1601,11 (centre 1613,24, aria-expanded=false, elementFromPoint hitOk) while [data-feature-id=navbar-add-to-library-report] was still visible 115x32. Hover of the tagged caret opened .mstrd-DropdownMenu--dockRight whose only visible item was .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Did not click navbar-authoring-enter. Did not click Add to Library. Screenshots 003/004/005.
## Library report consumption open probes GET /api/objects/{oid}?type=55 first (document) and 404s; type=3 (report) then 200.

```text
GET /api/objects/<oid>?type=55 => 404; GET /api/objects/<oid>?type=3 => 200; then POST /api/dossiers/instances 201 and POST /api/model/reports/<oid>/instances 201
```

Evidence: Opening RPT_FlatGrid consumption 8737134C9949032C8EEDDB9BB4D7DAC3 produced GET /MicroStrategyLibrary/api/objects/8737134C9949032C8EEDDB9BB4D7DAC3?type=55 => 404, then GET ...?type=3 => 200. Console also logged Failed to load resource 404 on the type=55 URL. Grid still rendered 234 .ag-cell and footer 33 Rows, 5 Columns. Do not treat type=55 404 as a missing fixture.
## Committed Global Search for logical name RPT_NormalObjectPrompt can rank the operator Save As copy 0C8EF0EE9F4988A505BC08B2A2E1D2DD first; still open the Reports result whose href contains that oid and never the source 3F1269F1174613C42C4853BE491D0F98.

```text
const want='0C8EF0EE9F4988A505BC08B2A2E1D2DD'; const row=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.className.trim()==='mstrd-GlobalSearchResultListItem'&&e.offsetHeight>0).find(e=>((e.querySelector('.mstrd-GlobalSearchResultListItem-link')||{}).getAttribute('href')||'').toUpperCase().includes(want)); row.setAttribute('data-qa-gs','1'); playwright-cli click '[data-qa-gs="1"] .mstrd-GlobalSearchResultListItem-link'
```

Evidence: Committed navbar search RPT_NormalObjectPrompt on Library 26.10 tec-l-1183620: title Global Search - Library, All (155) Reports (155), 0 .mstrd-QuickSearchShortcutItem. First .mstrd-GlobalSearchResultListItem-link was RPT_NormalObjectPrompt href .../0C8EF0EE9F4988A505BC08B2A2E1D2DD (By mstr1 Modified 1hr ago). Tagged that href oid and opened consumption /K53--K46. Did not open source 3F1269F1174613C42C4853BE491D0F98.
## On this object-prompted report copy, Keep Only/Exclude stay absent; Add Attributes is disabled while Category and Subcategory are both on the grid and becomes After->Subcategory after Remove; Page-by selectors are absent.

```text
playwright-cli click '.ag-header-cell[col-id=subcategory1]' right; playwright-cli click 'a.mnu--xtab-remove'; playwright-cli click '.ag-header-cell[col-id=category0]' right; playwright-cli hover '.mnu--add-attr'; playwright-cli hover After; click .item.unit Subcategory then .mstrmojo-ui-MenuEditor .mstrmojo-Button.hot
```

Evidence: On 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption after Category+Subcategory prompt Apply: cell RMC Audio Equipment items Sort Ascending/Descending, Drill, Number Format, Copy Cell, Copy Cell with Header (keep=false exclude=false). Category header RMC Add Attributes class mnu--add-attr disabled until Subcategory was Removed (grid 24->1 row Electronics/Cost). Then hover Add Attributes -> After opened .mstrmojo-ui-MenuEditor CheckList unit Subcategory; OK restored headers Category, Subcategory, Cost and 6 Electronics rows. Cost Sort Ascending reordered Audio Equipment $763,190 first to Computers $394,836 first. Category Show Totals Total By Position Done added Total $4,909,404 (7 Rows). .mstrmojo-ReportPageBySelector-Box count 0.
## A My Library shortcut consumption reopen of a prompted report can skip .mstrPromptEditor and reuse the last executed instance including an unchanged Last Updated stamp, rather than POST a new instance with this-open clock.

```text
playwright-cli click '[data-qa-gs-link="1"]'; playwright-cli tab-select <new>; // probe .mstrPromptEditor (often false) and .report-footer__right Last Updated (may equal prior instance, not nowLocal)
```

Evidence: Committed Global Search of RPT_NormalObjectPrompt oid 0C8EF0EE9F4988A505BC08B2A2E1D2DD as ai-admin-1 (My Library shortcut already added on this lane) opened .../K53--K46 with no /edit. .mstrPromptEditor was absent. .report-wrapper.consumption-mode, 7 Rows, VIEW FILTERS Category Electronics, Cost ASC Computers $394,836 first, Last Updated 09/10/2026 7:46:02 PM — identical to this user's prior persist-list instance, stamp did not jump to this-open clock.
## Canonical recipe

Filter Data is **VIEW FILTER**, not Keep Only. Next section is the opener (`[data-feature-id=navbar-report-filter]`; bare `[aria-label=Filter]` is a 2-element miss). Earlier flyout recipes above show `.icon-pnl_add-new` committing VIEW FILTERS chips.

Postcondition: VIEW FILTERS chip / manipulations POST. Never treat Filter Data as Keep Only/Exclude.

## Library report consumption Filter Data opener is [data-feature-id=navbar-report-filter]; bare [aria-label=Filter] also matches the summary-bar chip icon.

```text
playwright-cli click '[data-feature-id=navbar-report-filter]'
```

Evidence: On RPT_NormalObjectPrompt consumption, playwright-cli click '[aria-label=Filter]' failed strict mode with 2 elements: DIV[data-feature-id=navbar-report-filter].icon-tb_filter_n and SPAN.mstr-icons-lib-icon inside the FilterSummaryBar REPORT FILTERS chip.
## Library consumption ordinary Edit (primary navbar-authoring-enter face, caret unused) opens a new paused excludeData Report Editor instance on the saved base and does not carry consumption VIEW FILTERS, sort, or totals.

```text
playwright-cli click '[data-feature-id=navbar-authoring-enter]'  # do NOT click .icon-v-down.edit-nav-arrow; that is Edit with current selections. Oracle: POST .../instances?newDocumentInstance=true 201 then GET ...?excludeData=true&checkPrompted=true 200; zero PUT .../renderMode; resume + Data Retrieval Paused; View Filter empty.
```

Evidence: Lane qa-an earlier run-w2 as ai-admin-2. Consumption of Save As copy 0C8EF0EE9F4988A505BC08B2A2E1D2DD had VIEW FILTERS Category Electronics, Cost desc Cameras first, Total $4,909,404. Clicked [data-feature-id=navbar-authoring-enter] without expanding .icon-v-down.edit-nav-arrow. DELETE consumption instance E1D0828C... 204; POST .../instances?newDocumentInstance=true 201; GET new instance 68FDCFB7...?excludeData=true&checkPrompted=true 200; zero PUT renderMode. Editor paused (resume icon, Data Retrieval Paused, 0 viz cells); axis Rows object prompt (category subcategory); View Filter empty click-to-create; no Electronics.
## Library object-prompted report grids do not expose Keep Only or Exclude on cell, header, Shift+F10, or navbar menus in consumption or the seamless editor.

```text
playwright-cli click '.ag-cell[col-id=category0]' right; [...document.querySelectorAll('.mstrmojo-ui-Menu-item')].filter(e=>e.getBoundingClientRect().width>4).map(e=>e.innerText); // Drill / Copy only — no Keep Only / Exclude
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption and after Edit with current selections /edit, Keep Only/Exclude were absent from: Cameras cell (Sort/Drill/Number Format/Copy), Books category cell (Drill/Copy), Category header (Sort/Advanced Sort/Drill/Show Totals/Display Attribute Forms/Move/Add Attributes disabled/Remove), Subcategory header (same plus Number Format), Shift+F10 on Books, navbar scan, editor Books cell (Drill/Copy). No keepish navbar fids.
## After seamless Edit with current selections, remaining VIEW FILTERS live on FILTER > View Filter .filter-expression-predicate cards, not FilterSummaryBar; Report Filter is the default sub-tab.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); [...document.querySelectorAll('.tab-view-container .tab-view-tab')].find(e=>/View Filter/i.test(e.innerText||'')).click(); [...document.querySelectorAll('.filter-expression-predicate')].filter(e=>e.getBoundingClientRect().width>2).map(e=>({aria:e.getAttribute('aria-label'), t:(e.innerText||'').replace(/\s+/g,' ').trim()}))
```

Evidence: After Edit with current selections on RPT_NormalObjectPrompt (0C8EF0EE9F4988A505BC08B2A2E1D2DD), URL .../K53--K46/edit, .mstrd-FilterSummaryBar unmounted. FILTER funnel opened Report Filter first (Shortcut to a Filter Region Filter). Clicking View Filter sub-tab .tab-view-tab showed Attribute Qualification cards Category Electronics AND Subcategory 22:Cameras. Grid still Electronics/Cameras/$1,021,946. .mstrPromptEditor absent.
## On this object-prompted report copy, Add Attributes stays disabled while Category and Subcategory are both on the grid; Remove Subcategory then Add Attributes After -> Subcategory is the consumption add-attribute path.

```text
playwright-cli click '.ag-header-cell[col-id=subcategory1]' right
playwright-cli click 'a.mnu--xtab-remove'
playwright-cli click '.ag-header-cell[col-id=category0]' right
playwright-cli hover '.mnu--add-attr'
# tag After item by exact text, hover it
playwright-cli click '.mstrmojo-ui-MenuEditor .item.unit'
playwright-cli click '.mstrmojo-ui-MenuEditor .mstrmojo-Button.hot'
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption /K53--K46 (no /edit): leftover executed instance already had Category+Subcategory+Cost. Category header Add Attributes was disabled. Right-click .ag-header-cell[col-id=subcategory1] -> a.mnu--xtab-remove dropped Subcategory (headers Category/Cost, 2 Electronics rows). Then Category header Add Attributes hover -> After opened .mstrmojo-ui-MenuEditor CheckList unit Subcategory; click unit then .mstrmojo-Button.hot OK restored headers Category, Subcategory, Cost and 7 Electronics rows. Axis after seamless edit: PageBy (0) Rows (2) Category Subcategory.
## Library report consumption and seamless-edit xtab menus on RPT_NormalObjectPrompt expose Sort/Drill/Copy (editor adds Move Left) and never Keep Only or Exclude.

```text
playwright-cli click '[data-qa-keep-cell="1"]' right
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-ui-Menu-item")].filter(e=>e.offsetHeight>0).map(e=>e.innerText.trim())'
# consumption Cameras: Sort Ascending, Sort Descending, Drill, Number Format, Copy Cell, Copy Cell with Header
# editor Cameras: Move Left, Sort Ascending, Sort Descending, Drill, Number Format, Copy Cell, Copy Cell with Header
# Keep Only/Exclude: []
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption /K53--K46 (no /edit), Cameras cell right-click menu was Sort Ascending/Descending, Drill, Number Format, Copy Cell, Copy Cell with Header. Electronics category cell: Drill/Copy only. Category header: Sort/Advanced Sort/Drill/Hide All Totals/Edit Totals/Display Attribute Forms/Move/Add Attributes disabled/Remove. Subcategory header: same plus Number Format. Shift+F10 duplicated the header menu. After Edit with current selections (PUT renderMode 204 x2 on FADD24C45542E134E98D55A28B45BB4F), editor Cameras cell added Move Left but still no Keep Only/Exclude. Screenshots 004-008 and 012.
## Once a subtotaled Library report consumption instance is already open, Edit with current selections issues only PUT renderMode 204 on that live instance and keeps Show totals visible on the editor grid.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag visible .mstrd-EditItemContainer 'Edit with current selections' (caret may unmount)
playwright-cli click '[data-qa-current-sel="1"]'
# after click: PUT .../instances/{id}/renderMode => 204 (twice); no POST /instances; vizKey-scoped Total cells remain; Last Updated unchanged
```

Evidence: Lane qa-an earlier run-w3 as ai-admin-3 opened Save As copy RPT_Subtotaled oid 12D8AE64174181B0FD11D58EE9BE5ED1 via committed Global Search Reports row (href .../12D8AE... no /edit; source 6AEC78726846331E768A9FAEC827AA3B not opened). Consumption already had Show totals on: 5 vizKey-scoped Total cells (4 subcategory1 group + 1 category60 grand), rows idx6 Total | 510239.275 and idx13 Total | 4970512.7316, footer 29 Rows, 1 Columns (Last Updated: 09/10/2026 9:03:32 PM). Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret; navbar-authoring-enter was not clicked. Clicking the item navigated this tab to .../K53--K46/edit. After the click, CLI network showed PUT .../instances/0E180F741D45FD871ABA178CEBF978A8/renderMode => 204 twice and zero POST /instances, zero excludeData, zero /instances/save or saveAs. Editor still 5 Total cells and Total | 510239.275 / 4970512.7316 / 949950.2305; Last Updated unchanged; .mstrPromptEditor absent; pause present; resume absent. Did not File > Save.
## Edit with current selections keeps a consumption Cost Sort Ascending: editor row order matches consumption (Computers $394,836 then TV's $759,998) via PUT renderMode 204.

```text
playwright-cli click '.ag-header-cell[col-id=cost2]' right; playwright-cli click 'a.mnu--xtab-sort-asc'; playwright-cli hover '.icon-v-down.edit-nav-arrow'; playwright-cli click '.mstrd-EditItemContainer'; // oracle: rows[0].cost==='$394,836' rows[1].cost==='$759,998' and PUT .../renderMode 204
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption (URL .../K53--K46, no /edit), leftover VIEW FILTERS Category Electronics left 7 Rows with 7 distinct Cost values. Cost header right-click showed icon-only a.mnu--xtab-sort-desc class on (leftover DESC Cameras $1,021,946 first). Clicking a.mnu--xtab-sort-asc reordered so first two distinct were Computers $394,836 then TV's $759,998. Hover .icon-v-down.edit-nav-arrow unmounted the caret and opened one-item .mstrd-EditItemContainer 'Edit with current selections'. Clicking that node (not navbar-authoring-enter) navigated this tab to .../K53--K46/edit. PUT /api/dossiers/0C8EF0EE.../instances/9DEA7AFD3E499F18D93ADB86F1C68EAA/renderMode => 204 twice. POST .../instances?newDocumentInstance=false => 201. Zero excludeData / instances/save / saveAs. Editor 7 rows byte-identical to consumption Cost-asc; first two still $394,836 then $759,998; .mstrPromptEditor absent; resume absent; pause present; Last Updated unchanged 09/10/2026 8:48:18 PM. Did not File > Save onto source 3F1269F1174613C42C4853BE491D0F98.
## Consumption Add Attributes is disabled until a prompted attribute is Removed; After must be tagged by exact text because Before matches first; Edit caret is .icon-v-down.edit-nav-arrow not navbar-authoring-enter.

```text
playwright-cli click '[data-qa-hdr-cat="1"]' right
playwright-cli hover '[data-qa-add-attr="1"]'
# tag After by exact innerText === 'After' (not /After|Before/)
playwright-cli click '[data-qa-after-exact="1"]'
playwright-cli click '[data-qa-sub-unit="1"]'
playwright-cli click '[data-qa-add-ok="1"]'
```

Evidence: On RPT_NormalObjectPrompt consumption 0C8EF0EE, Add Attributes on Category header RMC was disabled (class mnu--add-attr disabled) while both prompted attributes were on the grid. After Remove of Subcategory, the same item enabled and hover opened Before/After; After opened a MenuEditor checklist with only Subcategory. probe-menu's /^(After|Before)$/ finder tags Before first — must tag After by exact text. Caret .icon-v-down.edit-nav-arrow was 24x25 at 1601,11 aria-expanded=false before hover.
## Consumption-lane Edit with current selections after Add Attributes After keeps the added row attribute on the editor grid (Rows (2) Category Subcategory) via isSeamlessEditing PUT renderMode 204; ordinary Edit face must not be clicked.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag only .mstrd-EditItemContainer whose innerText is exactly 'Edit with current selections'
playwright-cli click '[data-qa-current-sel="1"]'
# oracle: URL gains /edit in place; newDocumentInstance=false; PUT renderMode 204; .template-editor-content-rows includes 'Rows (2) Category Subcategory'
```

Evidence: On lane qa-an earlier run-w1 as ai-admin-1, Save As copy 0C8EF0EE9F4988A505BC08B2A2E1D2DD opened consumption /K53--K46 without /edit. Add Attributes was disabled while Category+Subcategory were on the grid. Removed Subcategory then Add Attributes After Category -> Subcategory restored headers Category, Subcategory, Cost. Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Clicking only that container (not navbar-authoring-enter) navigated this tab to .../K53--K46/edit. POST .../instances?newDocumentInstance=false&useDocumentInstance=true => 201; PUT .../instances/94CFF113C4488F39440285B93D78802C/renderMode => 204 twice; persist []. Editor template-editor-content-rows 'Rows (2) Category Subcategory'; chips Category, Subcategory, Metric Names, Cost; vizKey headers category0/subcategory1/cost2. .mstrPromptEditor absent; resume absent; pause button present. Never File > Save onto source 3F1269F1174613C42C4853BE491D0F98.
## Edit with current selections on RPT_OutlineCompact keeps outline-compact mode but resets group expand/collapse to all-collapsed.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag .mstrd-EditItemContainer text Edit with current selections (caret may unmount)
playwright-cli click '[data-qa-current-sel="1"]'
# oracle: URL gains /edit; PUT .../instances/{id}/renderMode 204; viz still ag-Grid-AutoColumn Year+Cost; consumption-expanded 2020 becomes aria-expanded false with zero level-1 children
```

Evidence: On Save As copy RPT_OutlineCompact oid FCBD96B30844E405562E828F2CE05B9E, consumption /K53--K46 (no /edit, not source 977C11C542DA039CFFC2129C8FD6F0ED). Outline-compact headers Year auto-column + Cost. Default 2020 and 2021 both aria-expanded false. Click .ag-group-contracted on OUTLINE_SPLITTER;2020: 2020 aria-expanded true with Books $510,239 and Electronics $4,970,513; 2021 stayed collapsed. Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret. Clicking it navigated this tab to /K53--K46/edit. PUT renderMode 204 twice on instance E774EF672A482FDA141F17A972A7DE18. Zero excludeData. Last Updated unchanged 09/10/2026 9:24:01 PM. Editor still outline-compact Year+Cost but both 2020 and 2021 collapsed (aria-expanded false, zero ag-row-level-1) on first probe and 8s re-probe. Did not click navbar-authoring-enter. Did not File > Save.
## Edit with current selections keeps consumption Display Attribute Forms (Call Center DESC+ID, col-id callCenter1_1) on the editor vizKey grid via PUT renderMode 204.

```text
playwright-cli click '.ag-header-cell[col-id=callCenter1]' right; playwright-cli click '.item.mnu--xtab-attr-forms'; playwright-cli uncheck '.report-attr-forms-default input.ant-checkbox-input'; playwright-cli check '[data-qa-form-id="1"]'; playwright-cli click '.report-attr-forms-dialog button.ant-btn-primary:has-text("Done")'; playwright-cli hover '.icon-v-down.edit-nav-arrow'; playwright-cli click '.mstrd-EditItemContainer'; // oracle: vizKey .ag-header-cell[col-id=callCenter1_1] plus ID cells 8/14/5/17 and PUT .../renderMode 204
```

Evidence: Save As copy RPT_DisplayForms 615F290E9549F4F73EEF0990736E4069 consumption: Call Center header RMC .mnu--xtab-attr-forms opened .report-attr-forms-dialog; uncheck default then ID+Done added vizKey col-id callCenter1_1 IDs 8/14/5/17/11/12/4/10 beside DESC Milwaukee/Fargo. Hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer Edit with current selections (not navbar-authoring-enter) PUT /api/dossiers/615F290E.../instances/567B194771467222CAB3E89A4ED12541/renderMode 204 twice. Editor vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265 still has callCenter1 + callCenter1_1 and the same ID/DESC cells; Last Updated unchanged 09/10/2026 9:40:35 PM; resume absent; pause present. Did not File > Save onto source 2DA151E14F2F906EBBDC2F8F4546D032.
## Once a with-page-by Library report consumption instance is already open, Edit with current selections issues only PUT renderMode 204 on that live instance and keeps the consumption page-by selection visible as the active page in the editor.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag visible .mstrd-EditItemContainer 'Edit with current selections' (caret may unmount)
playwright-cli click '[data-qa-current-sel="1"]'
# after click: PUT .../instances/{id}/renderMode => 204 (twice); no POST /instances; .mstrmojo-ReportPageBySelector-Box still 'Year 2021'; Last Updated unchanged
```

Evidence: Lane qa-an earlier run-w1 as ai-admin-1 opened Save As copy RPT_WithPageBy oid 3E372AC6B14B4DAB163480B0540ED877 via committed Global Search Reports row (href .../3E372AC6.../K53--K46 no /edit; source RPT_BCIN8337_WithPageByStructure 260E450A1549C425E656D99543105AB6 also listed and not opened). Default page-by was Category Total / Subcategory Total / Year Total (564 Rows, Total $5,293,624 / $35,023,708). Drove Year .mstrmojo-ReportPageBySelector-Box pulldown and clicked portaled .item text 2021 (not span.sp-highlight). Widgets rebuilt to Year 2021; cells Total $1,740,085 / $11,517,606; footer 204 Rows, 2 Columns (Last Updated: 09/10/2026 9:22:51 PM). Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret; navbar-authoring-enter was not clicked. Clicking the item navigated this tab to .../K53--K46/edit. After the click, CLI network showed PUT .../instances/52AE700ABF4D484ECCC5ED95C73CE382/renderMode => 204 twice and zero POST /instances after the click, zero excludeData, zero /instances/save or saveAs. Editor still shows three .mstrmojo-ReportPageBySelector-Box with Year 2021 (not Total); same 204-row grid and Last Updated; .mstrPromptEditor absent; pause present; resume absent; Data Retrieval Paused text false. Did not File > Save.
## Edit with current selections keeps consumption Display Attribute Forms (Call Center DESC+ID, col-id callCenter1_1) on the editor vizKey grid via PUT renderMode 204.

```text
playwright-cli click '.ag-header-cell[col-id=callCenter1]' right; playwright-cli click '.item.mnu--xtab-attr-forms'; playwright-cli uncheck '.report-attr-forms-default input.ant-checkbox-input'; const id=[...document.querySelectorAll('.report-attr-forms-dialog .ant-checkbox-wrapper')].find(e=>(e.innerText||'').trim()==='ID'); id.click(); playwright-cli click '.report-attr-forms-dialog button.ant-btn-primary:has-text("Done")'; playwright-cli mousemove 800 400; playwright-cli mousemove 1613 24; playwright-cli click '.mstrd-EditItemContainer'; // oracle: vizKey .ag-header-cell[col-id=callCenter1_1] plus ID cells 8/14/5/17 and PUT .../renderMode 204
```

Evidence: Save As copy RPT_DisplayForms 615F290E9549F4F73EEF0990736E4069 consumption on qa-an earlier run-w2: Call Center header RMC .mnu--xtab-attr-forms opened .report-attr-forms-dialog; uncheck default then JS-click ID wrapper (playwright-cli check [data-qa-form-id=1] strict-mode 2 elements) + Done added col-id callCenter1_1 IDs 8/14/5/17/11/12/4/10 beside DESC Milwaukee/Fargo. Leave caret (mousemove 800 400) then re-enter (1613 24) opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted .icon-v-down.edit-nav-arrow. Clicking only that container (not navbar-authoring-enter) PUT /api/dossiers/615F290E.../instances/9DAAA39DF04532A0A9A1CAB51E7430AA/renderMode 204 twice. Editor vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265 still has callCenter1 + callCenter1_1 and the same ID/DESC cells; Last Updated unchanged 09/11/2026 8:41:58 AM; resume absent; pause present. Did not File > Save onto source 2DA151E14F2F906EBBDC2F8F4546D032.
## Canonical recipe

Seamless Edit: hover then leave/re-enter `.icon-v-down.edit-nav-arrow`, click only `.mstrd-EditItemContainer`. Never click `navbar-authoring-enter` for the seamless path.

Bounded misclick recovery: if ordinary Edit fired (new paused excludeData instance), do not call that Keep Only absence; record the misclick; do not File > Save over the source; recover with this caret path. Evidence: [report-authoring.md](./report-authoring.md) ordinary Edit / parent-wrapper misclick (`.mstrd-EditItemContainer`).

Postcondition: PUT renderMode 204 on the live instance; resume absent; pause present.

## The consumption Edit caret menu opens on mouseenter; if the pointer is already over .icon-v-down.edit-nav-arrow, leave then re-enter before clicking only the visible .mstrd-EditItemContainer. Edit with current selections does not carry the consumption undo stack into authoring Undo/Redo.

```text
playwright-cli mousemove 800 400
playwright-cli mousemove 1613 24
# caret unmounts; .mstrd-EditItemContainer 'Edit with current selections' is visible
playwright-cli click '.mstrd-EditItemContainer'
# NOT [data-feature-id=navbar-authoring-enter]
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption (lane qa-an earlier run-w1), Cost Sort Descending enabled [data-feature-id=navbar-undo] (aria-disabled=false). mousemove 800 400 then mousemove 1613 24 on .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' at 1420,43 204x38 and unmounted the caret. Clicking only that container navigated this tab to .../K53--K46/edit. CLI network: POST .../instances?newDocumentInstance=false 201 then PUT .../instances/2A370D5F524770F8F01DAC8BD9AD8248/renderMode => 204 twice. Zero excludeData. Did not click navbar-authoring-enter. Authoring report-authoring-toolbar-undo/redo stayed aria-disabled=true class disabled opacity 0.5 pointer-events none; navbar-undo/redo unmounted.
## Consumption header Move is a submenu: hover .mnu--move-unit then click .mnu--move-rows (To Rows) or .mnu--move-page-by. After moving Cost off columns, Metric Names sits on Rows and Cost is a spanned col-id 0 cell, not a named column header.

```text
playwright-cli click '.ag-header-cell[col-id="cost2"]' right
playwright-cli hover '.mnu--move-unit'
playwright-cli click '.mnu--move-rows'
# Cost header gone; .ag-cell[col-id="0"] text Cost in ag-spanned-cell-wrapper
# editor: .template-editor-content-rows 'Rows (3) Metric Names Category Subcategory'; .template-editor-content-columns 'Columns (0)'
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption, Cost header right-click opened .mstrmojo-xtab-menu with item.pop.mnu--move-unit text Move. Hover opened submenu To Rows (.mnu--move-rows) and To Page-by (.mnu--move-page-by). Click To Rows removed the Cost column header (cost2) and placed a spanned .ag-cell col-id=0 text Cost (ag-spanned-cell-wrapper, h=175) on the row axis. Footer stayed 7 Rows, 1 Columns. After Edit with current selections the editor zones read Rows (3) Metric Names Category Subcategory, Columns (0), Metrics (1) Cost.
## Library report consumption Number Format is .mstrmojo-vi-ui-editors-NumberFormatterEditor; change category via .nf-shortcut-percentage/.nf-shortcut-currency/.nf-shortcut-fixed then click .nf-editor-btn-apply.

```text
playwright-cli click '.ag-header-cell[col-id=cost2]' right
playwright-cli click '.item.mstrmojo-ui-Menu-item:has-text("Number Format")'
# dialog .mstrmojo-vi-ui-editors-NumberFormatterEditor; default .nf-category text Automatic; Apply starts disabled
playwright-cli click '.mstrmojo-vi-ui-editors-NumberFormatterEditor .nf-shortcut-percentage'
playwright-cli click '.mstrmojo-vi-ui-editors-NumberFormatterEditor .nf-editor-btn-apply'
# Cost .ag-cell[col-id=cost2] $1,021,946 -> 102194617.06%
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption, Cost header right-click Number Format opened .mstrmojo-Editor.mstrmojo-vi-ui-editors-NumberFormatterEditor.modal. Category pulldown .mstrmojo-ui-Pulldown.nf-PullDown.nf-category showed Automatic; cells were $1,021,946. Shortcuts: .nf-shortcut-currency aria-label Currency, .nf-shortcut-percentage aria-label Percentage, .nf-shortcut-fixed aria-label Fixed. Playwright click of .nf-shortcut-percentage set pulldown to Percentage and enabled .nf-editor-btn-apply (lost class disabled). Apply then left Cost cells 102194617.06% with no $. Editor after Edit with current selections kept the same percent cells.
## Updating an existing consumption view filter then Edit with current selections keeps FILTER > View Filter on the updated predicate; the pre-update chip is not restored.

```text
playwright-cli click '[data-feature-id=navbar-report-filter]'; Qualification Menu Edit; untick Electronics tick Books; Done; click '.filter-apply-button button' Apply. playwright-cli mousemove 800 400; mousemove 1613 24; playwright-cli click '.mstrd-EditItemContainer'; document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); click View Filter tab; oracle .view-filter-tab .filter-expression-predicate text 'Category Books' and /Electronics/.test(vfText)===false.
```

Evidence: Save As copy RPT_NormalObjectPrompt oid 0C8EF0EE9F4988A505BC08B2A2E1D2DD on qa-an earlier run-w1: leftover live instance already had VIEW FILTERS Category (in list Electronics) Total $4,909,404. Qualification Menu Edit unticked Electronics ticked Books, Done, .filter-apply-button Apply. Bar became VIEW FILTERS | Category (in list Books) Total $506,490. Leave/re-enter .icon-v-down.edit-nav-arrow (mousemove 800 400 then 1613 24) opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret. Clicked only that container, not navbar-authoring-enter. This tab gained /K53--K46/edit. PUT .../instances/5C0B5405314CED392EFB37A223346E24/renderMode 204 twice; zero excludeData; zero instances/save. FILTER > View Filter .view-filter-tab Filter Data Category Books; Electronics absent; grid still Science & Technology $155,087 Total $506,490; Last Updated unchanged 09/11/2026 8:39:49 AM.
## Seamless Edit with current selections is leave/re-enter the caret at 1613,24 then click only .mstrd-EditItemContainer; do not click navbar-authoring-enter.

```text
playwright-cli mousemove 800 400
playwright-cli mousemove 1613 24
# one .mstrd-EditItemContainer 'Edit with current selections'
playwright-cli click '.mstrd-EditItemContainer'
# NOT [data-feature-id=navbar-authoring-enter]
```

Evidence: On qa-an earlier run-w5 consumption of 0C8EF0EE9F4988A505BC08B2A2E1D2DD, caret .icon-v-down.edit-nav-arrow was 24x25 at 1601,11 centre 1613,24. Face navbar-authoring-enter was 25x25 at 1575,11 and was not clicked. mousemove 800 400 then 1613 24 opened one visible .mstrd-EditItemContainer 'Edit with current selections' 204x38 at 1420,43 and unmounted the caret. Clicking only that container navigated this tab to .../K53--K46/edit. POST instances?newDocumentInstance=false 201 then PUT renderMode 204 twice on instance 1DE9346FFC4D75257147DF9B9D1E9CFF; zero excludeData.
## Changing Cost number format to Percentage in consumption then Edit with current selections keeps the percent cells on the editor vizKey grid without File > Save.

```text
playwright-cli click '.ag-header-cell[col-id=cost2]' right
playwright-cli click '[data-qa-nf="1"]'
playwright-cli click '.mstrmojo-vi-ui-editors-NumberFormatterEditor .nf-shortcut-percentage'
playwright-cli click '.mstrmojo-vi-ui-editors-NumberFormatterEditor .nf-editor-btn-apply'
# cells $155,087 -> 15508727.00%
playwright-cli mousemove 800 400
playwright-cli hover '.icon-v-down.edit-nav-arrow'
playwright-cli click '.mstrd-EditItemContainer'
# editor Cost col-id=cost2 still 15508727.00%
```

Evidence: On Save As copy RPT_NormalObjectPrompt oid 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption (qa-an earlier run-w1 leftover Books view-filter instance), Cost cells were Automatic $155,087. Cost header right-click Number Format opened .mstrmojo-vi-ui-editors-NumberFormatterEditor with category Automatic. Playwright click .nf-shortcut-percentage then .nf-editor-btn-apply left Cost cells 15508727.00% with no $. Leave caret (mousemove 800 400) then hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret. Clicked only that container (not navbar-authoring-enter). This tab gained /K53--K46/edit. POST instances?newDocumentInstance=false 201 instance 1292D0CCEF48877447D5AB9F28BC56F5; PUT renderMode 204 twice; zero excludeData; zero instances/save. Editor vizKey *kKFDA44F8A46D3E8CDC0DA87ADEADC8265* Cost cells stayed 15508727.00% hasPct true hasDollar false; pause true resume false prompt false.
## Once an object-prompted Library report consumption instance is already open, Edit with current selections issues only PUT renderMode 204 on that live instance, keeps the prompt dialog absent, and leaves the object prompt answers visible as editor Rows/REPORT OBJECTS chips (FILTER has no Prompt answers tab).

```text
playwright-cli mousemove 800 400
playwright-cli mousemove 1613 24
playwright-cli click '.mstrd-EditItemContainer'
# NOT [data-feature-id=navbar-authoring-enter]
# after click: PUT .../instances/{id}/renderMode => 204 (twice); .mstrPromptEditor absent; Rows Category Subcategory; FILTER Report Filter + View Filter only
```

Evidence: Lane qa-an earlier run-w3 as ai-admin-3 opened Save As copy RPT_NormalObjectPrompt oid 0C8EF0EE9F4988A505BC08B2A2E1D2DD via committed Global Search Reports-tab row (href .../0C8EF0EE.../K53--K46 no /edit; source 3F1269F1174613C42C4853BE491D0F98 not listed). Leftover executed instance skipped .mstrPromptEditor. navbar-reprompt recorded Selected: Category Subcategory, Available (none), Region Northeast; Apply left 7 Rows VIEW FILTERS Category Electronics. mousemove 800 400 then 1613 24 opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret; navbar-authoring-enter was not clicked. Clicking only that container navigated this tab to .../K53--K46/edit. After the click, CLI network showed PUT .../instances/E20B1EBE594E98C247921CAA3424BE2F/renderMode => 204 twice, zero POST /instances, zero excludeData, zero /instances/save or saveAs. Editor Rows (2) Category Subcategory and REPORT OBJECTS Category Subcategory Cost; FILTER tabs Report Filter and View Filter only (no Prompt answers tab); .mstrPromptEditor absent; pause present; resume absent; Last Updated unchanged 09/11/2026 9:45:59 AM. Did not File > Save.
## Year-header Show Totals on a metric-less date report opens a Show Subtotals modal whose curtain intercepts the Edit caret until Done/Cancel.

```text
playwright-cli click '.ag-header-cell[col-id=year0]' right
playwright-cli click 'a.mnu--report-editor-show-total'
# dialog: .mstr-rc-dialog.subtotals-editor; overlay .ReactModal__Overlay.mstr-rc-dialog-curtain
playwright-cli click '.subtotals-editor button.ant-btn-primary:has-text("Done")'
# do not hover .icon-v-down.edit-nav-arrow while overlay.pointerEvents==='auto'
```

Evidence: On RPT_HierarchyAttrPrompt consumption (oid 33C395813644C11CE74FF4A5BA1DFD22, Year/Month/Day date grid, 1461 Rows 0 Columns), Year header right-click listed Show Totals (a.mnu--report-editor-show-total). Clicking it opened ReactModal .mstr-rc-dialog.subtotals-editor titled 'Show Subtotals - RPT_HierarchyAttrPrompt' with Remove Subtotals / Done / Cancel. A full-viewport .ReactModal__Overlay.mstr-rc-dialog-curtain (pointer-events auto) sat over the page so elementFromPoint at the Edit caret centre hit the curtain, not .icon-v-down.edit-nav-arrow. Clicking .subtotals-editor button.ant-btn-primary text Done closed the dialog (overlay gone). Visible Total cells stayed 0 on this metric-less date grid; footer stayed 1461 Rows, 0 Columns.
## Once an element-prompted Library report consumption instance is already open, Edit with current selections issues PUT renderMode 204 on that live instance, keeps the prompt dialog absent, and leaves the element prompt answers visible as FILTER Report Filter PMT_AttributeElementPrompt Country in USA (FILTER has no Prompt answers tab).

```text
playwright-cli mousemove 800 400
playwright-cli mousemove 1613 24
playwright-cli click '.mstrd-EditItemContainer'
# NOT [data-feature-id=navbar-authoring-enter]
# after click: PUT .../instances/{id}/renderMode => 204 (twice); .mstrPromptEditor absent; FILTER Report Filter PMT_AttributeElementPrompt Country in USA; FILTER Report Filter + View Filter only
```

Evidence: Lane qa-an earlier run-w1 as ai-admin-1 opened Save As copy RPT_NormalElementPrompt oid 61AAD41909469AD01590CBAC71ACD863 via committed Global Search Reports-tab row (href .../61AAD419.../K53--K46 no /edit; source 5A228EED344F5D9E9D560EBEC4FFE3B8 not listed). Fresh .mstrPromptEditor Index 1 Year / 2 Time / 3 Objects / 4 Country / *6 Number. Answered Country Selected USA via Index TOC then Country-cart Add; filled required Number 1000; Apply via div.mstrPromptEditorButtonRun. Grid 0 Rows because Revenue equals 1000 excludes all data; bar Country (in list USA). Add to Library clicked then unmounted. Persist-list: Filter Data plus Based On Empty/Category/Revenue then Cancel; Keep Only/Exclude absent (0 cells); page-by 0. mousemove 800 400 then 1613 24 opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret; navbar-authoring-enter was not clicked. Clicking only that container navigated this tab to .../K53--K46/edit. PUT .../instances/19BD606FBE49925BF64EF18669F3F888/renderMode => 204 twice; POST newDocumentInstance=false 201; zero excludeData; zero /instances/save or saveAs. FILTER Report Filter PMT_AttributeElementPrompt Country in USA; FILTER tabs Report Filter and View Filter only (no Prompt answers tab); .mstrPromptEditor absent; pause present; resume absent. Did not File > Save.
## View-filter element picker ticks via the row's raw selected-column checkbox, not the element name cell.

```text
const row=[...document.querySelectorAll('.ag-row')].find(e=>/2021/.test(e.innerText||'')&&e.closest('.mstrd-DropdownMenu,.mstrd-FilterPanel'));
row.querySelector('input[type=checkbox]').setAttribute('data-qa-yr-cb','1');
playwright-cli click 'input[type=checkbox][data-qa-yr-cb="1"]'
```

Evidence: Consumption Filter Data Based On Year element picker row 2021 has col-id=selected wrapping a raw input[type=checkbox] (no ag-checkbox-input-wrapper). playwright-cli click of the name cell 2021 left checked=false and Done disabled. Click of input[type=checkbox] in that row checked it and enabled Done.
## Library Global Search by object GUID returns zero results and a Resource-not-found Server Error; search the logical name then match the oid in the result-row href.

```text
playwright-cli fill '[data-feature-id=navbar-search-input]' 'RPT_NormalObjectPrompt'; playwright-cli press Enter; // then click .mstrd-GlobalSearchResultListItem-link whose href contains the oid. Do not search the GUID itself.
```

Evidence: Global Search fill+Enter of oid 0C8EF0EE9F4988A505BC08B2A2E1D2DD showed All (0) Reports (0) plus Server Error Resource not found; POST /api/searches/objects?...extraFilter=SUPPORTED_REPORTS_IN_LIBRARY_ONLY => 404. Name search RPT_NormalObjectPrompt returned All (158) Reports (158) with first row href .../0C8EF0EE9F4988A505BC08B2A2E1D2DD By mstr1 Modified 9min ago.
## Library Global Search Server Error Resource not found (objects?type=55 404) intercepts the first result-link click; dismiss OK then retry opens consumption.

```text
playwright-cli click '.mstrd-MessageBox .mstrd-ActionLinkContainer-text'; sleep 10; playwright-cli click '[data-qa-gs=orig] .mstrd-GlobalSearchResultListItem-link'
```

Evidence: Global Search of RPT_NormalObjectPrompt showed the oid-correct row (href 0C8EF0EE9F4988A505BC08B2A2E1D2DD, My Library (1)) while .mstrd-MessageBox overlay 'Server Error Resource not found' intercepts the first name-link click. Console: GET /api/objects/0C8EF0EE9F4988A505BC08B2A2E1D2DD?type=55 => 404. Dismiss .mstrd-MessageBox .mstrd-ActionLinkContainer-text OK, wait 8-10s, retry name-link: consumption tab opened /K53--K46. Did not reload. Screenshot 007-messagebox-blocking-open.png.
## My Library tab of Global Search uses .mstrd-SearchResultListItem-link, not .mstrd-GlobalSearchResultListItem-link.

```text
const names=[...document.querySelectorAll('.mstrd-SearchResultListItem-link')].map(a=>({name:a.textContent.trim(),href:a.getAttribute('href')})); // All-tab twin .mstrd-GlobalSearchResultListItem-link is 0 on My Library
```

Evidence: Global Search All tab rows are .mstrd-GlobalSearchResultListItem-link. After clicking My Library (6), those nodes are 0; visible rows are .mstrd-SearchResultListItem-link (RPT_SQL_Saved, RPT_ValuePrompt, RPT_AdvancedSort, RPT_TemplateSource_001, RPT_NormalObjectPrompt, RPT_HierarchyAttrPrompt).
## A second Library consumption tab of the same report while a leftover /K53--K46 instance is already open can surface Server Error titled Library | Login with no login form; dismiss OK does not hydrate; retry from Global Search succeeds.

```text
playwright-cli tab-select 0
playwright-cli click '[data-qa-gs=original] .mstrd-GlobalSearchResultListItem-link'
# if title Library | Login and loginForm false: dismiss .mstrd-ActionLinkContainer OK, wait 8-10s, retry once from search. Do NOT reload. Do NOT treat as logout.
```

Evidence: While leftover original consumption tab 4 already held /K53--K46 for F9D238CF954AFB28C9909C9E0DA02B92, a Global Search name-link open created tab 6 titled Library | Login with #loginForm absent, body Server Error Sorry, an error has occurred. OK Send Email plus Page 1 of 0. Dismiss .mstrd-ActionLinkContainer OK left empty Page 1 of 0. Did not reload. Did not login. Retry from healthy Global Search tab opened tab 7 .../F9D238CF.../K53--K46 with Customer/Year grid. Leftover /edit tab 1 was not File > Saved.
## My Library shortcut reopen of shared Save As copy 0C8EF0EE after Pause-then-Save can reopen a later leftover persist-list instance with no Country (in list USA) on REPORT FILTERS.

```text
playwright-cli click 'a[data-feature-id=navbar-go-to-home]'; playwright-cli fill '[data-feature-id=navbar-search-input]' 'RPT_NormalObjectPrompt'; playwright-cli press Enter; playwright-cli click '[data-feature-id=library-search-mylibrary-tab]'; const want='0C8EF0EE9F4988A505BC08B2A2E1D2DD'; const a=[...document.querySelectorAll('.mstrd-SearchResultListItem-link')].find(x=>(x.getAttribute('href')||'').toUpperCase().includes(want)); a.setAttribute('data-qa-gs','1'); playwright-cli click '[data-qa-gs="1"]'; /* tab-select consumption */ playwright-cli click '.mstrd-FilterSummaryBar-viewAll'; /* oracle: panel innerText Country/USA */
```

Evidence: After scenario-42 authoring Pause-then-Save (Country USA + Region Northeast, 24 Rows, Last Updated 09/14/2026 12:50:52 PM), this consumption unit went home, committed Global Search RPT_NormalObjectPrompt, clicked [data-feature-id=library-search-mylibrary-tab], and opened .mstrd-SearchResultListItem-link href .../0C8EF0EE9F4988A505BC08B2A2E1D2DD (not source 3F1269F1). New tab /K53--K46 consumption-mode: FilterSummaryBar REPORT FILTERS Region Northeast only plus VIEW FILTERS Category (in list Electronics); expanded .mstrd-FilterSummaryPanel also hasCountry=false hasUSA=false; footer 7 Rows Last Updated 09/14/2026 2:45:20 PM; headers Category/Subcategory/Cost; first row Cameras $1,021,946. Did not File > Save.
## After discard-answers Save on shared copy 0C8EF0EE, All-tab search-open still skips .mstrPromptEditor and reuses leftover persist-list (Last Updated 2:45:20 PM, VIEW FILTER Category Electronics) instead of first-run re-prompt.

```text
playwright-cli click 'a.mstrd-LibraryNavItem-link[data-feature-id=navbar-go-to-home]'; playwright-cli fill '[data-feature-id=navbar-search-input]' 'RPT_NormalObjectPrompt'; playwright-cli press Enter; /* click .mstrd-GlobalSearchResultListItem-link href containing 0C8EF0EE */ playwright-cli tab-select <new>; playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), footer:(document.querySelector(".report-footer__right")||{}).textContent, headers:[...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>(e.innerText||"").trim()) })' /* discard first-run: promptVis true Selected:(none) 0 Rows; leftover trap: promptVis false + Subcategory + VIEW FILTERS Electronics + Last Updated 2:45:20 PM */
```

Evidence: After scenario-45 authoring File>Save keep-prompted + discard current answers (saveAsWithAnswers:false, object-prompt defaultAnswer:[]), this secondary went Library home then committed Global Search All-tab name-link href 0C8EF0EE9F4988A505BC08B2A2E1D2DD. New tab /K53--K46 (no /edit, not source 3F1269F1). promptVis false, promptAny 0, iframes []. Footer 7 Rows, 1 Columns Last Updated 09/14/2026 2:45:20 PM (unchanged from scenario-43 leftover). Headers Category+Subcategory+Cost. VIEW FILTERS Category In List Electronics. Cells Cameras $1,021,946 ... Total $4,909,404. Add to Library already unmounted; navbar-reprompt present. Network: POST dossiers/instances 201 then POST model/reports/0C8EF0EE/instances?newDocumentInstance=false&useDocumentInstance=true 201; GET checkPrompted=true 200. Authoring first-run oracle was promptVis true Selected:(none) 0 Rows. Did not File > Save. Did not click navbar-authoring-enter.
## MessageBox OK on consumption Page cannot be loaded can navigate the dossier tab to Library home instead of remaining on the report.

```text
/* do not click MessageBox OK if you need to keep the dossier tab; screenshot details first; reopen via tab-new of the oid */
```

Evidence: On certified 0C8EF0EE /K53--K46 hasError consumption (Page cannot be loaded, 0 Rows), playwright-cli click of unique div.mstrd-ActionLinkContainer-text:text-is(OK) navigated that same tab to Library home title Strategy-Default /app. Certified icon and the dossier URL were gone. Retry required a new Global Search or tab-new.
## Library Global Search name-link for a SQL-view report is /app/<proj>/<oid>/edit?sv, not consumption /K53--K46. Clicking it enters the editor; a consumption-only unit must tab-new /app/<proj>/<oid>/ instead.

```text
playwright-cli fill '[data-feature-id=navbar-search-input]' 'RPT_SqlView'; playwright-cli press Enter; const a=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem-link')].find(x=>(x.getAttribute('href')||'').toUpperCase().includes('8740B5910B45629C437930AD42414324')); // href ends /edit?sv — do NOT click. playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<proj>/8740B5910B45629C437930AD42414324/'
```

Evidence: Committed Global Search of logical name RPT_SqlView on tec-l-1183620: All (165) Reports (165). First All-tab .mstrd-GlobalSearchResultListItem-link name RPT_SqlView href=/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/8740B5910B45629C437930AD42414324/edit?sv. Sibling SQL-view rows also used /edit?sv (RPT_SqlViewOverwriteTarget, viewFilterWithPrompt-sqlview). Ordinary report RPT_NormalObjectPrompt href had no /edit. Screenshot 003-search-rpt-sqlview.png.
## Certified Max-rows-10 consumption reopen of original shortcut 0C8EF0EE stays certified but QueryEngine -2147205488 blanks the grid instead of truncating to at most 10 rows.

```text
href .../0C8EF0EE9F4988A505BC08B2A2E1D2DD/K53--K46; .mstrd-CertifiedIcon[aria-label=Certified]; footer 0 Rows, 0 Columns; MessageBox current limit: 10 Error Code= -2147205488; POST .../instances => 500
```

Evidence: Secondary consumption reopen of certified Save As copy RPT_NormalObjectPrompt oid 0C8EF0EE9F4988A505BC08B2A2E1D2DD: leftover /K53--K46 plus committed Global Search name-link (search-row .mstrd-CertifiedIcon count 1) plus tab-new retry. All three stayed consumption-mode (no /edit), title-bar .mstrd-CertifiedIcon[aria-label=Certified], footer 0 Rows, 0 Columns, 0 .ag-cell. .mstrd-MessageBox-detailsBtn JS click expanded QueryEngine Error Code= -2147205488 Jobs 8092 then 8099: Maximum number of results rows per report exceeded the current limit: 10. POST /api/model/reports/0C8EF0EE.../instances 500 and GET dossiers/.../instances?includeTOC=true 500. Did not click MessageBox OK. Did not click navbar-authoring-enter. Source 3F1269F1 not File>Saved.
## A Library SQL-view Save As copy keeps the Global Search name-link /edit?sv shape; that href still enters the editor, so a consumption-only reopen must tab-new /app/<proj>/<newOid>/ instead of clicking search.

```text
playwright-cli fill '[data-feature-id=navbar-search-input]' 'RPT_SqlView_DM_Profit_20260914T094950'; playwright-cli press Enter; playwright-cli click '[data-feature-id=library-search-reports-tab]'; const a=[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem-link')].find(x=>(x.getAttribute('href')||'').toUpperCase().includes('0C1B62450244851C726D37A27BFDFC97')); // href ends /edit?sv — do NOT click. playwright-cli tab-new '.../app/<proj>/0C1B62450244851C726D37A27BFDFC97/'
```

Evidence: After File>Save As of RPT_SqlView 8740B591 to RPT_SqlView_DM_Profit_20260914T094950 oid 0C1B62450244851C726D37A27BFDFC97, committed Global Search Reports-tab first hit name RPT_SqlView_DM_Profit_20260914T094950 href=/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/0C1B62450244851C726D37A27BFDFC97/edit?sv. Original RPT_SqlView still 8740B591/edit?sv. Source viewFilterWithPrompt-sqlview FC788D11 still separate /edit?sv. Did not click the /edit?sv row.
## When a Library SQL-view consumption grid is 0 Columns because a Cost-equals prompt excludes all data, derived-metric presence is still on DocModel datasets units and on the same oid's /edit REPORT OBJECTS — do not treat empty .ag-header-cell as DM_Profit absent.

```text
const dm=Object.values(mstrmojo.all).find(w=>w&&w.scriptClass==='mstrmojo.vi.models.DocModel'); const units=[]; const walk=(o,d)=>{ if(!o||d>6) return; if(Array.isArray(o)){o.forEach(x=>walk(x,d+1)); return;} if(typeof o!=='object') return; const n=o.n||o.name||o.alias; if(n&&/DM_Profit|Cost|Revenue|Category/.test(String(n))) units.push(String(n)); for (const k of Object.keys(o).slice(0,30)) { if(['parent','model','docModel','controller'].includes(k)) continue; try{walk(o[k],d+1)}catch(e){} } }; walk(dm.datasets||dm.data||dm.defn||dm,0); // => includes DM_Profit even when .ag-header-cell is []
```

Evidence: New SQL-view copy 0C1B6245 consumption /K53--K46 after Number prompt Apply (1000000 then 0): footer 0 Rows, 0 Columns, No data returned because REPORT FILTERS Cost equals <prompt> plus VIEW FILTERS Revenue greater than 5000. .ag-header-cell count 0 so DM_Profit is not readable as a grid column. Same-oid rebound /edit REPORT OBJECTS = Category 6, Cost, DM_Profit, Revenue; toolbar Switch to SQL View. Consumption DocModel.datasets walk listed units Category 6, Cost, DM_Profit, Revenue. Original 8740B591 consumption Last Updated stayed 09/14/2026 5:27:43 PM with bodyHasDM false.
## After SQL-view Save As overwrite, a leftover consumption tab of the target oid keeps the pre-overwrite instance; only a fresh tab-new /app/<proj>/<oid>/ (not search /edit?sv) shows the replaced definition (here Number prompt instead of Subcategory).

```text
playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<proj>/DA5977F57E43003D0E33FC8260D5E934/'; // wait /K53--K46. Do NOT reuse an already-open /K53--K46 tab of the same oid. Search href .../edit?sv is SQL-view identity only — do not click.
```

Evidence: Pre-overwrite target DA5977F57 consumption prompted Subcategory element-list; Add All Apply 24 Rows 3 Columns Last Updated 09/14/2026 6:08:31 PM; cells rgb(255,255,255). After overwrite, leftover tab 5 still that old instance. Fresh tab-new .../DA5977F57.../ prompted Number (RPT_SqlView definition) default 0; Last Updated 09/14/2026 6:20:56 PM; REPORT FILTERS Age Range + Cost equals 0. Search still /DA5977F57.../edit?sv and original /8740B591.../edit?sv. Do not click /edit?sv; do not use leftover tab for post-overwrite theme.
## A consumption-only SQL-view Save As isolation check must use DocModel datasets units on both oids, not Last Updated and not empty .ag-header-cell: the new copy lists DM_Profit even with 0 Columns, the original does not, and Last Updated on a fresh tab-new is this-open clock.

```text
const walkUnits=(oidHint)=>{ const dm=Object.values(mstrmojo.all).find(w=>w&&w.scriptClass==='mstrmojo.vi.models.DocModel'); const units=[]; const walk=(o,d)=>{ if(!o||d>6) return; if(Array.isArray(o)){o.forEach(x=>walk(x,d+1)); return;} if(typeof o!=='object') return; const n=o.n||o.name||o.alias; if(n&&/DM_Profit|Cost|Revenue|Category/.test(String(n))) units.push(String(n)); for (const k of Object.keys(o).slice(0,30)) { if(['parent','model','docModel','controller'].includes(k)) continue; try{walk(o[k],d+1)}catch(e){} } }; walk(dm.datasets||dm.data||dm.defn||dm,0); return [...new Set(units)]; }; // new oid => includes DM_Profit; original 8740B591 => Category 6, Cost, Revenue. Do NOT treat .report-footer__right Last Updated or empty .ag-header-cell as isolation. Search href /edit?sv is SQL-view identity — do not click; stay on /K53--K46.
```

Evidence: Secondary consumption of Save As copy RPT_SqlView_DM_Profit_20260914T094950 oid 0C1B62450244851C726D37A27BFDFC97 at /K53--K46 (no /edit): Number prompt Apply 1000000; footer 0 Rows, 0 Columns; .ag-header-cell 0. DocModel datasets walk units Category 6, Cost, DM_Profit, Revenue. Search Reports-tab name-link href .../0C1B6245.../edit?sv (not clicked). Fresh tab-new of original 8740B5910B45629C437930AD42414324 /K53--K46 title RPT_SqlView: DocModel units Category 6, Cost, Revenue (no DM_Profit); visibleDM []; Last Updated 09/14/2026 6:39:46 PM (this-open clock, not authoring leftover 5:27:43 PM). Did not click navbar-authoring-enter. Never File > Save onto 8740B591 or source FC788D11.
## Fresh Reports-tab consumption of exclusive clone RPT_S36_RowLimit returns 4 rows (at most 10) on Category/Cost with Region Northeast even when authoring could not set named Max rows 10 and skipped File>Save; leftover /edit and My Library persist-list are not the oracle.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 9539A9DBED48CA25F6B93C82E4FA8C1D */; playwright-cli --raw eval '() => ((document.querySelector(".report-footer__right")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => 4 Rows, 1 Columns (Last Updated: 09/15/2026 8:18:44 AM)
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_RowLimit oid 9539A9DBED48CA25F6B93C82E4FA8C1D at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis false; consumption-mode; headers Category/Cost; cells Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 8:18:44 AM) this-open clock; visRows 4; atMost10 true; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast; POST .../instances 201 messageId A19D4B8903425B09E0093BB747AF3D49. Authoring did not File>Save Max rows 10. My Library (98) .mstrd-SearchResultListItem-link href still .../9539A9DBED48CA25F6B93C82E4FA8C1D (not clicked). Screenshots 003/004/005/006.
## Fresh Reports-tab consumption of Save As copy S38_RowLimit_20260915T0411 shows the default 4-row Category/Cost grid with no Max rows 10 on the copy; 4 rows is not evidence the named Max rows 10 manipulation persisted. Original clone also lacks Max rows 10 and My Library still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing E65DCB9E694F3F7DEA0D2C8EB41B86B8 */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ({ footer: ((document.querySelector(".report-footer__right")||{}).innerText||"").replace(/\\s+/g," ").trim(), rows: [...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())), bar: ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim(), hasMaxRows: /Max rows/i.test(document.body.innerText||"") })'
# copy => footer 4 Rows, 1 Columns; rows Books/Electronics/Movies/Music; hasMaxRows false. Do not treat visRows 4 as Max rows 10.
# original 0694E054 => same 4 Category/Cost rows; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_RowLimit_20260915T0411 oid E65DCB9E694F3F7DEA0D2C8EB41B86B8 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected: Category Available: Subcategory Region input Northeast; Apply via div.mstrPromptEditorButtonRun. headers Category/cost1; cells Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 12:18:48 PM) this-open clock; visRows 4; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only; expanded panel Region Northeast; Max rows/row-limit text absent; VIEW FILTERS absent. POST .../E65DCB9E.../instances 201 messageId A07A8273404797E0E1ADE7A891205531. Authoring minted the copy via Save As 201 with named Max rows 10 absent (UI_CONTROL_ABSENT) and did not set Results Set Row Limit. Default Category/Cost grid is 4 rows; 4 rows is not evidence Max rows 10 persisted. Fresh Reports-tab search-open original RPT_S38_RowLimit oid 0694E054F14350C2CC79C8A07C97DBD6 /K53--K46 skipped prompt (Last Updated: 09/15/2026 12:07:40 PM leftover authoring stamp); same 4 Category/Cost rows; FilterSummaryBar Region Northeast only; Max rows absent. My Library (99) .mstrd-SearchResultListItem-link for RPT_S38_RowLimit still .../0694E054... (not copy E65DCB9E; not clicked as open path). Zero instances/save. Never File > Save onto copy, original, Tutorial 3F1269F1/A2F84B1B, or inventory 0C8EF0EE/6B1CA811.
## Fresh Reports-tab consumption of overwritten RPT_S40_RowLimit_Tgt shows the default 4-row Category/Cost grid with no Max rows 10; 4 rows is not evidence the named Max rows 10 manipulation persisted.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 9D99626CD44260B10C7141BF35EEE7BF */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ({ footer: ((document.querySelector(".report-footer__right")||{}).innerText||"").replace(/\\s+/g," ").trim(), rows: [...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())), bar: ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim(), hasMaxRows: /Max rows/i.test(document.body.innerText||"") })'
# tgt => footer 4 Rows, 1 Columns; rows Books/Electronics/Movies/Music; hasMaxRows false. Do not treat visRows 4 as Max rows 10.
# src 145125B3 => same 4 Category/Cost rows; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_RowLimit_Tgt oid 9D99626CD44260B10C7141BF35EEE7BF at /K53--K46 (not leftover /edit tab 25; not leftover My Library persist-list; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected Category Available Subcategory Region Northeast; Apply via div.mstrPromptEditorButtonRun. headers Category/cost1; visRows 4 Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 4:51:39 PM); FilterSummaryBar REPORT FILTERS Region Northeast only; visible Max rows text absent. Pre-overwrite Category/Revenue gone. Authoring Save As overwrite 201 with named Max rows 10 never applied. Default 4-row Category/Cost is not Max rows 10.
## Reopen a saved object — quick-search, not the home grid

A freshly-saved object is NOT in the "Date Viewed" home grid (it sorts by view recency, and saving
does not count as viewing). From Library home only, fill Search and click the type-ahead row
`.mstrd-QuickSearchShortcutItem` (no Enter). After Enter, that class is gone — use the committed
Global Search recipe above (`.mstrd-GlobalSearchResultListItem-link` + new tab).

```js
// fill input[placeholder="Search"] with the object name, then click the matching result ROW —
// the clickable element is the enclosing `.mstrd-QuickSearchShortcutItem`, not the name label:
const row = [...document.querySelectorAll('.mstrd-QuickSearchShortcutItem-name')]
  .find(e => e.textContent.trim() === name)
  ?.closest('.mstrd-QuickSearchShortcutItem');
row.click();   // navigates to the object's consumption view
```

(When the object IS in the home grid, the navigating element is the `.mstrd-DossierItem-link`
anchor, not the visible name label.)

## Share menu / exports — the Share icon is a TOGGLE

The consumption-view toolbar controls are icon DIVs: Share `[class*=icon-tb_share]`, filter funnel
`[class*=icon-tb_filter]`, bookmark `[class*=icon-tb_bookmark]`. After an export, the Share menu
stays OPEN — a blind Share-icon click toggles it shut and breaks back-to-back exports. Click Share
only when the wanted item ("Export to Excel" / "Export to PDF") isn't already visible.

The export item opens an Export Settings dialog whose commit button is
`.mstrd-Button--hot.mstrd-Button--lg` (the PDF dialog also has a hot orientation toggle without
`--lg`, so require both classes). Clicking it triggers the download — capture it explicitly; the
browser's default download dir is not the run dir (see
[../../interaction-skills/downloads.md](../../interaction-skills/downloads.md)).

## Bookmarks

Bookmark icon → "Add New" → `input.mstrd-BookmarkInputBox-input` → Save. Scope the Save click to
`.mstrd-BookmarkInputBox` — the page has other "Save" buttons.

## Auto Narratives — read `.summary-container` only

The generated narrative text lives in `.summary-container`. Do NOT take the longest
`[class*=Summary]`/`[class*=narrative]` match: the outer `.autonarratives … has-header-banner`
wrapper is longer and its textContent appends a stale "Failed to generate auto narratives … try
again later" banner even after a successful generation — any error-text check against the wrapper
rejects a valid narrative. Poll `.summary-container`, require non-trivial length, and require the
text to be stable across two polls (streaming finished) before accepting.

## Evidence

ocu-sanity-test Part 1/2 bring-up, stg-env 26.x, cold-run validated 2026-06-09/10 (runs
`ocu_20260609_1357`, `ocu_20260610_1253`).
