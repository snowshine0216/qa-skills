# Which BCED-5250 scenarios form the Tracer suite?

Type: grilling
Status: resolved
Blocked by: 01, 02, 03

## Question

Which handful of BCED-5250 Library scenarios become the Tracer suite — the map's exit gate — and which are skip-with-reason?

Standing default is in-scope Library P0/P1 with real object IDs on the Automation environment, skip impossibles. The proving run is a tracer, not all 65. Prefer happy-path item-info add/edit description on 1–2 object types that already passed in QBT if those objects exist on `u6btx`.

Name the QA-plan scenario ids, proposed `[BCED-5250_NN]` titles, and the skip reasons for editor-ineligible, cube Folder Browsing mismatch, and anything else the research tickets surface.

## Answer

Five TCs total (dense `[BCED-5250_NN]`), mixed object types, description only. Not a 5×3 matrix. Bind GUIDs stay on [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md).

| TC title prefix | Maps | Surface | Action | Type | QBT |
|---|---|---|---|---|---|
| `[BCED-5250_01]` | scenario-01 P0 | Library Home | Add description; Authoring stays closed | Dashboard | Pass |
| `[BCED-5250_02]` | scenario-08 P0 | Library Home | Edit description | Report | Pass |
| `[BCED-5250_03]` | scenario-09 P0 | Folder Browsing | Add description | Document | Pass |
| `[BCED-5250_04]` | scenario-04 P0 | Folder Browsing | Edit description and Description column refresh | Report | Pass |
| `[BCED-5250_05]` | scenario-26 P0 | Home and Folder | Hide Add/Edit description (and Home Rename icon) | any bound object | Blocked in QBT — now required |

**Privilege.** Product gate is `selectCanRenameOrEditDescription` (design §2.4 / PR-24382): **all** of Web **Manage Folder Objects**, object-type **create** (Report / Dashboard / Document for this suite), **write ACL**, and `AppUtils.supportFolderManagement()`. Eligible Automation user must have all four. `[BCED-5250_05]` uses an **Automation ineligible user** the operator provisions, missing **Manage Folder Objects**, still able to open item-info. No default username; `inputs` halts until that name is typed (flag owned by [What is the halt taxonomy and resume contract?](12-halt-taxonomy.md)). Skill never creates users. scenario-46 is the same hide under Security — skip as duplicate.

**Skip-with-reason (this proving run only, not a ban on later `qa-wdio-author` runs of BCED-5250):**

- Data blade / scenario-15 Cube Folder Browsing — DatasetInfoWindow, not Recommendations item-info; effort is not low.
- scenario-07, 10, 11, 14 — covered by the four description TCs as representatives.
- scenario-46 — duplicate of 26.
- Rename P0/P1 (scenario-18–25) — description-only tracer.
- Persist-fail, session-expiry, 250/251, i18n, a11y, P2/P3, non-Library — not in Tracer suite.

Each description TC restores the object description in `afterEach`. Protocol: [How does a Tracer TC restore a mutated description?](15-restore-after-mutation.md).
