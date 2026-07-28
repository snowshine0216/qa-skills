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
## Reopen a saved object — quick-search, not the home grid

A freshly-saved object is NOT in the "Date Viewed" home grid (it sorts by view recency, and saving
does not count as viewing). Reopen via quick-search instead:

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
