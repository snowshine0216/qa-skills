# Confluence Design: BCED-5250

- Source: [BCED-5250: Ability to edit object descriptions in Library](<ATLASSIAN_URL_1>)
- Page ID: 6598656040
- Space: Zhenjian Deng (`~5d53a99292705e0c1c5e7aca`)
- Fetched via `confluence read 6598656040 --format markdown` on 2026-08-18
- Render: Markdown; verified no collapsed `*wide<width>` code-block markers.
- Supporting artifacts declared: no

| | |
| --- | --- |
| **Target Release** | 26.09 |
| **Feature** | BCED-5250 — Ability to edit object descriptions in Library |
| **SE Owner** | Zhenjian Deng |
| **Related Designs** | N/A |
| **UX Design** | https://www.figma.com/design/expJmHxs7F4O3ExwJNAzzN/BCED-5250-Ability-to-edit-object-descriptions-in-Library |

## Overview

Library today lets authors set a Report or Dashboard **description** only at save time in Authoring. After the object is saved there is no Library entry point to edit that metadata; the user has to reopen the object in Authoring. This design adds an in-place Library editor for the object description and a distinct Library Home **Rename Shortcut** affordance, while leaving the pre-existing Folder Browsing **Rename** (base object) path unchanged.

The ticket asks for three entry points:

- **Edit Description** — edit a Report/Dashboard description in Library without opening Authoring; persist the change and reflect it everywhere the description is shown.
- **Rename** (Folder Browser) — pre-existing base-object rename. Not introduced by this PR.
- **Rename Shortcut** (Library Home) — new inline-edit entry point for a Library/shortcut-level rename.

Jira acceptance criteria recorded in the design:

- Users can edit and save a Report/Dashboard description directly from Library.
- The updated description persists after refresh/reopen.
- Folder Browser exposes Rename; Library Home exposes Rename Shortcut; the two do not affect each other's values.
- Entry points and labels are unambiguous.

## Feature surfaces

| Surface | Object types | Affordances in scope | Out of scope |
| --- | --- | --- | --- |
| Library Home — Recommendations item-info panel (`RecommendationsMainInfo`, list/grid sidebar and full detail view) | Report, Dashboard | New inline **Rename Shortcut** icon; new **Add description** / **Edit description** action | Other Library Home chrome |
| Folder Browsing — same item-info panel | Report, Dashboard | New **Add description** / **Edit description** action; pre-existing dropdown/action-button **Rename** (unchanged) | New Rename Shortcut icon (gated off by `showRenameOption`) |
| Other Library surfaces | — | — | Explicitly out of scope |
| Authoring / Workstation / backend IServer | — | — | No new endpoint; backend changes out of scope |

Rename and Rename Shortcut are mutually exclusive on a single item: the new Library Home icon is shown only when `!showRenameOption`, and `showRenameOption` is true only in Folder Browsing (`isContentDiscoverySelected`). Edit Description is **not** restricted to Library Home — a description belongs to the underlying object and is edited from either surface.

## 2. Prerequisite

### 2.1 Components Ownership

| Component | Team | Owner |
| --- | --- | --- |
| `web-dossier` — Library React frontend (`RecommendationsMainInfo`, `EditableDossierItem`, `ObjectsServices`) | Library Web | (unfilled) |

### 2.2 Deployment Type Support

Frontend-only change in `web-dossier`; no deployment-type-specific behavior.

| Deployment Offer | Deployment Type | In Scope | Default Behavior |
| --- | --- | --- | --- |
| MCE (AWS, Azure) | VM | Yes | Enabled |
| MEP | OnPrem | Yes | Enabled |
| MCG (FedRAMP AWS) | Container | Yes | Enabled |
| MCE (GCP, Azure) | Container | Yes | Enabled |
| CMC | Container | Yes | Enabled |
| VMware Tanzu | Container | Yes | Enabled |
| MCP | VM | Yes | Enabled |

### 2.3 Engineer Branch

`zdeng_desc` → `m2021`

### 2.4 Feature Flag

No feature flag. Visibility of the new Rename Shortcut edit icon and the new Edit Description action is controlled by the existing privilege selector `selectCanRenameOrEditDescription` (`RecommendationsContainer/selectors.js`), which requires **all** of:

1. `hasManageFolderPrivilege` (Web "Manage Folder Objects" privilege for the project)
2. `hasCreatePrivilege` for the object's type
3. ACL write access (`acg & DssXmlAccessRightWrite`)
4. `AppUtils.supportFolderManagement()`

## Key components

All UI changes land in `RecommendationsMainInfo` (`production/src/react/src/components/library/recommendations/RecommendationsMainInfo/index.js`).

### Inline Rename Shortcut (Library Home)

- `displayName` falls back to `props.name`; after a successful rename the component keeps `nameOverride` so the label updates before the parent re-renders.
- `handleEditNameClick` / `handleNameInputChange` / `handleNameInputKeyDown` enter inline-edit mode with a text `<input>`; Enter commits, Escape cancels.
- `handleNameSave` no-ops if the name is empty or unchanged; otherwise dispatches pre-existing `renameDossierItem(dossierItemKey, newName)` → `LibraryServices.renameDossier` (`LibraryModels.updateDossier`). That path renames only the Library Home shortcut, not the underlying object. `_isSavingName` prevents a `blur` after Enter from double-dispatching. On failure `nameOverride` reverts to the previous name.
- `renderNameWithEdit` shows the name plus a new "Rename" edit icon only when `canRenameOrEditDescription` is true **and** `showRenameOption` is not shown (Folder Browsing).

### Inline description editing (Library Home and Folder Browsing)

- `displayDescription` uses the same override pattern via `descOverride`.
- Description edit uses a `<textarea>`; Enter without Shift commits, Shift+Enter inserts a newline, Escape cancels.
- `handleDescSave` no-ops if unchanged; otherwise dispatches new `updateDossierItemDescription(item, newDescription)` guarded by `_isSavingDesc`.
- `renderDescEditButton` / `renderDescriptionWithEdit` add **Edit description** / **Add description** (icon and string switch on whether a description already exists). The action is wired into `ACTION_BUTTON_TYPES` immediately after `RENAME` so it sits next to Rename and participates in the overflow "more" menu. It is **not** gated by `!showRenameOption`.
- Follow-up PR **#24395** (merged 2026-08-17): in Folder Browsing the grid Description column is read from folder tree data, not `dossiersList.dossierItems`, so `fetchDossiersList()` after save did not refresh that column. The follow-up threads `isContentDiscoverySelected` and `reloadFolder` (from `FolderBrowsingContext.sharedFolderPanelReloadFolder`) through `handleDescSave` → `updateDossierItemDescription`, calling `reloadFolder()` instead of `fetchDossiersList()` when editing from Folder Browsing.

### Discard-on-navigation guard

`componentDidUpdate` resets in-progress inline edit and stale `nameOverride` / `descOverride` when `objectId` / `docId` / `dossierItemKey` changes, so a draft never leaks onto a newly selected item.

### New Redux action

`updateDossierItemDescription(item, newDescription, isContentDiscoverySelected, reloadFolder)` in `EditableDossierItem/actionCreators.js`:

1. Calls new service `updateObjectDescription`.
2. On success dispatches `SET_DOSSIER_ITEM_DESCRIPTION` (handled in `dossierItemReducer.js`) and then either `reloadFolder()` (Folder Browsing, #24395) or `fetchDossiersList()` (Library Home).
3. On failure dispatches the existing error action.

The two trailing parameters were not in original PR #24382.

### Shared components

| Component | Location | Reuse |
| --- | --- | --- |
| `Tooltip` / `Clickable` | existing shared RC components | Unchanged, same pattern as the existing Rename button for Save/Cancel/Edit-description |
| `OverlayTriggerWrapper` | existing | Name tooltip in the non-editing state |

No new shared components.

## 3.3 Non-functional requirements

### 3.3.1 Security

The new PUT payload is user-supplied free text `{ description }` to `/api/objects/{id}?type={type}`. Values render back as plain React child text (no `dangerouslySetInnerHTML`). Server-side validation is the existing endpoint's. Edit affordances reuse the Rename privilege + ACL checks; no new authorization surface.

### 3.3.2 Performance & Stability

One additional Redux action/reducer case and one additional PUT on save; no new render-heavy logic. The design says `automated-bundle-diff` should be checked per the standard PR checklist (result unfilled).

### 3.3.3 Accessibility

| Item | Status | Requirement |
| --- | --- | --- |
| ARIA labels | complete | New interactive elements (`nameInput`, `descriptionInput` textarea, Save/Cancel) carry `aria-label`s (`renameTitle`, `editDescTitle`/`addDescTitle`, `saveDescTitle`, `cancelDescTitle`). |
| Keyboard | complete | Enter commits, Escape cancels, for both editors; Shift+Enter inserts a newline in the description textarea instead of committing. |
| Focus management | incomplete | `componentDidUpdate` focuses (and selects, for name) the input once on entering edit mode; confirm focus returns to a sensible element after Save/Cancel. |
| Contrast / DPI | incomplete | Contrast / DPI scaling of the new inline editors (unfilled). |

### 3.3.4 MicroStrategy Application Feature

N/A — no new Application-level show/hide property; visibility is privilege-driven (§2.4).

### 3.3.5 Embedding SDK Impacts

N/A — no new global variables; Library Redux trigger points change only by adding `SET_DOSSIER_ITEM_DESCRIPTION`; new BEM class names are namespaced under `RecommendationsMainInfo`.

### 3.3.6 Internationalization

| String ID | English Value | Context |
| --- | --- | --- |
| 7473 | Add description | Action label/tooltip when the object has **no** existing description. |
| 7474 | Edit description | Action label/tooltip when the object **has** an existing description. |
| 416 *(existing)* | Save | Inline description/name Save button tooltip. |
| 175 *(existing)* | Cancel | Inline description/name Cancel button tooltip. |
| 4755 *(existing)* | Rename | Inline name edit icon / Save-name tooltip. |

7473 and 7474 are new. The design notes no linked productstrings PR was found (Jira comment count is 0 on BCED-5250 and BCED-6961).

### 3.3.7 OSCAR

N/A — no new third-party packages.

### 3.3.8 Pendo

New constants in `utils/pendo/constants.js`:

- `LIBRARY_ITEM_INFO_SAVE_NAME` (`library-item-info-save-name`)
- `LIBRARY_ITEM_INFO_CANCEL_NAME` (`library-item-info-cancel-name`)
- `LIBRARY_ITEM_INFO_EDIT_DESCRIPTION` (`library-item-info-edit-description`)
- `LIBRARY_ITEM_INFO_SAVE_DESCRIPTION` (`library-item-info-save-description`)
- `LIBRARY_ITEM_INFO_CANCEL_DESCRIPTION` (`library-item-info-cancel-description`)

Existing `LIBRARY_ITEM_INFO_RENAME` is reused for the rename edit icon.

## 4. API Design

| API | Change | API Access | Description |
| --- | --- | --- | --- |
| `PUT /api/objects/{id}?type={type}` | Updated | Private | Existing object-update endpoint (already used for rename and cover-image) now also accepts a `description` field. |

Three persist paths with different semantics:

| Action | Surface | Action creator | Service | Endpoint / payload |
| --- | --- | --- | --- | --- |
| Edit Description | Library Home and Folder Browsing | `updateDossierItemDescription` | `updateObjectDescription` | `PUT /api/objects/{id}?type={type}` `{ description }` |
| Rename Shortcut | Library Home | `renameDossierItem` | `LibraryServices.renameDossier` | Library/shortcut-scoped update, **not** `/api/objects/{id}` |
| Rename (base object) | Folder Browsing (pre-existing) | `renameBaseObject` | `ObjectsServices.renameObject` | `PUT /api/objects/{id}` with a `name` payload |

### Workflow integration (Edit Description)

```mermaid
sequenceDiagram
participant User
participant RecommendationsMainInfo
participant ActionCreators as EditableDossierItem/actionCreators
participant ObjectsServices
participant IServer as IServer REST (/api/objects/{id})
participant Redux

User->>RecommendationsMainInfo: click Edit/Add Description
RecommendationsMainInfo->>RecommendationsMainInfo: enter inline edit mode (textarea)
User->>RecommendationsMainInfo: type description, press Enter
RecommendationsMainInfo->>ActionCreators: updateDossierItemDescription(item, newDescription)
ActionCreators->>ObjectsServices: updateObjectDescription(projectId, {id, type}, description)
ObjectsServices->>IServer: PUT /api/objects/{id}?type={type} { description }
IServer-->>ObjectsServices: 200 OK
ObjectsServices-->>ActionCreators: resolved
ActionCreators->>Redux: dispatch SET_DOSSIER_ITEM_DESCRIPTION
ActionCreators->>Redux: dispatch fetchDossiersList()
Redux-->>RecommendationsMainInfo: updated description prop
RecommendationsMainInfo->>RecommendationsMainInfo: exit edit mode, show descOverride instantly
```

The mermaid documents the Library Home refresh (`fetchDossiersList()`). Folder Browsing uses `reloadFolder()` after #24395.

## Design rationale

- **Shared endpoint vs dedicated endpoint.** Description update reuses general-purpose `PUT /api/objects/{id}` rather than a description-specific API, matching base-object rename and cover-image updates.
- **Commented-out description sync.** `componentDidUpdate` has an active sync that keeps `nameOverride` aligned with a new `name` prop when the user is not editing, but the equivalent `descOverride` sync is commented out. As shipped, an external description change (Authoring in another tab, or another user) will not refresh `descOverride` on an already-rendered item until unmount/remount or navigate-away-and-back.
- **Same "Rename" label, two semantics.** Folder Browsing Rename and the new Library Home icon both use a generic "Rename" tooltip/label (string 4755). One renames the underlying object; the other renames only the shortcut. They are mutually exclusive per item via `!showRenameOption`, but the icon/tooltip text does not say "Shortcut". The design flags this against the Jira AC asking for unambiguous labels.

## 5. Testing

### 5.1 Testing Suggestions

| # | Area | Suggestion |
| --- | --- | --- |
| 1 | Edit description (Library Home and Folder Browsing) | Add a description to an object with none ("Add description" label); edit an existing description ("Edit description" label); save with Enter; cancel with Escape; save an unchanged value (should just exit edit mode, no PUT call). |
| 2 | Edit description in Folder Browsing | Save a description and verify the folder grid's Description column refreshes without a manual reload (regression for #24395). |
| 3 | Rename Shortcut (Library Home) | Save/cancel/unchanged-value via the new inline icon; verify only the Library Home shortcut name changes, not the underlying object's name (same object in Folder Browsing keeps its original name). |
| 4 | Rename base object (Folder Browsing, pre-existing) | Sanity-check the existing dropdown "Rename" still renames the underlying object and is unaffected by this PR. |
| 5 | Mutual exclusivity | On any single item, only one of the two "Rename" entry points is ever shown — the new Library Home icon and the Folder Browsing dropdown action never both appear. |
| 6 | Privilege gating | Rename Shortcut edit icon and Edit Description action are hidden when `selectCanRenameOrEditDescription` is false (missing Manage Folder Objects, missing ACL write, or `AppUtils.supportFolderManagement()` is false). |
| 7 | Navigating away mid-edit | Start editing name or description, then select a different object — the in-progress edit/draft is discarded and no stale override persists onto the newly selected object. |
| 8 | Persistence | After saving a description, refresh Library / reopen the item and confirm the new value persists. |
| 9 | Concurrent Enter+blur | Pressing Enter to save does not also fire a duplicate save via the subsequent blur (`_isSavingName` / `_isSavingDesc`). |
| 10 | Failure path | Simulate a PUT failure and verify the description/name reverts to its prior value and edit mode exits cleanly. |

### 5.2 Unit Test & Automation

| Coverage target | Design note |
| --- | --- |
| `handleNameSave`, `handleDescSave`, discard-on-navigation guard, new `dossierItemReducer` case | No test file changes are visible in this PR's diff. Confirm unit/RTL coverage or note where it will be added. |
| SET self-test / Acceptance Test / Regression CI | Unfilled engineer checklist. |

## Related PRs

| PR | Description |
| --- | --- |
| mstr-kiai/web-dossier#24382 | `BCED-6961; support editting description in home and folder browsing` — adds inline Rename Shortcut (Library Home) and Edit Description in `RecommendationsMainInfo`, `updateObjectDescription`, and the new Redux action/reducer case. |
| mstr-kiai/web-dossier#24395 | `BCED-6961; fix editting desc in folder browsing not refreshing the object list` — same-ticket follow-up (merged 2026-08-17) threading `isContentDiscoverySelected` + `reloadFolder` through `updateDossierItemDescription`. Found via local `web-dossier` git history, not Jira comments. |

No additional PRs were found via Jira comments (comment count is 0 on BCED-5250 and Done sub-task BCED-6961).
