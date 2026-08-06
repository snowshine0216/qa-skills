Evidence-Status: available

## Keys Searched

| key | relation | searched | matches | source |
| --- | --- | --- | --- | --- |
| BCIN-8194 | parent / feature | yes | 0 | linked_key_inventory |
| PRD-208 | parent | yes | 0 | linked_key_inventory |
| PRD-41 | parent | yes | 0 | linked_key_inventory |
| BCIN-7815 | child | yes | 6 | jira_comment |
| BCIN-9107 | child | yes | 4 | jira_comment |
| BCDA-10608 | child | yes | 5 | jira_comment |
| BCDS-3814 | child | yes | 1 | jira_comment |
| BCIN-9138 | linked_customer_defect | yes | 2 | jira_comment |
| BCIN-9165 | linked_customer_defect | yes | 0 | linked_key_inventory |
| DOC-832 | child | yes | 0 | linked_key_inventory |

## Evidence State

Exact-key searches across pull-request titles/bodies, commit messages, and branch names completed with authenticated GitHub access. Jira-comment-harvested `repo#number` references were verified against GitHub and retained only where the resulting pull request connected to a searched key. Eighteen matched pull requests are merged; no open or closed-unmerged change is represented below.

## Matched Change Summaries

| change_id | repository | linked key | files touched | diff summary |
| --- | --- | --- | --- | --- |
| PR-33402 | mstr-kiai/biweb | BCIN-7815 | `BIWebSDK` subscription parser, personalization transformations, Web subscription classes | Adds the no-email Snapshot delivery path through Web subscription parsing and personalization handling. |
| PR-11062 | mstr-kiai/admin-rest | BCIN-7815 | AdminRest subscription models/service/tests and design note | Adds `NotSendEmail` API-model/service handling and tests for Snapshot execution without email. |
| PR-23849 | mstr-kiai/web-dossier | BCIN-7815 | subscription type/content/delivery settings, reducer/selectors, list/search, tests | Separates Snapshot from Email in the Library editor, adds the notification toggle and list/filter representation. |
| PR-23871 | mstr-kiai/web-dossier | BCIN-7815 | delivery/type settings, dialog hook, user selectors, tests | Applies email-privilege gating so Email and Snapshot controls render according to the user's email-subscription privilege. |
| PR-1900 | mstr-kiai/workstation-ds | BCIN-7815 | subscription editor/monitor, type selector, locale, tests | Updates Workstation editor and monitor transformations to distinguish Snapshot from Email. |
| PR-16262 | mstr-kiai/productstrings | BCIN-7815 | `WORKSTATION_DS` strings/statuses | Adds the Workstation Snapshot product string. |
| PR-3812 | mstr-kiai/android-dossier | BCIN-9107 | Android subscription models/views/layouts, converter, flags, tests | Adds Android Snapshot no-email payload/UI behavior, toggle presentation, label/filter support and tests. |
| PR-3813 | mstr-kiai/android-dossier | BCIN-9107 | Android `CreateSubscriptionView` | Refines no-email/privilege rendering so Note visibility follows the supported configuration. |
| PR-3814 | mstr-kiai/android-dossier | BCIN-9107 | Android feature flags | Gates the email-disable capability on both iServer and Web server version support. |
| PR-16244 | mstr-kiai/productstrings | BCIN-9107 | `ANDROID_DOSSIER` strings/statuses | Adds Android email-notification-disable strings. |
| PR-2964 | mstr-kiai/dossier-mobile | BCDA-10608 | iOS subscription editor/model, flags, accessibility IDs, sort/filter | Adds iOS Snapshot email-notification behavior, feature-flag support, Snapshot label and filtering. |
| PR-2972 | mstr-kiai/dossier-mobile | BCDA-10608 | iOS subscription editor/model | Hides the Note field and adjusts the request when Snapshot email notification is off. |
| PR-2984 | mstr-kiai/dossier-mobile | BCDA-10608 | iOS subscription editor, flags, UI test helpers | Forces `emailNotification` off when email privilege is absent and adds surrounding regression updates. |
| PR-16224 | mstr-kiai/productstrings | BCDA-10608 | `IOS_DOSSIER` strings/statuses | Adds initial iOS subscription strings for the Snapshot capability. |
| PR-16279 | mstr-kiai/productstrings | BCDA-10608 | `IOS_DOSSIER` strings/statuses | Corrects the iOS string-key casing for the Snapshot capability after the initial string addition. |
| PR-12863 | mstr-kiai/server | BCDS-3814 | Delivery-engine main master implementation | Checks `NotSendEmail` at the instance-level PSL path before delivery. |
| PR-23950 | mstr-kiai/web-dossier | BCIN-9138 | subscription action creators and tests | Restores the report-subscription default delivery type to Email and locks it with a test. |
| PR-23969 | mstr-kiai/web-dossier | BCIN-9138 | subscription recipient settings and tests | Hides bursting controls for Snapshot subscriptions and adds coverage. |

## Change-shape Observations

- Conditions and feature flags: PR-23871 changes privilege conditions; PR-3814 explicitly gates the capability on both server-version branches; PR-2984 forces the client payload off without email privilege.
- State transitions: PR-23849 changes Email-format Snapshot into a separate Snapshot type and introduces enabled/disabled notification state; PR-2972 changes the disabled state to hide Note and alter the request; PR-23950 restores the report default to Email.
- Boundaries: PR-3814 has a two-server-version compatibility boundary. PR-23871 and PR-2984 have email-privilege/no-privilege branches. No numerical count threshold was changed in the retained diffs.
- Shared consumers: the shared subscription model/reducer/selectors changed by PR-23849 and shared subscription editor logic changed by PR-23871 can affect Library create/edit/list/filter flows. The mobile model/editor changes affect both creation and editing flows. Other changes are local to their repository surface.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
