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
