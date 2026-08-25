# Author WDIO implementer task

Work in {{WORKTREE}} only. Do not write to Documents `m2021` or any other checkout.

Script-written files are already on disk — do not rewrite them, and do not type GUIDs or the ineligible username:

- `{{OBJECTS_JS}}` — eligible spec imports `./objects.js` and does not type GUIDs
- `{{USERS_JS}}` — privilege spec imports `./users.js` (privilege spec only) and does not type the username

## Write these files

- `{{SPEC_ELIGIBLE}}` — `[BCED-5250_01]`–`_04`; imports `./objects.js`; does not import `./users.js`
- `{{SPEC_PRIVILEGE}}` — `[BCED-5250_05]`; imports `./objects.js` and `./users.js`
- `{{API_OBJECT_DESCRIPTION}}` (`objectDescription.js`) — `getObjectDescription` + `updateObjectDescription`. Do not extend `renameObject.js` / `getObjectAcl.js`.
- Getters on existing `{{INFO_WINDOW}}` (`InfoWindow`) and `{{LIST_VIEW}}` (`ListView`) — InfoWindow / ListView getters only

## Locators (ticket 03)

- Overlay Home/Recommendations grid IW: `.mstrd-RecommendationsContainer-main`
- Folder / list IW: `.mstrd-InfoPanelSidebarContainer-content`
- Description display: `#dossierDescription` or `.mstrd-RecommendationsMainInfo-description`
- Add/Edit description: `[data-feature-id="library-item-info-edit-description"]`
- Description input: `.mstrd-RecommendationsMainInfo-descriptionInput`
- Rename: `[data-feature-id="library-item-info-rename"]`
- Name input: `.mstrd-RecommendationsMainInfo-nameInput`

## Folder Library surfaces

- Folder `_03`/`_04`: Add/Edit lives in the More overflow. Open More (`.icon-group_options`) and click `[data-feature-id="library-item-info-edit-description"]` in `.mstrd-ExtraButtonsDropdown-popover` when the inline control is hidden.
- Home `_01`/`_02`: still use the inline InfoWindow getter.
- Folder tree only scrolls down. After `_03` opens Dossiers, Shared Reports sits above the viewport. If the leaf folder is already displayed, click only the leaf; else `scrollElement(tree, 0)` then walk the path.

## Spec contracts

- Nested `describe` restore on `_01`–`_04` (`beforeEach` GET, `afterEach` PUT). **No restore** on `_05`.
- Privilege spec only, before `_05`: `libraryPage.switchUser({ username: ineligibleUser.username, password: '' })` importing `./users.js`. Empty password at the call site; never store a password key.
- Specs use `since().expect()`. No `$` / `browser.pause` / `waitUntil` in specs (poll loops belong in POs).
- No new POM class, no `pageBuilder` key, no `featureMapping.json`, no `constants/library.js`.

## Receipt

Write a receipt at `output_file` listing the WDIO paths actually written (specs, PO getters, api).
