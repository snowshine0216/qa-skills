| | |
| --- | --- |
| **Release** | 26.08 |
| **QA Owner** | |
| **SE Design / SE owner** | |
| **Design** | BCDA-10097: Enable Folder Level Sharing in Library for Web Parity |
| **Code Change** | |

# QA Plan

📎 [qa_plan_final.xmind](attachments/qa_plan_final.xmind)

P1 cases are covered by the Product team as it's highly related to code change, P2/P3 cases are covered by the QA team

---

# QA Summary

This feature lets the user copy a folder link from the folder browser. The link can be placed elsewhere and will open the target folder when triggered, like a normal hyperlink. It's highly required by some key customers.

## Code changes

This code change only happens to the **Library**(mobile is out of scope):

- **Copy URL in the folder context menu** — `FolderContextMenu` gets a new inline "Copy URL" item in Section 3 (after Manage Access), gated on the user's READ bit (`row.item.value.acg & DssXmlAccessRightRead`), no feature flag. It calls a new `generateFullFolderShareLink(projectId, folderId, homeConfigId)` in `utils/RouteUtils.js` and reuses the existing clipboard + toast (string ID `4971`).
- **New deep-link routes for folders** — `router/routes.tsx` adds `/app/:projectId/folder/:folderId` and `/app/config/:configId/:projectId/folder/:folderId` (deliberately a dedicated folder route, not piggy-backed on the Dossier `/share` route). Logged-out users go through the existing auth middleware with `returnPath` and land back on the folder; invalid/inaccessible folderIds fall through to 404/403 error pages. No backend/API changes.
- **Tree auto-expansion on URL load** — new `getFolderPath` / `transformAncestors` helpers in `FolderBrowsing/service.ts` resolve the ancestor chain, then an "API cascade" calls `getItemsInFolder` per ancestor and injects results via `updateAsyncData` before setting `expandedIds`/`selectedId` (lazy-load alone doesn't work). `LibraryViewContainer.componentDidMount` dispatches `showSidebarMenu(MENU.CONTENT_DISCOVERY)` so the Browse Folders panel is actually mounted when the URL loads.

---

## E2E/FUN: End-to-End & Functionality

**Result: Pass**

E2E validation focused on verifying the new behaviour:

1. Copying URL can successfully get the URL link as expected in different scenarios;
2. Clicking URL can jump to the right folder path in Folder Browser in different scenarios, like access missing or project missing cases;

**Defect Status**

- Total defects: **11 defects found, and all P1/P2 defects are fixed well. **Only 1 P3 defect is still open there.

---

## CER: Platform Certification

**Result: Pass**

Certified the feature behaviour on supported platforms, Library Web over different browsers, and embedding. It works well.

Note: it doesn't support in Mobile side.

- In **iOS**, it will pop out Error message -
- In **Android**, it will directly jump to the browser.

---

## INT: Internationalization

**Result: Pass**.
The new string has been verified and translated well.

---

## ACS: Accessibility / SEC: Security

**N/A.**

---

## PER: Performance & SCA: Scalability

**Result: Pass**.

When checking the behavior with 5 level depth of folder, it can drill to the folder path within limited time as expected.

---

## STA: Stability

**N/A.** No iServer logic change.

---

## UPG: Upgrade and Compatibility

**N/A.**

---

## AUTO: Automation

Auto: [BCDA-10863] Automation for BCDA-10101 Share folder - Strategy Jira

---

## Scope&Limitations

1. For iOS and Android mobile clients, it doesn't support this feature yet!