# How WDIO binds reports, dossiers, documents, and folders on u6btx / pq2sm

Ticket: `.scratch/qa-wdio-author/issues/02-how-wdio-binds-objects-on-automation-env.md`
Branch: `research/qa-wdio-author-02-object-binding`

Primary sources: `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio` (`constants/`, `api/`, `specs/regression/`, `pageObjects/library/`, `CLAUDE.md`, `README.md`) and `/Users/xuyin/Documents/Repository/application_jenkins_configfile/libraryTest/Jenkinsfile_web.groovy`. QBT shard IDs from `tec-l-1183620` are cited only to show they are **not** WDIO bind keys.

Did **not** log into either hypernow image. Both hosts answer HTTP and redirect to `/MicroStrategyLibrary/auth/ui/loginPage` (HEAD 2026-08-24). Object existence on disk metadata was not verified.

## Verdict

Existing Library WDIO tests do **not** look up objects by environment. They bake `{projectId, objectId, name}` into `constants/` or spec-local literals, then either (1) open `app/{projectId}/{objectId}` on whatever `--baseUrl` Jenkins passed, or (2) click an already-published Library Home / Content Discovery tile **by name**. There is no per-env map and no operator bind file.

A BCED-5250 Tracer suite **must not** copy QBT IDs from `tec-l-1183620`. It also **must not** assume the QBT names (`AllVizTest`, `CubeReport`, `02_Users/xuyin`) exist on u6btx. Reuse is only honest for objects WDIO itself already hardcodes against the Automation fleet — and even those are unverified live. Missing bind → halt. Do not create objects.

## Jenkins TestURL defaults (which env the IDs are aimed at)

`/Users/xuyin/Documents/Repository/application_jenkins_configfile/libraryTest/Jenkinsfile_web.groovy` (Library Web job template):

- `TestURL` default: `https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`
- `envID` default: `u6btx`
- `Tester` default: `app` (empty `Password`)
- Invokes `npm run regression-CI -- --xml=specs/regression/config/$ConfigFile --baseUrl=$TestURL --params.credentials.username=$Tester …`

`/Users/xuyin/Documents/Repository/application_jenkins_configfile/libraryTest/Jenkinsfile_web_report.groovy` (report-editor job template, same folder):

- `TestURL` default: `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`
- `envID` default: `pq2sm`
- `Tester` default: `mstr1`
- XML root: `specs/regression/config/reportEditor/$ConfigFile`

`Jenkinsfile_premerge.groovy` is a third env (`ac4b2`) and is not the Automation-environment default.

`wdio.conf.ts` sets `baseUrl: ''` and takes it from CLI. There is **no** `u6btx`/`pq2sm` switch inside WDIO that remaps object IDs. Changing env is `--baseUrl` only.

README examples use a labs host (`hanw15949-t.labs.microstrategy.com`), not hypernow. `CLAUDE.md` run recipes use `--baseUrl "https://<env>/MicroStrategyLibrary/"` with a placeholder.

## Binding mechanisms in use

No `envMap` / `bindMap` / per-host object table exists under `tests/wdio` (search for those names: empty).

### 1. Hardcoded `{id, name, project}` — primary bind

Specs and `constants/` declare GUIDs and a project block. Typical Library regression (Content Discovery E2E):

```8:26:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/specs/regression/GA/LibraryE2E_ContentDiscovery.spec.js
    const project = {
        id: '9D8A49D54E04E0BE62C877ACC18A5A0A',
        name: 'MicroStrategy Tutorial',
    };
    const dossier = {
        id: '22791C4648DEE1D48476899BD1C23D0A',
        name: '(Auto) Content - Dossier',
        project: project,
    };
    const report = {
        id: '300CECC44275368CFFEE6CA44896C5A9',
        name: '(Auto) Content - Report',
        project: project,
    };
```

Document sibling in the same file: `A615CADE45CE98D6493FDCA7F7D9E0BB` / `(Auto) Content - RSD`.

Report-editor specs import `constants/report.js` and pass those IDs into URL openers (`specs/regression/reportEditor/reportUndoRedo/Report_undoredo_consumption.spec.js` → `reportConstants.threshold`).

AG-Grid create is the same pattern plus a path comment, not a lookup:

```32:38:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/specs/regression/AG-Grid/AGGrid_Create.spec.js
        // Edit dossier by its ID "755A8D3B614D64690297FB8DA4EAB5B9"
        // New MicroStrategy Tutorials > Shared Reports > Automation Objects > AG Grid > AGGrid_CreateGrid_TC71081
        await libraryPage.editDossierByUrl({
            projectId: gridConstants.AGGridCreate.project.id,
            dossierId: gridConstants.AGGridCreate.id,
        });
```

`constants/library.js` stores standing Library objects against `tutorialProject` from `constants/report.js` (`Call Center Management` `4480640B11EAF10334D90080EF950B74`, `Store Performance`, `Product report`, `Product document`).

### 2. URL open by `projectId` + `objectId` (relative to `--baseUrl`)

`pageObjects/library/LibraryPage.js`:

- `openDossierById({ projectId, dossierId })` → `new URL(\`app/${projectId}/${dossierId}\`, browser.options.baseUrl)`
- `editDossierByUrl({ projectId, dossierId })` → `app/${projectId}/${dossierId}/edit`
- `openReportByUrl({ projectId, documentId })` → `openUrl(projectId, documentId)` → `app/${projectID}/${documentID}`
- `openUrl(projectID, documentID, libraryUrl = browser.options.baseUrl)`

So the GUID is env-agnostic in code; the host is whatever Jenkins `TestURL` was. That is the whole “bind to u6btx vs pq2sm” mechanism.

**Exception (host-pinned, not portable):** `specs/regression/collaboration/CollabDefects.spec.js` embeds the full u6btx URL including project `B7CA92F04B9FAE8D941C3E9B7E0CD754`. Those cases would hit the wrong host if the job’s `--baseUrl` were pq2sm.

`constants/snapshot.js` similarly comments the Subscription Test project as u6btx-specific:

```132:140:/Users/xuyin/Documents/Repository/web-dossier/tests/wdio/constants/snapshot.js
const subscriptionTestProject = {
    id: '649A6C4AD4441993648363A3A797F0A4', //mci-u6btx-dev
    name: 'Subscription Test',
};

const microStrategyTutorialProject = {
    id: 'B7CA92F04B9FAE8D941C3E9B7E0CD754',
    name: 'MicroStrategy Tutorial',
};
```

### 3. Name click on Library Home (no ID at runtime)

`LibraryPage.openDossier(name)` / `openDossierNoWait(name)` click the Home tile. `openDossierInfoWindow(dossierName)` clicks `.mstrd-DossierInfoIcon` on that named tile (`LibraryPage.js` ~729).

Home item-info specs therefore require the object **already on that user’s Library**. `specs/regression/library/ObjectTypeIcon.spec.js` and `MainPage.spec.js` use `customCredentials('_home')` and names `Dossier General` / `Sample RSD with selector and link drill` (project `9D8A…`). `specs/pre-checkin/library/library.spec.js` asserts `libraryPage.itemInfo('Filter Unset State')` with no GUID at all.

`customCredentials(suffix)` (`constants/index.js`) prefixes the **CLI** username: Jenkins `Tester=app` + `'_home'` → user `app_home`. The Tracer’s operator-typed Automation user is not that account unless the operator types it.

### 4. Folder path by **name**, under a hardcoded project

`pageObjects/library/ContentDiscovery.js` `openFolderByPath(folderPath)` clicks each folder name in the tree. Specs pass string arrays, not folder GUIDs:

- Regression: `['Shared Reports', '_REGRESSION TEST_', 'Library - Content Discovery']` (`LibraryE2E_ContentDiscovery.spec.js`) after `selectProject('MicroStrategy Tutorial')` with project id `9D8A…`
- Pre-checkin: `['Shared Reports', 'E2E Automation', 'CTC New Feature']` (`CI_ContentDiscovery.spec.js`) with project id `B7CA…`
- `['Shared Reports', 'Getting Started']` (`CI_ListView.spec.js`)
- Item-info path assertion: `ProjectAlias.spec.js` expects info-window path `Shared Reports > _REGRESSION TEST_ > Library - Sanity` for `Dossier sanity_General`

Folder **GUIDs** also appear as literals when REST is used (below). They are not looked up from env.

### 5. REST helpers — used after copy, or for predefined folders, **not** as the primary bind

| Helper | What it does | Used as bind? |
|---|---|---|
| `api/folderManagement/getObjectID.js` | Auth, `GET api/folders/{parentFolderId}`, match `object.name` | Only after `copyObjects` of a **known source GUID** into a **known parent folder GUID** (`ObjectParameter.spec.js`, `LibraryE2E_ObjectParameter.spec.js`). The copy source is still hardcoded. |
| `api/objectManagement/search-objects-by-folder.js` | `GET api/folders/{folderId}?type=` default `tutorialProject.id` + `tmpFolderId` `32157318B1489278BC4B4AAAC8852BCB` | Cleanup / search under that planted tmp folder, not env discovery. |
| `api/folderManagement/getPredefinedFolder.js` | `GET api/folders/preDefined?folderType=` (`7` Shared Reports, `20` My Reports) | Used by bot/autoDashboard sanity to learn **My Reports** folder id at runtime. Rare. This is the only env-stable folder bind in the tree. |
| `api/getProjectInfo.js` | `GET api/projects` | Not used to pick Tutorial GUIDs for Library regression. |
| `api/getUserLibrary.js` | `GET api/v2/library` | Read the user’s library; not the default opener. |
| `api/shareDossierToUsers.js` | `publishDossier` of a **known** dossier GUID onto target user ids from `testData/users.json` | Puts an existing object onto Home (`ManageLibrary.spec.js`). Does not find an unknown object. |
| `api/getUserId.js` | `GET api/sessions/userInfo` | Current session user id, not object bind. |

There is no “search the env for name X and use whatever GUID comes back” as the standing Library/report bind. `api/searches/results` is mocked in tests, not used as a bind map.

`copyObjects` **creates copies**. The skill must not use it.

### 6. Users are also hardcoded

- `constants/report.js`: `undo`, `tqmsuser`, `web.report`, `mstr1`, many `re_*` users with GUIDs.
- `constants/grid.js`: `tqmsuser` / `grid_test` / …
- `testData/users.json`: designer / PR tester ids. **No** `app` / `app_home` entry.
- Jenkins Library job default `Tester=app`; report job default `mstr1`. Specs that call `customCredentials('_…')` follow the CLI username; specs that `login(reportConstants.undoUser)` ignore it.

## Three different “Tutorial” project GUIDs

File counts under `tests/wdio` (`*.js`/`*.ts`):

| Project id | Name in source | ~files | Who uses it |
|---|---|---|---|
| `B7CA92F04B9FAE8D941C3E9B7E0CD754` | `MicroStrategy Tutorial` (`constants/report.js` `tutorialProject`) | 441 | `library.js`, `bot.js` (comment: “by default”), snapshot, aibot, collaboration, pre-checkin Content Discovery. **Also** the Feature-lab project id in `environments/tec-l-1183620/inventory/*.json`. |
| `9D8A49D54E04E0BE62C877ACC18A5A0A` | also labeled `MicroStrategy Tutorial` | 254 | Library regression: Home, filters, descriptionTooltip, Content Discovery, documents, save-to-My-Reports. Jenkins `Jenkinsfile_web.groovy` default env is u6btx. |
| `B628A31F11E7BD953EAE0080EF0583BD` | `New MicroStrategy Tutorial` (`constants/grid.js` `NewTutorialProject`; most of `constants/report.js`) | 110 | Report editor + AG-Grid. Jenkins `Jenkinsfile_web_report.groovy` default env is pq2sm. `LibraryPage.createNewReportByUrl` / `createNewDashboardByUrl` default this project id. |

Same display name, different GUIDs. Specs never branch on hostname. `CI_ContentDiscovery.spec.js` (B7CA) and `LibraryE2E_ContentDiscovery.spec.js` (9D8A) would be ambiguous if both projects named “MicroStrategy Tutorial” were visible in one Content Discovery project picker.

Stock Shared Reports folder id `D3C7D461F69C4610AA6BAA5EF51F4125` is hardcoded in `constants/bot.js` (comment says “Tutorial > Public Objects > Reports”) **and** is the `tec-l-1183620` inventory scan root for path `Shared Reports`. That GUID is Tutorial-metadata-stable **for project B7CA**, not proof that QBT objects under `02_Users/xuyin` exist on hypernow.

## Are the IDs “env-stable Tutorial GUIDs”?

**Partially, and not the ones QBT used.**

- **Project B7CA** is the classic Tutorial GUID. WDIO constants treat it as default (`bot.js`, `report.js` `tutorialProject`). The Feature lab uses the same project id. Spec comments run aibot cases against `mci-u6btx-dev` with B7CA ids. That is evidence the **project** is expected on u6btx, not that every object under it on `tec-l-1183620` is.
- **Library-web automation objects** (`(AUTO) …`, `Dossier General`, Content Discovery `(Auto) Content - *`) live under **9D8A**, not B7CA. Those look planted on the Library automation image, not stock Tutorial. No source maps 9D8A → pq2sm.
- **Report-editor objects** live under **B628** “New MicroStrategy Tutorial”, aimed at the pq2sm report job. No source maps B628 → u6btx.
- **Host-pinned** ids (Subscription Test `649A6C4A…` comment `//mci-u6btx-dev`; collab absolute u6btx URLs) are **not** portable.
- **QBT objects are not transferable.** BCED-5250 shard `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/objects_to_create/shards/strategy_objects-01.json` reuses Feature-lab inventory only:

  | Name | object_id | folder_path | open_url host |
  |---|---|---|---|
  | CubeReport | `0368EE7E4A40D6122366C5B0B6A5025A` | `Shared Reports/02_Users/xuyin/report` | `tec-l-1183620.labs…/app/B7CA…` |
  | AllVizTest | `26A1DCAB854EF6EB1DF573BC5667AD82` | `Shared Reports/02_Users/xuyin` | same |
  | BCDA-7755-AutoStyle | `89C5EAC64C458DDA0CEA8CBFCE56094C` | `…/xuyin/report` | same |

  QBT `context/environment.json` is `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary` as `mstr1`. None of those names appear in WDIO specs (grep `AllVizTest` / `CubeReport` in `tests/wdio`: empty except unrelated AutoStyle theme CSS). `Call Center Management` is **not** in the `tec-l-1183620` inventory either (inventory only scanned selected Shared Reports subtrees).

Sharing a project GUID (B7CA) is not sharing object GUIDs. ADR 0030 already forbids treating Feature-lab IDs as Automation defaults.

## Implication for a BCED-5250 item-info Tracer suite

Item-info Home needs a tile **on the Automation user’s Library**. Item-info Folder Browsing needs a named path under a project that exists on that env. WDIO already opens item-info by **name** (`openDossierInfoWindow`, `libraryPage.itemInfo`, list-view info icon) and asserts folder paths under Shared Reports.

What the Tracer **may** reuse, if the operator’s env+user actually has them (unverified live):

1. **Library Home (u6btx / `app_*` users):** names already used by Home item-info specs — `Dossier General`, `Sample RSD with selector and link drill`, `Dossier sanity_General` — project `9D8A…`. These are standing automation objects, not QBT shards. They are bound to `customCredentials('_home'|'_alias'|…)` users derived from Jenkins `app`, **not** to an arbitrary operator-typed Automation user.
2. **Folder Browsing (same 9D8A project):** `Shared Reports > _REGRESSION TEST_ > Library - Content Discovery` / `Library - Sanity`, with `(Auto) Content - Dossier|Report|RSD`. These are project folders, not per-user Home shortcuts, so they are the better reuse candidates **if** 9D8A exists on the chosen env.
3. **Stock Tutorial via URL (B7CA):** `constants/library.js` (`Call Center Management`, `Product report`, `Product document`). Useful only if the Tracer opens by URL **and** the operator user can see item-info for that object (Home still needs a shortcut). Not present as names in the Feature-lab inventory scan.

What the Tracer **must not** do:

- Copy QBT `object_id`s (`0368EE7E…`, `26A1DCAB…`, `89C5EAC6…`) or folder `02_Users/xuyin`.
- Call `copyObjects` / `createNewReportByUrl` / `createNewDashboardByUrl` (those create objects).
- Assume `app_home`’s Home catalog is the operator Automation user’s catalog.
- Assume 9D8A objects exist on pq2sm, or B628 objects exist on u6btx, without a bind proof.

**Halt vs operator bind map**

WDIO has **no** bind-map file today. Authors bake GUIDs. For qa-wdio-author:

- If the operator confirms a standing WDIO object (name + project + id from an existing u6btx spec) is visible to **their** Automation user on the chosen env, the Tracer can hardcode that triple the way current specs do.
- If that confirmation is missing, or a live open/info-window on that user fails: **halt** and demand an operator-supplied bind map (report, dossier, document, folder path, project id). Do not invent IDs. Do not search-and-hope. Do not create.
- Default printed env is u6btx (`Jenkinsfile_web.groovy`). Alternate pq2sm is the **report-editor** Jenkins default, whose constants are B628, not the Library Home 9D8A set. Choosing pq2sm for a Library item-info Tracer without a bind map is a halt.

## What could not be verified

- Whether `9D8A…` / `B7CA…` / `B628…` all exist on **both** u6btx and pq2sm. Hosts are up; login was not performed; no unauthenticated metadata API returns object lists.
- Whether `app_home` still has `Dossier General` on u6btx, or whether Shared Reports `_REGRESSION TEST_` is intact.
- Whether stock Tutorial dashboards in `constants/library.js` exist on u6btx (comments imply B7CA is there; object-level proof is missing).
- Whether predefined-folder REST (`folderType=7`) returns `D3C7…` on hypernow the way it does on `tec-l-1183620`.
- Password / whether Jenkins `app` / `mstr1` empty-password login still works.

Those gaps are operator bind-or-halt, not skill-side invention.
