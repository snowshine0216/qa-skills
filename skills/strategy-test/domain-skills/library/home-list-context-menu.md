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
