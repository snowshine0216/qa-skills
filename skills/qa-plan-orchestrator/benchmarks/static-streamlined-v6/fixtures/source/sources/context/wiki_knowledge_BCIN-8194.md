# Wiki Knowledge Context — BCIN-8194

> **UNTRUSTED**: This content is retrieved from the local wiki knowledge base.
> It may be outdated, incomplete, or incorrect. Use as supplementary context only.

**Status**: ok | **Articles loaded**: 3

## capability-matrix-microstrategy-web-history-list-subscript-44e7bd64 (capability-matrix-microstrategy-web-history-list-subscript-44e7bd64)

**Type**: domain | **Tags**: capability-matrix, subscriptions, history-list, microstrategy-web, workstation, library, developer, parity-port

---
tags: [capability-matrix, subscriptions, history-list, microstrategy-web, workstation, library, developer, parity-port]
source: legacy-capability-research/capability-matrix-microstrategy-web-history-list-subscript-44e7bd64
status: reviewed
---

# MicroStrategy Web History List subscription

A History List subscription schedules a report, document, dashboard, or dossier to be pre-executed and delivered as a "snapshot" message into a user's personal History List folder, rather than emailed, printed, or FTP'd out. This capability exists across Web, Library, Workstation, and Developer, but content-type coverage and entry points differ per platform, and the feature is gated on REST API functionality shipped in 11.3.4. Two capability exclusions are called out explicitly in the source evidence and are not represented as matrix values below: MTDI cubes are not supported as History List content anywhere, and Data Import cubes created via local-file or clipboard connectors are not supported either — only OLAP cubes are.

## Capability matrix

```
id: history-list-platform-support
values: Web | Library | Workstation | Developer
axes: -
source: receipt:att-5#att-5

id: history-list-content-type-web
values: Report | Dashboard | Document | Dossier
axes: -
source: receipt:att-5#att-5

id: history-list-content-type-library
values: Report | Dashboard | Document
axes: -
source: receipt:att-5#att-5

id: history-list-content-type-workstation
values: Report | Dashboard | Document | Intelligence Cube
axes: -
source: receipt:att-5#att-5

id: history-list-content-type-developer
values: Report | Dossier | Document
axes: -
source: receipt:att-5#att-5

id: history-list-cube-type-support
values: OLAP cubes
axes: -
source: receipt:att-5#att-5

id: history-list-document-format-none-serialization
values: None | HTML
axes: -
source: receipt:att-5#att-5

id: history-list-overwrite-property
values: overwriteOlderVersion
axes: -
source: receipt:att-5#att-5

id: history-list-project-inherited-settings
values: doNotCreateUpdateCaches | reRunHl
axes: -
source: receipt:att-5#att-5

id: history-list-deviceid-handling
values: can be ignored
axes: -
source: receipt:att-5#att-5

id: history-list-rest-delivery-mode
values: HISTORY_LIST
axes: -
source: receipt:att-5#att-5

id: history-list-version-gate
values: 11.3.4
axes: -
source: receipt:att-5#att-5

id: history-list-create-privileges
values: Use Distribution Services | Web Subscribe to History List
axes: -
source: receipt:att-5#att-5

id: history-list-view-privileges
values: subscription owner | subscription recipient | Administer subscription | Monitor subscription
axes: -
source: receipt:att-5#att-5

id: history-list-edit-privileges
values: subscription owner | Administer subscription
axes: -
source: receipt:att-5#att-5

id: history-list-add-recipients-privilege
values: Web subscribe others
axes: -
source: receipt:att-5#att-5

id: history-list-content-specific-privileges
values: Web run Document | Web run Dossier
axes: -
source: receipt:att-5#att-5

id: history-list-run-immediately-privilege
values: Use send preview Now
axes: -
source: receipt:att-5#att-5

id: history-list-overwrite-checkbox-privilege
values: Web Subscribe to History List
axes: -
source: receipt:att-5#att-5

id: history-list-definition
values: pre-executed reports and documents
axes: -
source: receipt:att-11#att-11

id: history-list-snapshot-semantics
values: snapshot of data at the time the message is created | does not cause the message to return different data
axes: -
source: receipt:att-11#att-11

id: history-list-message-granularity
values: single History List message | message for each dataset report in the document
axes: -
source: receipt:att-11#att-11

id: history-list-web-manual-send-during-execution
values: Add to History List on the wait page
axes: -
source: receipt:att-11#att-11

id: history-list-web-manual-send-after-execution
values: Add to History List from the Home menu
axes: -
source: receipt:att-11#att-11

id: history-list-web-automatic-send-all
values: Automatically for Add reports and documents to my History List
axes: -
source: receipt:att-11#att-11

id: history-list-web-automatic-send-scheduled-subscription
values: Add History List subscription
axes: -
source: receipt:att-11#att-11

id: history-list-cache-relationship
values: the History cache that the message points to is deleted as well
axes: -
source: receipt:att-11#att-11

id: history-list-cache-sharing
values: Multiple messages can point to the same History cache
axes: -
source: receipt:att-11#att-11

id: history-list-retrieval-independent-of-caching
values: retrieve report results, even when report caching is disabled
axes: -
source: receipt:att-11#att-11

id: history-list-workstation-purpose
values: dashboards, documents, and reports to be sent to your History List on a specific schedule
axes: -
source: receipt:att-12#att-12

id: history-list-workstation-retention-policy
values: defined by your Strategy administrator
axes: -
source: receipt:att-12#att-12

id: history-list-workstation-schedule-editor
values: create schedules in the subscription editor
axes: -
source: receipt:att-12#att-12

id: history-list-workstation-overwrite-option
values: The new scheduled report will overwrite its older version
axes: -
source: receipt:att-12#att-12

id: history-list-workstation-notification-option
values: Send notification to user’s email
axes: -
source: receipt:att-12#att-12

id: history-list-workstation-run-immediately-option
values: Run the subscription immediately after saving
axes: -
source: receipt:att-12#att-12

id: history-list-command-manager-alter-support
values: Modify the properties of a History List subscription
axes: -
source: receipt:att-13#att-13

id: history-list-command-manager-create-statement
values: Create History List Subscription Statement
axes: -
source: receipt:att-13#att-13

id: history-list-developer-subscription-types
values: History List | cache | Intelligent Cube | Mobile
axes: -
source: receipt:att-15#att-15

id: history-list-developer-bulk-creation
values: Subscription Wizard in Developer
axes: -
source: receipt:att-15#att-15

id: history-list-type-definition-summary
values: History List subscriptions create a History List message for the specified report or document
axes: -
source: receipt:att-16#att-16

id: history-list-accessibility-scope
values: history messages are personal and will only be accessible by those users who execute them
axes: -
source: receipt:att-7#att-7

id: history-list-web-email-integration
values: Data in email and to history list | Link to history list in email
axes: -
source: receipt:att-8#att-8
```

## Unconfirmed

- id: history-list-platform-support:Library Mobile (iOS)
- id: history-list-web-my-subscriptions-grouping:dedicated History List section

## Evidence bindings

| stanza_id | value | receipt_token | assertion_span |
|---|---|---|---|
| history-list-platform-support | Web | receipt:att-5#att-5 | **Web**: History List subscriptions are supported for Report, Dashboard, Document, and Dossier content (per page 3039658579 comparison matrix and page 5378441304 capability table). |
| history-list-platform-support | Library | receipt:att-5#att-5 | **Library**: History List supported for Report/Dashboard/Document (marked "Yes" in the capability table), but Intelligence Cube and MTDI Cube History List are **not** supported in Library. |
| history-list-platform-support | Workstation | receipt:att-5#att-5 | **Workstation**: History List supported for Report/Dashboard/Document and for Intelligence Cube content, but **not** for MTDI Cube. |
| history-list-platform-support | Developer | receipt:att-5#att-5 | **Developer**: Supports History List for Report, Dossier, and Document (demonstrated via linked screen recordings). FTP subscriptions are explicitly **not available** in Developer, though History List is shown separately from FTP. |
| history-list-content-type-web | Report | receipt:att-5#att-5 | **Web**: History List subscriptions are supported for Report, Dashboard, Document, and Dossier content (per page 3039658579 comparison matrix and page 5378441304 capability table). |
| history-list-content-type-web | Dashboard | receipt:att-5#att-5 | **Web**: History List subscriptions are supported for Report, Dashboard, Document, and Dossier content (per page 3039658579 comparison matrix and page 5378441304 capability table). |
| history-list-content-type-web | Document | receipt:att-5#att-5 | **Web**: History List subscriptions are supported for Report, Dashboard, Document, and Dossier content (per page 3039658579 comparison matrix and page 5378441304 capability table). |
| history-list-content-type-web | Dossier | receipt:att-5#att-5 | **Web**: History List subscriptions are supported for Report, Dashboard, Document, and Dossier content (per page 3039658579 comparison matrix and page 5378441304 capability table). |
| history-list-content-type-library | Report | receipt:att-5#att-5 | **Library**: History List supported for Report/Dashboard/Document (marked "Yes" in the capability table), but Intelligence Cube and MTDI Cube History List are **not** supported in Library. |
| history-list-content-type-library | Dashboard | receipt:att-5#att-5 | **Library**: History List supported for Report/Dashboard/Document (marked "Yes" in the capability table), but Intelligence Cube and MTDI Cube History List are **not** supported in Library. |
| history-list-content-type-library | Document | receipt:att-5#att-5 | **Library**: History List supported for Report/Dashboard/Document (marked "Yes" in the capability table), but Intelligence Cube and MTDI Cube History List are **not** supported in Library. |
| history-list-content-type-workstation | Report | receipt:att-5#att-5 | **Workstation**: History List supported for Report/Dashboard/Document and for Intelligence Cube content, but **not** for MTDI Cube. |
| history-list-content-type-workstation | Dashboard | receipt:att-5#att-5 | **Workstation**: History List supported for Report/Dashboard/Document and for Intelligence Cube content, but **not** for MTDI Cube. |
| history-list-content-type-workstation | Document | receipt:att-5#att-5 | **Workstation**: History List supported for Report/Dashboard/Document and for Intelligence Cube content, but **not** for MTDI Cube. |
| history-list-content-type-workstation | Intelligence Cube | receipt:att-5#att-5 | **Workstation**: History List supported for Report/Dashboard/Document and for Intelligence Cube content, but **not** for MTDI Cube. |
| history-list-content-type-developer | Report | receipt:att-5#att-5 | **Developer**: Supports History List for Report, Dossier, and Document (demonstrated via linked screen recordings). FTP subscriptions are explicitly **not available** in Developer, though History List is shown separately from FTP. |
| history-list-content-type-developer | Dossier | receipt:att-5#att-5 | **Developer**: Supports History List for Report, Dossier, and Document (demonstrated via linked screen recordings). FTP subscriptions are explicitly **not available** in Developer, though History List is shown separately from FTP. |
| history-list-content-type-developer | Document | receipt:att-5#att-5 | **Developer**: Supports History List for Report, Dossier, and Document (demonstrated via linked screen recordings). FTP subscriptions are explicitly **not available** in Developer, though History List is shown separately from FTP. |
| history-list-cube-type-support | OLAP cubes | receipt:att-5#att-5 | **Cube support**: Only **OLAP cubes** are supported as History List content; **MTDI cubes are explicitly not supported** by the REST API for this subscription type. Data Import cubes created via local file connector or clipboard connector are also not supported for History List subscriptions. |
| history-list-document-format-none-serialization | None | receipt:att-5#att-5 | **Document format option**: A new `formatType` field is available for documents added as History List content; selecting "None" is represented as `HTML` in the REST API request body. |
| history-list-document-format-none-serialization | HTML | receipt:att-5#att-5 | **Document format option**: A new `formatType` field is available for documents added as History List content; selecting "None" is represented as `HTML` in the REST API request body. |
| history-list-overwrite-property | overwriteOlderVersion | receipt:att-5#att-5 | **Overwrite behavior**: A checkbox controls the `overwriteOlderVersion` property (governs whether the new scheduled run overwrites the older History List version of itself). |
| history-list-project-inherited-settings | doNotCreateUpdateCaches | receipt:att-5#att-5 | Two settings inherited from project settings (not user-editable in the subscription editor UI itself): `doNotCreateUpdateCaches` and `reRunHl`, fetched via `GET /projects/{projectId}/settings`. |
| history-list-project-inherited-settings | reRunHl | receipt:att-5#att-5 | Two settings inherited from project settings (not user-editable in the subscription editor UI itself): `doNotCreateUpdateCaches` and `reRunHl`, fetched via `GET /projects/{projectId}/settings`. |
| history-list-deviceid-handling | can be ignored | receipt:att-5#att-5 | `deviceId` in the `historyList` delivery properties can be ignored. |
| history-list-rest-delivery-mode | HISTORY_LIST | receipt:att-5#att-5 | History List subscriptions are created via the same REST API endpoints used for cache-update subscriptions, with `delivery.mode` set to `HISTORY_LIST`. |
| history-list-version-gate | 11.3.4 | receipt:att-5#att-5 | This feature depends on REST API functionality released in **11.3.4** (referenced as "US384941 - History List Subscription REST APIs"). Environments prior to 11.3.4 are **not compatible**, and in Workstation all entry points for History List subscription creation/editing are hidden on incompatible environments. |
| history-list-create-privileges | Use Distribution Services | receipt:att-5#att-5 | **Create** History List subscription: requires "Use Distribution Services" **and** "Web Subscribe to History List" privileges (same privilege pair used for Cache subscriptions; Email subscriptions instead require "Subscribe to Email"). |
| history-list-create-privileges | Web Subscribe to History List | receipt:att-5#att-5 | **Create** History List subscription: requires "Use Distribution Services" **and** "Web Subscribe to History List" privileges (same privilege pair used for Cache subscriptions; Email subscriptions instead require "Subscribe to Email"). |
| history-list-view-privileges | subscription owner | receipt:att-5#att-5 | **View**: subscription owner, subscription recipient, or users with "Administer subscription" or "Monitor subscription" privilege. |
| history-list-view-privileges | subscription recipient | receipt:att-5#att-5 | **View**: subscription owner, subscription recipient, or users with "Administer subscription" or "Monitor subscription" privilege. |
| history-list-view-privileges | Administer subscription | receipt:att-5#att-5 | **View**: subscription owner, subscription recipient, or users with "Administer subscription" or "Monitor subscription" privilege. |
| history-list-view-privileges | Monitor subscription | receipt:att-5#att-5 | **View**: subscription owner, subscription recipient, or users with "Administer subscription" or "Monitor subscription" privilege. |
| history-list-edit-privileges | subscription owner | receipt:att-5#att-5 | **Edit**: subscription owner or users with "Administer subscription" privilege. |
| history-list-edit-privileges | Administer subscription | receipt:att-5#att-5 | **Edit**: subscription owner or users with "Administer subscription" privilege. |
| history-list-add-recipients-privilege | Web subscribe others | receipt:att-5#att-5 | **Add recipients**: requires "Web subscribe others" privilege. |
| history-list-content-specific-privileges | Web run Document | receipt:att-5#att-5 | **Content-specific privileges**: Document content requires "Web run Document"; Dossier content requires "Web run Dossier"; Cube content requires no special privilege beyond the base set (but MTDI/local-file/clipboard cubes are unsupported regardless). |
| history-list-content-specific-privileges | Web run Dossier | receipt:att-5#att-5 | **Content-specific privileges**: Document content requires "Web run Document"; Dossier content requires "Web run Dossier"; Cube content requires no special privilege beyond the base set (but MTDI/local-file/clipboard cubes are unsupported regardless). |
| history-list-run-immediately-privilege | Use send preview Now | receipt:att-5#att-5 | "Run subscription immediately after saving" requires "Use send preview Now" privilege. |
| history-list-overwrite-checkbox-privilege | Web Subscribe to History List | receipt:att-5#att-5 | "The new scheduled report will overwrite older version of itself" (overwrite checkbox) requires "Web Subscribe to History List" privilege (Server - Distribution). |
| history-list-definition | pre-executed reports and documents | receipt:att-11#att-11 | A History List is a collection of pre-executed reports and documents that have been sent to a user's personal History folder. |
| history-list-snapshot-semantics | snapshot of data at the time the message is created | receipt:att-11#att-11 | A History List message provides a snapshot of data at the time the message is created. Using a different report filter on a History List message does not cause the message to return different data. |
| history-list-snapshot-semantics | does not cause the message to return different data | receipt:att-11#att-11 | A History List message provides a snapshot of data at the time the message is created. Using a different report filter on a History List message does not cause the message to return different data. |
| history-list-message-granularity | single History List message | receipt:att-11#att-11 | Each report that is sent to the History List creates a single History List message. Each document creates a History List message for that document, plus a message for each dataset report in the document. |
| history-list-message-granularity | message for each dataset report in the document | receipt:att-11#att-11 | Each report that is sent to the History List creates a single History List message. Each document creates a History List message for that document, plus a message for each dataset report in the document. |
| history-list-web-manual-send-during-execution | Add to History List on the wait page | receipt:att-11#att-11 | From Web : While the report is being executed, click Add to History List on the wait page. |
| history-list-web-manual-send-after-execution | Add to History List from the Home menu | receipt:att-11#att-11 | From Web : After the report is executed, select Add to History List from the Home menu. |
| history-list-web-automatic-send-all | Automatically for Add reports and documents to my History List | receipt:att-11#att-11 | From Strategy Web : Select History List from the Project Preferences, and then select Automatically for Add reports and documents to my History List . |
| history-list-web-automatic-send-scheduled-subscription | Add History List subscription | receipt:att-11#att-11 | From Strategy Web : On the reports page, under the name of the report that you want to send to History List, select Subscriptions , and then click Add History List subscription on the My Subscriptions page. Choose a schedule for the report execution. |
| history-list-cache-relationship | the History cache that the message points to is deleted as well | receipt:att-11#att-11 | The History List is closely related to caching functionality. History Lists consist of messages that point to report results, which are stored as History caches. Therefore, when a History List message is deleted, the History cache that the message points to is deleted as well. |
| history-list-cache-sharing | Multiple messages can point to the same History cache | receipt:att-11#att-11 | Multiple messages can point to the same History cache. |
| history-list-retrieval-independent-of-caching | retrieve report results, even when report caching is disabled | receipt:att-11#att-11 | You can use the History List messages to retrieve report results, even when report caching is disabled. |
| history-list-workstation-purpose | dashboards, documents, and reports to be sent to your History List on a specific schedule | receipt:att-12#att-12 | History list subscriptions allow you to have dashboards, documents, and reports to be sent to your History List on a specific schedule. This subscription allows you to keep shortcuts and view the results of scheduled dashboards, documents, or reports and to execute multiple dashboards simultaneously. |
| history-list-workstation-retention-policy | defined by your Strategy administrator | receipt:att-12#att-12 | Dashboard, document, and report results do not remain in the History List indefinitely. The number of results that you can have in the History List and the length of time they remain there are defined by your Strategy administrator. |
| history-list-workstation-schedule-editor | create schedules in the subscription editor | receipt:att-12#att-12 | Starting in Strategy One (July 2025), you can create schedules in the subscription editor. |
| history-list-workstation-overwrite-option | The new scheduled report will overwrite its older version | receipt:att-12#att-12 | To overwrite the older version of the schedule, select The new scheduled report will overwrite its older version . |
| history-list-workstation-notification-option | Send notification to user’s email | receipt:att-12#att-12 | To send a notification when the subscription executes and the history list is updated, select Send notification to user’s email . |
| history-list-workstation-run-immediately-option | Run the subscription immediately after saving | receipt:att-12#att-12 | You can choose to Run the subscription immediately after saving . |
| history-list-command-manager-alter-support | Modify the properties of a History List subscription | receipt:att-13#att-13 | Modify the properties of a History List subscription. |
| history-list-command-manager-create-statement | Create History List Subscription Statement | receipt:att-13#att-13 | Create History List Subscription Statement |
| history-list-developer-subscription-types | History List | receipt:att-15#att-15 | Only History List, cache, Intelligent Cube, and Mobile subscriptions can be created in Developer. |
| history-list-developer-subscription-types | cache | receipt:att-15#att-15 | Only History List, cache, Intelligent Cube, and Mobile subscriptions can be created in Developer. |
| history-list-developer-subscription-types | Intelligent Cube | receipt:att-15#att-15 | Only History List, cache, Intelligent Cube, and Mobile subscriptions can be created in Developer. |
| history-list-developer-subscription-types | Mobile | receipt:att-15#att-15 | Only History List, cache, Intelligent Cube, and Mobile subscriptions can be created in Developer. |
| history-list-developer-bulk-creation | Subscription Wizard in Developer | receipt:att-15#att-15 | You can create multiple cache, History List, Intelligent Cube, or Mobile subscriptions at one time for a user or user group using the Subscription Wizard in Developer (see To Create Multiple Subscriptions at One Time in Developer ). |
| history-list-type-definition-summary | History List subscriptions create a History List message for the specified report or document | receipt:att-16#att-16 | History List subscriptions create a History List message for the specified report or document. Users can then retrieve the report or document from the History List message in their History List folder. |
| history-list-accessibility-scope | history messages are personal and will only be accessible by those users who execute them | receipt:att-7#att-7 | In contrast, history messages are personal and will only be accessible by those users who execute them. |
| history-list-web-email-integration | Data in email and to history list | receipt:att-8#att-8 | To include the report in the email and also deliver it to the History List, select Data in email and to history list . |
| history-list-web-email-integration | Link to history list in email | receipt:att-8#att-8 | To include the report along with a link to the History List location of the report in the email, select Link to history list in email . |

---

## Snapshot Subscription Email-Delivery Facade and QA-Plan Validator Gates (snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194)

**Type**: operational | **Tags**: library, api, save, security, i18n, consumption, regression

---
title: Snapshot Subscription Email-Delivery Facade and QA-Plan Validator Gates
type: operational
tags: [library, api, save, security, i18n, consumption, regression]
source: qa-plan-orchestrator/BCIN-8194
source_files: []
created_at: 2026-07-18T12:41:33.501Z
updated_at: 2026-07-21T00:00:00.000Z
status: reviewed
---


BCIN-8194 (Library "Snapshot" subscription type with an optional Email Notification toggle) revealed that Snapshot is not a distinct delivery mode on the wire — it is a UI-only specialization of Email delivery — and its QA-plan-orchestrator run surfaced two recurring validator-gate failure patterns (phase5a context-coverage/executable-steps, phase6 quality-delta) plus a Confluence-collection gotcha that any future run against this design doc must repeat correctly.

## Key Facts

- **Snapshot is a UI façade over Email delivery, not a real delivery mode.** Per the design doc (§3.1.1): "treated as a UI-level specialization of Email delivery." On the wire a Snapshot subscription persists as `delivery.mode = "EMAIL"` with `delivery.email.sendContentAs = "library_snapshot"`. The `isSnapshotType` Redux flag is UI-only and is never sent to the server — this single decision drives most of the feature's edge-case behavior (list-column labeling, privilege gating, mobile parity).
- **Save endpoint:** `POST /MicroStrategyLibrary/api/subscriptions` is the wire call the subscription editor makes on save; this is the correct target reference for any "save fails / no server response" scenario for this feature.
- **Privilege gating:** a user without the "Subscribe to email" privilege sees no "Email" option in the type selector; "Snapshot" is still available but rendered with no Email Notification toggle, and the subscription remains configurable and savable for that user.
- **Toggle-driven field visibility:** turning Email Notification off hides the email subject and note fields in the editor; turning it on shows them and causes an actual email to be sent on trigger. This pairs with a Redux-level toggle rather than a server round-trip.
- **Mobile/server-version parity gate:** the Email Notification toggle only appears in the mobile snapshot editor against a server on 26.08+; against an older server the toggle is entirely absent. Re-pointing the same app at a 26.08+ server restores it on the next run.
- **i18n:** the "Snapshot" label is translated in both the subscription list Type column and the Type filter — treat this as a localization-key check, not just a string-presence check.
- **Confluence collection gotcha:** the default `confluence read <pageId>` text render collapses every code block into placeholder tokens (e.g. `typescriptwide1800`, `tsxwide1800`, `jswide1800`, `jsonwide1800`), losing all code content. Re-collect with `confluence read <pageId> --format markdown` to get the real code listings — that is the source-of-truth render for any design doc with embedded code samples.
- **Phase5a validator — context coverage audit:** every child Jira issue listed in `context/jira_related_issues_*.md` needs its own audit row, even if it looks tangential (e.g., BCDS-3814 "Add the flag to disable email notifications" was missed and failed the gate). Do not skip child-issue rows just because the parent ticket seems to cover the same ground.
- **Phase5a validator — executable steps:** action steps must describe user/UI-observable behavior, not test-harness mechanics. A step written as "drop the network connection so the save request ... receives no server response while the loading indicator is still showing" was flagged as implementation-heavy wording and must be rewritten in terms of an observable trigger/outcome, not the mechanism used to simulate it.
- **Phase6 validator — quality delta:** a round that claims a rewrite was "accepted" but ships before/after drafts that are byte-identical fails the quality-delta check. The rewrite must actually be applied to the draft, not just asserted in the round summary.
- **Rejected-round archival convention:** a failed round's output file is archived with a `.rejected-<timestamp>Z` suffix (e.g. `phase5a_review_output_r1.md.rejected-20260718_084445Z`); `--resume` will re-spawn the phase from scratch, so every item in `validator_feedback_phase<N>_*.md` must be addressed before the next round or the same failure recurs.
- **Duplicate-candidate gate calibration:** near-duplicate scenario pairs at 0.6–0.8+ text-overlap are routinely false positives when they differ on platform (mobile/Android/Apple), server version (downlevel vs 26.08+), or privilege state — the correct disposition is "keep both," not merge, when any of those axes differ.
- **Acceptance criteria for this feature (AC1–AC8) span:** standalone Snapshot entry in the type selector, default-on Email Notification toggle, subject/note field visibility tied to the toggle, actual email delivery when on, privilege-based hiding of Email/toggle, subscription-list Type column label, and mobile parity for both the toggle and the list label — all eight were fully mapped with no coverage gaps in the reviewed round.

## Related

- [[capability-matrix-microstrategy-web-history-list-subscript-44e7bd64]]
- [[xf_validation_error_messages_localized_in_active_locale]]

## Evidence

- `halt_phase5a.md` — phase5a validation failure: missing context-audit row for BCDS-3814; implementation-heavy action-step wording flagged.
- `halt_phase6.md` — phase6 validation failure: quality-delta claims accept with identical before/after drafts.
- `phase1_confluence_output.md` — Confluence design-doc collection notes, wire-format facts (`delivery.mode`, `sendContentAs`, `isSnapshotType`), full duplicate-candidate disposition table, and the AC1–AC8 coverage audit.
- `context/runtime_setup_BCIN-8194.md` — approved source-family routing (jira-cli, confluence, browser/figma) and support-issue policy for this run.
- `context/validator_feedback_phase5a_BCIN-8194.md` / `context/validator_feedback_phase6_BCIN-8194.md` — per-check failure lists referenced by the halts above.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0

---

## Subscription Delivery and Content-Type Collapse Decisions (collapse-subscription-delivery-type-selector-options-unaffected-sibling-delivery-option)

**Type**: domain | **Tags**: library, test

---
title: Subscription Delivery and Content-Type Collapse Decisions
type: domain
tags: [library, test]
source: qa-plan-orchestrator/BCIN-8194
created_at: 2026-07-31
updated_at: 2026-08-04T12:13:38.082Z
status: reviewed
---


BCIN-8194 records two reusable value-equivalence decisions: retain separate FTP and File coverage when their shared disabled-state implementation is insufficient to establish equivalence, while Report and Dashboard may share coverage only for their evidenced default-selection and bookmark-section behavior. Document remains outside the latter collapse because it follows a Snapshot path.

## Key Facts

- **Delivery selector:** `subscription-delivery-type-selector-options:unaffected-sibling-delivery-option` was **rejected** by xuyin on 2026-07-31T06:18:47.543Z.
  - The proposal would have folded File into representative FTP because both use `disabled: !hasWebScheduleXPrivilege`; File's relative array position changed only when Snapshot was inserted.
  - A shared disabled-state code path is not, by itself, sufficient to remove File from coverage.
- **History List content type:** `history-list-content-type-library:content-type-bookmark-path` was **accepted** by xuyin on 2026-08-04T07:27:37.840Z.
  - Fold Dashboard into representative Report only for the shared Email/Excel default-selection and bookmark-section behavior.
  - Keep Document separate: its default path diverges to Snapshot, so the acceptance does not apply to Document or unrelated content-type behavior.

## Related

- [[collapse-history-list-content-type-library-content-type-bookmark-path]]
- [[snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194]]
- [[capability-matrix-microstrategy-web-history-list-subscript-44e7bd64]]

## Evidence

- CT10 — FTP and File shared disabled-state path cited by the rejected delivery-selector proposal.
- PR-23950 — frozen traceability for the Dashboard, Report, and Document boundary and the Dashboard-to-Report shared default-selection path.
- CT14 — independently groups Dashboard and Report on the same bookmark-section path.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0

---
