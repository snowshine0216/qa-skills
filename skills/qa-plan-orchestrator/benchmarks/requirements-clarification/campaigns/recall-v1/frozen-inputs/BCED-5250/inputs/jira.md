# Jira Issue: BCED-5250

Fetched via `skills/jira-cli` (`jira-run.sh issue view --raw --comments 50` plus `search-jira.sh` / `jira-run.sh issue list` for `parent = BCED-5250` and `linkedIssues`) on 2026-08-18.

## Metadata

| Field | Value |
| --- | --- |
| Key | BCED-5250 |
| Type | Feature |
| Status | Ready For Validation |
| Summary | Ability to edit object descriptions in Library |
| Assignee | Qiong Wu |
| Reporter | Mengyuan Guan |
| Priority | Highest |
| Fix Versions | 26.09 |
| Components | _none_ |
| Labels | 26.09_Doc_Plan |
| Created | 2026-03-26 |
| Updated | 2026-08-17 |
| Due | 2026-08-26 |
| Project | BI-Modeling Editors CTC (BCED) |
| Parent | PRD-189 — Eliminate customer dependencies on Mstr Web and enable adoption of Library (Initiative, To Do) |
| Ancestor | PRD-254 — Foundational Parity - Web to Library (Theme, To Do; no further parent) |
| Customer account (custom field) | Bundesagentur für Arbeit - CS1014009 |
| QA owner (custom field) | Xue Yin |
| Dev owner (custom field) | Zhenjian Deng |
| Feature class (custom field) | New Feature |
| URL | <ATLASSIAN_URL_1> |

## Description

# Ability to Edit Object Descriptions and Names in Library

## Background

Currently, when users create a new Dashboard or Report, they can provide a **description** during the save process. However, after the object has been saved, there is no entry point in Library for users to edit its description.

Library should provide a consistent way for users to manage the basic metadata of their objects after creation.

## Requirement

Provide users with the ability to edit the **description** of Reports and Dashboards directly from Library.

This feature should also provide clear and consistent entry points for:

- **Rename** an object from the **Folder Browser** interface.
- **Rename Shortcut** from the **Library Home** interface.
- **Edit Description** from Library.

### Expected Behavior

1. **Edit Description**
  - Provide an entry point in Library to edit the description of a Report or Dashboard.
  - Users should be able to modify and save the description without opening the object in Authoring.
  - The updated description should be persisted to the object and reflected wherever the description is displayed.
2. **Rename**
  - In the **Folder Browser**, provide a **Rename** action for the object.
  - Renaming should update the object's name.
3. **Rename Shortcut**
  - In the **Library Home** interface, where the item represents a shortcut, provide a **Rename Shortcut** action.
  - This should rename the shortcut only and should not change the underlying object's name.
4. **Clear Action Semantics**
  - The UI should clearly distinguish between:
    - **Rename** — changes the object's name.
    - **Rename Shortcut** — changes only the shortcut name displayed in Library Home.
    - **Edit Description** — changes the object's description.

## Acceptance Criteria

- Users can edit a Report or Dashboard description directly from Library.
- Users can save the updated description successfully.
- The updated description persists after refreshing or reopening Library.
- The Folder Browser provides a **Rename** action for objects.
- The Library Home interface provides a **Rename Shortcut** action for shortcuts.
- Rename and Rename Shortcut have distinct behavior and do not modify each other's values.
- The UI provides unambiguous entry points and labels for these actions.

## Acceptance Criteria

| ac_id | ac_text | source |
| --- | --- | --- |
| AC1 | Users can edit a Report or Dashboard description directly from Library. | explicit |
| AC2 | Users can save the updated description successfully. | explicit |
| AC3 | The updated description persists after refreshing or reopening Library. | explicit |
| AC4 | The Folder Browser provides a **Rename** action for objects. | explicit |
| AC5 | The Library Home interface provides a **Rename Shortcut** action for shortcuts. | explicit |
| AC6 | Rename and Rename Shortcut have distinct behavior and do not modify each other's values. | explicit |
| AC7 | The UI provides unambiguous entry points and labels for these actions. | explicit |

## Child Issues

| key | type | summary | status | assignee | QA relevance |
| --- | --- | --- | --- | --- | --- |
| BCED-6961 | Story | Dev\| Ability to edit object descriptions in Library | In Progress | Zhenjian Deng | Implementation story. Jira automation comments record merged m2021 PRs for Library UI (`web-dossier#24382`, `web-dossier#24395`), product strings (`productstrings#16555`, `productstrings#16583`; `#16554` closed unused), and icons (`mstr-icons#1121`, `#1123`). Test the three Library metadata actions (Edit Description, Rename in Folder Browser, Rename Shortcut on Library Home), persistence after refresh/reopen, and that rename vs rename-shortcut do not overwrite each other. |
| BCED-5201 | Story | [SgC-BICL] Ability to edit object descriptions in Library | To Do | Qiong Wu | Customer-originated child ER (Bundesagentur für Arbeit), not a linked BCIN defect. Reproduction: Library object-info shows description as read-only. Expected: edit object descriptions as in Developer. Business impact: users stay dependent on Developer/Workstation. Comments also raise in-editor object-properties edit (prior case BCED-4643) — that path is outside the feature AC, which requires edit without opening Authoring. |

## Linked Customer Defects

No issues are linked to BCED-5250 via `issuelinks` or `issue in linkedIssues(BCED-5250)` (`is caused by` / `causes` / `relates to` all empty). No BCIN-* (or similar) customer defect keys attach to this feature through Jira links.

Customer request evidence lives on child story **BCED-5201** (parent field, type Story, fixVersion 26.12):

| key | affected behavior | reported symptoms |
| --- | --- | --- |
| BCED-5201 (child Story, not a linked defect) | Edit object description from Library (Developer parity). | In Library, open object info: user can read the description but cannot edit it. German request: "Es müssen die Beschreibungstexte von Objekten wie im Strategy Developer bearbeitbar sein". Expected behavior text: "To be able to edit object desc". |

## Linked Internal Defects

No DE-* (or other internal-defect) issues are linked to BCED-5250 or its children via `issuelinks` or `linkedIssues`. `parent = BCED-6961 OR parent = BCED-5201` returned no subtasks.

_none found._

## Comments

### BCED-5250 (2 comments)

- **2026-08-05, Qiong Wu:** @Yingchun Mei Would you please help to assign a UX owner for this?
- **2026-08-17, Qiong Wu:** @Xue Yin We have merged all PRs to M2021, this feature is Ready For Validation. Thanks! cc @Zhenjian Deng

### Child comment harvest

**BCED-6961** (14 comments, all `svc-corp-jira-reader` GitHub integration):

- 2026-08-12: created `mstr-modules/mstr-icons#1121` for `next`; merged into `next` by hhu_mstr.
- 2026-08-13: created `mstr-modules/mstr-icons#1123` for `next`; merged into `next` by hhu_mstr.
- 2026-08-13: created `mstr-kiai/productstrings#16554` for `m2021` (ryu_mstr); later closed.
- 2026-08-13: created `mstr-kiai/productstrings#16555` for `m2021`; merged into `m2021` by hhu_mstr.
- 2026-08-13: created `mstr-kiai/web-dossier#24382` for `m2021`; merged into `m2021` by hhu_mstr (2026-08-14).
- 2026-08-16: created `mstr-kiai/web-dossier#24395` for `m2021`; merged into `m2021` by hhu_mstr (2026-08-17).
- 2026-08-18: created `mstr-kiai/productstrings#16583` for `m2021`; merged into `m2021` by hhu_mstr.

**BCED-5201** (4 comments):

- **2026-02-16, Jira Integration:** Account: Bundesagentur für Arbeit, Owner: Shital Kale (CSE). Subject: [SgC-BICL] Ability to edit object descriptions in Library. Business impact: users cannot edit description; this creates dependency on Developer and Workstation. Description: Ability to edit object descriptions in Library same as in Developer. German: Es müssen die Beschreibungstexte von Objekten wie im Strategy Developer bearbeitbar sein.
- **2026-03-24, Alejandro Olvera Velasco:** Another BfA “Developer Parity” UX request. Asks whether WebStation would cover description edit once available, and points to prior case <ATLASSIAN_URL_2> (want object properties, including description, inside the Report/Dashboard editor).
- **2026-03-26, Mengyuan Guan:** Similar to the existing “Rename” option, expose another action for object description. @Alejandro Olvera Velasco (comment body includes a media attachment).
- **2026-03-31, Qingling Dong:** Move to @Qiong Wu to drive. “It makes sense to support view and edit the description within Dashboard/report editor.”
