# Jira evidence: BCIN-8194

Fetched through the approved `jira-cli` route on 2026-08-04. Comments were fetched with `--comments 100` for the feature and every key in the linked-key inventory.

| field | value |
| --- | --- |
| key | BCIN-8194 |
| type | Feature |
| status | Done |
| summary | Allow to create snapshot subscriptions with the option to enable or disable email notifications |
| assignee | Wei (Irene) Jiang |
| priority | Highest |
| fix versions | 26.08 |
| components | _none_ |

## Full Description

## Overview

Currently, snapshot subscriptions are implemented as a format variant of the Email subscription type (`format=snapshot`). This means every snapshot subscription automatically sends an email when triggered, with no option to disable email delivery.

This feature separates "Snapshot" into its own standalone subscription type (distinct from "Email") and introduces an **"Email Notification"** toggle that allows users to enable or disable email delivery for snapshot subscriptions. When email notification is disabled, email-related fields (e.g., email subject, note) are hidden from the subscription editor.

## Requirements

### REQ-1: Separate Snapshot as a standalone subscription type

- Snapshot must be promoted from a format of the Email subscription type to its own independent subscription type.
- In the subscription type selector, "Snapshot" must appear as a separate option alongside "Email" (and any other types).

### REQ-2: Introduce "Email Notification" toggle for Snapshot subscriptions

- When creating or editing a Snapshot subscription, an "Email Notification" toggle must be displayed.
- **Enabled (default):** Email-related fields (email subject, note, etc.) are visible and functional. A snapshot triggers an email delivery.
- **Disabled:** Email-related fields are hidden in the subscription editor. A snapshot is created/executed without sending an email.

### REQ-3: Privilege-based visibility

- If a user does **not** have the "Subscribe to email" privilege: The "Email" option must not appear in the subscription type selector. The "Snapshot" type must still be available, but without the "Email Notification" toggle (since the user cannot send emails).

### REQ-4: Subscription list display

- In the subscription list view, all snapshot subscriptions must display their type as **"Snapshot"** instead of the previous label "Email".

### REQ-5: Mobile support

- On mobile, the Snapshot subscription must also include the "Email Notification" toggle.
- In the mobile subscription list, snapshot subscriptions must display their type as **"Snapshot"** instead of the previous "Email".

## Acceptance Criteria

| ac_id | ac_text | source |
| --- | --- | --- |
| AC1 | **AC-1:** When a user opens the subscription type selector, "Snapshot" appears as a standalone type separate from "Email." | explicit |
| AC2 | **AC-2:** When a user selects "Snapshot" type, an "Email Notification" toggle is displayed and defaults to enabled. | explicit |
| AC3 | **AC-3:** When "Email Notification" is toggled off, email subject and note fields are hidden in the subscription editor. | explicit |
| AC4 | **AC-4:** When "Email Notification" is toggled on, email subject and note fields are visible, and triggering the subscription sends an email. | explicit |
| AC5 | **AC-5:** When a user without "Subscribe to email" privilege opens the subscription type selector, the "Email" option is not shown, and "Snapshot" is available without the "Email Notification" toggle. | explicit |
| AC6 | **AC-6:** In the subscription list, existing and new snapshot subscriptions display their type as "Snapshot." | explicit |
| AC7 | **AC-7:** On mobile, the "Email Notification" toggle is present for Snapshot subscriptions. | explicit |
| AC8 | **AC-8:** On mobile, the subscription list shows "Snapshot" as the type for snapshot subscriptions. | explicit |

## Child Issues

| key | type | summary | status | assignee | QA relevance |
| --- | --- | --- | --- | --- | --- |
| BCIN-7815 | Story | Possibility to create snapshot subscriptions with the option to enable or disable email notifications | To Do | Wei (Irene) Jiang | Library type selector, toggle, privilege and list/edit-flow behavior. |
| BCIN-9107 | Story | Android - Possibility to create snapshot subscriptions with the option to enable or disable email notifications | In Progress | Jianxiao Qi | Android create/edit/list, privilege and server-version gating. |
| BCDA-10608 | Story | iOS - Possibility to create snapshot subscriptions with the option to enable or disable email notifications | Done | Min (Nancy) Yan | iOS toggle, note visibility and privilege persistence behavior. |
| BCDS-3814 | Story | Server \| Add the flag to disable email notifications | Done | Wenxiong Hua | API persistence of the email-suppression flag. |
| BCIN-9138 | Defect | Report \| when subscribe to report, the default type should be Email | Done | Xue Yin | Regression: report subscription default must remain Email. |
| BCIN-9165 | Defect | Report Editor \| when edit report the report objects panel takes up too much vertical space, which truncates / limits the visible area for object browser | Done | Xue Yin | Regression: report-editor object browser remains visible/scrollable. |

## Linked Customer Defects

| key | affected behavior | reported symptoms |
| --- | --- | --- |
| BCIN-9138 | Report subscription default delivery type. | Default type was Snapshot; expected Email. |
| BCIN-9165 | Report-editor layout after the feature change. | Objects panel used excessive vertical space and truncated/limited the object browser. |

## Linked Internal Defects

_none found in the linked-key inventory or Jira links._

## Comments

### BCIN-8194 (4 comments)

- 2026-07-12, svc-corp-jira-reader: created `mstr-kiai/biweb#33402`.
- 2026-07-12, svc-corp-jira-reader: created `mstr-kiai/admin-rest#11062`.
- 2026-07-27, Xue Yin: QA summary updated.
- 2026-08-03, Shannon Meehan: linked Workstation, WorkstationWeb, and readme product documentation drafts.

### Linked-key comment harvest

All available comments were fetched and reviewed for BCIN-7815 (20), BCIN-9107 (12), BCDA-10608 (11), BCDS-3814 (4), BCIN-9138 (7), BCIN-9165 (4), and DOC-832 (0). Jira automation comments identify implementation PRs including `web-dossier#23849`, `web-dossier#23871`, `workstation-ds#1900`, `android-dossier#3812`, `android-dossier#3814`, `dossier-mobile#2984`, `web-dossier#23950`, `web-dossier#23969`, and `react-report-editor#1612`; their source Jira keys are retained in the raw Jira responses fetched for this evidence pass.
