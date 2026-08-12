| | |
| --- | --- |
| **Release** | 26.08 |
| **QA Owner** | |
| **SE Design / SE owner** | |
| **Design** | BCED-5432: Allow authors to enter Change Journal comments before saving changes for Dashboard and Report |
| **Code Change** | |

# QA Plan

📎 [qa_plan_final.xmind](attachments/qa_plan_final.xmind)

P1 cases are covered by the Product team as it's highly related to code change, P2/P3 cases are covered by the QA team

---

# QA Summary

This feature aims to expose one dialog to allow the authors to add a Change Journal after changing the objects in Library. By default, this dialog will NOT show but the administrator can turn on/off in the application's settings. At the same time, it will also combine with the workflow from

## Code changes

The code change mainly happens to **Library**:

- **New reusable dialog in mojojs** — `mstrmojo.UserCommentDialog` (`mojojs/production/code/mojo/js/source/UserCommentDialog.js`, an `mstrmojo.Editor` subclass) with info icon, 5-row textarea, "Don't show it again" checkbox, OK/Cancel, and `onSave(comment, disableUserComments)` / `onClose()` callbacks. A `requireUserComment` mode (PR #9771 ) keeps OK disabled until the textarea has non-whitespace content (hiding the dismissal checkbox), and that PR also switched `isUserCommentsEnabled`/`disableUserComments` from direct `mstrApp.appSettings` access to `$FUNC.safeCall` for null-safety. New string IDs 29810/29811/29812.
- **Wiring into Save and SaveAs for both Reports and Dashboards** — `DocToolbarActions` and `ReportSave.js` open the dialog before `saveFn`, with `ReportSave` using a Promise so the save proceeds on OK and aborts on close, then calling `setChangeJournalEnabled(true)` + `setChangeJournalComment(comment)`. For SaveAs, `SaveAsEditor` gains a `userCommentGroup` VBox (label + 3-row textarea) between the option checkboxes and the button box, gated on `allowUserComment` with a `withUserComment` CSS class repositioning the folder-create button; `ReportSaveAs.js` and `DocModel.saveAsRW` read the value and send it as `body.changeJournal.userComments` / `saveParams.userComment`, blocking with a "Please enter a comment" alert when required-and-empty. No new REST endpoints — existing save payloads carry the extra field.
- **Feature gating through app config, not a dedicated flag** — `selectIsUserCommentsEnabled` (`web-dossier/production/src/react/src/components/usersPreferences/selectors.js`) combines `!isWorkstationEmbed && appConfigGeneralSettings.allowUserComments (default true) && localStorage 'disableUserComments' !== true`, exposed to mojo via `isUserCommentsEnabled()`/`isUserCommentsRequired()` in `MstrAppUtils.js`. `selectIsUserCommentsRequired` reads IServer public setting id 194 (default 0), which when on forces the feature regardless of the app-config value. Frontend only (web-dossier + mojojs), no IServer changes. PRs: #23728 (open), #9743 and #9771 (merged).

It also exposes the setting in the application to control the dialog behavior.

---

## E2E/FUN: End-to-End & Functionality

**Result: Pass**

E2E validation focused on verifying the new behaviour:

1. Change Journal dialog will show as expected in different object workflows, including Dashboard/Report/Document/AI Bot and etc.
2. Dialog show/off will be controlled well by the application-level setting.
3. It can also work well together with the enforceChangeJournalComments setting.

**Defect Status**

- Total defects: **13 defects found, and all P1/P2 defects are fixed well. **1 P3 defect was moved to next release for further review.

---

## CER: Platform Certification

**Result: Pass**

Certified the feature behaviour on supported platforms, Library Web over different browsers, and iFrame Embed. It works well.

Note: this feature is not supported in Web and Workstation.

---

## INT: Internationalization

**Result: Pass**.
The new string has been verified and translated well.

---

## ACS: Accessibility / SEC: Security

N/A. No special handle.

---

## PER: Performance & SCA: Scalability

N/A. No performance concern since it's just one dialog.

## STA: Stability

**N/A.** No iServer logic change.

---

## UPG: Upgrade and Compatibility

**Pass.**

The existing environment upgrade will introduce the setting in the application and can be well configured.

---

## AUTO: Automation

Auto: [BCED-6670] Automation - Change Journal Dialog in Library - Strategy Jira

---

## Scope&Limitations

1. Workstation and Web Server is NOT supported in this feature.
2. Mosaic/Hypercard is NOT supported in this feature.

These 2 items are tracked in separate items.