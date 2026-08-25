# Existing Library item-info page objects

Ticket: `.scratch/qa-wdio-author/issues/03-existing-item-info-page-objects.md`
WDIO root: `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio`
Read-only against web-dossier (no edits).

## Verdict

The Tracer should **reuse** the existing Library item-info stack (`infoWindow`, `recommendations`, `listView` / `listViewAGGrid`, `contentDiscovery`, `libraryPage`, `sidebar`) and **invent** the missing **inline name/description editor** getters, a description PUT helper, plus a new spec folder + `*.config.xml`. There is already a display getter for the item-info **name**; there is **no** WDIO getter for the item-info **description** (`#dossierDescription` / `.mstrd-RecommendationsMainInfo-description`). Do not add a new POM class. Do not add `featureMapping.json`. Do not confuse in-dossier viz IW or BI Web folder browsing with Library item-info.

---

## 1. Reuse inventory

### 1.1 `browsers.pageObj1` keys that already cover item-info

`pageBuilder()` is assigned in `wdio.conf.ts` as `global.browsers.pageObj1` (`tests/wdio/wdio.conf.ts` around the `beforeSession` hook). Specs destructure from that object.

Keys that already open or assert Library item-info:

| Key | Class | File | Role |
|---|---|---|---|
| `infoWindow` | `InfoWindow` | `pageObjects/library/InfoWindow.js` | Overlay item-info (Library Home grid + Recommendations grid). Container `.mstrd-RecommendationsContainer-main`. |
| `recommendations` | `Recommendations` | `pageObjects/library/Recommendations.js` | Recommendations carousel/list; open item-info via `ai-recommendation-item-info`. |
| `listView` | `ListView` | `pageObjects/library/ListView.js` | List-view / Content Discovery **sidebar** item-info. Container `.mstrd-InfoPanelSidebarContainer-content`. Name getter `.mstrd-RecommendationsMainInfo-name`. Overflow rename `.icon-mstrd_rename`. |
| `listViewAGGrid` | `ListViewAGGrid` | `pageObjects/library/ListViewAGGrid.js` | AG Grid list: info icon, grid-row rename, **description column** (`col-id=description`). |
| `contentDiscovery` | `ContentDiscovery` | `pageObjects/library/ContentDiscovery.js` | Folder Browsing tree + a thin info-window chrome wrapper (`.mstrd-RecommendationsMainInfo-top`). |
| `libraryPage` | `LibraryPage` | `pageObjects/library/LibraryPage.js` | Home open-info (`openDossierInfoWindow`); owns its **own** `this.infoWindow = new InfoWindow()`. |
| `sidebar` | `Sidebar` | `pageObjects/group/Sidebar.js` | `openContentDiscovery()` clicks the **Browse Folders** section. |
| `loginPage` | `LoginPage` | `pageObjects/auth/LoginPage.js` | Login. |
| `searchPage` | `SearchPage` | `pageObjects/library/SearchPage.js` | Search-result info icon; also owns a **separate** `this.infoWindow`. |
| `copyMoveWindow` | `CopyMoveWindow` | `pageObjects/library/CopyMoveWindow.js` | Copy/move after Info Window overflow (Folder Management). |

`pageBuilder.js` registrations (instantiate + return):

```js
const infoWindow = new InfoWindow();
const listView = new ListView();
const listViewAGGrid = new ListViewAGGrid();
const contentDiscovery = new ContentDiscovery();
const recommendations = new Recommendations();
// …
Object.assign(infoWindow, { dossierPage, libraryPage });
Object.assign(recommendations, { libraryPage, dossierPage });
// return { … infoWindow, … listView, listViewAGGrid, contentDiscovery, … recommendations, … }
```

`libraryPage` is **not** Object.assign'd `infoWindow`; it constructs one in its constructor. Specs that destructure `{ libraryPage, infoWindow }` therefore hold **two** `InfoWindow` instances. Existing practice: Home grid uses `libraryPage.openDossierInfoWindow` (constructor instance) **or** `infoWindow.expand` (pageBuilder instance). Both wait on `.mstrd-RecommendationsContainer-main`.

### 1.2 Overlay vs sidebar (pick the PO by layout)

Item-info is the same React component (`RecommendationsMainInfo`) in two shells:

| Layout | How tests open it | Container locator | Close | PO |
|---|---|---|---|---|
| Library Home **grid** / Recommendations **grid** | `libraryPage.openDossierInfoWindow(name)`, `infoWindow.expand(name)`, `recommendations.openRecommendationItemInfoWindow(name)` | `.mstrd-RecommendationsContainer-main` | `.icon-clearsearch` (`infoWindow.getCloseButton` / `infoWindow.close()`) | `infoWindow` |
| Library Home **list** / Content Discovery (Folder Browsing) / Recommendations **list** | `listViewAGGrid.clickInfoWindowIconInGrid(name)`, `listView.openInfoWindowFromListView(name)` | `.mstrd-InfoPanelSidebarContainer-content` | `.icon-pnl_close` (`listView.getCloseIcon` / `listView.clickCloseIcon`) | `listView` |

`Bot2_Recommendations.spec.js` already encodes this split: grid IW asserts `infoWindow.getActionButtonsCount()`; list IW asserts `listView.isListViewInfoWindowPresent()`.

### 1.3 Locators that already cover item-info **name** (display)

**InfoWindow** (`pageObjects/library/InfoWindow.js`):

```js
getInfoWindow() {
    return this.$('.mstrd-RecommendationsContainer-main');
}
getMainInfo() {
    return this.getInfoWindow().$('.mstrd-RecommendationsMainInfo');
}
getMainInfoTop() {
    return this.getInfoWindow().$('.mstrd-RecommendationsMainInfo-top');
}
getDossierTitle() {
    return this.getMainInfo().$('.mstrd-RecommendationsMainInfo-name');
}
getInfoIcon(dossierName) {
    return this.getDossierByName(dossierName).$('.mstrd-DossierInfoIcon');
}
getCloseButton() {
    return this.getInfoWindow().$('.icon-clearsearch');
}
getInfoActionButtonByFeatureId(featureId) {
    return this.$(`[data-feature-id="${featureId}"]`);
}
```

Product markup for the same name node (`production/src/react/.../RecommendationsMainInfo/index.js` `renderNameWithEdit`): `className={bemMainInfo('name')}` and `id="dossierName"`. WDIO never uses `#dossierName`.

Used: `MainPage.spec.js` `[TC20535]` — `infoWindow.getDossierTitle().getText()` vs a long dossier name. `AIChatBotTest.spec.js` same getter.

**ListView** (`pageObjects/library/ListView.js`):

```js
getListViewInfoWindow() {
    return this.$('.mstrd-InfoPanelSidebarContainer-content');
}
getListViewInfoWindowMainPanel() {
    return this.$('.mstrd-RecommendationsMainInfo');
}
getListViewInfoWindowTop() {
    return this.$('.mstrd-RecommendationsMainInfo-top');
}
getDossierTitle() {
    return this.getListViewInfoWindow().$('.mstrd-RecommendationsMainInfo-name');
}
getDossierInfoWindowIcon(name, isMobileView = false) {
    return this.getItem(name, isMobileView).$('.mstrd-DossierInfoIcon-icon');
}
getRenameIcon() {
    return this.getListViewInfoWindow().$('.icon-mstrd_rename');
}
getMoreMenuIcon() {
    return this.getListViewInfoWindow().$('.icon-group_options');
}
getCloseIcon() {
    return this.getListViewInfoWindow().$('.icon-pnl_close');
}
```

Used: `ListView_LibraryHome.spec.js` `[TC86366_01]` — `listViewAGGrid.clickInfoWindowIconInGrid` then `listView.getDossierTitle().getText()`.

**LibraryPage** open path:

```js
getDossierInfoButton(dossierName) {
    return this.getItem(dossierName).$('.mstrd-DossierInfoIcon');
}
async openDossierInfoWindow(dossierName) { /* click info icon; wait infoWindow.getInfoWindow() */ }
```

**ListViewAGGrid** Content Discovery / list open path:

```js
getInfoWindowIcon(name) {
    return this.getAGGridItem(name).$('.mstrd-DossierInfoIcon-icon');
}
async clickInfoWindowIconInGrid(name) { /* wait + click */ }
```

**ContentDiscovery** chrome (not name/description text):

```js
getInfoWindow() {
    return this.$('.mstrd-RecommendationsMainInfo-top');
}
getFavoriteButtonInInfoWindow() {
    return this.getInfoWindow().$('.mstrd-in-RecommendationsMainInfo.mstrd-FavoriteIconButton');
}
getShareButtonInInfoWindow() {
    return this.getInfoWindow().$('.mstr-menu-icon.icon-info_share');
}
```

Open Folder Browsing:

```js
// Sidebar.js
async openContentDiscovery(locale = 'en') {
    // default option = 'Browse Folders'
    await this.clickPredefinedSection(option);
}
// ContentDiscovery.js
async openFolderByPath(folderPath) { /* click .mstrd-FolderTreeRow-name per segment */ }
getObjectInContentDiscovery(objectName) {
    return this.$$('.mstrd-DossierItemRow-nameContainer').filter(/* .mstrd-DossierItemRow-name */);
}
```

Worked CD + IW sequence (tooltip spec): `libraryPage.openSidebar()` → `libraryPage.sidebar.openContentDiscovery()` → `contentDiscovery.openFolderByPath([...])` → `listView.openInfoWindowFromListView(name)`. Folder Management uses `listViewAGGrid.clickInfoWindowIconInGrid` then overflow (`listView.clickRenameFromIW`).

### 1.4 Locators that already cover **Recommendations card** description (not the item-info panel)

`Recommendations.js` — these are carousel/list **cards**, class `mstrd-DossierRecommendationItem-*`, not `RecommendationsMainInfo`:

```js
getRecommendationItem(name) {
    return this.$(`//h3[text()='${name}']/ancestor::div[contains(@class, 'mstrd-DossierRecommendationItem')]`);
}
getRecommendationItemTitle(name) {
    return this.getRecommendationItem(name).$('.mstrd-DossierRecommendationItem-title');
}
getRecommendationItemDescription(name) {
    return this.getRecommendationItem(name).$('.mstrd-DossierRecommendationItem-description');
}
getRecommendationItemInfoButton(name) {
    return this.getRecommendationItem(name).$('button[data-feature-id="ai-recommendation-item-info"]');
}
async openRecommendationItemInfoWindow(name) { /* hover in list view; click info button */ }
async getRecommendationItemDescriptionText(name) { /* getText or null */ }
```

Used: `Bot2_Recommendations.spec.js` `[TC99033_2]` asserts card description contains `'This is a dashboard used for testing auto dash'`. `[TC99033_4]` / `[TC99033_5]` open item-info from those cards but then assert **action counts**, not panel name/description.

XPath interpolates `name` without `xpathLiteral()` (`CLAUDE.md` requires `xpathLiteral()` for interpolated XPath). Fine for the current ASCII fixture names; apostrophes would break it.

### 1.5 Locators that already cover the **list Description column** (not the item-info panel)

Old list: `ListView.getFirstDossierDescription()` → `.mstrd-DossierItem-description`.

AG Grid: `ListViewAGGrid.getFirstDossierDescription()` → `getCellValues('description')[0]` → `div[col-id=description] .ag-cell-value`.

Product comment in `updateDossierItemDescription`: Folder Browsing list reads description from the folder tree, so a saved item-info description must `reloadFolder()` before this column updates. WDIO has no item-info save path to exercise that.

### 1.6 Overflow rename from item-info (not inline name editor)

`FolderManagement.spec.js` `[TC91429_03] Content Discovery Folder Management via Info Window`:

1. `listViewAGGrid.clickInfoWindowIconInGrid(name)`
2. `listView.clickRenameFromIW()` → `getRenameIcon()` = `.mstrd-InfoPanelSidebarContainer-content .icon-mstrd_rename`
3. `listViewAGGrid.renameDossierInGrid(newName)` → `.mstrd-DossierItemRow-folderObjectRename .mstr-rc-input` (the **grid row** editor)

That is overflow-menu rename of the **folder list row**, not `RecommendationsMainInfo-nameInput`. `.icon-mstrd_rename` is also the class on the **inline** name-edit button (`bemMainInfo('nameEditBtn', ['icon-mstrd_rename'])` + `featureTagId={FT.LIBRARY_ITEM_INFO_RENAME}`). A Tracer that clicks `getRenameIcon()` in Content Discovery may hit overflow, not inline edit.

### 1.7 Generic feature-id helper (pendo tags already in WDIO)

`InfoWindow.getInfoActionButtonByFeatureId` / `clickInfoActionButtonByFeatureId` already click `[data-feature-id="…"]`. Existing WDIO uses:

- `library-item-info-authoring-enter`, `library-item-info-delete-confirm`, `library-item-info-enable-for-ai`, `library-item-info-disable-for-ai`
- Git: `library-item-info-restore-from-git`, `library-item-info-save-to-git`
- Pendo suite `FeatureTagging_Suite5.spec.js` + `specs/regression-hq/config/FeatureTagging_5.config.xml` comments 85–98: authoring-enter, close, delete-cancel/confirm, download-dashboard, export-excel/pdf, favorite, manage-access, manage-subscription, reset-cancel/confirm, share-dashboard, toggle
- Bots: `library-item-info-embed-bot`, `library-item-info-ai-bot-status-toggle`

**No WDIO match** for the BCED-5250 tags that already exist in product pendo constants (`production/src/react/src/utils/pendo/constants.js`):

```js
LIBRARY_ITEM_INFO_RENAME: 'library-item-info-rename',
LIBRARY_ITEM_INFO_SAVE_NAME: 'library-item-info-save-name',
LIBRARY_ITEM_INFO_CANCEL_NAME: 'library-item-info-cancel-name',
LIBRARY_ITEM_INFO_EDIT_DESCRIPTION: 'library-item-info-edit-description',
LIBRARY_ITEM_INFO_SAVE_DESCRIPTION: 'library-item-info-save-description',
LIBRARY_ITEM_INFO_CANCEL_DESCRIPTION: 'library-item-info-cancel-description',
```

Those `featureTagId`s are on the inline editors in `RecommendationsMainInfo/index.js`. A Tracer can reuse `clickInfoActionButtonByFeatureId('library-item-info-edit-description')` **after** adding description/name **input** getters (the helper only finds the button).

### 1.8 API helpers

| File | What it does | Enough for Tracer? |
|---|---|---|
| `api/renameObject.js` | `PUT api/objects/${id}?type=${type}` body `{ name }` | Name-only. Product description save uses the same URL with a description body (`updateObjectDescription` in `production/src/react/src/services/ObjectsServices`). |
| `api/renameDossier.js` / `api/renameBaseDossier.js` | Dossier rename via instance + `PUT …?type=55` | Home-dossier setup, not item-info description. |
| `api/logoutFromCurrentBrowser.js` | Spec `afterAll` | Reuse. |
| `api/authentication.js` | Session for REST | Reuse if adding a description PUT. |
| `api/setRecommendationFeedback.js` / `api/deleteAllFavorites.js` / `api/resetCertify.js` | Recommendations fixtures | Only if the Tracer opens IW from Recommendations cards. |
| `api/getDocInfo.js` | Generic GET of a caller URL | Not an object-description reader. |

There is **no** `updateObjectDescription` / `setDescription` under `tests/wdio/api`.

### 1.9 Constants / users

`constants/library.js` — Tutorial-project dossiers (`libraryUser`, `callCenterDashboard`, …). Not BCED-5250 objects; not description fixtures.

`constants/bot2.js` — `explorerUser`, `botUser3`, and the Recommendations fixture objects are **inlined** in `Bot2_Recommendations.spec.js` (ids such as `411BFD9F1D4C2ECE6D02FFB54C061B8F`).

`constants/index.js` — `browserWindow`, `customCredentials('_home')` / `('_cd_func')` used by `MainPage.spec.js` and `ContentDiscovery.spec.js`.

Tracer object IDs belong on the Automation environment (`u6btx`); do not copy Tutorial IDs from these files. Halt if the object is missing (map rule).

### 1.10 Config XML and spec patterns already in tree

**Item-info-adjacent suites (reuse as patterns, not as the Tracer file):**

| XML | Spec | Notes |
|---|---|---|
| `specs/regression/config/LibraryMainPage.config.xml` | `specs/regression/library/MainPage.spec.js` | `[TC20535]` name-in-IW. Multi-`TestSuite` job XML. |
| `specs/regression/config/ContentDiscovery.config.xml` | `specs/regression/contentDiscovery/ContentDiscovery.spec.js` (+ `_XFunc`) | Folder tree, not item-info description. **Is** in `featureMapping.json` key `"ContentDiscovery"`. |
| `specs/regression-hq/config/FolderManagement.config.xml` | `specs/regression-hq/library/FolderManagement.spec.js` | `[TC91429_03]` IW overflow copy/rename/delete. HQ tree, not `specKind regression`. |
| `specs/regression/config/DossierInfoWindow.config.xml` | `specs/regression/dossier/DossierInfoWindow.spec.js` | **False friend** — in-dossier visualization IW (`grid.selectGridElement`), not Library item-info. |
| `specs/regression-hq/config/FeatureTagging_5.config.xml` | `FeatureTagging_Suite5.spec.js` | Pendo `library-item-info-*` tags, not name/description. |

`Bot2_Recommendations.spec.js` (`[TC99033_*]`) has **no** `*.config.xml` and **no** `featureMapping.json` entry. Do not copy that omission.

**Spec shape to copy** (`Explorer_BasicQA.spec.js` / `MainPage.spec.js` / `ContentDiscovery.spec.js`):

```js
describe('…', () => {
    const { loginPage, /* pageObj1 keys */ } = browsers.pageObj1;
    beforeAll(async () => {
        await setWindowSize(browserWindow);
        await loginPage.login(/* Automation user */);
    });
    afterAll(async () => {
        await logoutFromCurrentBrowser();
    });
    it('[BCED-5250_01] …', async () => { /* since().expect().toBe(); no $ / browser.pause in spec */ });
});
```

`CLAUDE.md`: no `browser.waitUntil` / `$()` / `$$()` in specs; waits live on the PO.

### 1.11 False friends (do not reuse as the Tracer surface)

| Thing | Why it is not Library item-info name/description |
|---|---|
| `LibraryItem.itemInfo(name)` / `BaseLibrary.itemInfo` | Returns `[userName, timeStampType]` from `.mstrd-DossierItemSharedByInfo`, not the info panel. |
| `DossierInfoWindow.spec.js` | In-dossier viz Info Window. |
| `pageObjects/web_folderBrowsing/FolderPage.js` | BI Web folder browsing (`specKind web_regression`). Map: Library WDIO only. |
| `explorerPage` (`pageObjects/aibot/ExplorerPage.js`) | Auto-console, not AI Explorer and not item-info. |
| Dataset / Data Model info (`feat-dataset-info-window`) | No WDIO `DatasetMainInfo` PO. Out of Library Home / CD Tracer scope unless a later ticket says otherwise. |

---

## 2. Gaps — what the Tracer must invent

Product already renders these (`RecommendationsMainInfo/index.js` + `styles.scss`); **zero** WDIO hits for the strings `dossierDescription`, `RecommendationsMainInfo-description`, `descriptionInput`, `nameInput`, `library-item-info-rename`, `library-item-info-edit-description`.

### 2.1 Item-info description (display + inline edit)

Product:

```html
<div class="mstrd-RecommendationsMainInfo-description" id="dossierDescription">…</div>
<!-- editing: -->
<textarea class="mstrd-RecommendationsMainInfo-descriptionInput" aria-label="Edit description" />
<!-- save/cancel: bemMainInfo('descSaveBtn'|'descCancelBtn') + featureTagId save/cancel-description -->
```

Invent on **`InfoWindow`** (overlay) and **`ListView`** (sidebar), mirroring `getDossierTitle()`:

- description display: `#dossierDescription` or `.mstrd-RecommendationsMainInfo-description`
- edit trigger: `[data-feature-id="library-item-info-edit-description"]` (icon classes `icon-edit_description` / `icon-add_description`)
- input, save, cancel as above
- getText / setValue / save / cancel helpers (poll inside the PO; spec stays declarative)

`showContentDescription` can hide the block — a missing node is a product gate, not a locator bug.

### 2.2 Item-info **inline** name editor

Display already exists (`getDossierTitle` / `#dossierName`). Invent edit mode:

- trigger: `[data-feature-id="library-item-info-rename"]` / `.mstrd-RecommendationsMainInfo-nameEditBtn`
- input: `.mstrd-RecommendationsMainInfo-nameInput`
- save/cancel: `library-item-info-save-name` / `library-item-info-cancel-name`

Do not reuse `listView.clickRenameFromIW` + `renameDossierInGrid` for this.

### 2.3 Description REST helper (optional setup/teardown)

Product: `PUT /api/objects/{id}?type={type}` with description (`EditableDossierItem/actionCreators.js` `updateDossierItemDescription`). WDIO `renameObject.js` only sends `{ name }`. Invent a sibling helper or extend the existing PUT if tests need to reset description without the UI. Map: never create objects; resetting description on an existing Automation-env object is still a mutation — restore protocol is ticket 07 / a later HITL.

### 2.4 Tracer suite files (none exist)

No `specs/regression/**` file, XML, or `pageBuilder` key named BCED-5250 / item-info-description. Invent:

- `specs/regression/<feature>/…spec.js`
- `specs/regression/config/<JobName>.config.xml`
- TC titles `[BCED-5250_NN]`
- Automation-env object ids in the spec (or a small constants module). Do **not** add `featureMapping.json`.

### 2.5 Do not invent

- A new POM class (map: one page object, **reuse if it exists** — `InfoWindow` + `ListView` exist).
- `pageBuilder` keys for item-info (already `infoWindow`, `listView`, `recommendations`, `contentDiscovery`).
- Pendo FeatureTagging coverage of rename/description (optional later; not the Tracer).
- BI Web `web_folderBrowsing` POs.
- `featureMapping.json` entry (pilot is XML-only; Explorer is the precedent).

---

## 3. Mechanical add checklist (spec dir, PO, pageBuilder, XML, title regex)

Citations: `tests/wdio/README.md`, `tests/wdio/CLAUDE.md`, `tests/wdio/scripts/selectTC.ts`, `tests/wdio/wdio.conf.ts`, Explorer files below.

1. **Feature folder** — `tests/wdio/specs/regression/<feature>/Xxx.spec.js`. README: `wdio/specs/[test category]/[feature name]/xxx.spec.js`. Category = `--specKind` (default `regression`). Explorer: `specs/regression/explorer/`.

2. **Spec contract** (`CLAUDE.md`): no `$` / `$$` / `browser.pause` / `browser.waitUntil` / `expectStableValue` in the spec. `it('[ID] title')`. `since().expect().toBe()`. Destructure `browsers.pageObj1`.

3. **TC title regex** (`selectTC.ts`):

   ```ts
   const match = testCaseName.match(/^\[((?:TC\d+|[A-Z]{4}-\d+)(?:_\d+)*)\]/);
   ```

   Matches `TC99036_01`, `BCIN-1234_01`, and **`BCED-5250_01`** (`[A-Z]{4}-\d+` plus `(_\d+)*`). Unmatched titles are skipped with a warn. XML `<TC>` text is the id **without** brackets; `converXML2InputJSON` wraps `[${text}]`.

4. **PO** — prefer new getters on `InfoWindow.js` / `ListView.js` (keep modules focused; `InfoWindow.js` is already large). New class only if a dedicated file is required for size. Then:

   - `import` at top of `pageObjects/pageBuilder.js`
   - `const foo = new Foo();` inside `pageBuilder()`
   - `Object.assign(foo, { libraryPage, loginPage })` if it calls those
   - add `foo` to the `return { … }` object — **that string is the `browsers.pageObj1` key**

   Tracer reuse case: **skip this step** (keys already exist).

5. **Per-spec XML** — `specs/regression/config/<Name>.config.xml`:

   ```xml
   <?xml version="1.0" encoding="utf-8" ?>
   <root>
       <TestSuite id='01' name='ExactlyTheSpecFileName.spec.js'>
           <TC>BCED-5250_01</TC>
       </TestSuite>
   </root>
   ```

   `selectTC` resolves `specs/${specKind}/**/${fileName}` and **throws** if 0 or >1 files match. `TestSuite @name` must equal the spec basename. Explorer keeps XML **flat** under `config/` (`Explorer_BasicQA.config.xml`), not `config/explorer/`.

6. **Root / job XML** (`CLAUDE.md`): “Every TC# added … must be updated in **both** the per-spec config XML and the root config XML.” Explorer did **not** add a combined `Explorer.config.xml`; each suite XML **is** the Jenkins `ConfigFile` / `save2DB.testSuite`. `LibraryMainPage.config.xml` is the other pattern (several `<TestSuite>`s in one job file). Tracer (map: one config XML) should follow Explorer: **one** XML listing the Tracer spec’s TCs. Dual-register only if someone later folds it into a per-build aggregator.

7. **`featureMapping.json`** — `specs/regression/featureMapping.json`; `selectTC` `--featureList` and `scripts/scanFeatureMapping.js` (PR full regression). Explorer is **absent**. Map: XML-only; **do not add**.

8. **Run** (`CLAUDE.md` / README):

   ```bash
   HEADLESS=1 npx wdio wdio.conf.ts --baseUrl "https://<automation-env>/MicroStrategyLibrary/" \
     --specKind regression --tcList BCED-5250_01
   # or
   --xml specs/regression/config/<Name>.config.xml
   ```

   `--tcList` is the by-tc service; `--mochaOpts.grep` is a no-op. `--specKind` default `regression`.

9. **Constants / API** — add Automation-env ids next to the spec or in `constants/` only if reused; REST description helper under `api/` if needed. Users: typed Automation user, not `libraryUser` / `explorerUser` defaults.

---

## 4. Explorer as the worked example

Recent Library feature add that matches the Tracer’s mechanical shape (folder + POs + `pageBuilder` keys + per-suite XML, **no** `featureMapping.json`).

| Piece | Path |
|---|---|
| Spec folder | `tests/wdio/specs/regression/explorer/` — `Explorer_BasicQA.spec.js`, `Explorer_ChatPanel.spec.js`, `Explorer_FileUpload.spec.js`, `Explorer_HistoryPanel.spec.js`, `Explorer_HtmlReport.spec.js`, `Explorer_MCP.spec.js`, `Explorer_SearchContents.spec.js`, `Explorer_SendEmail.spec.js`, plus `aiAdmin_ToolsAccess.spec.js` living in the same folder |
| POM classes | `pageObjects/explorer/Explorer.js` (extends `AIBotChatPanel`), `ExplorerSettings.js`, `ExplorerHtmlReport.js`, `ExplorerEmail.js` |
| Distinct false friend | `explorerPage` → `pageObjects/aibot/ExplorerPage.js` (auto-console) |
| `pageBuilder.js` | `import Explorer from './explorer/Explorer.js'` (and Settings/HtmlReport/Email); `const explorer = new Explorer();` …; `Object.assign(explorer, { libraryPage, loginPage });`; return keys `explorer`, `explorerSettings`, `explorerHtmlReport`, `explorerEmail` |
| Spec bind | `const { loginPage, explorer } = browsers.pageObj1;` |
| XML (flat `config/`) | `Explorer_BasicQA.config.xml` (`TC99036_01`–`_05`, `_06` commented), `Explorer_ChatPanel.config.xml` (`TC99037_01`–`_12`), `Explorer_FileUpload`, `Explorer_HistoryPanel`, `Explorer_HtmlReport`, `Explorer_SearchContents`, `Explorer_SendEmail`; `AIAdmin_ToolsAccess.config.xml` for the admin spec in the same folder |
| Missing XML | **`Explorer_MCP.spec.js` has no `Explorer_MCP.config.xml`** — incomplete vs CLAUDE.md. Do not copy. |
| Constants | `constants/bot2.js` `explorerUser` / `explorerHistoryUser` / `explorerFileUpload` |
| API | `api/bot2/explorerAPI.js`, `explorerFeatureSettingsAPI.js`, `mcpServerAPI.js` |
| `featureMapping.json` | **No `"Explorer"` key** |
| Title regex | `it('[TC99036_01] …')` — same regex that accepts `[BCED-5250_01]` |
| Login/nav | `loginPage.login(bot.explorerUser)` then `explorer.openExplorerByUrl()` |

Tracer mapping of that example:

| Explorer | BCED-5250 Tracer |
|---|---|
| New `pageObjects/explorer/Explorer.js` + new `pageBuilder` key | **Reuse** `infoWindow` / `listView` / `recommendations` / `contentDiscovery`; add getters only |
| `specs/regression/explorer/` | `specs/regression/<tracer-feature>/` (one folder, one spec — map) |
| `specs/regression/config/Explorer_BasicQA.config.xml` | `specs/regression/config/<Tracer>.config.xml` with `<TC>BCED-5250_NN</TC>` |
| Skip `featureMapping.json` | Skip |
| New `explorerUser` | Typed Automation user; halt if missing |
| MCP spec without XML | Do not ship a spec the job XML cannot see |

---

## 5. Tracer reuse vs invent (short)

**Reuse**

- Open Home grid IW: `libraryPage.openDossierInfoWindow` / `infoWindow.expand`
- Open Recommendations IW: `recommendations.openRecommendationItemInfoWindow`
- Open Folder Browsing: `sidebar.openContentDiscovery` + `contentDiscovery.openFolderByPath`
- Open CD / list IW: `listViewAGGrid.clickInfoWindowIconInGrid` / `listView.openInfoWindowFromListView`
- Assert **name** display: `infoWindow.getDossierTitle()` or `listView.getDossierTitle()` (`.mstrd-RecommendationsMainInfo-name`)
- Close: `infoWindow.close()` (overlay `.icon-clearsearch`) or `listView.clickCloseIcon()` (sidebar `.icon-pnl_close`)
- Optional: `getInfoActionButtonByFeatureId` for the six rename/description pendo ids once editors exist
- `loginPage`, `logoutFromCurrentBrowser`, `setWindowSize`, `renameObject` (name-only setup)
- Explorer’s folder / XML / `selectTC` / no-`featureMapping` recipe

**Invent**

- Description display + edit getters (panel, both shells)
- Inline name **editor** getters (input/save/cancel)
- Description PUT helper if REST reset is required
- Tracer spec + `*.config.xml` + `[BCED-5250_NN]` titles + Automation-env object ids

**Do not invent**

- New `pageBuilder` key / new POM class
- `featureMapping.json` row
- Pendo-only FeatureTagging TCs as the proving suite
- `web_folderBrowsing` or in-dossier `DossierInfoWindow.spec.js`
