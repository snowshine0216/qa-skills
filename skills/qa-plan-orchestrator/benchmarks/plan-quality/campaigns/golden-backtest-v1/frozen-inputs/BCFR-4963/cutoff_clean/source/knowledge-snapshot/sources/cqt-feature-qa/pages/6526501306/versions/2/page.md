## 📊 QA Summary

### 1. Feature Overview

| Field | Value |
| --- | --- |
| Feature | BCIN-8194 |
| Release | 26.08 (release date 2026-08-14) |
| QA Owner | |
| SE Design | |
| UX Design | https://www.figma.com/design/bqGDtdDR9hYIczTfVcVWwc/Snapshot?node-id=4432-5459&p=f&t=TqwqTIjo27aLWWi5-0 |

### 2. Background & Solution

- **Background**: Snapshot was a content format option nested inside Email subscriptions in MicroStrategy Library rather than an independent delivery type. Snapshot subscriptions displayed with the "Email" label in the subscription list, with no user control to suppress notification emails or filter and search by Snapshot as a delivery type.
- **Problem**: Snapshot lacked first-class delivery type identity, causing incorrect "Email" labels in subscription lists. There was no toggle to enable or disable notification emails for Snapshot deliveries. Email delivery information was shown to users without the Subscribe to Email privilege (customer case CS1028779, Bundesagentur für Arbeit, affecting approximately 900 power users).
- **Solution**: Snapshot is elevated to a standalone delivery type alongside Email, FTP, and File. A new `notSendEmail` flag is added to `POST /api/subscriptions` to control notification email suppression. Web Library adds a Snapshot type option in the delivery type dropdown with a notification toggle, updated subscription list labels, type filters, search, and edit-flow constraints. Android adds Email Notification and Note fields gated by Subscribe to email privilege and iServer version (&ge; 26.08). Workstation subscription list displays the Snapshot label for `library_snapshot` subscriptions. iOS adds a privilege AND gate that forces `emailNotification` to false when the user lacks the Subscribe to email privilege.
- **Out of Scope**: Recoverable save-failure and delivery-failure recovery branches for the Email Notification toggle were not validated in this cycle — no recoverable failure mode was identified in captured evidence; validation is deferred pending case-handling frame completion.

### 3. Code Changes Summary

| Repository | PR | Type | Defects Fixed | Risk Level | Notes |
| --- | --- | --- | --- | --- | --- |
| mstr-kiai/web-dossier | #23950 | Defect Fix | BCIN-9138 | MEDIUM | BCIN-9138: report subscription default reverted to Email; `defaultFormatType` Report no longer defaults to Snapshot |
| mstr-kiai/web-dossier | #23969 | Defect Fix | BCIN-9138 | MEDIUM | BCIN-9138: snapshot subscription hides bursting; `showBursting` guard adds `!isSnapshotType` |
| mstr-modules/react-report-editor | #1612 | Defect Fix | BCIN-9165 | HIGH | BCIN-9165: fix report objects panel vertical space in report editor |
| mstr-kiai/biweb | #33402 | Feature PR | — | MEDIUM | BCIN-7815: BIWebSDK `WebIServerSubscriptionImpl` `notSendEmail` XML flag |
| mstr-kiai/admin-rest | #11062 | Feature PR | — | MEDIUM | BCIN-7815: AdminRest `SubscriptionServiceImpl` `normalizeNotSendEmail` |
| mstr-kiai/web-dossier | #23849 | Feature PR | — | MEDIUM | BCIN-7815: update snapshot subscription type and add notification disable option; `SubscriptionDeliverySettings` |
| mstr-kiai/web-dossier | #23871 | Feature PR | — | MEDIUM | BCIN-7815: Email/Snapshot subscription privilege enhancement; `shouldForceDisableSnapshotEmail` guard |
| mstr-kiai/workstation-ds | #1900 | Feature PR | — | LOW | BCIN-7815: distinguish snapshot subscription type from email; `getEmailTypeDisplayValue` Snapshot label |
| mstr-kiai/android-dossier | #3812 | Feature PR | — | LOW | BCIN-9107: disable email in snapshot subscription; Android `CreateSubscriptionView` `FeatureFlags.FILTER_BY_TYPE_SNAPSHOT` |
| mstr-kiai/android-dossier | #3814 | Feature PR | — | LOW | BCIN-9107: check both iServer and Web server version for subscription; Android `FeatureFlags.isServerEqualOrAbove` fix |
| mstr-kiai/dossier-mobile | #2984 | Feature PR | — | LOW | BCDA-10608: iOS sets `emailNotification` to false when no privilege; `DossierSubscriptionEditorViewController` privilege AND gate |

### 4. Overall QA Status

- **Feature**: Allow snapshot subscriptions to be created with the option to enable or disable email notifications (BCIN-8194, release 26.08)
- **Surfaces Covered**: Library web subscription editor and list, Android subscription create/edit/list, iOS subscription create/edit/list, Workstation/Webstation subscription list
- **Test Status**: Pass — both P1 defects identified during QA (BCIN-9138, BCIN-9165) are resolved; no P0 or blocking issues remain for 26.08 delivery
- **Open Defects**: No open defects. All 2 defects identified in this QA cycle are in Done/Resolved status as of 2026-07-27.

### 5. Defect Status Summary

| Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total |
| --- | --- | --- | --- | --- | --- |
| Open | 0 | 0 | 0 | 0 | 0 |
| Resolved | 0 | 2 | 0 | 0 | 2 |
| Total | 0 | 2 | 0 | 0 | 2 |

**Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical, P2/Medium, or P3/Low defects were identified in this batch. Both defects were P1/High priority.

### 6. Test Coverage

- **End-to-End Testing**: Full snapshot subscription create-notify-suppress journey verified — subscription created with notification on, delivered to mail sink, then re-run with notification suppressed; no email delivered on second run.
- **Core Functional Flows**: Snapshot appears as a standalone type separate from Email in the type selector (AC1); Email Notification toggle enabled by default on new subscriptions for dashboard and document content types (AC2); toggle off hides subject and note fields, toggle on restores them with field values preserved across the cycle (AC3); subscription with notification on delivers email; subscription with notification off generates snapshot without email; subscription list shows Snapshot label for both migrated and newly created subscriptions (AC6); edit-mode constraints (email-to-snapshot switch, snapshot-to-email clears suppression flag, document delivery type locked, bursting round-trip); `isSnapshotType` initialization, `sendContentAs` library-snapshot persistence, `notSendEmail` flag on create request verified.
- **WebStation / Workstation**: We can see snapshot in subscription list and filter by snapshot.
- **Android Snapshot Subscription**: Email Notification toggle enabled by default for privileged user on &ge; 26.08 server (AC7); toggle and note field absent when server is below 26.08; toggle and note field hidden for user without Subscribe to email privilege; subscription list and Subscription Details screen show Snapshot label (AC8); sort and filter by Snapshot type verified.
- **iOS Snapshot Subscription**: Email Notification toggle present in Create Subscription screen; note section hides when toggle off; privilege-restricted user saves subscription with `emailNotification` forced off regardless of toggle UI state (dossier-mobile#2984).
- **Error Handling / Recovery**: No recoverable failure mode identified in captured design and acceptance evidence for snapshot subscription create and edit flows; error handling validation is deferred pending case-handling frame completion (tracked as Out of Scope).
- **Regression / Known Risks**: Report subscription defaults to Email + Excel (not Snapshot) after BCIN-9138 fix verified; document defaults to Snapshot; dashboard defaults to Excel; report editor objects panel and object browser remain visible and scrollable at reduced and minimum viewports (BCIN-9165 fix validated); FTP/File privilege gate unaffected by type-selector refactor; bursting configuration not silently lost during Snapshot-to-Email round-trip in edit mode.
- **Compatibility**: `library_snapshot` discriminator consistently labels subscriptions as Snapshot across Library list, Android list, and Workstation; reverts to Email in Workstation when format changed away from snapshot; casing/value mismatch fall-back verified absent. Version gate tested: 26.08+ presents toggle; below 26.08 gates toggle; mixed-pairing (web &ge; 26.08, iServer < 26.08) follows iServer version.
- **Security**: Privilege-gated visibility verified — user without Subscribe to email privilege sees no Email option and no Email Notification toggle (AC5); History List privilege gates Snapshot visibility on create and Snapshot switch in edit independently of the email privilege; cancel action does not persist forced-off client notification state.
- **i18n**: Snapshot type and Email Notification labels displayed in non-English interface language; no untranslated string keys visible for new Snapshot strings.

### 7. Performance

N/A

### 8. Security / Compliance

- **Privilege-gated Snapshot visibility tested (AC5)**: Users without the Subscribe to email privilege confirmed to see Snapshot as selectable but with Email option absent and Email Notification toggle hidden in the type selector on Web Library.
- **History List privilege gate tested independently**: Users without Subscribe to History List privilege cannot see Snapshot in the type selector on create, and cannot switch to Snapshot in edit mode, even when Subscribe to email privilege is held — gate is orthogonal to the email privilege.
- **iOS privilege AND gate**: Privilege-restricted iOS users save subscription with `emailNotification` forced to false regardless of toggle UI state, verified via dossier-mobile#2984; UI toggle remains visible for restricted users but the persisted value is off.
- **Cancel action does not persist forced-off state**: Cancelling an edit as a privilege-restricted user leaves the previously saved email-notification value unchanged; client-side forced-off state is not persisted by cancel.
- **No open security defects**: All security-related scenarios were exercised in this QA cycle; no security findings remain open.

### 9. Regression Testing

- **Report subscription default type regression (BCIN-9138)**: Report subscription no longer incorrectly defaults to Snapshot type; `defaultFormatType` correction verified via web-dossier#23950; bursting guard `!isSnapshotType` confirmed in web-dossier#23969.
- **Report editor layout regression (BCIN-9165)**: `react-report-editor#1612` fix verified — report objects panel no longer consumes excessive vertical space; object browser remains visible and scrollable at reduced and minimum viewport widths; properties and filter panels remain usable.
- **FTP/File delivery type privilege gate**: Unaffected by type-selector refactor; users without Schedule FTP/File privilege still cannot select FTP or File; Email and Snapshot remain available for eligible users.
- **Bursting configuration round-trip**: Bursting is turned off when Snapshot type is selected in edit mode, but configuration is retained in storage and restorable by the user; not silently dropped through the Snapshot-and-back round-trip.
- **Subscription list Snapshot label across surfaces**: Both migrated `library_snapshot` subscriptions and newly created snapshot subscriptions consistently display the Snapshot label in Library list, Android list, and Workstation subscription list.
- **Per-content-type subscription defaults**: Dashboard defaults to Excel format, document defaults to Snapshot, report defaults to Email + Excel; verified no cross-contamination from the Snapshot type introduction.

### 10. Automation Coverage

- Will be automated in Q3

### 11. Known Limitations

N/A