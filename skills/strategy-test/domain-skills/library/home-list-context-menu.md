**Purpose:** Durable notes for home list context menu on library.
**Related:** [./README.md](./README.md)

## Library Home-list right-click context menu is an antd Dropdown; open it by dispatching a native contextmenu MouseEvent on .ant-dropdown-trigger (a real playwright right-click is blocked by the row link overlay).

```text
row.querySelector('.ant-dropdown-trigger').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,view:window,button:2,buttons:2,clientX:cx,clientY:cy})); then click ".ant-dropdown-menu-item:has-text('Create Snapshot')"
```

Evidence: On the Library Home list (ag-Grid), playwright right-click retries and fails actionability because an <a class="mstrd-DossierItemRow-linkOverlay"> anchor sits on top of the row and intercepts pointer events. elementFromPoint on the row name resolves to that anchor, whose parent is div.ant-dropdown-trigger.mstrd-DossierItemRow-dossierLink. Dispatching a synthetic MouseEvent('contextmenu',{button:2,buttons:2,bubbles:true}) on the .ant-dropdown-trigger element opened the antd context-menu portal (.ant-dropdown / .ant-dropdown-menu-item) showing a '2 items' header plus Open in New Tab / Edit in New Tab / Remove from Favorites / New Group / Move to Group / Create Snapshot. Clicking .ant-dropdown-menu-item:has-text('Create Snapshot') fired the action.
## In Browse Folders the folder-tree row context menu opens via a synthetic contextmenu MouseEvent on .ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName; a personal system folder yields only a 2-item menu while a user-created folder yields the full 8-item object menu.

```text
const t=[...document.querySelectorAll('.ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName')].find(e=>e.textContent.trim()==='FLD_MyReports'); const r=t.getBoundingClientRect(); t.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,view:window,button:2,buttons:2,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
```

Evidence: Content Discovery > Browse Folders, tec-l-1265449 build 26.07. Personal root 'My Reports' folder-tree row menu = only New Folder / Copy Link (2 items). A user-created child folder 'FLD_MyReports' row menu = New Folder | Rename, Copy to..., Move to..., Delete | Create Shortcut, Manage Access, Copy Link (8 items, 3 divider sections).
## The 'Copy URL' action renders as an inline menu item labelled 'Copy Link' at the tail of the last divider section directly after 'Manage Access'; there is NO 'Share' submenu and NO nested .ant-dropdown-menu-sub wrapping it.

```text
// verify flat Copy-URL: no Share submenu
const dd=[...document.querySelectorAll('.ant-dropdown')].find(e=>!e.className.includes('hidden')&&e.offsetHeight>0);
dd.querySelectorAll('.ant-dropdown-menu-submenu').length===0 && [...dd.querySelectorAll('.ant-dropdown-menu-item')].some(i=>/Copy Link/.test(i.textContent))
```

Evidence: FLD_MyReports folder context menu, tec-l-1265449 26.07: item labelled 'Copy Link' (not 'Copy URL'); it is the last item of the 3rd divider section, immediately after 'Manage Access'. dd.querySelectorAll('.ant-dropdown-menu-submenu').length===0, '.ant-dropdown-menu-sub'.length===0; the Copy Link item is a single .ant-dropdown-menu-item.ant-dropdown-menu-item-only-child.
## The Library Home 'Create New' menu (button data-feature-id=navbar-create-new) exposes exactly five create options in 26.07: Mosaic Model (create-new-data-model), Dashboard (create-new-dashboard—navbar), Report (create-new-report), Document (create-new-document), Upload Dashboard (upload-mstr-dashboard). There is NO 'AI Bot' / Assistant / Agent / Chatbot create entry point anywhere in Library Home (menu, sidebar, or navbar). When probing for AI Bot presence, a bare textContent match for 'ai bot|aibot|chatbot' returns TRUE via non-visible <script> bundle text (iSession assignment + mobile bundle desc) — the same false-positive trap as the 'Loading Data' string. Gate on visible aria-label/data-feature-id attributes, not raw textContent.

```text
# Enumerate the real Create New options (attribute-scoped, not textContent):
playwright-cli click '[data-feature-id="navbar-create-new"]'
playwright-cli --raw eval '() => [...document.querySelectorAll("[data-feature-id^=\"create-new\"],[data-feature-id=\"upload-mstr-dashboard\"]")].map(e=>({fid:e.getAttribute("data-feature-id"), t:e.textContent.trim()}))'
# AI Bot absence check — ignore <script> false positives, require a visible attribute hit:
playwright-cli --raw eval '() => [...document.querySelectorAll("*")].filter(e=>e.offsetHeight>0 && /ai bot|assistant|chatbot|agent/i.test(e.getAttribute&&(e.getAttribute("aria-label")||e.getAttribute("data-feature-id")||""))).length'  // => 0
```

Evidence: an earlier run unit BOT_AIBot; Library 26.07 tec-l-1265449

## The Browse-Folders row context menu (an `ant-dropdown` portal) does **not** open from `playwright-cli click "<sel>" right`, and it does not open from a lone dispatched `contextmenu` event on the `[role=row]` either — both are silent no-ops (`.ant-dropdown` count stays 0, no error). What works is resolving the real hit target with `document.elementFromPoint` (it is `a.mstrd-DossierItemRow-linkOverlay`, an overlay anchor that sits above the row) and dispatching the **full right-button pointer sequence** `pointerdown → mousedown → pointerup → mouseup → contextmenu` with `button:2, buttons:2` on it. Also note the opened menu is a **portal outside the row** — query `.ant-dropdown` at document level and filter on `innerText.trim().length > 3`, because several collapsed `.ant-dropdown` shells with empty text exist permanently in the DOM.

```text
playwright-cli --raw eval '() => { const r=[...document.querySelectorAll("[role=row][aria-selected=true]")][0];
  const cell=r.querySelector("[col-id=name]")||r; const b=cell.getBoundingClientRect();
  const x=Math.round(b.x+40), y=Math.round(b.y+b.height/2); const tgt=document.elementFromPoint(x,y);
  ["pointerdown","mousedown","pointerup","mouseup","contextmenu"].forEach(t=>{
    const E=t.startsWith("pointer")?PointerEvent:MouseEvent;
    tgt.dispatchEvent(new E(t,{bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,button:2,buttons:2})); });
  return {tag:tgt.tagName, cls:tgt.className}; }'   # => A / mstrd-DossierItemRow-linkOverlay
playwright-cli --raw eval '() => { const m=[...document.querySelectorAll(".ant-dropdown")].filter(e=>e.offsetHeight>0 && e.innerText.trim().length>3)[0];
  return [...m.querySelectorAll(".ant-dropdown-menu-item")].map(e=>({t:e.innerText.trim(), fid:e.getAttribute("data-feature-id")})); }'
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_MultiContent), Library 26.08 Browse Folders content grid

## Global-search result rows have no home-list context menu; open the exact result and enter authoring from consumption mode

```text
playwright-cli click "getByRole('button', { name: /View all results|查看所有结果/ })"
playwright-cli click "getByRole('link', { name: '<exact object name>', exact: true }).first()"
playwright-cli tab-select 1
playwright-cli click '[data-feature-id="navbar-authoring-enter"]'
```

Global-search rows use `.mstrd-GlobalSearchResultListItem`, not the Home/Browse-Folders `.ant-dropdown-trigger` row. Dispatching `contextmenu` on the result opens no `.ant-dropdown` or `.mstrmojo-ui-Menu`. When an object is absent from Home, treat search-result → consumption → `navbar-authoring-enter` as the authoring fallback; do not report the missing Home context menu as a localization failure.

Evidence: locale-test Scenario 2, Library 26.08, `D11_Dash_Auth` absent from the user's Home but present in global search.
## Library Home tiles are virtualized; a Library shortcut can be missing from the Date Viewed window. Sort by Name and scroll the ReactVirtualized grid until the exact name-text node is mounted.

```text
playwright-cli click '[data-feature-id=navbar-sort-by]'; playwright-cli click '[data-feature-id=library-sort-by-name-option]'; /* then set .ReactVirtualized__Grid.scrollTop and poll .mstrd-DossierItem-name-text */
```

Evidence: Library Home All/Home view is a ReactVirtualized__Grid (scrollHeight ~91530). Date Viewed did not show CubeReport. Sort By Name via [data-feature-id=library-sort-by-name-option] then scrolling to the C-range rendered the exact tile CubeReport (distinct from nearby Cube Report with a space).
## AllVizTest is in the Favorites cluster at the top of Library Home; CubeReport is in the All-list C-range around scrollTop 24750 — not in the Favorites C-range.

```text
playwright-cli click '[data-feature-id=navbar-sort-by]'; playwright-cli click '[data-feature-id=library-sort-by-name-option]'; document.querySelector('.ReactVirtualized__Grid').scrollTop=24750; /* poll .mstrd-DossierItem-name-text === 'CubeReport' */
```

Evidence: Sort By Name already showed Favorites (38) at scrollTop 0 including AllVizTest. CubeReport was absent from that cluster (C-range favorites were CT.Auto / cube based-binary grid-100k / CustomFontRSD). After the Favorites block (~scrollTop 3600 starts '0 -- Lifetime...') the All list C-range mounted CubeReport at scrollTop ~23600-24800 on a 91530px ReactVirtualized__Grid, 4-col tile view 1400x900.
## CubeReport All-list C-range scrollTop is not a fixed 24750; it scales with ReactVirtualized scrollHeight. At 1400x900 with scrollHeight 121832, CubeReport mounted at ~32000. Always poll .mstrd-DossierItem-name-text === 'CubeReport' and click the exact Report-suffixed info aria-label.

```text
playwright-cli click '[data-feature-id=navbar-sort-by]'; playwright-cli click '[data-feature-id=library-sort-by-name-option]'; /* AllVizTest: scrollTop=0; CubeReport: set .ReactVirtualized__Grid.scrollTop until name-text==='CubeReport' (observed 32000 when scrollHeight=121832) */; playwright-cli click '[aria-label="Open info window for CubeReport Report."]'
```

Evidence: After Sort By Name at viewport 1400x900, .ReactVirtualized__Grid scrollHeight=121832 clientHeight=817. CubeReport was absent at scrollTop 0/8000/16000/24000/30000. At scrollTop 32000 the grid mounted exact name CubeReport plus Cube Report / Cube Report HH family. Info toggle aria-label was exactly 'Open info window for CubeReport Report.' AllVizTest was in the Favorites cluster at scrollTop 0 with aria-label 'Open info window for AllVizTest Dashboard.'
## Browse Folders row More options Add to Library is data-feature-id=library-item-context-menu-add-to-library and vanishes once the object is already a Library shortcut.

```text
row.querySelector('[data-feature-id=library-item-context-menu-trigger]').click(); then click '[data-feature-id=library-item-context-menu-add-to-library]'; absence of that fid (Favorite still present) means the Home shortcut already exists
```

Evidence: Browse Folders kebab on BCDA-7755-AutoStyle (already in My Library) listed Favorite but no library-item-context-menu-add-to-library. Sibling ABAInsight still showed Add to Library; after click the item disappeared. No Remove from Library entry either.
## Exact Home tiles are mounted only after Add to Library; target the type-suffixed info aria-label and poll name-text === exact name while scrolling the ReactVirtualized grid.

```text
playwright-cli click '[data-feature-id=library-sort-by-name-option]'; /* set .ReactVirtualized__Grid.scrollTop until .mstrd-DossierItem-name-text === 'BCDA-7755-AutoStyle' */; playwright-cli click '[aria-label="Open info window for BCDA-7755-AutoStyle Report."]'
```

Evidence: Sort By Name Home grid scrollHeight 121832 at 1400x900. After Add to Library, ABAInsight mounted at scrollTop 9900 with aria-label Open info window for ABAInsight Dashboard. Exact BCDA-7755-AutoStyle mounted at 16200 with Open info window for BCDA-7755-AutoStyle Report. A 2800px step earlier listed AutoStyle2/3 at 16800 without the exact tile because the shortcut was not yet in Library.
## Library Home Grid View and Sort By Name survive a full page reload; do not assume Date Viewed after refresh.

```text
playwright-cli reload; sleep 10; playwright-cli --raw eval '() => ({home:document.querySelector("[data-feature-id=library-sidebar-all]").getAttribute("aria-selected"), grid:!!document.querySelector(".ReactVirtualized__Grid"), names:[...document.querySelectorAll(".mstrd-DossierItem-name-text")].map(e=>e.textContent.trim()).slice(0,8)})'
```

Evidence: After Sort By Name + Grid View on Library Home, playwright-cli reload left [data-feature-id=library-sidebar-all] aria-selected=true, .ReactVirtualized__Grid mounted (scrollHeight 122110), and the Favorites name cluster identical to the pre-reload Sort-By-Name window. CubeReport still mounted at scrollTop 32000 without re-clicking navbar-sort-by.
## A Folder Browsing Document/Cube is not a Library Home shortcut. Of the four an earlier run names, only QA-BCDA8653-RWD-SearchBox-Doc is on Home (Document-suffixed info aria at Sort-By-Name Q-range); DOC_BaseReport and both Intelligent Cubes are absent from a full Home tile scan.

```text
playwright-cli click '[data-feature-id=library-sidebar-all]'; playwright-cli click '[data-feature-id=navbar-tile-view]'; playwright-cli click '[data-feature-id=navbar-sort-by]'; playwright-cli click '[data-feature-id=library-sort-by-name-option]'; /* set .ReactVirtualized__Grid.scrollTop until .mstrd-DossierItem-name-text === 'QA-BCDA8653-RWD-SearchBox-Doc' (observed 80800 when scrollHeight=122110) */; playwright-cli click '[aria-label="Open info window for QA-BCDA8653-RWD-SearchBox-Doc Document."]'
# NOT DOC_BaseReport / New Cube / Cube converted from 0 -- Monthly Revenue Dataset-1 — they are Folder/Search objects, not Home tiles
# NOT a cube DatasetInfoWindow — Home Document item-info is .mstrd-RecommendationsMainInfo
```

Evidence: Library Home All/Home Grid View, Sort By Name, ReactVirtualized__Grid scrollHeight 122110 / clientHeight 817. Yield-scrolled scrollTop += 800 with 280ms waits and collected 1190 unique .mstrd-DossierItem-name-text values. QA-BCDA8653-RWD-SearchBox-Doc mounted at scrollTop 80800 with info aria-label Open info window for QA-BCDA8653-RWD-SearchBox-Doc Document. DOC_BaseReport, New Cube, and Cube converted from 0 -- Monthly Revenue Dataset-1 were absent. Playwright click on that exact aria opened Home item-info; Add description via library-item-info-edit-description saved an earlier run QA-BCDA8653-RWD-SearchBox-Doc home desc without /edit. Near-miss names included 0 -- Monthly Revenue Dataset (not the converted cube) and several QA-BCDA8653-* dossiers.
## Folder Browsing object rename also updates the Library Home shortcut tile name for the same report oid; the two labels are not independent on this build.

```text
playwright-cli click '[data-feature-id=library-sort-by-name-option]'; /* scroll .ReactVirtualized__Grid until name-text === CubeReport-BCED5250-folder (same C-range as CubeReport) */; playwright-cli click '[aria-label="Open info window for CubeReport-BCED5250-folder Report."]'
```

Evidence: After Folder Browsing Rename of oid 0368EE7E4A40D6122366C5B0B6A5025A to CubeReport-BCED5250-folder, Library Home Sort-By-Name C-range at scrollTop 32525 mounted tile .mstrd-DossierItem-name-text CubeReport-BCED5250-folder with aria-label Open info window for CubeReport-BCED5250-folder Report. Exact CubeReport tile count 0. Item-info title .mstrd-RecommendationsMainInfo-title matched the new name; same oid and path Shared Reports > 02_Users > xuyin > report.
## Library Home inline shortcut rename does NOT change the Folder Browsing catalog object name for the same report oid; the two labels are independent when rename is done from Home (the reverse of Folder Browsing rename, which also updates the Home tile).

```text
playwright-cli click '[data-feature-id=library-item-info-rename]'; playwright-cli fill '.mstrd-RecommendationsMainInfo-nameInput' 'CubeReport-BCED5250-shortcut'; playwright-cli click '[data-feature-id=library-item-info-save-name]'; /* then Browse Folders grid still has exact name CubeReport for oid 0368EE7E4A40D6122366C5B0B6A5025A */
```

Evidence: After Home title-pencil rename of oid 0368EE7E4A40D6122366C5B0B6A5025A to CubeReport-BCED5250-shortcut, Home Sort-By-Name C-range mounted tile .mstrd-DossierItem-name-text CubeReport-BCED5250-shortcut (exact CubeReport tile count 0) and item-info title matched. Reopening Browse Folders at MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report still showed grid name CubeReport and item-info title CubeReport for the same oid; 0 cells named CubeReport-BCED5250-shortcut. Restoring the Home shortcut to CubeReport left Folder Browsing CubeReport unchanged. Authoring stayed closed.
## Folder Browsing More options Rename menuitem is labelled exactly Rename (innerText + child aria-label), not Rename Shortcut.

```text
playwright-cli click '[data-feature-id=library-item-info-context-menu-trigger]'
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=menuitem]")].filter(e=>e.offsetHeight>0).map(e=>({t:e.innerText.trim(), childAria:(e.querySelector("[data-feature-id]")||{}).getAttribute?.("aria-label"), childFid:(e.querySelector("[data-feature-id]")||{}).getAttribute?.("data-feature-id")})).filter(i=>/rename/i.test(i.t+i.childAria+i.childFid))'
# => [{t:"Rename", childAria:"Rename", childFid:"library-item-info-rename"}]
playwright-cli press Escape
```

Evidence: Browse Folders item-info More options on CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A. Visible [role=menuitem] innerText=Rename; child [data-feature-id=library-item-info-rename] aria-label=Rename innerText=Rename; menuitem and child title attributes are null. Hover produced no distinct item tooltip; the open menu portal is .ant-popover-inner[role=tooltip] wrapping the whole menu. Escape closed the menu without committing a rename.
## Library Home inline name-edit icon aria-label and hover tooltip are both exactly Rename, not a distinct Rename Shortcut string.

```text
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'
playwright-cli hover '[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn'
playwright-cli --raw eval '() => { const p=document.querySelector("[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn"); return {aria:p.getAttribute("aria-label"), title:p.getAttribute("title"), tip:[...document.querySelectorAll(".ant-tooltip-inner")].map(e=>e.textContent.trim())}; }'
# => {aria:"Rename", title:null, tip:["Rename", ...]}
```

Evidence: Library Home item-info for CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A. Visible 14x14 [data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn aria-label=Rename title=null. Hover added class ant-tooltip-open and .ant-tooltip-inner text=Rename. Name input stayed closed; sibling aria-label=Edit was not clicked.
## Folder Browsing Rename accepts a 250-character catalog name; there is no HTML maxlength, the inline mstr-rc-input stays enabled/valid at 250, and commit is Enter (no separate Save).

```text
const prefix='CubeReport-'; const name=prefix+'n'.repeat(250-prefix.length);
await page.locator('.mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input').fill(name);
// probe: input.value.length===250 && input.getAttribute('aria-invalid')==='false' && !input.disabled
await page.keyboard.press('Enter');
```

Evidence: Browse Folders item-info More options Rename on CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A. Filled .mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input with CubeReport- plus 239 n padding. After fill: value.length=250, disabled=false, readOnly=false, aria-invalid=false, maxlength=null, no Save/OK button, no MessageBox. Enter committed; grid name cell length 250; stillEditing=false; Authoring stayed closed.
## A 250-character Folder Browsing catalog rename does not change the Library Home shortcut tile name for the same report oid; Home stays CubeReport even while the folder grid shows the 250-char name.

```text
/* after 250-char Folder rename of oid 0368EE7E4A40D6122366C5B0B6A5025A */
playwright-cli click '[data-feature-id=library-sidebar-all]'; /* Sort By Name */
document.querySelector('.ReactVirtualized__Grid').scrollTop=32561;
/* .mstrd-DossierItem-name-text === 'CubeReport'; aria-label Open info window for CubeReport Report. */
/* Browse Folders same folder: ag-cell name length 250 starting CubeReport- */
```

Evidence: After Folder Browsing Rename of oid 0368EE7E4A40D6122366C5B0B6A5025A to a 250-char CubeReport- + n name, Browse Folders ag-cell name stayed length 250 (exact CubeReport count 0). Library Home Sort-By-Name C-range scrollTop 32561 still mounted tile CubeReport with aria-label Open info window for CubeReport Report. Item-info title CubeReport (len 10), same oid and path Shared Reports > 02_Users > xuyin > report, Modified 4min ago. No 250-char Home tile in that window.
## A 250-character Folder Browsing name makes the info aria-label too long for a regex hasText row locator; open it via hover-favorite then JS click [data-feature-id=library-item-info-toggle] on the name cell's row.

```text
const name=[...document.querySelectorAll('.ag-cell[col-id=name]')].find(e=>e.textContent.trim().length===250 && e.textContent.trim().startsWith('CubeReport-'));
name.scrollIntoView({block:'center'});
const row=name.closest('[role=row]');
const fav=row.querySelector('[data-feature-id=library-item-info-favorite]');
await page.mouse.move(fav.getBoundingClientRect().x+19, fav.getBoundingClientRect().y+22);
row.querySelector('[data-feature-id=library-item-info-toggle]').click();
```

Evidence: After the 250-char Folder rename, the Browse Folders row info toggle aria-label was 272 chars starting Open info window for CubeReport-n (no type suffix). playwright-cli locator .ag-row.filter({hasText:/^CubeReport-/}).locator('[aria-label^=Open info window]') timed out. Hover favorite then JS click of that row's [data-feature-id=library-item-info-toggle] opened item-info titled the 250-char name for oid 0368EE7E4A40D6122366C5B0B6A5025A.
## Folder Browsing Rename rejects a 251-character catalog name with .mstrd-rename-error-popover The object name cannot exceed 250 characters (not string 7476); there is no Save button, and Enter dismisses the inline editor without committing.

```text
const prefix='CubeReport-'; const name=prefix+'n'.repeat(251-prefix.length);
await page.locator('.mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input').fill(name);
// probe BEFORE Enter: input.value.length===251 && input.getAttribute('aria-invalid')==='true'
// popover: document.querySelector('.mstrd-rename-error-popover').innerText === 'The object name cannot exceed 250 characters.'
// no Save/OK; string 7476 absent; Enter then grid name still CubeReport
```

Evidence: Browse Folders item-info More options Rename on CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A. Filled .mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input with CubeReport- plus 240 n padding (value.length=251). After fill: aria-invalid=true, disabled=false, readOnly=false, maxlength=null, no Save/OK button, no MessageBox, body/panel had no string 7476. Visible .ant-popover.mstrd-rename-error-popover text was The object name cannot exceed 250 characters. Enter closed the editor (stillEditing=false) without persisting; folder-grid yield-scroll found exact CubeReport (len 10) and 0 names length>=250. Reopened item-info title CubeReport, same oid, path Shared Reports > 02_Users > xuyin > report. Authoring stayed closed.
## A 250-character Library Home shortcut rename does not change the Folder Browsing catalog object name for the same report oid; the two labels stay independent when rename is done from Home (same as the shorter Home rename, the reverse of Folder Browsing rename).

```text
/* after Home 250-char save of oid 0368EE7E4A40D6122366C5B0B6A5025A */
playwright-cli click '[data-feature-id=library-sidebar-content-discovery]';
/* ag-cell[col-id=name] === 'CubeReport' count 1; length===250 count 0 */
playwright-cli click '[aria-label="Open info window for CubeReport."]';
/* item-info title CubeReport, same oid */
```

Evidence: After Home title-pencil rename of oid 0368EE7E4A40D6122366C5B0B6A5025A to a 250-char CubeReport- + n name, Browse Folders at MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report still showed exact grid name CubeReport (count 1) and 0 names length>=250. Item-info title CubeReport (len 10), same oid. Home C-range tile and item-info title were length 250. Restoring the Home shortcut to CubeReport left Folder Browsing CubeReport unchanged. Authoring stayed closed.
## Library Home inline shortcut rename accepts a 250-character name; there is no HTML maxlength, Save stays enabled at 250, and after save the Home C-range lookup must use the new 250-char name (or oid), not CubeReport.

```text
const prefix='CubeReport-'; const name=prefix+'n'.repeat(250-prefix.length);
playwright-cli click '[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn';
playwright-cli fill '.mstrd-RecommendationsMainInfo-nameInput' "$NAME";
// probe: input.value.length===250 && save.disabled===false
playwright-cli click '[data-feature-id=library-item-info-save-name]';
/* then Sort-By-Name C-range: name-text length 250; click [aria-label^="Open info window for CubeReport-n"] */
```

Evidence: Library Home item-info title pencil on CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A. Filled .mstrd-RecommendationsMainInfo-nameInput with CubeReport- plus 239 n padding. After fill: value.length=250, maxlength=null, disabled=false, readOnly=false, aria-invalid=null, no rename-error popover, string 7476 absent. Save [data-feature-id=library-item-info-save-name] stayed enabled (disabled=false, aria-disabled=null, pointer-events=auto, opacity=1). Save committed; item-info title length 250, stillEditing=false, Home C-range tile length 250 (exact CubeReport count 0). After save, lookup used aria-label prefix Open info window for CubeReport-n at scrollTop 32561 / scrollHeight 122388. Authoring stayed closed.
## Library Home inline shortcut rename does not disable Save on an empty name; Cancel is required to exit without persisting a blank shortcut.

```text
playwright-cli click '[data-feature-id=library-item-info-rename].mstrd-RecommendationsMainInfo-nameEditBtn'
playwright-cli fill '.mstrd-RecommendationsMainInfo-nameInput' ''
# probe: input.value.length===0 && save.disabled===false && aria-invalid==null && no .mstrd-rename-error-popover
playwright-cli click '[data-feature-id=library-item-info-cancel-name]'
# do NOT click library-item-info-save-name on empty — Save stays enabled
# after cancel: title CubeReport; pencil visible; nameInput gone
```

Evidence: Library Home CubeReport item-info name editor .mstrd-RecommendationsMainInfo-nameInput filled to ''. After fill: value.length=0, disabled=false, aria-invalid=null, no .mstrd-rename-error-popover, Save [data-feature-id=library-item-info-save-name] stayed enabled (disabled=false, aria-disabled not true, pointer-events=auto, opacity=1). Clicked Cancel [data-feature-id=library-item-info-cancel-name] instead of Save. After cancel: nameInput gone, title CubeReport, pencil visible, Home tile exact CubeReport count 1, page.on PUT/PATCH/POST for oid 0368EE7E4A40D6122366C5B0B6A5025A still 0. Authoring stayed closed.
## Library Home virtualized grid can mount CubeReport with its info toggle below the viewport; poll getBoundingClientRect.y into view before Playwright-clicking the exact aria-label.

```text
const g=document.querySelector('.ReactVirtualized__Grid');
const info=[...document.querySelectorAll('[data-feature-id=library-item-info-toggle]')].find(e=>e.getAttribute('aria-label')==='Open info window for CubeReport Report.');
const r=info.getBoundingClientRect();
if (r.y > window.innerHeight - 40) g.scrollTop = g.scrollTop + (r.y - 220);
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'
```

Evidence: After Sort By Name, setting .ReactVirtualized__Grid.scrollTop until .mstrd-DossierItem-name-text === 'CubeReport' returned mounted:true at st=31840 / sh=122668, but [aria-label='Open info window for CubeReport Report.'] had getBoundingClientRect y=1532 (below a 1400x900 viewport). playwright-cli click would fail actionability. Nudging scrollTop by (rect.y - 220) brought the toggle to y=220 at st=33152, after which Playwright click opened item-info.
## Library Home shortcut rename commit unmounts item-info and leaves the virtualized grid at the pre-rename sort window; look up the new name in its new Sort-By-Name range.

```text
/* after Enter/Save of Home shortcut name starting an earlier run */ document.querySelector('.ReactVirtualized__Grid').scrollTop /* still ~32872 C-range */; /* yield-scroll +=800 / 250ms until .mstrd-DossierItem-name-text === 'an earlier run CubeReport enter-once' -> st ~16894 */; playwright-cli click '[aria-label="Open info window for an earlier run CubeReport enter-once Report."]'
```

Evidence: After Enter-commit of Home shortcut to an earlier run CubeReport enter-once, item-info unmounted and .ReactVirtualized__Grid stayed at scrollTop 32872 (C-range Cube Dashboard / Cube Report family). Exact CubeReport and enter-once tiles were both 0 in that window. Yield-scroll found the renamed tile at scrollTop 16894 / scrollHeight 122668 with aria-label Open info window for an earlier run CubeReport enter-once Report. After restore to CubeReport, C-range remounted at scrollTop 32740 with Open info window for CubeReport Report.
## Library Create New on this 26.07 build lists seven entries including Card and Objects; only Report and Objects are submenu parents.

```text
playwright-cli click '[data-feature-id="navbar-create-new"]'
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=menuitem]")].filter(e=>e.offsetHeight>0).map(e=>({fid:e.getAttribute("data-feature-id"), t:e.textContent.trim(), hasSub:/has-submenu/.test(e.className+e.querySelector(".has-submenu")?.className||"")}))'
```

Evidence: On Library Home and Browse Folders, click [data-feature-id=navbar-create-new] opened .mstrd-DropdownMenu-main (1470,47 200x266) with seven visible menuitems: create-new-data-model Mosaic Model, create-new-dashboard—navbar Dashboard, create-new-report Report (class has-submenu), create-new-hyper-card Card, create-new-document Document, upload-mstr-dashboard Upload Dashboard, and Objects (has-submenu, no data-feature-id). Dashboard and Document had no flyout class; Report and Objects did.
## CubeReport is a per-user Home shortcut; if missing, add it from Browse Folders row kebab library-item-context-menu-add-to-library, then Sort By Name and use the type-suffixed Home info aria.

```text
row.querySelector('[data-feature-id=library-item-context-menu-trigger]').click();
playwright-cli click '[data-feature-id=library-item-context-menu-add-to-library]';
playwright-cli click '[data-feature-id=library-sidebar-all]';
playwright-cli click '[data-feature-id=library-sort-by-name-option]';
/* scroll .ReactVirtualized__Grid until .mstrd-DossierItem-name-text==='CubeReport' */
playwright-cli click '[aria-label="Open info window for CubeReport Report."]'
```

Evidence: ai-admin-4 Library Home Sort By Name ReactVirtualized grid scrollHeight 2536 listed ~32 tiles including chinese/Call Center/Campaign/Customer but not CubeReport. Browse Folders leftover path MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report still had CubeReport (aria Open info window for CubeReport. without type suffix). Row More options library-item-context-menu-trigger listed library-item-context-menu-add-to-library (Add to Library). Playwright click added the Home shortcut; the add item then disappeared. Returning to Home Sort By Name mounted CubeReport with Open info window for CubeReport Report. at scrollTop 0 after a y-nudge from 810 to 220.
## Library Home CubeReport info toggle is swallowed by the Info tooltip; dismiss the tooltip then Playwright-click aria-label Open info window for CubeReport Report. once (a second click toggles the panel closed).

```text
await page.mouse.move(20,20); await page.waitForTimeout(800);
const loc=page.locator('[aria-label="Open info window for CubeReport Report."]').first();
await loc.hover(); await page.waitForTimeout(600); await loc.click();
// expect .mstrd-RecommendationsMainInfo-name innerText CubeReport
// do NOT click a second time — library-item-info-toggle closes the panel
```

Evidence: Lane 4 session qa-an earlier run-w4 as ai-admin-4 on Library Home Sort By Name. Two Playwright clicks on [aria-label=Open info window for CubeReport Report.] left the info icon focused with class ant-tooltip-open and no .mstrd-RecommendationsMainInfo (panel:false) — the second click toggles the panel closed if the first actually opened it. Moving the mouse to (20,20) to dismiss the tooltip, hovering the same aria-label, then a SINGLE Playwright click mounted .mstrd-RecommendationsMainInfo titled CubeReport with library-item-info-rename and library-item-info-edit-description. Authoring stayed closed (/app, no /edit).
## an earlier run Library description-edit has no named product flag and no canary, threshold, post-deploy smoke, or rollback procedure; do not invent those checks against Library.

```text
python3 -c "from pathlib import Path; t=Path('confluence_design_an earlier run.md').read_text(); assert 'No feature flag.' in t; assert 'canary' not in t.lower()"
# GitHub diff: Feature flags: no named product flag.
# Do not confuse GitHub 'Count thresholds' (MAX_NAME_LENGTH=250) with canary thresholds.
# Stay on /MicroStrategyLibrary/app; do not invent canary/smoke/rollback UI.
```

Evidence: Frozen snapshot confluence_design_an earlier run.md §2.4 opens with 'No feature flag.' Visibility is privilege-gated via selectCanRenameOrEditDescription. §2.2 lists seven deployment offers (MCE AWS/Azure VM, MEP OnPrem, MCG FedRAMP container, MCE GCP/Azure container, CMC, VMware Tanzu, MCP), each In Scope=Yes and Default Behavior=Enabled. The same snapshot has no canary, post-deploy smoke, or rollback procedure. GitHub diff risk inspection records 'Feature flags: no named product flag.' test_progress.md mentions canary/threshold/smoke/rollback only inside scenario-56 itself. Lane qa-an earlier run-w3 stayed on https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app as ai-admin-3; Authoring stayed closed; CubeReport was not opened or mutated.
## RISK-017: an earlier run AC is Library item-info Add/Edit description without opening Authoring; CubeReport, AllVizTest, BCDA-7755-AutoStyle, and ABAInsight do not require description edit inside the Report or Dashboard editor. BCED-5201 in-editor object properties remains To Do on 26.12; scenario-40 is save-time description only.

```text
playwright-cli click '[aria-label="Open info window for CubeReport."]'
playwright-cli click '.mstrd-InfoPanelSidebarContainer [data-feature-id=library-item-info-context-menu-trigger]'
# menu contains library-item-info-edit-description (Add description | Edit description)
# NEVER click sibling [aria-label=Edit] / [data-feature-id=library-item-info-authoring-enter]
# URL stays /MicroStrategyLibrary/app — do not open /edit for description
```

Evidence: Lane 2 session qa-an earlier run-w2 as ai-admin-2. Browse Folders item-info More options for CubeReport (oid 0368EE7E4A40D6122366C5B0B6A5025A, report folder), BCDA-7755-AutoStyle (oid 89C5EAC64C458DDA0CEA8CBFCE56094C, report folder), AllVizTest (oid 26A1DCAB854EF6EB1DF573BC5667AD82, xuyin folder), ABAInsight (oid 04BF4F439B47560F4CDE0DB74D8999CC, dashboard folder). URL stayed /MicroStrategyLibrary/app with no /edit and no Report/Dashboard editor. library-item-info-edit-description labelled Add description when empty and Edit description when populated (AutoStyle already had sibling-lane text). Sibling aria-label=Edit / library-item-info-authoring-enter was not clicked. Names and descriptions were not mutated.
## 26.09 CubeReport/AllVizTest description AC is Library item-info Add/Edit description; do not pull BCED-5201 in-editor object-properties into Authoring beyond scenario-40 Save As.

```text
playwright-cli click '[aria-label="Open info window for CubeReport."]'
playwright-cli click '.mstrd-InfoPanelSidebarContainer [data-feature-id=library-item-info-context-menu-trigger]'
# menu contains Add description; NEVER click sibling Edit / library-item-info-authoring-enter
# URL stays /MicroStrategyLibrary/app — do not open /edit
```

Evidence: Lane 4 session qa-an earlier run-w4 as ai-admin-4 on Library 11.6.0900.01170 (September 2026). CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A item-info at Tutorial > Shared Reports > 02_Users > xuyin > report More options listed Add description; AllVizTest oid 26A1DCAB854EF6EB1DF573BC5667AD82 item-info at xuyin parent More options listed Add description. URL stayed /MicroStrategyLibrary/app with no /edit. Sibling Edit / library-item-info-authoring-enter was not clicked. Frozen test_progress.md Authoring hits on CubeReport/AllVizTest are exclusion/avoidance except scenario-40 File > Save As save-time description.
