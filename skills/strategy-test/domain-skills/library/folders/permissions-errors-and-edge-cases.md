**Purpose:** Overflow of durable folder findings for Library — permissions/access gates, error surfaces, localization, accessibility, deployment, and edge cases. Split from [../folders.md](../folders.md) to stay under the domain-skills line limit.
**Related:** [../folders.md](../folders.md), [../README.md](../README.md)

## Library folder Copy Link and BI Web folder Share produce different URL shapes but are functionally equivalent: both encode the same target folder oid and, for the recipient, open DIRECTLY to that folder within their own product's folder-browse UI (Library Browse Folders vs BI Web folder listing). Folder sharing + direct access is at parity across the two surfaces.

```text
Library: /MicroStrategyLibrary/app/<proj>/folder/<oid>?type=8  ||  BI Web: /MicroStrategy/servlet/mstrWeb?evt=2001&folderID=<oid>&Server=<a>&Project=<p>&Port=<n>&share=1
```

Evidence: 26.07 tec-l-1265449 as aexpm. Same folder FLD_MyReports oid 0F241A3AD642F3B2E13A738935C66097. Library Copy Link -> /MicroStrategyLibrary/app/BDC3377F.../folder/0F241A3A...?type=8 opened to breadcrumb 'MicroStrategy Tutorial > My Reports > FLD_MyReports' in Browse Folders (Content Discovery), mb=null. BI Web Share dialog link -> /MicroStrategy/servlet/mstrWeb?evt=2001&folderID=0F241A3A...&share=1 opened to title 'FLD_MyReports. Strategy', path 'MicroStrategy Tutorial > My Reports > FLD_MyReports'.

## Browse-Folders folder context menu now includes a 'Create Shortcut' item (between Delete and Manage Access) not in the prior catalogued 7-item list; 'Copy Link' (the 'Copy URL' entry) is present and ENABLED for every folder at every tree depth in a default deployment with no feature flag applied.

```text
const trig=[...document.querySelectorAll('.ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName')].find(t=>t.textContent.trim()===NAME); const r=trig.getBoundingClientRect(); trig.dispatchEvent(new MouseEvent('contextmenu',{button:2,buttons:2,bubbles:true,cancelable:true,view:window,clientX:Math.round(r.x+r.width/2),clientY:Math.round(r.y+r.height/2)})); /* read .ant-dropdown-menu-item; Copy Link never carries .ant-dropdown-menu-item-disabled */
```

Evidence: Library 26.07 tec-l-1265449, Browse Folders (Content Discovery) as aexpm. Probed context menus of 11 folders across tree levels 1-8 (Shared Reports, 0_Lizhu, 2608_an earlier run_ShareFolder, Level1..Level4, FLD_Deep, FLD_Shallow, RestrictedMid, Z_Playground). Every folder's menu contained 'Copy Link' with no ant-dropdown-menu-item-disabled class and aria-disabled=null. Full-menu folders showed items [New Folder, Rename, Copy to..., Move to..., Delete, Create Shortcut, Manage Access, Copy Link]; top-level 'Shared Reports' showed only [Copy Link].

## Library Browse-Folders 'Copy Link' is app-context aware: copying inside a config-scoped custom application (/app/config/<appId>/) prefixes the copied deep link with the config/<appId>/ segment; copying from the standard /app produces no config segment. The config segment sits between /app/ and the project id, and everything after it (project/folder/<oid>?type=8) is byte-identical between the two.

```text
standard: /app/<proj>/folder/<oid>?type=8  ||  custom-app: /app/config/<appId>/<proj>/folder/<oid>?type=8  (config segment inserted after /app/, before project id)
```

Evidence: Same folder My Reports (oid 4E3D12B45342AA982D7DE69E43DDE0BB) copied from two app contexts on 26.07 tec-l-1265449 as aexpm. Standard /app -> https://.../MicroStrategyLibrary/app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/4E3D12B45342AA982D7DE69E43DDE0BB?type=8 . Custom app ENV_CustomAppConfig (config id 5409B9D4EE544D2D966EBC8C549FEB5D) -> https://.../MicroStrategyLibrary/app/config/5409B9D4EE544D2D966EBC8C549FEB5D/BDC3377F7A465C4B51CA23A3ABAA951E/folder/4E3D12B45342AA982D7DE69E43DDE0BB?type=8 . Both clipboard values captured by hooking navigator.clipboard.writeText.

## A config-scoped folder Copy Link (carrying /app/config/<appId>/) is app-BOUND, not app-portable: opening it in a standard-app tab forces the CUSTOM application chrome (title/href), it does NOT stay in the standard app. The folder itself resolves correctly regardless. So the copied link's embedded config segment governs which application renders, independent of the tab it is pasted into.

```text
COPIED=.../app/config/5409B9D4EE544D2D966EBC8C549FEB5D/BDC3377F.../folder/0F241A3A...?type=8 ; open in standard tab -> location.href rewrites to /app/config/5409B9D4... , document.title='ENV_CustomAppConfig_BCDA10101'
```

Evidence: scenario-29 an earlier run, Library 26.07 tec-l-1265449 as aexpm. Copied FLD_MyReports (oid 0F241A3AD642F3B2E13A738935C66097) Copy Link inside custom app ENV_CustomAppConfig (config 5409B9D4EE544D2D966EBC8C549FEB5D) -> link .../app/config/5409B9D4.../BDC3377F.../folder/0F241A3A...?type=8. Opened that link in a NEW tab that started on the STANDARD /app: folder resolved correctly (breadcrumb 'MicroStrategy Tutorial > My Reports > FLD_MyReports', tree expanded, FLD_MyReports aria-selected=true bg rgb(14,111,249)) BUT href SPA-rewrote to /app/config/5409B9D4... and title became 'ENV_CustomAppConfig_BCDA10101' — the CUSTOM app chrome, not standard.

**Update (2026-07-25, product-owner):** EXPECTED after discussion — a copied link redirecting to the application referenced in the link (app-bound by URL path) is by design.

## Multi-deployment-offer parity — NOT APPLICABLE (earlier dependency-blocked): product owner confirmed Library folder browsing / folder Copy URL is DEPLOYMENT-INDEPENDENT (no relationship to the deployment offer), so the 7-way VM/container parity sweep does not apply and is not a coverage gap. The underlying Copy Link + deep-link feature works by default on the available host.

Evidence: BCDA-10101, product-owner verdict 2026-07-25.

## The object-grid 'Copy to...' opens via the row 'More options' opener (.mstrd-DossierContextMenu-openerIcon.ant-dropdown-trigger, aria-label 'More options') which requires a real .click() (synthetic contextmenu/mousedown does NOT open it). The resulting Copy To modal (title 'Copy To') renders a .mstrd-FolderTreeRow tree that expands cleanly through multiple levels with no white screen; unlike the sidebar Browse Folders tree, its FolderTreeRow-wrappedName is NOT an .ant-dropdown-trigger/.mstrd-ContextMenu-trigger, so the destination tree exposes NO per-folder right-click context menu.

```text
row.querySelector('.mstrd-DossierContextMenu-openerIcon.ant-dropdown-trigger').click(); /* menu -> click .ant-dropdown-menu-item text 'Copy to...' */ /* modal tree: [role=dialog] .mstrd-FolderTreeRow; expand via .mstrd-FolderTreeRow-toggleIcon.click(); wrappedName has no ContextMenu-trigger */
```

Evidence: Library 26.07 tec-l-1265449 as aexpm. Object-grid 'Copy to...' opened via the DossierItemRow 'More options' opener; destination tree probed for context menus.

## Symmetric with the config-scoped case: the copied folder link's URL alone determines which application renders. A standard /app link (no config segment) opened in a custom-app tab forces STANDARD chrome; a config link opened in a standard tab forces CUSTOM chrome. The link is app-BOUND by its path, never adopting the tab's current application. Folder resolution (breadcrumb + tree highlight) is always correct regardless of chrome.

```text
STD=.../app/BDC3377F.../folder/0F241A3A...?type=8 ; open in custom-app tab -> location.href='/app', document.title='Library' (standard chrome)
```

Evidence: scenario-29 an earlier run, Library 26.07 tec-l-1265449 as aexpm. Reverse of finding :1:1. Copied FLD_MyReports Copy Link inside the STANDARD /app -> link .../app/BDC3377F.../folder/0F241A3A...?type=8 (NO config segment). Opened it in a NEW tab that was on the CUSTOM app ENV_CustomAppConfig: folder resolved correctly (breadcrumb 'MicroStrategy Tutorial > My Reports > FLD_MyReports', tree expanded, FLD_MyReports aria-selected=true bg rgb(14,111,249)) BUT href rewrote to /app and title became 'Library' — the STANDARD app chrome, not the custom app.

**Update (2026-07-25, product-owner):** EXPECTED — app-bound-by-URL behavior is by design (see the config-scoped case above).

## Library dashboard Text / Rich-Text widgets ARE made clickable via the widget's right-click "Edit Link..." context menu — NOT by pasting a raw URL into the text (that stays inert). Select the widget -> right-click -> "Edit Link..." -> set the URL field -> Save -> Save the dashboard. In consumption the linked text has cursor:pointer (NO <a> anchor — an anchor-only probe falsely reads it as inert) and opens in a NEW tab by default. Full method + oracle: strategy-knowledge knowledge/domain/library-dashboard-text-hyperlink.md.

This CORRECTS an earlier wrong finding ("no insert-link affordance") that only probed plain-text paste and the Format pane, never the context menu. Evidence: BCDA-10101 scenario-30 re-run 2026-07-25, product-owner confirmed.

## scenario-33 read-access-bypass — RESOLVED (earlier dependency-blocked): run as USR_NoFolderPerm. The read-permission gate HOLDS and no Copy-URL bypass can be surfaced by ANY route: a read-denied folder is not in the tree; breadcrumb crumbs are pure nav links (no ant-dropdown-trigger, no Copy Link); Global Search has no Folders bucket; a direct deep-link renders a clean 'Need Permission' gate (it does NOT "run out" with a Copy-URL affordance).

Evidence: BCDA-10101 scenario-33 re-run 2026-07-25 as USR_NoFolderPerm; all three alternative routes (readable-descendant breadcrumb, Global Search, direct deep-link) tried.

## Library-FolderBrowsing 'mobile app degrades gracefully' — not testable via playwright-cli (needs the Library Mobile app on a device). Product owner tested this on the real Mobile app, caught the issue, and logged it SEPARATELY. Only the desktop-web Copy Link half (absolute folder URL) is verifiable here; the crash/ANR/blank-screen mobile assertions require the device.

Evidence: BCDA-10101 scenario-31/32, product-owner external coverage 2026-07-25 (Library Mobile app; issue found and logged).

## The folder-URL entry ('Copy URL' in the design, shipped as 'Copy Link') is present and enabled by default with NO feature-flag or configuration gate on a stock /app deployment.

```text
const trig=[...document.querySelectorAll('.ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName')].find(t=>t.textContent.trim()==='My Reports'); const r=trig.getBoundingClientRect(); trig.dispatchEvent(new MouseEvent('contextmenu',{button:2,buttons:2,bubbles:true,cancelable:true,view:window,clientX:Math.round(r.x+r.width/2),clientY:Math.round(r.y+r.height/2)})); /* menu items => ['New Folder','Copy Link'] */
```

Evidence: Library 26.07 tec-l-1265449, Browse Folders (Content Discovery) as aexpm/USR_Sharer, untouched default /app deployment (no config/app id, no feature flag toggled). Expanded 'My Reports' (oid 4E3D12B45342AA982D7DE69E43DDE0BB) -> children FLD_MyReports, jtest, Auto Narratives. Right-click via synthetic contextmenu on .ant-dropdown-trigger.mstrd-FolderTreeRow-wrappedName produced a 2-item antd menu [New Folder, Copy Link]; 'Copy Link' had no ant-dropdown-menu-item-disabled and aria-disabled=null.

## scenario-38 access-denied recipient — RESOLVED (earlier dependency-blocked): run as USR_NoFolderPerm. A denied recipient opening a copied folder URL gets a clean 'Need Permission' MessageBox; GET /api/folders/{oid} and /api/objects/{oid} both return 403 (positive control GET /api/folders/preDefined = 200), and no off-limits content name leaks (body length ~412). The access-denied path works correctly.

Evidence: BCDA-10101 scenario-38 re-run 2026-07-25 as USR_NoFolderPerm.

## scenario-39 recipient lacking project access — RESOLVED (earlier dependency-blocked): run as USR_NoProjectAccess (guid 669043A8644DD9CCE8A0B08913C4EDC4, password 1). Opening a cross-project folder deep-link yields a clean 'No Access — You do not have privilege to perform this action' modal; GET /api/folders/{oid} = 403 with ERR014 (UseLibrary privilege required); the project switcher never lists the denied project and the session is not silently switched.

Evidence: BCDA-10101 scenario-39 re-run 2026-07-25 as USR_NoProjectAccess.

## AC3 folder-URL-without-session round trip is fully reproducible in ONE shared playwright-cli session: clear storage+cookies to force logout, open the folder deep link -> bare /auth/ui/loginPage with folderPanel=false, 0 FolderTreeRows, breadcrumb null, no target-name leak; after one login the SAME session auto-lands on the target folder (breadcrumb + ancestor expanded + target aria-selected=true bg rgb(14,111,249)) with no manual nav.

```text
playwright-cli eval 'localStorage.clear();sessionStorage.clear()'; playwright-cli cookie-clear; playwright-cli goto <folder-deeplink> -> #loginForm present, .mstrd-folderPanel absent; login via '#loginForm input[name=username]'/'[name=password] --submit'; then poll ol.mstrd-folderPath === 'MicroStrategy Tutorial > My Reports > FLD_MyReports' and target .mstrd-FolderTreeRow aria-selected=true
```

Evidence: scenario-36 AC3 on tec-l-1265449 Library 26.07, single shared session simulating a fresh session via localStorage.clear()+sessionStorage.clear()+cookie-clear

## Library folder deep-link URL tampering is rejected at THREE distinct layers and never renders off-limits content: an encoded directory-traversal folder id (..%2F..%2F..%2FMy Reports) is rejected by the servlet CONTAINER with a bare 'HTTP Status 400 - Bad Request' page (SPA never loads, breadcrumb null); a slash-free non-hex id yields the SPA 'Invalid URL / <id> is not a valid value for Object ID' MessageBox; a syntactically-valid but foreign 32-hex GUID yields 'Server Error / cannot be found / The object does not exist in the metadata' with breadcrumb falling back to the project root. In all three cases content rows = 0.

```text
playwright-cli goto '<host>/MicroStrategyLibrary/app/<proj>/folder/..%2F..%2F..%2FMy%20Reports?type=8'  # => document.title 'HTTP Status 400 - Bad Request', HTTP status 400, bc=null, rows=0. Non-hex slash-free id => .mstrd-MessageBox 'Invalid URL ... is not a valid value for Object ID'. Foreign 32-hex GUID => 'The object does not exist in the metadata', bc='MicroStrategy Tutorial'.
```

Evidence: Library 26.07 tec-l-1265449 as aexpm. Tampered folder deep links /app/<proj>/folder/<id>?type=8 tested three payload classes.

## Login-redirect return path is preserved SERVER-SIDE (login URL is bare); the post-login URL transiently carries the full deep-link path plus an appended '&continue' marker before SPA-rewriting to /app.

```text
post-login href (transient) = /app/<proj>/folder/<oid>?type=8&continue ; login page: location.search==='' && location.hash==='' && no client-side return param
```

Evidence: Fresh no-cookie playwright-cli session opened folder deep link /app/BDC3377F.../folder/F6A6993D114205388A6C778CD1DF319D?type=8 (FLD_Shallow). Redirected to bare /auth/ui/loginPage: location.search='', hash='', 0 params, no localStorage/sessionStorage key carrying the folder oid (oidPresentAnywhere=false). After login as aexpm the URL momentarily became /app/BDC3377F.../folder/F6A6993D114205388A6C778CD1DF319D?type=8&continue then SPA-rewrote to /app. Breadcrumb rendered 'MicroStrategy Tutorial > Shared Reports > 0_Lizhu > 2608_an earlier run_ShareFolder > FLD_Shallow', FLD_Shallow aria-selected=true bg rgb(14,111,249), full ancestor chain aria-expanded=true.

## Opening the deeply-nested FLD_Deep folder deep-link expands its full ancestor chain within a bounded ~8.6s end-to-end wall-clock (no documented perf budget); the wait always terminates and never hangs unbounded.

```text
playwright-cli goto '<host>/MicroStrategyLibrary/app/<proj>/folder/801248BCA1467B48D2131BACD7BA3B83?type=8'; poll leaf=[...document.querySelectorAll('.mstrd-FolderTreeRow')].find(r=>r.id.includes('801248BC...')); settled when leaf.getAttribute('aria-selected')==='true' && no .ant-spin-spinning && no expanded-while-empty ancestor
```

Evidence: scenario-44 an earlier run, Library 26.07 tec-l-1265449 as aexpm. FLD_Deep deep-link /app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/801248BCA1467B48D2131BACD7BA3B83?type=8 (9-level chain Tutorial>Shared Reports>0_Lizhu>2608_ShareFolder>Level1..Level4>FLD_Deep). Two independent navigations from a /app clean state each settled to the identical bounded state: leaf aria-selected=true, full 9-crumb ol.mstrd-folderPath, 7 ancestor rows aria-expanded=true, mb=null, 0 spinners, 0 expanded-while-empty ancestors. Pass 1 wall-clock (t0=just before goto -> leaf aria-selected) measured 8598ms end-to-end (navigation + SPA hydration + atomic tree expansion combined).

## A localized deep-link to the Shared Reports folder resolves the ancestor path correctly and STRIPS the intermediate system/Public-Objects metadata folder: the breadcrumb collapses to just Project > Shared Reports (2 crumbs), and the Shared Reports node renders its LOCALIZED display name (ja '共有レポート'), not the raw metadata folder name.

```text
playwright-cli goto '<host>/app/<proj>/folder/D3C7D461F69C4610AA6BAA5EF51F4125?type=8'; document.querySelectorAll('ol.mstrd-folderPath li').length===2  // 'MicroStrategy Tutorial > 共有レポート'
```

Evidence: Under a non-English (ja) locale, opened the Shared Reports deep link /app/BDC3377F.../folder/D3C7D461F69C4610AA6BAA5EF51F4125?type=8. Breadcrumb ol.mstrd-folderPath rendered exactly 2 crumbs 'MicroStrategy Tutorial > 共有レポート' (li count 2), no .mstrd-MessageBox, 108 content rows, content-discovery tab aria-selected=true, tree node display name '共有レポート'.

## Browse Folders folder context menu (incl. Copy URL/'Copy Link') is fully keyboard-operable and AT-announced: Shift+F10 opens role=menu, arrow keys navigate role=menuitem rows, Enter activates; ContextMenu key does NOT work.

```text
playwright-cli press ArrowUp   # roving tabindex moves activeElement between .mstrd-FolderTreeRow[role=treeitem]
playwright-cli press Shift+F10 # opens .ant-dropdown-menu[role=menu], focus enters first role=menuitem (ContextMenu key is a no-op)
playwright-cli press ArrowUp   # wraps to last item 'Copy Link' (li.folder-context-menu-copy-url[role=menuitem], gets .focus-visible + 3px outline)
playwright-cli press Enter     # navigator.clipboard.writeText(<folder deep link ?type=8>); menu closes
```

Evidence: Library 26.07 tec-l-1265449 Browse Folders (Content Discovery) as aexpm. Folder tree is role=tree with roving-tabindex: exactly ONE .mstrd-FolderTreeRow[role=treeitem] carries tabindex=0 (the tab stop), rest tabindex=-1. Arrow Up/Down moves document.activeElement between treeitems with a visible 3px focus-visible outline (outlineColor rgb(41,49,59)). The keyboard context-menu gesture is Shift+F10 (NOT the ContextMenu/Menu key, which did nothing); it opens the antd role=menu and auto-moves focus to the first role=menuitem. ArrowUp wraps to the last item 'Copy Link' (internal class folder-context-menu-copy-url, i.e. the design's 'Copy URL'); focused item gets ant-dropdown-menu-item-active + focus-visible + 3px outline. Enter activates it: navigator.clipboard.writeText received the folder deep link /app/<proj>/folder/<oid>?type=8 and the menu closed.

## Browse Folders panel + folder context menu (incl. Copy URL/Copy Link) stay unclipped and fully usable at 768px tablet viewport; no horizontal clipping/overlap; Copy Link still fires silently with no toast.

```text
playwright-cli resize 768 1024; reload; sidebar 240px, docScrollWidth===clientWidth 768, menuFullyOnScreen true, Copy Link item fullyOnScreen true, clipboard='.../folder/<oid>?type=8', ant-notification text empty
```

Evidence: At a 768x1024 tablet viewport, the Library Browse Folders (Content Discovery) panel and the folder-row context menu remain fully usable and unclipped. After resize(768,1024)+reload: sidebar/folderPanel width 240px, right edge 240 well within 768 viewport, documentElement.scrollWidth===clientWidth (768, no horizontal scroll), all .mstrd-FolderTreeRow fit (right<=768, no name truncation). The folder context menu on 'My Reports' opened at x=142 right=316 y=195 bottom=279, menuFullyOnScreen=true; both items 'New Folder' and 'Copy Link' (class folder-context-menu-copy-url = the design 'Copy URL') had fullyOnScreen=true (Copy Link x=142 right=316 y=243 bottom=271). Clicking Copy Link copied absolute deep link https://tec-l-1265449.../app/BDC3377F.../folder/4E3D12B45342AA982D7DE69E43DDE0BB?type=8 and closed the menu; the sole div.ant-notification container carried no visible text (no confirmation toast) - identical to desktop-width behavior, not a tablet regression.

## Opening a folder Copy-Link deep-link introduces NO new third-party host and NO new backend endpoint: all 112 resources and all 31 /api/* calls target the app's own origin only, under existing Library REST endpoints.

```text
() => { const res=performance.getEntriesByType('resource'); const hosts=[...new Set(res.map(r=>{try{return new URL(r.name).host}catch(e){return null}}).filter(Boolean))]; const foreign=hosts.filter(h=>h!==location.host); return {hosts, foreign}; } // => {hosts:['tec-l-1265449.labs.microstrategy.com'], foreign:[]}; folder-metadata=/api/objects/{oid}, folder-path=/api/folders/{parentOid}, folder-contents=/api/folders/{oid}; all scripts served from /MicroStrategyLibrary/javascript/
```

Evidence: scenario-47 on tec-l-1265449 Library 26.07 as aexpm: opened Browse Folders Copy Link deep-link /app/<proj>/folder/4E3D12B4...?type=8; captured performance.getEntriesByType('resource') for the fresh folder-open document.

## Folder deep-link async load-failure surfaces are INCONSISTENT and violate the actionable-detail/recovery XF for two modes: (A) HTTP 500 on the INITIAL leaf folder-contents GET /api/folders/{leaf} => SILENT, no MessageBox/toast/banner, breadcrumb still names the folder, just a 'No Files' empty state (no message, no recovery). (B) HTTP 500 on a LAZY ancestor/child expand fetch => GENERIC 'Application Error / Sorry, an error has occurred' box, Show details only reveals raw 'Internal Server Error', actions are OK + Send Email with NO Retry and NO folder identity; the node is left aria-expanded=true but empty. (C) OFFLINE (no HTTP response) on a lazy expand => 'Server Error / The server is currently unreachable. / Show details / Try Again' WITH a working Try Again button that restores the tree once online. (D) Not-found foreign 32-hex GUID => 'Server Error / cannot be found / The object does not exist in the metadata / OK', breadcrumb falls back to project root, NO 'Back to Browse Folders' link. (E) Non-hex id => 'Invalid URL / Please double check the shared link / <id> is not a valid value for Object ID / OK', NO recovery link. Only the offline (C) case carries both a meaningful message and a recovery path; the two 500 cases (A blank, B generic-no-retry) fail the XF.

```text
playwright-cli route '**/api/folders/{leafOid}*' --status 500 ...; goto folder deep-link => mb=null, 'No Files' (SILENT). vs route '**/api/folders/{ancestorOid}*' --status 500 + expand node => mb='Application Error / Sorry, an error has occurred / OK / Send Email' (no Retry). vs network-state-set offline + expand => mb='Server Error / The server is currently unreachable. / Try Again' (recovers on network-state-set online + click Try Again).
```

Evidence: Library 26.07 tec-l-1265449 as aexpm. Induced 5 folder deep-link async load-failure modes via playwright-cli route/network-state-set and inspected each error surface. Screenshots 002-006 in scenario-50 attempt 1.

**Update (2026-07-25, product-owner):** ACCEPTED — the silent 'No Files' fallback on a forced 500 to the folder-contents/access-check call is OK for this feature; all other legs surface an iServer message or recover. Not a defect.

## The Library application configuration exposes exactly ONE content-discovery toggle ('Browse Folders' under Components>Sidebar) and no per-entry Copy-URL flag; disabling Browse Folders removes the entire panel (and its folder context menu incl. Copy URL/Copy Link), so there is no config toggle that hides ONLY the Copy URL entry.

```text
Workstation apps -> Applications -> Create New Application -> Components -> ENABLE FEATURES -> Sidebar (expand caret) -> 'Browse Folders' toggle; getElementById('homeScreenConfigEditor').contentDocument; whole-config scan copyUrlRelated=['Browse Folders','Share']
```

Evidence: Workstation Applications editor (Create New Application) -> Components tab -> ENABLE FEATURES -> Sidebar expand caret reveals sidebar sub-section toggles: Add Library, Switch Application, Home, Favorites, Recents, Snapshots, Bookmarks, Default Groups, My Groups, Insights, Cards, Subscriptions, Data, Browse Folders, Workstation, Downloads, Account. A whole-DOM scan of the entire application config (all tabs) for /url|link|copy|shar|discover|folder|browse/ returned ONLY 'Browse Folders' and 'Share'. There is NO 'Copy URL' / 'Copy Link' toggle anywhere.

## Operator reconciliation for the Library-FolderBrowsing source contradiction: the 'Copy URL always enabled' statement is CORRECT and the 'flag-disabled testing suggestion' is UNSATISFIABLE as written - no feature flag or config toggle hides ONLY the folder Copy URL/Copy Link entry. The sole related config control is the whole-panel Browse Folders toggle, which removes the entire folder-browse surface (panel + all context menus), not just the Copy URL item.

```text
context menu item .folder-context-menu-copy-url ('Copy Link') present+enabled by default; app-config whole-DOM scan copyUrlRelated=['Browse Folders','Share'] (no per-entry Copy URL flag)
```

Evidence: Default /app deployment as aexpm: Browse Folders panel My Reports folder-row synthetic contextmenu -> menu items [New Folder, Copy Link]. 'Copy Link' carries internal class folder-context-menu-copy-url, ant-dropdown-menu-item-disabled=false, aria-disabled=null. Cross-checked against the Workstation Applications config which exposes NO Copy-URL-specific toggle (only the coarse Components>Sidebar>Browse Folders panel toggle and a dashboard-toolbar Share toggle).

## Library object-yes/parent-no ACL parity (shortcut View + parent Browse-denied, vs MicroStrategy Web) — RESOLVED (earlier dependency-blocked): run as USR_NoFolderPerm. Object-yes: the shortcut deep-link (folder/814F5C59...?type=18) resolves to the shortcut node. Parent-no: clicking the parent crumb errors 'does not exist in the metadata' (masked denial) and the tree never expands to it. Library is NO MORE restrictive than BI Web (which masks the shortcut and denies the target) — parity holds.

Evidence: BCDA-10101 scenario-51 re-run 2026-07-25 as USR_NoFolderPerm; BI Web cross-checked.

## scenario-52 folder-error-page localization — RESOLVED (earlier blocked as "cannot switch locale"): the real cause was the user's language simply not being set. Configure the user's My Language to a non-English locale (e.g. Japanese, guid 000004114F95EF3956E52781700C1E7A) in Library preferences, then SIGN OUT + SIGN IN (the language bundle only swaps on re-login). Test as USR_NoFolderPerm for the 403 leg. Result: all user-visible error strings (headline/body/buttons) localize with no raw key; the 403 access-denied page is FULLY localized including its ACL detail. Only the backend server-exception text behind 'Show details' on the not-found / invalid-params legs stays English (a technical-detail leak, not a headline-localization failure).

Evidence: BCDA-10101 scenario-52 re-run 2026-07-25 as USR_NoFolderPerm in ja locale (dedicated session, no cross-lane race).
