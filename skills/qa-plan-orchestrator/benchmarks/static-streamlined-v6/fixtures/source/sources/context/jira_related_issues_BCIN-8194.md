# Related Jira evidence: BCIN-8194

Fetched through `jira-cli` on 2026-08-04.

## Linked Key Inventory

| relation | key | type | status |
| --- | --- | --- | --- |
| parent | BCIN-8194 | Feature | Done |
| parent | PRD-208 | Initiative | To Do |
| parent | PRD-41 | Theme | To Do |
| child | BCIN-7815 | Story | To Do |
| child | BCIN-9107 | Story | In Progress |
| child | BCDA-10608 | Story | Done |
| child | BCDS-3814 | Story | Done |
| linked_customer_defect | BCIN-9138 | Defect | Done |
| linked_customer_defect | BCIN-9165 | Defect | Done |
| child | DOC-832 | Story | In Progress |
| linked_internal_defect | _none_ | _none_ | _none_ |

## Child Stories

### BCIN-7815 — Library web

Test the standalone Snapshot type, enabled-default Email Notification toggle, hiding/restoring email fields, no-email execution, subscription list/type filter/search labels, and independent Subscribe-to-email and History List privilege gates. The Jira comments also point to Web Dossier and Workstation implementation PRs.

### BCIN-9107 — Android

Test create/edit/list behavior for Snapshot subscriptions; the toggle and Note fields require both the email privilege and supported server versions. Confirm Snapshot label, sort/filter behavior, and mixed web/iServer version pairing.

### BCDA-10608 — iOS

Test the toggle and Note-section visibility. For an email-privilege-restricted user, persistence must force `emailNotification` false; cancelling must not persist that client-side forced-off state.

### BCDS-3814 — Server

Test that the server accepts and persists the email-suppression flag and that a suppressed Snapshot is generated without an email delivery.

### DOC-832 — Documentation

Validate that customer-facing documentation reflects Snapshot as its own subscription type and the notification option.

## Customer Defects

### BCIN-9138

Affected behavior: a report subscription's default type. Reported symptom: the default was Snapshot when it should be Email. Expected resolution: report defaults remain Email (with Excel format as documented by the feature QA summary), while Snapshot remains available when deliberately selected.

### BCIN-9165

Affected behavior: report-editor layout. Reported symptom: the report-objects panel consumed too much vertical space, limiting the visible object browser. Expected resolution: object browser stays visible and scrollable at reduced/minimum viewport sizes and surrounding panels remain usable.

## Internal Defects

_No linked internal (`DE-*`) defects were returned by Jira; no internal root-cause or regression-risk record is available from the approved source._
