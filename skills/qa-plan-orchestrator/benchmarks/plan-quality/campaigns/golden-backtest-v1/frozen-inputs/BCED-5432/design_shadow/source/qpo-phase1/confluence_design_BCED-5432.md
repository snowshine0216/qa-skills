# Confluence Design: BCED-5432

Source: https://microstrategy.atlassian.net/wiki/spaces/~5d53a99292705e0c1c5e7aca/pages/6456639687

| | |
| --- | --- |
| **Target Release** | 26.08 |
| **Feature** | BCED-5432 — Allow authors to enter Change Journal comments before saving changes for Dashboard and Report |
| **SE Owner** | |
| **Related Designs** | BCED-6194 (subtask) |
| **Design Contributors** | <!-- engineer: fill --> |
| **UX Design** | <!-- engineer: fill --> |

---

## 1. Introduction

### Purpose / Requirements

This feature introduces **Change Journal comment support** to the Library authoring workflow for Dashboards and Reports. Change Journal is a core governance and auditing capability that tracks every modification to objects — who changed what, when, how, and why. In Workstation and Admin & Modeling, users are prompted to enter a comment whenever they save an object. This feature brings the same capability to Library.

**Key requirements:**

1. **Comment input on Save/SaveAs** — Prompt users to enter a Change Journal comment when saving or doing Save As on a Report or Dashboard in Library
2. **Feature flag gating** — The comment dialog is controllable via Application-level configuration (`allowUserComments`) and is automatically disabled in Workstation-embed mode
3. **Optional required mode** — Support a configuration mode (`requireUserComment`) where a non-empty comment is mandatory before the save action can proceed
4. **"Don't show again" dismissal** — Users can opt out of the comment dialog on a per-session or per-user basis
5. **Change Journal integration** — The collected comment is passed through the existing Change Journal mechanism as the journal entry description

### Design Assumptions & Scope

- This design covers only **Dashboard and Report** objects in Library. Hyper objects are tracked separately under SI-5807 .
- Full Change Journal viewer (history review) within Library is deferred and out of scope for this release.
- Object-type parity with Workstation/Developer (Freeform SQL Reports, etc.) is scoped separately (see BCED-85 , BCED-86 , BCED-1137 , BCED-2110 ).
- The feature only covers the **frontend** (web-dossier + mojojs). No IServer/backend changes are required in this phase.
- The project-level Change Journal on/off setting is expected to be honored by the backend independently of this frontend work.

---

## 2. Prerequisite

### 2.1 Components Ownership

| Component | Repo | Team | Owner |
| --- | --- | --- | --- |
| UserCommentDialog (mojo widget) | mojojs | | |
| Save/SaveAs workflow integration (report, dashboard) | web-dossier | | |
| App config / feature flag | web-dossier | | |
| Iserver mandatory setting | web-dossier | | |

### 2.2 Deployment Type Support

| Deployment Offer | Deployment Type | In Scope (Yes/No) | Default Behavior | Description |
| --- | --- | --- | --- | --- |
| MCE (AWS, Azure) | VM | Yes | Enabled | Controlled by `allowUserComments` app config (default `true`) |
| MEP | OnPrem | Yes | Enabled | Same as MCE |
| MCG (FedRAMP AWS) | Container | Yes | Enabled | Same |
| MCE (GCP, Azure) | Container | Yes | Enabled | Same |
| CMC | Container | Yes | Enabled | Same |
| VMware Tanzu | Container | Yes | Enabled | Same |
| MCP | VM | Yes | Enabled | Same |

### 2.3 Engineer Branch

| PR | Repo | Branch |
| --- | --- | --- |
| #23728 | web-dossier | `zdeng_usercommentspref` |
| #9743 | mojojs | `zdeng_changejournal` |
| #9771 | mojojs | `zdeng_usercommentnew` |

### 2.4 Feature Flag

The feature is controlled via an **Application-level configuration setting** rather than a separate feature flag:

| Property | Details |
| --- | --- |
| **Key** | `allowUserComments` (in app config `general` settings) |
| **Storage** | Application configuration (home config / `appConfig.general`) |
| **Default value** | `true` |
| **Selector** | `selectIsUserCommentsEnabled` — checks `!isWorkstationEmbed && appConfigGeneralSettings.allowUserComments && localStorage.getItem('disableUserComments') !== true` |
| **Override** | Users can dismiss the comment dialog via the "Don't show it again" checkbox, which calls `disableUserComments` on the application. The user comments settings will be disabled on local browser level. |

The feature is **automatically disabled** when Library is embedded in Workstation (since Workstation has its own Change Journal entry point). This gating is implemented via the `selectIsWorkstationEmbed` selector that feeds into `selectIsUserCommentsEnabled`.

There is also a secondary flag path via `isUserCommentsRequired()` which, when set to `true`, makes the comment mandatory (the Save/SaveAs button is disabled until a non-empty comment is entered). Currently `isUserCommentsRequired` returns `false` by default — it is wired for future enforcement.

UPDATE:

| Property | Details |
| --- | --- |
| **Key** | `{'id': 194, 'dataType': 3, 'value': '1'}` |
| **Storage** | IServer settings (`GET /iserver/settings/publicsettings`) |
| **Default value** | `0` |
| **Selector** | `selectIsUserCommentsRequired` |
| **Override** | When this setting is enabled, the change journal feature will always be on, overriding the `allowUserComments` in application setting. |

---

## 3. Design

### 3.1 Key UI Components

#### A. UserCommentDialog (mojojs — core reusable dialog)

Mandatory mode

Non-mandatory mode

A new modal dialog component (`mstrmojo.UserCommentDialog`) added to the mojojs layer. It extends `mstrmojo.Editor` and presents:

- **Title**: "User Comments"
- **Content area**: An info icon (round info SVG) on the left, and a comment input group on the right **Description text**: "The comment should describe changes made to the object"
- **Text area**: A 5-row resizable text input for entering the comment

**Footer**:

- **"Don't show it again" checkbox** — when checked, the comment dialog is suppressed for future saves. **Not displayed in mandatory mode.**
- **"OK" button** — saves the comment and proceeds
- **"Cancel" button **- Abort the save workflow.

The dialog accepts two callbacks via its constructor:

- `onSave(comment, disableUserComments)` — called when the user clicks OK
- `onClose()` — called when the dialog is dismissed without saving

The dialog supports an optional `requireUserComment` mode (PR #9771):

- When `requireUserComment` is `true`, the OK button starts disabled
- The button becomes enabled only when the textarea has non-whitespace content
- This is enforced via an `onvalueChange` handler on the TextArea

#### B. SaveAsEditor Integration (mojojs)

Mandatory mode

Non-mandatory mode

The SaveAsEditor (used for both Report and Dashboard Save As workflows) gains a new **user comment group** section:

- A `userCommentGroup` VBox is added between the existing option checkboxes and the button box
- It contains: A label: "User Comments"
- A TextArea (3 rows) for comment entry

The group is **conditionally visible** based on `allowUserComment` binding

When visible, the editor adds a `withUserComment` CSS class that adjusts the folder creation button position to accommodate the extra section

On save, the comment value is walked from the UI (`userCommentGroup.userCommentInput.value`) and included in the save params as `params.userComment`; it is also passed through the `onObjectSaved` callback

#### C. DocToolbarActions Integration (mojojs)

The document toolbar save action flow is extended:

1. Before calling the underlying `saveFn`, the code checks `isUserCommentsEnabled` via `$FUNC.safeCall`
2. If enabled, a `UserCommentDialog` is created and opened
3. On save: the comment is passed to `saveFn` as the change journal comment
4. If "Don't show it again" is checked: `disableUserComments` is called via `$FUNC.safeCall` to persist the preference

#### D. Report Save Workflow (web-dossier)

The `ReportSave.js` handler integrates the UserCommentDialog into the Report save flow:

- When `isUserCommentsEnabled()` returns true, a `UserCommentDialog` is created before saving
- On save: `setChangeJournalEnabled(true)` and `setChangeJournalComment(comment)` are called to set the change journal metadata on the report proxy
- `requireUserComment` is passed to the dialog from `isUserCommentsRequired()`
- A promise pattern ensures the save only proceeds after the user has interacted with the dialog (resolves on save, rejects on close without save)

```js
// Used to collect change journal comment when saving report in workstation authoring
const setChangeJournalStatusInWorkstation = async function () {
if (reportAppProxy.getIsInWorkstationAuthoring()) {
// reset change journal comment and disable change journal after saving, since the comment is only for current save action
reportAppProxy.setChangeJournalEnabled(false);
reportAppProxy.setChangeJournalComment('');

const isNew = reportAppProxy.isReportNew();
if (!isNew && reportAppProxy.getChangeJournalEnabled()) {
try {
const commentsResponse = await getUserComments();
reportAppProxy.setChangeJournalEnabled(true);
reportAppProxy.setChangeJournalComment(commentsResponse ?? '');
} catch (err) {
console.error('[Report Embedding] Failed to set change journal comment', err);
}
}

return Promise.resolve();
} else if (mstrAppProxy.isUserCommentsEnabled()) {
reportAppProxy.setChangeJournalEnabled(false);
reportAppProxy.setChangeJournalComment('');
return new Promise((resolve, reject) => {
let isSaveClicked = false;
const dialog = new mstrmojo.UserCommentDialog({
requireUserComment: mstrAppProxy.isUserCommentsRequired(),
onSave: function (comment, disableUserComments) {
isSaveClicked = true;
reportAppProxy.setChangeJournalEnabled(true);
reportAppProxy.setChangeJournalComment(comment ?? '');
if (disableUserComments) {
mstrAppProxy.disableUserComments();
}
resolve();
},
onClose: function onClose() {
// if the user has not clicked on save button of the editor and closed using close button than reject the promise
if (!isSaveClicked) {
reject();
}
this.destroy();
},
});
dialog.open();
});
}

return Promise.resolve();
};
```

#### E. SaveAs Integration for Reports (web-dossier)

The `ReportSaveAs.js` handler adds:

- A `userComment` parameter propagated through the SaveAs editor lifecycle
- Validation: when `allowUserComment` and `requireUserComment` are both true and the comment is empty, an alert is shown ("Please enter a comment") and the save is blocked
- The comment is included in the save API body as `body.changeJournal = { userComments: userComment }`

```js
// To get Report SaveAsEditor
const getReportSaveAsEditor = (reportId, rootFolderID, showAdvancedPromptOptions) => {
const canCertify = mstrAppProxy.canCertify();

if (mstrmojo.all[saveAsReportEditorID]) {
return mstrmojo.all[saveAsReportEditorID];
}
const canSetAsTemplate =
dossierAppUtils.reportSetAsTemplateEnabled() && mstrAppProxy.canSetAsTemplateCurrentDossier();

return new mstrmojo.vi.ui.editors.SaveAsEditorForLibAuthoring({
id: saveAsReportEditorID,
zIndex: 2,
folderLinksContextId: 32,
rootFolderID,
showCompletePath: false,
typeDesc: formatMessage(3785, 'New Report'),
name: formatMessage(3785, 'New Report'),
desc: '',
showCertify: canCertify,
showSetAsTemplate: canSetAsTemplate,
title: reportTitle,
browsableTypes: getReportSaveAsBrowsableTypes(),
isReport: true,
showAdvancedPromptOptions,
allowUserComment: mstrAppProxy.isUserCommentsEnabled(),
requireUserComment: mstrAppProxy.isUserCommentsRequired(),

// Overwrite: handle report SaveAs API call params and error properly
saveAs: function (overwrite) {
const me = this; // save-as editor
const panel = me.contPanel;
const name = panel.name.value;
const description = panel.desc.value;
const userComment = this.userCommentGroup?.userCommentInput?.value || '';

if (!name) {
mstrmojo.alert(mstrmojo.desc(3380, 'Please enter valid name'));
return;
}

if (this.allowUserComment && this.requireUserComment && !userComment.trim()) {
mstrmojo.alert(mstrmojo.desc(0, 'Please enter a comment'));
return;
}

mstrApp.showWait({
message: mstrmojo.desc(10492, 'Saving...'),
cssClass: 'saving-in-progress',
showCancel: true,
});

saveAsReport(me, overwrite, canCertify, canSetAsTemplate, reportId, name, description, userComment);
},

onClose() {
this.destroy();
},
});
};
```

#### F. SaveAs Integration for Documents/Dashboards (web-dossier — DocModel)

The `DocModel.saveAsRW` method mirrors the same pattern:

- Editor constructor receives `allowUserComment` and `requireUserComment`
- On save: the comment is read from `userCommentGroup.userCommentInput.value`
- Same validation: required comment enforcement with alert
- Comment is passed as `this.saveParams.userComment`

```js
mstrmojo.DocModel.prototype.saveAsRW = function saveAsRW(param /* target */) {
// ....

}
```

### 3.2 Shared Components

| Component | Location | Description |
| --- | --- | --- |
| `mstrmojo.UserCommentDialog` | mojojs: `production/code/mojo/js/source/UserCommentDialog.js` | Reusable dialog widget for collecting change journal comments |
| `selectIsUserCommentsEnabled` | web-dossier: `production/src/react/src/components/usersPreferences/selectors.js` | Redux selector for feature availability |
| `isUserCommentsEnabled()` | web-dossier: `production/src/react/src/mstr/MstrAppUtils.js` | Proxy method exposed via `mstrAppProxy` |
| `isUserCommentsRequired()` | web-dossier: `production/src/react/src/mstr/MstrAppUtils.js` | Proxy method (currently returns `false`, wired for future use) |

### 3.3 Non-functional Requirements

#### 3.3.1 Security

- No new server-side APIs or data processing introduced in this phase
- User comment input is collected through textarea and passed through existing Change Journal API; no direct DOM injection
- CSP is not affected (no inline scripts, no new external resources)

#### 3.3.2 Performance & Stability

- Minimal bundle impact (one new dialog widget, one SVG icon)
- Dialog loads synchronously from mojojs (no lazy-loading needed for a modal triggered by user action)
- Feature flag evaluation is a single Redux selector — negligible cost

#### 3.3.3 Accessibility

- The UserCommentDialog extends `mstrmojo.Editor` which provides standard keyboard and focus management
- Textarea supports standard keyboard input
- "Don't show it again" label is associated with its checkbox
- <!-- engineer: fill — verify screen reader labels for the info icon and dialog roles -->

#### 3.3.4 MicroStrategy Application Feature

- The `allowUserComments` property is exposed as a Library Application config setting in the `general` settings group
- Existing application properties control the feature on/off; no new Application-specific visibility controls needed
- Library Application theme is not affected

#### 3.3.5 Embedding SDK Impacts

- The feature is automatically disabled in Workstation-embed mode via the `selectIsWorkstationEmbed` check, so embedding-SDK consumers are unaffected
- No new global variables or CSS class naming conflicts introduced
- <!-- engineer: fill — verify responsive behavior within embedded iframe dimensions -->

#### 3.3.6 Internationalization

New string IDs added:

| ID | English Value | Context |
| --- | --- | --- |
| 29810 | "The comment should describe changes made to the object" | Description text in UserCommentDialog |
| 29811 | "User Comments" | Dialog title and SaveAs editor label |
| 29812 | "Don't show it again" | Checkbox label to suppress future comment prompts |

All three strings are new and require locale translation. The dialog also uses existing string IDs: `1442` ("OK") for the confirm button.

#### 3.3.7 OSCAR

No new third-party libraries or npm packages introduced.

#### 3.3.8 Pendo

Labeled `Pendo` in Jira. <!-- engineer: fill — list any new Pendo analytics events to track comment dialog usage (open rate, submission rate, dismissal rate) -->

---

## 4. API Design

### API Changes Summary

| API | Change | API Access | Description |
| --- | --- | --- | --- |
| Save Report (existing) | Updated | Private | `body.changeJournal.userComments` field added to carry the comment |
| SaveAs Report (existing) | Updated | Private | `userComment` parameter added; `body.changeJournal` in payload |
| SaveAs Document (existing) | Updated | Private | `this.saveParams.userComment` field added |

No new REST endpoints were added or modified — the comment is passed through existing save/saveAs APIs as additional metadata in the existing payload structures.

### Workflow Integration

**User flow — Save with comment:**

1. User edits a Report or Dashboard in Library and clicks Save
2. If `isUserCommentsEnabled()` returns true, a `UserCommentDialog` modal opens
3. User enters a description of their changes (optional by default)
4. User can check "Don't show it again" to permanently dismiss the dialog
5. User clicks "OK" &rarr; the comment is collected and saved into the Change Journal entry
6. The save operation proceeds with the comment attached
7. If the user closes the dialog without clicking OK, the save operation is aborted

**User flow — SaveAs with comment:**

1. User initiates Save As on a Report or Dashboard
2. The Save As editor displays a new "User Comments" section (if `allowUserComment` is true)
3. User enters a comment in the textarea
4. User clicks Save &rarr; the comment is passed as `changeJournal.userComments` in the save API body
5. If `requireUserComment` is true and the comment is empty, the save is blocked with an alert

**Developer flow — integration pattern:**

```
Component
→ mstrAppProxy.isUserCommentsEnabled() // check feature availability
→ new UserCommentDialog({ // create dialog
requireUserComment: ...,
onSave: (comment, disabled) => {
reportProxy.setChangeJournalComment(comment);
reportProxy.save();
}
})
→ dialog.open() // present modal

```

---

## 5. Testing

### 5.1 Testing Suggestions

- **Dialog rendering**: Verify UserCommentDialog opens correctly in Save and SaveAs workflows for both Reports and Dashboards
- **Comment persistence**: Verify the comment is correctly attached to the saved object and visible in Change Journal history
- **Feature flag**: Verify that setting `allowUserComments: false` in app config suppresses the dialog
- **Workstation embed**: Verify the dialog does not appear when Library is embedded in Workstation
- **Required mode**: When `requireUserComment` is enabled, verify the OK button starts disabled and becomes active only after entering a non-empty comment
- **"Don't show again"**: Verify the preference is persisted and the dialog is suppressed on subsequent saves
- **Close behavior**: Verify closing the dialog without saving does not trigger the save operation
- **String display**: Verify new string IDs (29810, 29811, 29812) display correct English values

### 5.2 Unit Test & Automation

- Unit test added for `ReportSave.js` (mocks `isUserCommentsEnabled` to return `false`)
- Unit test updated for `UT_SaveAsEditor.js` (child index adjusted for the new `userCommentGroup`)
- <!-- engineer: fill — additional tests needed for UserCommentDialog lifecycle and selector logic -->

---

## 6. Discussion

**Design decisions:**

1. **Mojo layer for the dialog**: The UserCommentDialog is built as a mojo widget (`mstrmojo.Editor` subclass) rather than a React component. This aligns with the existing Save/SaveAs editor patterns (SaveAsEditor, FolderEditor) which are all mojo-based and used consistently across mojojs and web-dossier contexts.
2. **Feature flag via app config, not a dedicated flag**: The `allowUserComments` property lives in the Application's general configuration rather than as a standalone feature flag. This aligns with the Admin & Modeling pattern and avoids adding unnecessary flag infrastructure for a config-controlled feature.
3. **Dual PRs for mojojs**: The base dialog implementation (#9743) and the `requireUserComment` refinement (#9771) were separated to keep the core dialog addition clean and the mandatory-comment enhancement reviewable independently.
4. `$FUNC.safeCall`** pattern**: The refactor in PR #9771 moves from direct `mstrApp.appSettings` property access to `$FUNC.safeCall` for both `isUserCommentsEnabled` and `disableUserComments`. This provides proper null-safety when the methods are not available on the application object.
5. **Promise-based flow in ReportSave**: The Report Save handler uses a Promise to sequence the dialog interaction before the actual save call — the save only proceeds after the user clicks OK (resolve), and is aborted if the dialog is closed (reject).

**Out of scope for this phase:**

- Change Journal history viewer within Library
- Hyper object support (tracked in SI-5807)
- Object-type parity for other types (BCED-85, BCED-86, BCED-1137, BCED-2110)
- Backend Change Journal enforcement at the project level

---

## Related PRs

| PR | Repo | Description | Status | Branch |
| --- | --- | --- | --- | --- |
| #23728 | web-dossier | User comment integration for Report save/saveAs workflows, feature flag selectors, app config | OPEN | `zdeng_usercommentspref` |
| #9743 | mojojs | Core UserCommentDialog widget and SaveAsEditor integration | MERGED | `zdeng_changejournal` |
| #9771 | mojojs | UserCommentDialog refactoring with `requireUserComment` support and safeCall pattern | MERGED | `zdeng_usercommentnew` |

