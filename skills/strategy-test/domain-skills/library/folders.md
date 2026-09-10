**Purpose:** Durable notes for folders on library.
**Related:** [./README.md](./README.md)

**More folder findings** (permissions & access, error surfaces, localization, a11y, deployment, edge cases): [./folders/permissions-errors-and-edge-cases.md](./folders/permissions-errors-and-edge-cases.md)

## Library deep-path expansion IGNORES a denied intermediate ancestor. A user with an explicit 'Denied all' ACE on a middle folder but View on the leaf opens the leaf normally and gets the COMPLETE ancestor breadcrumb, including the name of the folder they cannot read. The denied crumb is rendered as a fully-enabled span[role=link].mstrd-folderPath-clickable with no aria-disabled and no visual difference from crumbs the user can open; the 'Need Permission' error only fires when that crumb is actually clicked. So a breadcrumb crumb rendering is NOT evidence the user can open it, and the breadcrumb discloses names of unreadable folders.

```text
# leaf deep link as the mid-level-denied user -> OPENS, full chain, no dialog
# /app/<proj>/folder/<leafId>
playwright-cli --raw eval '() => ({mb:(document.querySelector(".mstrd-MessageBox")||{}).innerText||null, bc:((document.querySelector("ol.mstrd-folderPath")||{}).innerText||"").replace(/\s+/g," ")})'
# => {mb:null, bc:"MicroStrategy Tutorial > ... > RestrictedMid > Level2-NoPerm > Level3 > FLD_DeepRestrictedMidLevel"}

# the denied crumb looks identical to a permitted one:
# <li class="mstrd-folderPath-listItem"><span class="mstrd-folderPath-clickable" tabindex="0" role="link">Level2-NoPerm</span>...
# NOTE the crumb has NO <a> - 'li:has-text("X") a' matches nothing. Use span.mstrd-folderPath-clickable:
playwright-cli click 'ol.mstrd-folderPath li:has-text("Level2-NoPerm") span.mstrd-folderPath-clickable'
# -> Need Permission, details name the MID-LEVEL oid, breadcrumb truncates to that level
```

Evidence: an earlier run unit USR_NoMidLevelPerm, chain 2608_ShareFolder > RestrictedMid > Level2-NoPerm(Denied all) > Level3 > FLD_DeepRestrictedMidLevel(View). Leaf opened with no .mstrd-MessageBox across 10 polls/40s and again across 6 polls/24s on re-navigation. Crumb click -> "(User 'USR_NoMidLevelPerm' does not have Read access to the Folder object '0A6696FAC749D99686815698CDC5AFAF' ...)". Screenshots 007-leaf-opens-full-breadcrumb.png, 008-clicked-denied-midlevel-crumb.png, 009-need-permission-details-midlevel-oid.png, 010-direct-deeplink-denied-midlevel.png.

## Library 'Browse Folders' (Content Discovery) folder tree — selectors, context menu, and reading the copied link. Open the panel: click the navbar-sidebar-show link then [data-feature-id="library-sidebar-content-discovery"] (role=tab, label 'Browse Folders'); it renders .mstrd-folderPanel. Folder rows are div.mstrd-FolderTreeRow[role=treeitem] (NOT .mstrd-DossierItemRow); each name is wrapped in div.ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName.mstrd-ContextMenu-trigger, and the row id embeds the object path GUIDs (treelist-<n>-node-<selfOid>-<parentOid>-...). The folder-URL action is labelled **'Copy Link', NOT 'Copy URL'** (test plans naming it 'Copy URL' should click 'Copy Link'). Full menu on a user folder: New Folder, Rename, Copy to..., Move to..., Delete, [Create Shortcut,] Manage Access, Copy Link; a personal root like My Reports shows only New Folder + Copy Link.

```text
// open the sidebar reliably via JS (plain playwright-cli click toggled unreliably):
[...document.querySelectorAll('[data-feature-id="navbar-sidebar-show"]')].find(e=>e.tagName==='A').click();
document.querySelector('[data-feature-id="library-sidebar-content-discovery"]').click();
// open a folder-row context menu: dispatch a synthetic contextmenu on the row's name-wrapper trigger
const trig=[...document.querySelectorAll('.ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName')].find(t=>t.textContent.trim()==='My Reports'); const r=trig.getBoundingClientRect();
trig.dispatchEvent(new MouseEvent('contextmenu',{button:2,buttons:2,bubbles:true,cancelable:true,view:window,clientX:Math.round(r.x+r.width/2),clientY:Math.round(r.y+r.height/2)}));
// then click .ant-dropdown-menu-item with text 'Copy Link'.
// clipboard.readText() is permission-denied — read the copied value by paste (inject a textarea, real-click it, press Meta+v) OR by hooking navigator.clipboard.writeText BEFORE clicking.
```

Evidence: Library 26.07 tec-l-1265449, Browse Folders (Content Discovery) as aexpm (scenario-02/03). A synthetic contextmenu on a folder row's .ant-dropdown-trigger name-wrapper opens a 2-item antd dropdown on a personal root ('New Folder','Copy Link') or the full menu on a user folder; there is NO 'Copy URL' item. Row ids embed path GUIDs (e.g. shortcut row oid 814F5C59..., sibling FLD_ShortcutTarget EAC2136...).

## A folder deep-link opened immediately after Copy Link can hit a transient 'Server Error' MessageBox on the FIRST navigation; it is NOT a broken URL — dismiss OK, wait ~8s, re-goto the identical URL once and it loads the folder.

```text
playwright-cli --raw eval '() => {const b=[...document.querySelectorAll(".mstrd-MessageBox button")].filter(e=>/^OK$/i.test(e.textContent.trim())); if(b.length){b[0].click();return {clicked:true};} return {clicked:false};}'  # then sleep 8; playwright-cli goto <sameURL>
```

Evidence: First goto of a freshly copied folder deep-link (/app/BDC.../folder/4E3D...?type=8) rendered a '.mstrd-MessageBox' reading 'Server Error — Sorry, an error has occurred.' with bc=null across 8 polls/24s. Dismissing OK, waiting 8s, and re-navigating the SAME URL rendered breadcrumb 'MicroStrategy Tutorial > My Reports' with mb=null and 36 content rows.

## Folder-row 'Copy Link' copies a deep link of shape /app/<projectId>/folder/<folderId>?type=8 and does NOT surface any toast/notification (no .ant-notification.* container appears; polled 6x over 3s). The copy fires navigator.clipboard.writeText(url) with no visible confirmation.

```text
// captured clipboard value for FLD_MyReports:
// https://<host>/MicroStrategyLibrary/app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/4E3D12B45342AA982D7DE69E43DDE0BB?type=8
// Verify what is copied (clipboard.readText is permission-denied): hook writeText BEFORE clicking:
window.__c=[]; const o=navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText=t=>{window.__c.push(t);return o(t);};
```

Evidence: an earlier run scenario-02; Library 26.07 tec-l-1265449

## Opening the copied folder deep link (/app/<proj>/folder/<id>?type=8) in a new tab resolves to exactly that folder inside the Browse Folders view: breadcrumb ol.mstrd-folderPath reads 'MicroStrategy Tutorial > My Reports' and the right pane lists the folder contents. It does NOT land on the parent or project root. The URL is SPA-rewritten to /app but the breadcrumb is the reliable oracle.

```text
playwright-cli tab-new '<copied-url>'; tab-select <i>; poll: document.querySelector('ol.mstrd-folderPath').innerText  // => 'MicroStrategy Tutorial > My Reports'
```

Evidence: an earlier run scenario-02; Library 26.07 tec-l-1265449

## On 26.07 the Library Browse Folders 'Copy Link' for a folder SHORTCUT copies the shortcut's OWN oid with ?type=18 (not the real target folder oid); opening it lands on the shortcut placeholder node ('No Files'), not the target folder -- the 'copied shortcut link uses real folder identity' behavior (follow-up PR #23882) is NOT present on this surface, and it disagrees with the BI Web Share dialog which does emit the target oid.

```text
navigator.clipboard.writeText=(t)=>{window.__copiedLink=t;return Promise.resolve()}; /* click Copy Link */ window.__copiedLink // => .../folder/814F5C59D14386BC07EEE9955B53C556?type=18 (shortcut oid, not target EAC2136...)
```

Evidence: FLD_Shortcut (folder shortcut, oty 18, oid 814F5C59D14386BC07EEE9955B53C556) points at FLD_ShortcutTarget (folder, oty 8, oid EAC2136ECB43E3F20B4CF1B12CAABAA4), both under Shared Reports>0_Lizhu>2608_an earlier run_ShareFolder. Intercepted the Library Browse Folders 'Copy Link' output by hooking navigator.clipboard.writeText (clipboard.readText is permission-denied in the headless context). The copied value was https://.../MicroStrategyLibrary/app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/814F5C59D14386BC07EEE9955B53C556?type=18 -- i.e. it carries the SHORTCUT's OWN oid plus ?type=18, NOT the target folder oid. Opening that copied link resolved WITHOUT error but the Browse Folders tree selected the FLD_Shortcut shortcut node itself (breadcrumb '...2608_an earlier run_ShareFolder > FLD_Shortcut', main pane 'No Files'), not FLD_ShortcutTarget. Positive control: the bare target deep link folder/EAC2136ECB43E3F20B4CF1B12CAABAA4 resolved to FLD_ShortcutTarget cleanly (breadcrumb '...> FLD_ShortcutTarget', selected node oid EAC2136...). Note the object-creation phase separately found the BI Web Share dialog copied link for the same shortcut carries the TARGET oid (folderID=EAC2136...), so the two surfaces disagree.

**Update (2026-07-25, product-owner):** EXPECTED behavior after the shortcut change — with the target-folder privilege the shortcut link locates to the shortcut and shows the items under the shortcut folder (the tested target was empty); without privilege it is gated. Not a defect.

## A transient 503 on /api/sessions/userInfo at Library home load silently wedges the sidebar toggle (stays collapsed, width 0, no error on click); the fix is to dismiss the Server Error box and reload /app until console errors are 0, NOT to keep clicking the toggle.

```text
// dismiss the Server Error MessageBox (OK is a div, not a button):
[...document.querySelectorAll('.mstrd-MessageBox .mstrd-ActionLinkContainer,.mstrd-MessageBox [role=button]')].find(b=>/^ok$/i.test(b.textContent.trim())).click();
// then playwright-cli goto <lib>/app; wait for 0 console errors; THEN click a[data-feature-id=navbar-sidebar-show] -> width 240, aria-label 'Hide Sidebar'
```

Evidence: an earlier run scenario-03 on tec-l-1265449. On first /app load a transient 503 on GET /api/sessions/userInfo raised the generic 'Server Error / Sorry, an error has occurred.' MessageBox AND left the left nav sidebar permanently un-expandable: clicking the a[data-feature-id=navbar-sidebar-show] toggle did nothing — aria-label stayed 'Show Sidebar' and .mstrd-SidebarContainer width stayed 0 across 5 polls. After the MessageBox OK (its OK is a div.mstrd-ActionLinkContainer, NOT a <button>) and a fresh goto /app that returned 0 console errors, the same toggle click expanded the sidebar to width 240 (aria-label flipped to 'Hide Sidebar') and library-sidebar-content-discovery became visible.

## Library last-used-blade is stored in appusersPreferences value at [guid].sidebar.selectedMenu, NOT under any key whose name matches /blade|sidebar|nav/i.

```text
JSON.parse(localStorage.getItem('/MicroStrategyLibrary/appusersPreferences'))[Object.keys(...)[0]].sidebar.selectedMenu  // => 'CONTENT_DISCOVERY' | 'FAVORITES' | 'RECENTS' | 'BOOKMARKS'
```

Evidence: Library 26.07 tec-l-1265449 as aexpm. Object.entries(localStorage).filter(([k])=>/blade|sidebar|nav/i.test(k)) returns [] — no top-level localStorage key name contains blade/sidebar/nav. The last-used-blade lives NESTED inside the value of key '/MicroStrategyLibrary/appusersPreferences' at [userGuid].sidebar.selectedMenu (observed value 'CONTENT_DISCOVERY' while Browse Folders tab aria-selected=true).

## Opening a folder deep-link auto-switches the Library sidebar from any other selected view (e.g. Favorites) to Content Discovery/Browse Folders and auto-opens the folder panel without a click.

```text
playwright-cli goto '<host>/MicroStrategyLibrary/app/<proj>/folder/<folderId>?type=8'; then [...document.querySelectorAll('[data-feature-id^="library-sidebar-"][role=tab]')].find(e=>e.getAttribute('aria-selected')==='true').getAttribute('data-feature-id') === 'library-sidebar-content-discovery'
```

Evidence: Sidebar was on Favorites (library-sidebar-favorites aria-selected=true). Navigated to folder deep-link /app/BDC337.../folder/4E3D12B4...?type=8 in the same tab. After load: active nav tab flipped to library-sidebar-content-discovery (aria-selected=true, class mstrd-PredefinedMenuSection-item--selected), library-sidebar-favorites went aria-selected=false, .mstrd-folderPanel present, FLD_MyReports .mstrd-FolderTreeRow rendered, breadcrumb 'MicroStrategy Tutorial > My Reports' — all with NO further click.

## Opening a folder deep link: the RELIABLE identity oracle is the ol.mstrd-folderPath breadcrumb, not the sidebar tree selection state — tree highlight (aria-selected) is context-dependent. For the personal "My Reports" root the tree re-renders collapsed to top level with NO aria-selected/highlight; for a NESTED folder (e.g. FLD_Shallow under Shared Reports) the deep link DOES auto-expand the full ancestor chain and highlight the target node (aria-selected=true, bg rgb(14,111,249)) scrolled into view (see the "nested-folder deep link ... DOES highlight" finding below). So never assert folder identity on tree selection; always use the breadcrumb.

```text
playwright-cli --raw eval '() => ({bc:((document.querySelector("ol.mstrd-folderPath")||{}).innerText||"").replace(/\s+/g," ").trim(), treeSel:[...document.querySelectorAll(".mstrd-FolderTreeRow")].map(r=>r.getAttribute("aria-selected"))})'
```

Evidence: scenario-07 an earlier run, Library 26.07 tec-l-1265449, user aexpm. Opened deep link /app/BDC3377F.../folder/4E3D12B45342AA982D7DE69E43DDE0BB?type=8 with an active session; folder opened correctly (breadcrumb 'MicroStrategy Tutorial > My Reports', 6 content rows) but the sidebar Browse Folders tree re-rendered (id treelist-183 -> treelist-605) collapsed to top level with BOTH rows aria-selected='false' and no highlight class/background on the My Reports node.

## A folder deep link forces Content Discovery / Browse Folders and lands in the target folder regardless of the last-used blade — it overrides (and rewrites) the persisted sidebar.selectedMenu rather than restoring the prior blade.

```text
playwright-cli goto '<host>/MicroStrategyLibrary/app/<proj>/folder/<fld>?type=8'; // then breadcrumb ol.mstrd-folderPath === 'MicroStrategy Tutorial > My Reports' && content-discovery tab aria-selected==='true'
```

Evidence: Library 26.07 tec-l-1265449 as aexpm. With the persisted blade (appusersPreferences[guid].sidebar.selectedMenu) pre-set to FAVORITES, then RECENTS, then BOOKMARKS (each verified aria-selected=true before nav), opening the FLD_MyReports deep link /app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/4E3D12B45342AA982D7DE69E43DDE0BB?type=8 in all 3 cases: selectedMenu rewritten to CONTENT_DISCOVERY, content-discovery tab aria-selected=true, .mstrd-folderPanel present, breadcrumb 'MicroStrategy Tutorial > My Reports', My Reports FolderTreeRow present, no .mstrd-MessageBox, 0 console errors, no delay.

## When the FLD_MyReports hidden-Folder-Browser deep-link test is run as aexpm/USR_Sharer (the folder OWNER), FLD_MyReports is fully resolvable, so the A/B control is unconfounded and the original folder can be used directly — no need to substitute FLD_Shallow (that substitution was only required for the Administrator, who cannot read FLD_MyReports).

```text
AB_ON=/app/config/5409B9D4EE544D2D966EBC8C549FEB5D/BDC3377F7A465C4B51CA23A3ABAA951E/folder/0F241A3AD642F3B2E13A738935C66097?type=8  # opens crumb 'MicroStrategy Tutorial > My Reports > FLD_MyReports' as aexpm
HIDDEN=/app/config/0D5E6D633EE440CE9661A79C7F0C0D67/.../folder/0F241A3AD642F3B2E13A738935C66097?type=8  # falls back to home (crumb null)
```

Evidence: an earlier run scenario-10 run as aexpm (USR_Sharer), owner of FLD_MyReports (0F241A3AD642F3B2E13A738935C66097). Config-scoped deep link on ENV_FolderBrowserHidden app 0D5E6D633EE440CE9661A79C7F0C0D67 (/app/config/<app>/BDC3377F7A465C4B51CA23A3ABAA951E/folder/0F241A3AD642F3B2E13A738935C66097?type=8) fell back to Library home across 8 polls/32s: ol.mstrd-folderPath=null, .mstrd-MessageBox=null, .mstrd-folderPanel absent, .mstrd-FolderTreeRow count 0, /My Reports/ absent from body, Home/Favorites tiles painted (bodyLen 940). Byte-identical URL on ENV_CustomAppConfig 5409B9D4EE544D2D966EBC8C549FEB5D (Browse Folders ON) OPENED cleanly: crumb 'MicroStrategy Tutorial > My Reports > FLD_MyReports', .mstrd-folderPanel present, content-discovery feature id present.

## Library Browse-Folders Copy Link carries the source object's type marker (folder=type=8, shortcut=type=18) but a folder-shortcut link still selects the shortcut's OWN node, not the target folder - it does NOT resolve through to the target (breadcrumb ends at the shortcut name, not the target).

```text
// shortcut copied link -> selected tree node oid == shortcut oid, not target oid
[...document.querySelectorAll('.mstrd-FolderTreeRow[aria-selected="true"]')].map(r=>r.id) // => treelist-*-node-814F5C59...(shortcut oid); breadcrumb ends 'FLD_Shortcut', not 'FLD_ShortcutTarget'
```

Evidence: an earlier run tec-l-1265449 Library 26.07, user aexpm. FLD_MyReports(My Reports oid 4E3D12B45342AA982D7DE69E43DDE0BB) Copy Link -> /app/<proj>/folder/4E3D...?type=8, opened -> breadcrumb ends 'My Reports' (resolves). FLD_Shortcut(oid 814F5C59D14386BC07EEE9955B53C556) points at FLD_ShortcutTarget(oid EAC2136ECB43E3F20B4CF1B12CAABAA4). Shortcut Copy Link -> /app/<proj>/folder/814F5C59...?type=18 (shortcut OWN oid + type=18). Opened -> tree selects node oid 814F5C59... (the shortcut itself), breadcrumb ends 'FLD_Shortcut', pane 'No Files'; does NOT resolve to FLD_ShortcutTarget. Positive control: direct folder/EAC2136...?type=8 -> breadcrumb ends 'FLD_ShortcutTarget' (also 'No Files' - target genuinely empty), so breadcrumb/selected-node is the only discriminator.

**Update (2026-07-25, product-owner):** EXPECTED — same as above; the shortcut link resolving to the shortcut node is the intended behavior, not a defect.

## Auth is enforced BEFORE folder resolution: a logged-out user opening an inaccessible/non-existent folder deep link sees the login page first (never a folder error), and only after authenticating does the correct resolution error surface. For a non-resolvable folder GUID the post-login error is 'item ... cannot be found' / details 'The object does not exist in the metadata', with breadcrumb falling back to the project root.

```text
playwright-cli goto '<host>/MicroStrategyLibrary/app/<proj>/folder/<badOid>?type=8'  # logged out -> /auth/ui/loginPage; after login -> .mstrd-MessageBox 'The item you are trying to access cannot be found ... The object does not exist in the metadata.'
```

Evidence: Logged-out (cookies+storage cleared) session opened deep link /app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/A1B2C3D4E5F607182930415263748596?type=8; redirected to bare /auth/ui/loginPage (title 'Log in - Library', empty search/hash/sessionStorage) BEFORE any folder-resolution error. After login as aexpm, landed on /app breadcrumb 'MicroStrategy Tutorial' and a Server Error MessageBox rendered: 'The item you are trying to access cannot be found. It may have been deleted.' with Show details -> 'The object does not exist in the metadata.'

## Library 26.07 folder 'Copy Link' copies the folder deep link silently with NO confirmation toast; the test plan's expected 'folder-URL-copied confirmation' (localized string 4971) never renders, so there is no toast text to compare against. Also the menu item is labelled 'Copy Link', not 'Copy URL'.

```text
navigator.clipboard.writeText=(t)=>{window.__copied=t}; /* click .ant-dropdown-menu-item:has-text('Copy Link') */ document.querySelectorAll('div.ant-notification').length /* => 0 */
```

Evidence: scenario-11 an earlier run, Library 26.07 tec-l-1265449, user aexpm. Right-clicked FLD_MyReports (oid 0F241A3AD642F3B2E13A738935C66097) folder-tree row -> menu item is 'Copy Link' (no 'Copy URL'). Clicked it: navigator.clipboard.writeText received /app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/0F241A3AD642F3B2E13A738935C66097?type=8, but polled div.ant-notification (all positions), span.mstrd-Notification-message, and .mstrd-FloatNotifications for ~7s -> notifContainers=0, bottomRight=false, msgSpans=[]. No confirmation toast rendered.

**Update (2026-07-25, product-owner):** the confirmation toast IS present in the LATEST build; this tested env (26.07 tec-l-1265449) lags behind. Build-lag on the test env, not a product defect.

## A nested-folder deep link (FLD_Shallow) DOES auto-expand the full ancestor chain in the Browse Folders tree AND highlights the target node (aria-selected=true, blue bg rgb(14,111,249)) scrolled into view - contradicting the earlier categorical claim that folder deep links never set aria-selected/highlight on the tree node.

```text
playwright-cli --raw eval '() => { const t=[...document.querySelectorAll(".mstrd-FolderTreeRow")].find(r=>r.id.includes("F6A6993D114205388A6C778CD1DF319D")); const rr=t.getBoundingClientRect(); return {sel:t.getAttribute("aria-selected"), bg:getComputedStyle(t).backgroundColor, top:Math.round(rr.top)}; }' // => {sel:"true", bg:"rgb(14, 111, 249)", top:548}
```

Evidence: scenario-15 an earlier run, Library 26.07 tec-l-1265449, user aexpm. Deep link /app/BDC3377F.../folder/F6A6993D114205388A6C778CD1DF319D?type=8 (FLD_Shallow) opened with active session.

## Making navigator.clipboard undefined does NOT create a truly unsupported clipboard context for Library Browse-Folders 'Copy Link' — the action gracefully falls back to document.execCommand('copy'), so NO error notice surfaces and the context menu closes normally (does not stay open for retry).

```text
Object.defineProperty(navigator,'clipboard',{configurable:true,get:()=>undefined}); /* click Copy Link */ // app calls document.execCommand('copy'); no .ant-notification; .ant-dropdown removed
```

Evidence: Library 26.07 tec-l-1265449, Browse Folders, user aexpm. Set navigator.clipboard=undefined via Object.defineProperty, opened My Reports folder-row context menu, clicked 'Copy Link'. Hooked document.execCommand: it was called with 'copy' (execCalls:['copy']); zero errors thrown; div.ant-notification never appeared across 4s of 200ms polls; the .ant-dropdown menu closed (removed from DOM, finalItems:[]) exactly like a normal successful click.

**Update (2026-07-25, product-owner):** EXPECTED — the graceful execCommand fallback succeeding silently is acceptable for this feature.

## Library folder-URL error conditions render THREE distinct surfaces but the 5xx access-check failure has NO error surface (silent). Not-found (bogus GUID folder id) => MessageBox 'Server Error / The item you are trying to access cannot be found... / The object does not exist in the metadata.'. Invalid params (non-hex folder id) => MessageBox 'Invalid URL / Please double check the shared link. / <id> is not a valid value for Object ID'. A 500 on GET /api/folders/{id} => NO MessageBox/toast/banner, just a silent 'No Files' empty state indistinguishable from an empty folder.

```text
playwright-cli route '**/api/folders/<oid>*' --status 500 --content-type application/json --body '{"code":"ERR001","message":"Internal Server Error"}'; playwright-cli goto '<host>/MicroStrategyLibrary/app/<proj>/folder/<oid>?type=8'  # => breadcrumb still shows folder name, contentRows=0, '.mstrd-MessageBox' absent, '.ant-notification' count 0, empty-state text 'No Files'. Restore with: playwright-cli unroute
```

Evidence: scenario-13 an earlier run, Library 26.07 tec-l-1265449 as aexpm. Probed 4 folder-URL error conditions on project BDC3377F7A465C4B51CA23A3ABAA951E.

**Update (2026-07-25, product-owner):** EXPECTED — for this feature some error cases surface the iServer-returned error directly, and a silent 'No Files' fallback on a folder-CONTENTS 500 (GET /api/folders/{leaf}) is accepted; not a defect.

## Library deep-path with a DENIED intermediate ancestor — RESOLVED (earlier mis-recorded as dependency-blocked/unrunnable as aexpm). Run as the denied principal (e.g. USR_NoMidLevelPerm, password 1). The leaf opens normally; Library DISCLOSES the denied ancestor's name as a fully-clickable breadcrumb crumb (a click-time 'Need Permission' gate fires only on click), whereas MicroStrategy Web redacts the denied level to '[ ... ]'. So Library is MORE disclosive than BI Web here. Selectors: see the 'deep-path expansion IGNORES a denied intermediate ancestor' finding.

Evidence: BCDA-10101 scenario-18 re-run 2026-07-25 as USR_NoMidLevelPerm (guid 29D6D3D2F64E5D119FD3069E238AF027) in a dedicated session; leaf opened with full breadcrumb, denied crumb click -> 'Need Permission', BI Web same path redacted the mid level.

## Shipped Library folder-sharing diverges from the an earlier run approved design on 4 surfaces: (1) menu label is 'Copy Link' not the design's 'Copy URL'; (2) copied URL appends '?type=8' to the design pattern /app/{proj}/folder/{id}; (3) NO 'Folder URL copied to clipboard' toast fires (design string 4971 never renders); (4) error pages are generic mstrmojo MessageBoxes ('Server Error'/'Invalid URL'), not the design's dedicated friendly folder pages, and the not-found box lacks the specified 'Back to Browse Folders' link.

```text
Copy Link -> clipboard '.../app/BDC3377F.../folder/D3C7D461...?type=8'; div.ant-notification count 0; bogus GUID -> MessageBox 'Server Error / The item you are trying to access cannot be found... / The object does not exist in the metadata' (no 'Back to Browse Folders'); non-hex id -> MessageBox 'Invalid URL / Please double check the shared link. / <id> is not a valid value for Object ID'
```

Evidence: Library 26.07 tec-l-1265449 as aexpm, compared against approved design SoR confluence_raw_6422626439 (an earlier run). Menu enum, copied URL, and two live error pages captured this run.

**Update (2026-07-25, product-owner):** these divergences are ACCEPTED/expected — 'Copy Link' label, the ?type=8 suffix, the toast (present in the latest build), and generic-vs-friendly error pages (iServer error handling). Not defects.

## A Library folder deep-link builds the Browse Folders ancestor tree atomically: every ancestor level already carries its child rows at the instant it first renders expanded; no level is ever visible expanded-while-empty.

```text
() => { const rows=[...document.querySelectorAll('.mstrd-FolderTreeRow')].map(r=>({n:r.textContent.trim(),lvl:+r.getAttribute('aria-level'),exp:r.getAttribute('aria-expanded')})); const empties=rows.filter((r,i)=>r.exp==='true' && !(rows[i+1] && rows[i+1].lvl===r.lvl+1)).map(r=>r.n); return {empties}; } // empties===[] at every 60ms sample
```

Evidence: scenario-17 an earlier run, Library 26.07 tec-l-1265449 as aexpm. Opened FLD_Deep deep-link /app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/801248BCA1467B48D2131BACD7BA3B83?type=8 (8-level chain Tutorial>Shared Reports>0_Lizhu>2608_an earlier run_ShareFolder>Level1>Level2>Level3>Level4>FLD_Deep) from a pre-collapsed Browse Folders tree, with a 60ms-interval sampler recording every .mstrd-FolderTreeRow's aria-level/aria-expanded. Sampler saw exactly 2 distinct states: empty tree for ~3s, then a SINGLE render at t=2974ms showing the whole ancestor chain fully expanded (Shared Reports[+],0_Lizhu[+],2608_ShareFolder[+],Level1[+]..Level4[+]) with FLD_Deep aria-selected=true. Per-frame 'expanded node with no child row' check was empty in EVERY frame.

## Browse Folders tree rows expand via clicking span.mstrd-FolderTreeRow-button > .mstrd-FolderTreeRow-toggleIcon (there is NO ant-tree-switcher); expansion state is on the row's aria-expanded attr and the row id encodes self+parent GUIDs as treelist-<n>-node-<selfGuid>-<parentGuid>-...; a deep (8-level) folder deep-link /app/<proj>/folder/<leafGuid>?type=8 auto-expands EVERY ancestor level and marks the leaf aria-selected=true (bg rgb(14,111,249)).

```text
const r=[...document.querySelectorAll('.mstrd-FolderTreeRow')].find(x=>x.id.includes('<guid>')); r.querySelector('.mstrd-FolderTreeRow-toggleIcon').click(); /* aria-expanded flips false->true; children rows appear at aria-level+1 */
```

Evidence: Library 26.07 tec-l-1265449 Browse Folders sidebar as aexpm; walked Shared Reports>0_Lizhu>2608_an earlier run_ShareFolder>Level1>Level2>Level3>Level4>FLD_Deep (8 levels).
## Library Browse Folders 'Select project' combobox (.mstrd-InputWithButtons-input[aria-label='Select project']) persists a leftover project across units on the shared session. A unit that assumes MicroStrategy Tutorial can land on breadcrumb 'ab > Shared Reports' (project 'ab' is a real option, and the empty-value placeholder also reads 'ab'). The identity oracle is ol.mstrd-folderPath's first crumb plus the combobox placeholder; input.value is often '' even when a project is selected. Switch with a click on [role=option] whose text is the target project (class mstrd-Option mstrd-searchComboBoxSelect-option), then wait for the tree to rebuild to the four roots Shared Reports / My Reports / Public Objects / My Objects.

```text
playwright-cli --raw eval '() => ({
  value: (document.querySelector(".mstrd-InputWithButtons-input")||{}).value,
  ph: (document.querySelector(".mstrd-InputWithButtons-input")||{}).placeholder,
  bc: ((document.querySelector("ol.mstrd-folderPath")||{}).innerText||"").replace(/\s+/g," ").trim()
})'
# leftover: { value:"", ph:"ab", bc:"ab > Shared Reports" }
playwright-cli click '.mstrd-searchComboBoxSelect-toggleDropdownIcon'
playwright-cli --raw eval '() => {
  const hit = [...document.querySelectorAll("[role=option]")].find(e => (e.innerText||"").trim() === "MicroStrategy Tutorial");
  hit && hit.click();
  return { clicked: !!hit };
}'
# then: { ph:"MicroStrategy Tutorial", bc:"MicroStrategy Tutorial > Shared Reports > ..." }
```

Evidence: an earlier run Stage 5 object RPT_LIB_ANDROID_MM, run 20260819T054010Z-011416a8; tec-l-1183620 Library Browse Folders on a multi-project I-Server
## Tutorial OOB folder Shared Reports > MicroStrategy Platform Capabilities > MicroStrategy Mobile expands to exactly three children — BlackBerry, iPad, iPhone — and has no Android or Android MobileManage node. Global Search has no Folders tab, so a committed search for 'MobileManage' returns All (0) and a search for 'Android MobileManage' returns only dashboards/documents (Reports (0)). A full scroll of Shared Reports level-2 names (~100 folders) also has no Android MobileManage. Do not treat MicroStrategy Mobile as that folder.

```text
playwright-cli --raw eval '() => {
  const r = [...document.querySelectorAll(".mstrd-FolderTreeRow")].find(x => (x.innerText||"").trim() === "MicroStrategy Mobile");
  return {
    bc: ((document.querySelector("ol.mstrd-folderPath")||{}).innerText||"").replace(/\s+/g," ").trim(),
    kids: [...document.querySelectorAll(".mstrd-FolderTreeRow")].filter(e => Number(e.getAttribute("aria-level")) >= 4).map(e => (e.innerText||"").trim())
  };
}'
# => bc: 'MicroStrategy Tutorial > Shared Reports > MicroStrategy Platform Capabilities > MicroStrategy Mobile'
#    kids: ['BlackBerry','iPad','iPhone']
```

Evidence: an earlier run Stage 5 object RPT_LIB_ANDROID_MM, run 20260819T054010Z-011416a8; MicroStrategy Tutorial Browse Folders on tec-l-1183620
## On this shared lane, Browse Folders still opens on leftover project 'ab'. Shared Reports is visible only after switching the Select project combobox to MicroStrategy Tutorial. The first Shared Reports click after that switch can raise Application Error (folders/preDefined 500); dismiss OK and wait — do not treat the tree as missing Shared Reports.

```text
playwright-cli --raw eval '() => ({ value: (document.querySelector(".mstrd-InputWithButtons-input")||{}).value, ph: (document.querySelector(".mstrd-InputWithButtons-input")||{}).placeholder })'
# leftover: { value:"", ph:"ab" }
# click .mstrd-searchComboBoxSelect-option whose text is MicroStrategy Tutorial, then wait for .mstrd-FolderTreeRow 'Shared Reports'
# if .mstrd-MessageBox title Application Error: click .mstrd-ActionLinkContainer OK, sleep 10, re-probe hasShared
```

Evidence: scenario-13 lane qa-an earlier run-w4 Browse Folders: .mstrd-InputWithButtons-input[aria-label=Select project] placeholder leftover 'ab', value ''. Tree empty until click [role=option]/option text MicroStrategy Tutorial. Then four roots Shared Reports / My Reports / Public Objects / My Objects. First playwright-cli click on tagged Shared Reports row was intercepted by .mstrd-MessageBox-overlay Application Error; GET /api/folders/preDefined?... => 500. JS click OK on .mstrd-ActionLinkContainer, wait 10s: mb gone, hasShared true. Retry GET preDefined later 200.
## Library folder Android MobileManage is absent on this env. Committed search has no Folders tab (Reports 0 / MobileManage All 0); Tutorial MicroStrategy Mobile is BlackBerry/iPad/iPhone only; other visible projects have no matching folder. Missing folder is fixture DEPENDENCY_BLOCKED, not a product Last Updated fail — do not substitute a Tutorial Shared Reports grid.

```text
playwright-cli fill '[data-feature-id=navbar-search-input]' 'Android MobileManage'
playwright-cli press Enter
# => All (8) Dashboards (3) Reports (0) Documents (5); no Folders tab; no exact Android MobileManage folder row
playwright-cli fill '[data-feature-id=navbar-search-input]' 'MobileManage'
playwright-cli press Enter
# => All (0)
# Browse Folders: leftover Select project placeholder ab; switch to MicroStrategy Tutorial; expand Shared Reports > MicroStrategy Platform Capabilities > MicroStrategy Mobile
# kids: BlackBerry, iPad, iPhone — no Android MobileManage
# Do NOT open QA-BCDA8653-Category-Revenue or any Shared Reports grid as RPT_LIB_ANDROID_MM.
```

Evidence: scenario-24 lane qa-an earlier run-w5, run 20260819T054010Z-011416a8. Committed navbar search Android MobileManage: All (8) Dashboards (3) Reports (0) Documents (5), no Folders tab, zero exact-name folder rows (hits were Auto_Android2 / Android Dossier Transaction / Enhanced ESRI Maps for Android). MobileManage: All (0). Tutorial Shared Reports ~103 level-2 names had no Android MobileManage. MicroStrategy Platform Capabilities > MicroStrategy Mobile children were BlackBerry, iPad, iPhone only (breadcrumb MicroStrategy Tutorial > Shared Reports > MicroStrategy Platform Capabilities > MicroStrategy Mobile). My Reports / Public Objects / My Objects: no android/mobilemanage names. Browse Folders Select project listed 14 projects; leftover ab Application Error then empty tree; remaining projects Shared Reports children had no Android MobileManage. Local inventory query keywords Android MobileManage and MobileManage returned []. Did not open a Tutorial Shared Reports grid as RPT_LIB_ANDROID_MM. Viewport stayed 1680x1050.
## On this shared lane, Browse Folders leftover project ab is a real Select-project option but its tree stays empty after the first-switch Application Error (preDefined 500). Open the combobox with playwright-cli click on .mstrd-searchComboBoxSelect-toggleDropdownIcon, not a JS click on the toggle icon.

```text
playwright-cli click '.mstrd-searchComboBoxSelect-toggleDropdownIcon'
playwright-cli --raw eval '() => { const hit=[...document.querySelectorAll("[role=option]")].find(e=>(e.innerText||"").trim()==="ab"); hit && hit.click(); return {clicked:!!hit}; }'
# Application Error .mstrd-MessageBox; click .mstrd-ActionLinkContainer OK; sleep 10
# => placeholder ab, .mstrd-FolderTreeRow count 0, panel text Folders
```

Evidence: scenario-24 lane qa-an earlier run-w5. Browse Folders first opened with Select project placeholder ab (value empty) and Application Error MessageBox; GET /api/folders/preDefined 500. After switching to MicroStrategy Tutorial, four roots Shared Reports / My Reports / Public Objects / My Objects appeared. Later switching back to leftover project ab (real playwright-cli click on .mstrd-searchComboBoxSelect-toggleDropdownIcon then [role=option] text ab) raised Application Error again; OK dismiss + 10s left .mstrd-folderPanel text Folders with 0 .mstrd-FolderTreeRow. JS click on the combobox toggle did not open options (optCount 1); a real playwright-cli click did.
## Browse Folders project combobox restores last-used project; Tutorial fixtures require selecting MicroStrategy Tutorial before walking Shared Reports > 02_Users.

```text
playwright-cli click '.mstrd-searchComboBoxSelect-toggleDropdownIcon'
playwright-cli click '.mstrd-Option[aria-label="MicroStrategy Tutorial"]'
# then expand Shared Reports > 02_Users > xuyin > report
```

Evidence: Opening Browse Folders as mstr1 on tec-l-1183620 landed the project combobox on last-used project 'ab'. Shared Reports under 'ab' had a user folder xuyin but no 02_Users. Switching input[aria-label=Select project] / .mstrd-Option[aria-label='MicroStrategy Tutorial'] then expanding Shared Reports revealed 02_Users > xuyin > report.
## Browse Folders has no folder-grid search; aria-label Search box is the global navbar and does not filter the current folder ag-grid.

```text
playwright-cli fill 'input[aria-label="Search box"]' 'AllVizTest'  # does NOT filter .ag-row
# scroll .ag-body-viewport then click [aria-label="Open info window for AllVizTest."]
```

Evidence: On Browse Folders at Shared Reports > 02_Users > xuyin, input[aria-label=Search box] is data-feature-id=navbar-search-input. Filling AllVizTest left the ag-grid unfiltered (still wrapNew/ThemeTest/... 18 rows, AllVizTest absent). No folder-local search input was visible. Scrolling .ag-body-viewport (scrollHeight 3120) mounted AllVizTest among 65 names.
## Browse Folders ag-grid virtualization does not mount rows during a synchronous scrollTop loop; yield ~250ms between increments before querying info toggles.

```text
await page.evaluate(() => { const vp=document.querySelector('.ag-body-viewport'); if (vp) vp.scrollTop=0; });
for (let i=0;i<30;i++) {
  const found=await page.evaluate(() => !!document.querySelector('[aria-label="Open info window for BCDA-7755-AutoStyle."]'));
  if (found) break;
  await page.evaluate(() => { const vp=document.querySelector('.ag-body-viewport'); if (vp) vp.scrollTop += Math.max(180, vp.clientHeight-40); });
  await page.waitForTimeout(250);
}
```

Evidence: In Shared Reports/02_Users/xuyin/report, a single page.evaluate that looped ag-body-viewport.scrollTop += 180 until scrollHeight returned not-found for [aria-label="Open info window for BCDA-7755-AutoStyle."] at scrollTop 919 / scrollHeight 1632. The same grid found BCDA-7755-AutoStyle after yielding page.waitForTimeout(250) between increments (29 names mounted, exact info toggle present).
## Browse Folders folder-grid omits Intelligent Cube / Data objects even when they live in the current folder; Library Filter Type has no Cube/Data option.

```text
# After walking Shared Reports > 02_Users > xuyin, yield-scroll .ag-body-viewport += 180 with 250ms waits and collect .ag-cell[col-id=name]. Intelligent Cubes (capability cube) will be absent; sibling reports like New Cube Report remain. Confirm existence via committed Global Search (Enter) -> Data tab, then Get Info / DatasetInfoWindow path. Do NOT treat the folder-grid miss as a deleted fixture.
```

Evidence: In Browse Folders at MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin, a yield-scroll of .ag-body-viewport (180px / 250ms, scrollHeight 3120) mounted 65 unique names including New Cube Report, New Dashboard, and NewKPI, but neither New Cube nor Cube converted from 0 -- Monthly Revenue Dataset-1. Library Filter Type options are Dashboard/Report/Freeform SQL Report/Python Query Report/Document/Bot/Mosaic Model/Card/Prompt/Metric/Custom Group/Filter — no Cube or Data. Global Search Data tab for New Cube then Get Info showed DatasetInfoWindow path MicroStrategy Tutorial Shared Reports 02_Users xuyin and object id A5CB38802141F6973192AE985AB1D11C (inventory match). Authoring stayed closed.
## Browse Folders with last-used project placeholder 'ab' and empty Select-project value 500s /api/folders/preDefined as Invalid object ID; pick MicroStrategy Tutorial before walking Shared Reports.

```text
playwright-cli click '.mstrd-searchComboBoxSelect-toggleDropdownIcon'; playwright-cli click '.mstrd-Option[aria-label="MicroStrategy Tutorial"]'; /* tree rows Shared Reports, My Reports, Public Objects, My Objects */
```

Evidence: ai-admin-3 Browse Folders first click of library-sidebar-content-discovery showed Application Error / Sorry, an error has occurred / Invalid object ID. C3 recorded GET /api/folders/preDefined?folderType=... status 500. After OK + 9s, folderPanel was present but tree rows were empty and input[aria-label=Select project] value was empty with placeholder 'ab'. Selecting .mstrd-Option[aria-label=MicroStrategy Tutorial] loaded Shared Reports / My Reports / Public Objects / My Objects.
## The Browse Folders project option list is not Playwright-visible (dropdown height 0) even when .mstrd-Option[aria-label="MicroStrategy Tutorial"] has visibility=visible; gate with elementFromPoint then mouse-click the option centre.

```text
const el=document.querySelector('.mstrd-Option[aria-label="MicroStrategy Tutorial"]');
const r=el.getBoundingClientRect(); const cx=Math.round(r.x+r.width/2), cy=Math.round(r.y+r.height/2);
const top=document.elementFromPoint(cx,cy);
if (getComputedStyle(el).visibility==='visible' && (el===top||el.contains(top))) await page.mouse.click(cx,cy);
```

Evidence: Browse Folders last-used project was 'ab'; first content-discovery click returned Application Error / Invalid object ID (GET /api/folders/preDefined 500) and an empty tree. After dismiss, the project combobox listed MicroStrategy Tutorial at a non-zero rect with getComputedStyle visibility=visible, but parent .mstrd-searchComboBoxSelectDropdown height was 0 so playwright-cli click '.mstrd-Option[aria-label="MicroStrategy Tutorial"]' timed out as not visible. page.mouse.click at the option centre after elementFromPoint hit-test selected Tutorial (input value MicroStrategy Tutorial) and mounted Shared Reports/My Reports/Public Objects/My Objects.
## Closed Browse Folders project-combo options remain in the DOM with a non-zero rect and offsetParent, but getComputedStyle visibility is hidden so Playwright click fails until the toggle is opened.

```text
playwright-cli click '.mstrd-searchComboBoxSelect-toggleDropdownIcon'
playwright-cli click '.mstrd-Option[aria-label="MicroStrategy Tutorial"]'
# do NOT click the option while getComputedStyle(opt).visibility === 'hidden'
```

Evidence: On Browse Folders, .mstrd-Option[aria-label=MicroStrategy Tutorial] existed while the project combo was closed: offsetParent set, getBoundingClientRect 258,368,305x26, display flex, getComputedStyle visibility hidden. playwright-cli click timed out (element is not visible). After clicking .mstrd-searchComboBoxSelect-toggleDropdownIcon the same option became visibility visible and the click selected MicroStrategy Tutorial (comboVal MicroStrategy Tutorial, treeCount 4).
## Browse Folders tree toggles expand without selecting; the grid and breadcrumb stay empty until .mstrd-FolderTreeRow-wrappedName is clicked.

```text
row.querySelector('.mstrd-FolderTreeRow-toggleIcon').click(); // expands only
row.querySelector('.mstrd-FolderTreeRow-wrappedName').click(); // selects + loads grid
```

Evidence: Clicking only .mstrd-FolderTreeRow-toggleIcon on Shared Reports > 02_Users > xuyin > report set aria-expanded=true on report but aria-selected=false, ol.mstrd-folderPath empty, ag-grid names []. Clicking .mstrd-FolderTreeRow-wrappedName on the same report row set aria-selected=true, breadcrumb 'MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report', and mounted CubeReport in the grid (21 rows).
## The report subfolder under xuyin is reached from the virtualized Browse Folders tree (.mstrd-folderPanel-treeScrollable), not from the xuyin folder grid.

```text
const vp=document.querySelector('.mstrd-folderPanel-treeScrollable'); /* yield-scroll until */ [...document.querySelectorAll('.mstrd-FolderTreeRow')].find(r=>(r.innerText||'').trim().split('\n')[0]==='report'); nameEl.click();
```

Evidence: After expanding Shared Reports > 02_Users > xuyin, only dashboard and prompt children were mounted. The xuyin folder grid listed files (AllVizTest, cubeReport2, ...) but not the report subfolder. Yield-scrolling .mstrd-folderPanel-treeScrollable mounted report at scrollTop 548 / scrollHeight 4624. Clicking that tree name opened breadcrumb MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report with CubeReport in the ag-grid.
## After the last-used project ab Application Error is dismissed, Browse Folders can stay selected with a zero-width folder panel; a second click of library-sidebar-content-discovery expands it before the Tutorial option is clickable.

```text
playwright-cli click '[data-feature-id=library-sidebar-content-discovery]'; /* if folderPanel width is 0 after OK, click again */ playwright-cli click '.mstrd-searchComboBoxSelect-toggleDropdownIcon'; /* then mouse-click */ .mstrd-Option[aria-label="MicroStrategy Tutorial"]
```

Evidence: After goto /MicroStrategyLibrary with last-used project ab, .mstrd-MessageBox Application Error appeared. Dismissing OK left library-sidebar-content-discovery aria-selected=true but .mstrd-folderPanel width 0, .mstrd-searchComboBoxSelect-toggleDropdownIcon visibility=hidden, and .mstrd-EmptyLibrary No Files. A second Playwright click of [data-feature-id=library-sidebar-content-discovery] expanded folderPanel to width 339 and made the Select-project toggle visible so mouse-click of .mstrd-Option[aria-label=MicroStrategy Tutorial] could proceed.
## AllVizTest lives in Tutorial > Shared Reports > 02_Users > xuyin; ABAInsight lives in the dashboard child folder; CubeReport and BCDA-7755-AutoStyle live in the report child folder. Folder-grid info aria-label is Open info window for <Name>. with no type suffix.

```text
playwright-cli click 'ol.mstrd-folderPath li:has-text("xuyin") span.mstrd-folderPath-clickable'
# AllVizTest in this grid: [aria-label="Open info window for AllVizTest."]
# tree .mstrd-FolderTreeRow-wrappedName click on dashboard -> ABAInsight
# tree wrappedName click on report -> CubeReport / BCDA-7755-AutoStyle
# hover [data-feature-id=library-item-info-favorite] then click the exact Open info window aria (no type suffix)
```

Evidence: Browse Folders as ai-admin-2 on MicroStrategy Tutorial. Yield-scrolled .ag-body-viewport. CubeReport and BCDA-7755-AutoStyle mounted in Shared Reports > 02_Users > xuyin > report (folder oid 2AF674FCA44DBE7684763BAC98F69C2B) with aria-label Open info window for CubeReport. / Open info window for BCDA-7755-AutoStyle. AllVizTest mounted in the xuyin parent folder (not dashboard) with Open info window for AllVizTest. ABAInsight mounted in xuyin > dashboard with Open info window for ABAInsight. Hover favorite then Playwright click of that exact aria opened item-info. None of the four folder-grid labels had a Report/Dashboard type suffix.
## On Library Browse Folders the design/default Save-in folder 'Public Filters' is not a top-level root. After switching Select project to MicroStrategy Tutorial the four roots are Shared Reports / My Reports / Public Objects / My Objects. Expanding Public Objects reveals Prompts, Metrics, Custom Groups, Filters. Selecting Filters yields breadcrumb 'MicroStrategy Tutorial > Public Objects > Filters'. Create the destination under that Filters node, not directly under Public Objects.

```text
playwright-cli click '.mstrd-searchComboBoxSelect-toggleDropdownIcon'
# mouse-click .mstrd-Option[aria-label="MicroStrategy Tutorial"] (dropdown height may be 0)
row.querySelector('.mstrd-FolderTreeRow-toggleIcon').click(); // expand Public Objects
[...document.querySelectorAll('.mstrd-FolderTreeRow')].find(r=>(r.innerText||'').trim().split('\n')[0]==='Filters').querySelector('.mstrd-FolderTreeRow-wrappedName').click();
// breadcrumb ol.mstrd-folderPath === 'MicroStrategy Tutorial > Public Objects > Filters'
```

Evidence: an earlier run Stage 5 FLD_Dest_001; design name Public Filters vs Browse Folders tree
## Library Browse Folders context-menu New Folder does not open a name dialog. It immediately creates a folder named 'New Folder' and puts the tree row into inline rename (input.mstr-rc-input). If a sibling named 'New Folder' already exists in the parent, the create fails with .mstrd-MessageBox 'Cannot create object because the name is in use. Please use a different name.' Dismiss OK on .mstrd-ActionLinkContainer. Workaround: create under a parent that has no 'New Folder' child, rename via context-menu Rename, then Move to... the intended parent.

```text
const trig=[...document.querySelectorAll('.ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName')].find(t=>t.textContent.trim()==='Filters');
const r=trig.getBoundingClientRect();
trig.dispatchEvent(new MouseEvent('contextmenu',{button:2,buttons:2,bubbles:true,cancelable:true,view:window,clientX:Math.round(r.x+r.width/2),clientY:Math.round(r.y+r.height/2)}));
// click .ant-dropdown-menu-item text 'New Folder'
// if MessageBox: 'Cannot create object because the name is in use.' -> OK via .mstrd-ActionLinkContainer
// else: input.mstr-rc-input appears with value 'New Folder'; JS focus+select then playwright-cli type '<name>'; press Enter
```

Evidence: an earlier run Stage 5 FLD_Dest_001 on tec-l-1183620 Browse Folders
## playwright-cli fill on the Browse Folders tree-row rename input (input.mstr-rc-input, disabled=false, readOnly=false, aria-invalid=false, pointer-events=auto) times out with 'element is not enabled'. JS focus()+select() then playwright-cli type '<name>' then press Enter commits the rename.

```text
const i=[...document.querySelectorAll('input.mstr-rc-input')].find(el=>el.offsetParent);
i.focus(); i.select();
// playwright-cli type "FLD_Dest_001"
// playwright-cli press Enter
// do NOT playwright-cli fill 'input.mstr-rc-input' — TimeoutError element is not enabled
```

Evidence: an earlier run Stage 5 FLD_Dest_001 Browse Folders tree-row rename
## Library Browse Folders tree children for Public Objects > Filters stay stale after another session creates a folder. Collapse/re-expand Filters and clicking the Filters name do not refetch; a full goto /MicroStrategyLibrary/app then re-open Browse Folders does.

```text
playwright-cli goto https://<host>/MicroStrategyLibrary/app
# then click library-sidebar-content-discovery and re-expand Public Objects > Filters
# do not treat collapse/re-expand of an already-open Filters node as a refresh
```

Evidence: an earlier run FLT_Dup_001: collapse/re-expand Filters still omitted FLD_DupName_001; goto /app then Browse Folders listed it
## Browse Folders folder-grid name cells are intercepted by a sibling overlay link a[data-feature-id=library-item-open][aria-label='Open <Name>'] (class mstrd-DossierItemRow-linkOverlay, often also --disabled). playwright-cli click on the .ag-cell-value span times out with 'subtree intercepts pointer events'. Click the overlay anchor instead; its href is the consumption view /app/<proj>/<oid>.

```text
playwright-cli click 'a[data-feature-id="library-item-open"][aria-label="Open RPT_EmptyFilter_001"]'
# href: /MicroStrategyLibrary/app/<projectId>/<objectId>
```

Evidence: an earlier run object unit RPT_EmptyFilter_001 Browse Folders grid at Shared Reports > an earlier run
## Browse Folders folder-grid name-cell clicks on the inner .ag-cell-wrapper time out: a[data-feature-id=library-item-open][aria-label='Open <Name>'] (class mstrd-DossierItemRow-linkOverlay, often also --disabled) intercepts pointer events. A real playwright-cli click on that overlay opens consumption view (.../app/<proj>/<objId>/K53--K46). The --disabled class does not mean the link is inert.

```text
playwright-cli click 'a[data-feature-id="library-item-open"][aria-label="Open RPT_ReportShortcutSrc_001"]'
# lands /app/<proj>/<objId>/K53--K46 (consumption). Do NOT click the .ag-cell-wrapper.
```

Evidence: an earlier run object unit RPT_ReportShortcutSrc_001; Browse Folders grid at Shared Reports > an earlier run. Click on tagged .ag-cell-wrapper timed out; overlay intercept log named a[data-feature-id=library-item-open].
## A FLD_Dest_001 folder deep link can render No Files after a successful Save All as a Filter until the selected tree row name is clicked to refetch the grid.

```text
playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<proj>/folder/4B9CB7BE6A4E7183691BD6A3BE300E69?type=8'
# breadcrumb may already be FLD_Dest_001 while empty-state is No Files
const row=[...document.querySelectorAll('.mstrd-FolderTreeRow')].find(r=>(r.innerText||'').includes('FLD_Dest_001'));
row.querySelector('.mstrd-FolderTreeRow-wrappedName').click();
# then read .ag-cell[col-id=name] / objectType; overlay a[data-feature-id=library-item-open][aria-label='Open 3 Filters_DI']
```

Evidence: After filter/saveAs 200, a fresh tab-new of /app/<proj>/folder/4B9CB7BE6A4E7183691BD6A3BE300E69?type=8 showed breadcrumb MicroStrategy Tutorial > Public Objects > Filters > FLD_Dest_001 with empty-state No Files. Clicking the already-selected .mstrd-FolderTreeRow-wrappedName for FLD_Dest_001 refetched the grid to names RPT_MultiQual_001_s07 / Object Category Filter_DI / 3 Filters_DI (types Report / Filter / Filter).
## Opening a Filter from Browse Folders uses overlay href /app/filter/<proj>/<filterId> even with --disabled; it loads the Library filter editor in the same tab. Do not use home search as a folder-contents oracle.

```text
playwright-cli click 'a[data-feature-id="library-item-open"][aria-label="Open Object Category Filter_DI"]'
# href /MicroStrategyLibrary/app/filter/<projId>/<filterId> ; --disabled class does not mean inert
# same-tab filter editor; oracle .filter-expression-predicate texts
```

Evidence: Browse Folders at MicroStrategy Tutorial > Public Objects > Filters > FLD_Dest_001 listed Object Category Filter_DI Type=Filter. Overlay a[data-feature-id=library-item-open][aria-label='Open Object Category Filter_DI'] had class mstrd-DossierItemRow-linkOverlay--disabled but was visible and clickable. href=/MicroStrategyLibrary/app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/BC6982783A69430DB453AD1ECD70D6DD. Click navigated the SAME tab (not a new tab) to the Library filter editor titled Object Category Filter_DI. Oracle: one .filter-expression-predicate aria Attribute Qualification text 'Object Category ID Equals 1'; Object Owner and Object Status absent from predicates and body.
## Library CS-3 stale folder listing did not reproduce: after Save as a Filter, first Browse Folders enter of FLD_Dest_001 already showed Object Category Filter_s13; a folder deep link also listed it immediately.

```text
row.querySelector('.mstrd-FolderTreeRow-wrappedName').click();
// names include 'Object Category Filter_s13' Type=Filter on first enter
// deep link /app/<proj>/folder/4B9CB7BE6A4E7183691BD6A3BE300E69?type=8 also lists it (not No Files)
```

Evidence: After POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree&predicateId=480F2D767EE24DBF9C37D02DA2685DB5 => 200, first Browse Folders click of FLD_Dest_001 .mstrd-FolderTreeRow-wrappedName listed Object Category Filter_s13 Type=Filter (overlay /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/320DC49276044FE1AE857AD3E8A8B759). Breadcrumb MicroStrategy Tutorial > Public Objects > Filters > FLD_Dest_001. Re-click wrappedName still listed it. tab-new folder/4B9CB7BE6A4E7183691BD6A3BE300E69?type=8 also listed it (empty-state not No Files). Screenshots 012-pre-refresh-fld-dest.png 013-post-refresh-fld-dest.png 014-deeplink-immediate.png.
## An already-open FLD_Dest_001 Browse Folders tab stays stale after Save as a Filter until the selected tree row name is clicked to refetch the grid.

```text
const row=[...document.querySelectorAll('.mstrd-FolderTreeRow')].find(r=>(r.innerText||'').includes('FLD_Dest_001'));
row.querySelector('.mstrd-FolderTreeRow-wrappedName').click();
# then read .ag-cell[col-id=name] / objectType; overlay a[data-feature-id=library-item-open][aria-label='Open Nested Shortcut Report_DI']
```

Evidence: After filter/saveAs 200, the already-open Browse Folders tab at MicroStrategy Tutorial > Public Objects > Filters > FLD_Dest_001 listed 10 rows and omitted Nested Shortcut Report_DI. Clicking .mstrd-FolderTreeRow-wrappedName for FLD_Dest_001 refetched the grid to include Nested Shortcut Report_DI Type=Filter overlay /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/E2717049D9C74E29ABEAF3EC42015364. Breadcrumb unchanged. Did not use Library home search as a folder-contents oracle.
## Browse Folders Filter Open overlay can carry mstrd-DossierItemRow-linkOverlay--disabled and still navigate on playwright-cli click of a[data-feature-id=library-item-open].

```text
const row=[...document.querySelectorAll('.ag-row')].find(r=>((r.querySelector('.ag-cell[col-id=name]')||{}).innerText||'').trim()==='Mixed Compound Filter_DI');
row.scrollIntoView({block:'center'});
const open=row.querySelector('a[data-feature-id=library-item-open]');
open.setAttribute('data-qa-open-mixed','1');
# elementFromPoint may be .mstrd-DossierItemRow-linkOverlay--disabled; still:
playwright-cli click '[data-qa-open-mixed="1"]'
# lands /app/filter/<proj>/<filterId>
```

Evidence: FLD_Dest_001 Browse Folders row Mixed Compound Filter_DI Type=Filter. a[data-feature-id=library-item-open][aria-label='Open Mixed Compound Filter_DI'] href=/app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/6D136316E60F49299E82109E4549E12A was vis 974x47 at y=617. document.elementFromPoint hit DIV.mstrd-DossierItemRow-linkOverlay.mstrd-DossierItemRow-linkOverlay--disabled. playwright-cli click of the tagged overlay still navigated this tab to Mixed Compound Filter_DI /app/filter editor. Do not skip the Open overlay because of the --disabled class.
## FLD_Dest_001 first virtualized window misses a just-saved filter; yield-scroll finds Object Category Filter_s62 immediately without a tree refetch.

```text
const vp=document.querySelector('.ag-body-viewport'); vp.scrollTop=0; /* first window may omit Object Category Filter_s62 */ vp.scrollTop += Math.max(180, vp.clientHeight-40); /* yield ~250ms */ [...document.querySelectorAll('.ag-cell[col-id=name]')].map(e=>e.innerText.trim()).includes('Object Category Filter_s62')
```

Evidence: After POST filter/saveAs 200 for Object Category Filter_s62 into FLD_Dest_001, first Browse Folders deep-link window (scrollTop=0, 21 name cells starting 过滤器_s53) omitted the new filter. Yield-scroll of .ag-body-viewport to scrollTop=823 mounted Object Category Filter_s62 Type=Filter overlay /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/5D917856C9F049FE897F6FFAD3086A76 before any tree refetch. Clicking .mstrd-FolderTreeRow-wrappedName then yield-scroll from 0 again still listed it (Type=Filter, same href). CS-3 stale listing did not reproduce; the first-window miss is ag-grid virtualization.
## Browse Folders can reopen on leftover project 'ab'; switch to MicroStrategy Tutorial via input[aria-label=Select project] before walking Shared Reports.

```text
playwright-cli click 'input[aria-label="Select project"]'; tag [role=option] text 'MicroStrategy Tutorial'; playwright-cli click '[data-qa-proj="1"]'; assert .mstrd-folderPath includes 'MicroStrategy Tutorial'
```

Evidence: Lane qa-an earlier run-w3 Browse Folders opened with project combo placeholder/crumb 'ab' (input[aria-label=Select project]) and Shared Reports children BCIN-9122/bxu/Daniel — not Tutorial. After clicking role=option 'MicroStrategy Tutorial', crumb became 'MicroStrategy Tutorial > Shared Reports' and tree listed BCDA-9155, BCIN-8324, BCIN-9123, BCIN-9765 (no an earlier run).
## Library-FolderBrowsing read-access-bypass (IS2) — RESOLVED (earlier dependency-blocked): run as USR_NoFolderPerm (password 1). The suspected bypass does NOT reproduce — a read-denied folder is EXCLUDED from the Browse Folders tree, its deep-link raises a 'Need Permission' gate, and Copy Link / Copy URL is correctly WITHHELD (no context menu on a folder the user cannot read). A readable folder as the same user still shows the full menu incl. Copy Link, proving the affordance is specifically gated, not globally broken.

Evidence: BCDA-10101 scenario-22 re-run 2026-07-25 as USR_NoFolderPerm (guid A5F571954F476C0C138196833E53CBB7).

## [AC4] embedded-Library / cross-domain folder browsing — product owner verified in the embedding PLAYGROUND that an embedded Library configured to a folder opens as expected with no new cross-domain requirement. Not browser-testable in this single-host lab (no separate-origin Embedding-SDK host page); confirmed externally, treated as expected.

Evidence: BCDA-10101, product-owner verdict 2026-07-25 (playground). This env probe: window.top===window.self (isEmbedded:false), origin = the Library host itself.
