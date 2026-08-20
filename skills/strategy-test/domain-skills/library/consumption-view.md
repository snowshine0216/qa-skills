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
