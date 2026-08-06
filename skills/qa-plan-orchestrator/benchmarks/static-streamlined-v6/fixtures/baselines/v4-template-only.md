# Feature QA Plan (BCIN-8194)

## Pre-Requisites

### Test Content

| ID | Object | Required state |
|---|---|---|
| DASH-1 | Dashboard | Runnable, shareable, and eligible for scheduled subscription creation |
| REPORT-1 | Report | Runnable and eligible for Email, File, and FTP subscriptions |
| DOC-1 | Document | Runnable and eligible for Snapshot subscriptions |

### Test Subscriptions

| ID | Object | Required state |
|---|---|---|
| SUB-SNAP-ON | DASH-1 | Legacy wire representation: `delivery.mode=EMAIL`, `delivery.email.sendContentAs=library_snapshot`; notification enabled |
| SUB-SNAP-OFF | DASH-1 | Snapshot with `notSendEmail=true` |
| SUB-EMAIL | REPORT-1 | Ordinary Email delivery with recipients and Excel format |
| SUB-FILE | REPORT-1 | File delivery |
| SUB-FTP | REPORT-1 | FTP delivery |
| SUB-DOC-SNAP | DOC-1 | Document Snapshot subscription |

### Test Users

| ID | Privileges |
|---|---|
| USER-FULL | Subscribe to History List and Subscribe to Email |
| USER-SNAPSHOT | Subscribe to History List, without Subscribe to Email |
| USER-EMAIL-ONLY | Subscribe to Email, without Subscribe to History List |
| USER-NONE | Neither subscription privilege |
| USER-ADMIN | Administrative access to inspect schedules, instances, payloads, and execution results |

### Test Environments and Observability

| ID | Client / deployment | Required state |
|---|---|---|
| WEB-CURRENT | Library Web | 26.08 or later |
| WS-CURRENT | Workstation | Current compatible build |
| IOS-CURRENT | Library iOS | Current build connected to 26.08 or later server |
| ANDROID-CURRENT | Library Android | Current build; both Intelligence Server and Web Server are 26.08 or later |
| ANDROID-OLD-ISERVER | Library Android | Intelligence Server earlier than 26.08, Web Server 26.08 or later |
| ANDROID-OLD-WEB | Library Android | Intelligence Server 26.08 or later, Web Server earlier than 26.08 |
| DEPLOYMENTS | Supported server matrix | VMWare internal/container, MEP OnPrem, MCE VM/container, CMC container, and MCG FedRAMP |

- Configure access to the subscription save request and response, persisted subscription definition, schedule execution result, History List instance, and recipient mailbox.
- Use unique subjects and notes per scenario so that messages and History List instances can be correlated without ambiguity.
- Reset object ACLs, user privileges, server versions, locale, and subscriptions between scenarios.

- EndToEnd
    * Web Snapshot notification lifecycle <P0>
        - Create a Snapshot subscription with notification enabled by default
            - Sign in to WEB-CURRENT as USER-FULL, open DASH-1, and start subscription creation.
                - The delivery selector lists Email, File, FTP, and Snapshot in that order, with Snapshot visually distinct from Email.
            - Select Snapshot and inspect the initial form before changing any notification control.
                - Notification is enabled by default; Subject and Note fields are visible and editable; Snapshot format is selected.
            - Enter a unique subject and note, save, and inspect the request and persisted definition.
                - Save succeeds and persists the compatibility representation `delivery.mode=EMAIL` plus `delivery.email.sendContentAs=library_snapshot`; `notSendEmail` is false or omitted.
            - Reopen the saved subscription and execute its schedule.
                - Reopened controls match the saved state, a Snapshot instance is generated in History List, and exactly one email notification with the entered subject and note reaches the intended recipient.
            <!-- Sources: Confluence design; Figma frames 01-create-snapshot-selected.png, 02-create-notification-on.png; GitHub PR-23871, PR-23849, PR-33402; Jira BCIN-8194 -->
        - Disable notification and verify Snapshot-only delivery
            - Create or edit a Snapshot subscription, turn Notification off, and observe the form.
                - Subject and Note disappear and no hidden email-only field blocks save.
            - Save and inspect the request and persisted definition.
                - Save succeeds with `notSendEmail=true` while Snapshot remains encoded as Email plus `library_snapshot`.
            - Reopen and execute the subscription.
                - Notification remains off, a Snapshot instance is generated, and no email is delivered to any former or default recipient.
            <!-- Sources: Confluence design AC2, AC4; Figma frames 03-create-notification-off.png, 05-edit-notification-off.png; GitHub PR-23849, PR-33402; Jira BCIN-8194 -->
        - Re-enable notification without stale-state loss
            - Edit SUB-SNAP-OFF, turn Notification on, enter a new subject and note, save, reopen, and run it.
                - Subject and Note return only after the toggle is on; the persisted definition no longer suppresses email, and execution produces both the Snapshot and one notification using the new values.
            - Turn Notification off and on again before saving.
                - The final visible state is persisted consistently and does not retain a stale `notSendEmail=true` value.
            <!-- Sources: Confluence design AC1-AC4; Figma frames 04-edit-notification-on.png, 05-edit-notification-off.png; GitHub PR-23849, PR-33402 -->
    * Privilege-aware creation and execution <P0>
        - Create Snapshot without Subscribe to Email privilege
            - Sign in as USER-SNAPSHOT and create a subscription for DASH-1.
                - Snapshot is available because Subscribe to History List is granted; Email is absent; the Notification toggle, Subject, and Note are absent.
            - Save and inspect the definition, then execute the schedule.
                - The subscription is saved with notification suppressed, a Snapshot instance is generated, and no notification email is sent.
            <!-- Sources: Confluence design AC5-AC6; Figma frames 06-no-email-privilege.png, 07-no-email-privilege-selected.png; GitHub PR-23849, PR-33402; Jira BCIN-8194 -->
        - Enforce independent History List gating
            - Sign in as USER-EMAIL-ONLY and open the delivery selector for DASH-1.
                - Snapshot is unavailable even though Email is available.
            - Sign in as USER-NONE and open the same workflow.
                - Neither Email nor Snapshot is offered, and the user cannot create either delivery type through a direct navigation or stale form.
            <!-- Sources: Confluence design AC7; GitHub PR-23871, PR-23849; Jira BCIN-8194 -->
    * Cross-client compatibility <P0>
        - Create on Web and consume on every supported client
            - As USER-FULL, create SUB-SNAP-ON on Web and open it in WS-CURRENT, IOS-CURRENT, and ANDROID-CURRENT.
                - Every client labels the type Snapshot, displays the notification state correctly, and does not expose the compatibility wire value as Email to the user.
            - Execute or refresh the subscription from each supported client where the action is available.
                - All clients resolve the same saved subscription and History List instance without duplicating or changing the delivery type.
            <!-- Sources: Confluence design AC8; GitHub PR-11062, PR-1900, PR-3812, PR-3813, PR-3814, PR-2964, PR-2972, PR-2984, PR-16224, PR-16244, PR-16262, PR-16279; Jira BCIN-8194 -->
    * iOS lifecycle and cancellation <P0>
        - Create and edit notification state on iOS
            - As USER-FULL in IOS-CURRENT, select Snapshot, verify Notification defaults on, enter a note, save, reopen, turn it off, and save again.
                - The nested payload represents Snapshot and suppression correctly; Note is visible only while notification is on; the reopened state matches each save.
            - Execute after each saved state.
                - Snapshot is generated in both cases; email is sent only for the enabled state.
            <!-- Sources: Confluence design; GitHub PR-2964, PR-2972, PR-2984; Jira BCIN-8194 -->
        - Cancel an edit where privilege forces notification off
            - Open an existing notification-enabled Snapshot as a user whose Subscribe to Email privilege has just been removed.
                - iOS presents the privilege-compliant disabled state without exposing Note.
            - Cancel instead of saving, restore the privilege, and reopen the subscription.
                - The original enabled state remains persisted; merely opening the editor did not write the forced-off value.
            <!-- Sources: GitHub PR-2984; Confluence design AC5-AC6 -->
    * Android server-version gating <P0>
        - Use notification controls when both servers meet the requirement
            - In ANDROID-CURRENT, create and edit Snapshot with Notification on and off.
                - The toggle is available, values persist, Note follows the toggle state, and execution generates Snapshot with email behavior matching the saved state.
            <!-- Sources: GitHub PR-3812, PR-3813, PR-3814; Confluence design -->
        - Gate the control when either server is older than 26.08
            - Repeat the create and edit workflows in ANDROID-OLD-ISERVER and ANDROID-OLD-WEB.
                - The new notification capability is not presented as supported unless both server versions meet the gate; no unsupported field is written or causes save failure.
            - Run the saved subscription in each mixed-version environment.
                - Existing Snapshot execution remains stable and no unexpected email-state mutation occurs.
            <!-- Sources: GitHub PR-3813, PR-3814; Jira BCIN-8194 -->

- Functional
    * Delivery selector and type boundaries <P0>
        - Verify create selector order, names, and icons
            - Open subscription creation for DASH-1 as USER-FULL and inspect the choices at desktop and narrow widths.
                - Email, File, FTP, and Snapshot appear in the designed order with distinct labels and icons; no option overlaps, truncates ambiguously, or maps Snapshot to a visible Email label.
            <!-- Sources: Figma frames 01-create-snapshot-selected.png, 08-delivery-menu.png; GitHub PR-23871, PR-11062 -->
        - Preserve sibling delivery behavior
            - Create and save one Email, File, and FTP subscription without selecting Snapshot.
                - Each type retains its own fields, validation, and persisted delivery mode; Snapshot-only Notification behavior does not leak into File or FTP.
            <!-- Sources: Confluence design non-goals; GitHub PR-23871, PR-23849; wiki knowledge delivery-type guidance -->
        - Preserve default delivery and format by object type
            - Start a new subscription for REPORT-1 and DASH-1 without changing the default selection.
                - Email remains the default and the report default format remains Excel; Snapshot is not silently preselected.
            - Start the corresponding Document workflow for DOC-1.
                - Document follows its documented Snapshot path without changing Report or Dashboard defaults.
            <!-- Sources: Jira BCIN-9138; GitHub PR-23871, PR-23950; wiki knowledge object-type guidance -->
    * Edit transition rules <P0>
        - Switch an existing Email subscription to Snapshot and back
            - Edit SUB-EMAIL and inspect available delivery choices.
                - Only Email and Snapshot are switchable for the existing Email subscription; recipients remain intact.
            - Switch to Snapshot, inspect the format, save, reopen, then switch back to Email.
                - Entering Snapshot forces Snapshot format; leaving Snapshot selects the first valid non-Snapshot format; the subscription remains valid and recipients are preserved.
            <!-- Sources: Confluence design; GitHub PR-23871, PR-23849, PR-23950; Figma frames 04-edit-notification-on.png -->
        - Keep non-Email delivery types locked during edit
            - Edit SUB-FILE, SUB-FTP, and SUB-DOC-SNAP.
                - Delivery-type switching is unavailable where prohibited; the editor does not offer an unsupported conversion to Snapshot or Email.
            <!-- Sources: GitHub PR-23871, PR-23950; wiki knowledge delivery-type guidance -->
        - Remove incompatible bursting controls for Snapshot
            - Open a subscription with bursting-capable content, select Snapshot, and inspect all editor sections.
                - Bursting controls are hidden or cleared for Snapshot and no stale bursting value is submitted.
            - Switch back to Email where allowed.
                - Compatible Email controls return in a valid default state without corrupting the Snapshot save path.
            <!-- Sources: GitHub PR-23969; Jira BCIN-8194 -->
    * Persistence contract and backward compatibility <P0>
        - Distinguish enabled, disabled, and omitted suppression values
            - Save Snapshot once with Notification on and once with it off; compare request and persisted payloads.
                - Off writes `notSendEmail=true`; on removes or clears suppression; false and omitted values both behave as email-enabled for compatible legacy definitions.
            - Load fixtures whose suppression field is true, false, and absent.
                - The editor and execution engine interpret each value consistently without migrating the wire delivery mode away from Email plus `library_snapshot`.
            <!-- Sources: Confluence design AC3-AC4; GitHub PR-23849, PR-33402 -->
        - Scope suppression to the subscription instance
            - Create two Snapshot subscriptions for DASH-1, one enabled and one disabled, with distinct schedules and recipients.
                - Each editor shows its own state; changing or running one does not alter the other.
            - Execute both schedules concurrently.
                - Both create their own Snapshot instances and only the enabled subscription sends email.
            <!-- Sources: Confluence design instance-level requirement; GitHub PR-33402 -->
        - Load legacy Snapshot definitions across clients
            - Open SUB-SNAP-ON and SUB-SNAP-OFF created from legacy-compatible fixture payloads in Web, Workstation, iOS, and Android.
                - Each is normalized to visible type Snapshot and the notification state is derived correctly without rewriting unrelated fields on a no-change save.
            <!-- Sources: GitHub PR-11062, PR-1900, PR-3812, PR-16262, PR-33402; Jira BCIN-8194 -->
    * List, search, and filter normalization <P1>
        - Normalize Snapshot rows in Web lists
            - Open a mixed list containing SUB-SNAP-ON, SUB-SNAP-OFF, SUB-EMAIL, SUB-FILE, and SUB-FTP.
                - Legacy Email plus `library_snapshot` rows render as Snapshot; ordinary Email remains Email; other types are unchanged.
            - Search by the Snapshot subscription names and type label.
                - Matching Snapshot rows are returned with stable labels and no duplicate entries.
            - Apply the Snapshot filter and then clear it.
                - Only Snapshot rows appear while selected; the filter is positioned after Email and clearing restores the full list.
            <!-- Sources: GitHub PR-11062, PR-16262, PR-16279, PR-12863; Figma frames 09-subscription-list.png, 10-filter-snapshot.png -->
        - Normalize Snapshot rows and filters on mobile
            - Repeat mixed-list display, search, and Snapshot filtering in IOS-CURRENT and ANDROID-CURRENT.
                - Both clients identify legacy Snapshot records as Snapshot, use the supported Snapshot filter code, and do not include ordinary Email rows.
            <!-- Sources: GitHub PR-2964, PR-3812, PR-3814, PR-16224, PR-16279 -->
    * Workstation representation <P1>
        - Create, list, and edit Snapshot in Workstation
            - In WS-CURRENT, create a Snapshot subscription, inspect it in the subscription list, and reopen it.
                - The selector, list row, and editor all use Snapshot terminology and preserve the compatibility payload.
            - Change the notification state if supported by the current UI and save.
                - The saved state is visible consistently in Web and does not convert the subscription to ordinary Email.
            <!-- Sources: GitHub PR-1900, PR-16244, PR-16262; Confluence design AC8 -->
    * Role and ACL changes <P1>
        - Reopen existing Snapshot after Subscribe to Email is removed
            - Create a notification-enabled Snapshot as USER-FULL, remove Subscribe to Email, then reopen it as the same user on each client.
                - Email-only controls are absent or forced to a compliant non-email state; the user can retain valid Snapshot access through Subscribe to History List.
            - Save only where the UI permits, execute, and inspect the original definition and result.
                - No unauthorized email is sent and no unrelated subscription fields are lost.
            <!-- Sources: Confluence design AC5-AC7; GitHub PR-23849, PR-2984, PR-3813 -->
        - Revoke Subscribe to History List after creation
            - Remove the History List privilege from a user who owns an existing Snapshot and attempt list, direct-link, edit, and execution actions.
                - Client and server enforce the updated authorization consistently and do not expose Snapshot content through a stale UI or cached route.
            <!-- Sources: Confluence design AC7; wiki knowledge privacy and access guidance -->
    * Error handling and recovery <P1>
        - Recover from save failure without state corruption
            - With Notification off and then on, induce a retryable save failure and inspect the editor after the error.
                - The form retains the user's selected state and visible field values, reports the failure, and does not claim the subscription was saved.
            - Restore service and retry once.
                - Exactly one valid subscription update is persisted and execution follows the final saved notification state.
            <!-- Sources: Confluence design save workflow; wiki knowledge save-endpoint guidance -->
        - Surface execution failure independently of notification suppression
            - Induce Snapshot generation failure for enabled and disabled notification subscriptions.
                - Failure is observable in schedule or History List status; the system does not report a successful Snapshot merely because an email was sent or suppressed.
            - Restore execution and rerun.
                - Snapshot generation recovers, and email behavior continues to follow the saved toggle.
            <!-- Sources: Confluence design Snapshot-generation requirement; wiki knowledge observability guidance -->
    * Linked regression coverage <P0>
        - Protect Report Email and Excel defaults
            - Repeat REPORT-1 create, save, reopen, and execute after all Snapshot scenarios.
                - Report subscription still defaults to Email and Excel and produces the expected attachment rather than a Snapshot.
            <!-- Sources: Jira BCIN-9138; GitHub PR-23950 -->
        - Protect Report editor object-panel layout
            - Open the Report subscription editor at representative desktop widths and interact with the object panel.
                - Panel content remains visible, aligned, and usable; Snapshot UI additions do not obscure or displace Report controls.
            <!-- Sources: Jira BCIN-9165; Figma manifest and frames -->
        - Validate user-facing documentation
            - Review the documentation produced for the feature against the shipped Web, Workstation, iOS, and Android behavior.
                - It describes Snapshot as distinct in the UI, the two privilege gates, notification default and suppression behavior, and any Android version requirements without exposing internal implementation as user workflow.
            <!-- Sources: Jira DOC-832; Confluence design; Jira BCIN-8194 -->

- XFunc
    * Supported deployment compatibility <P0>
        - Run the critical enabled and disabled paths across the deployment matrix
            - On VMWare internal/container, MEP OnPrem, MCE VM/container, CMC container, and MCG FedRAMP, create one enabled and one disabled Snapshot and execute both.
                - Every supported deployment persists the same compatibility contract, generates both Snapshots, and sends email only for the enabled subscription.
            - Reopen each subscription from a second supported client.
                - Visible type and notification state are consistent across deployment and client boundaries.
            <!-- Sources: Confluence design supported-environment matrix; Jira BCIN-8194 -->
    * Localization <P1>
        - Verify translated type, toggle, note, and filter labels
            - Switch Web, Workstation, iOS, and Android to supported non-English locales, including one long-string and one non-Latin locale.
                - Snapshot, Notification, Subject, Note, and filter labels use localized strings; no raw or uppercase localization key appears; text is not clipped in create, edit, list, or filter views.
            <!-- Sources: GitHub PR-11062, PR-1900, PR-2972, PR-3812, PR-16262; wiki knowledge i18n guidance -->
    * Accessibility and keyboard operation <P1>
        - Operate Snapshot creation without a pointer
            - Navigate the delivery selector, Notification toggle, Subject, Note, Save, and Cancel using keyboard-only input and a screen reader.
                - Focus order follows the visual workflow; the selected type and toggle state are announced; hidden fields leave the accessibility tree; focus moves predictably when fields disappear.
            - Trigger validation and save errors.
                - Errors are announced and associated with the affected control without losing entered data.
            <!-- Sources: Figma frames 01-create-snapshot-selected.png through 07-no-email-privilege-selected.png; Confluence design form behavior -->
    * Responsive presentation <P2>
        - Verify create, edit, list, and filter layouts at representative sizes
            - Exercise phone, tablet, narrow desktop, and wide desktop viewports with short and long localized strings.
                - Delivery choices, notification controls, list labels, and filters remain readable and operable without overlap, unintended horizontal scrolling, or inaccessible actions.
            <!-- Sources: Figma frames and manifest; GitHub client PRs -->
    * Performance and scale <P1>
        - Measure list normalization on a large mixed subscription set
            - Load a list with at least 1,000 mixed Email, Snapshot, File, and FTP records, including legacy Snapshot payloads; search and filter repeatedly.
                - Snapshot normalization and filtering remain within the product's established list-performance baseline and do not cause missing, duplicated, or mislabeled rows.
            <!-- Sources: GitHub PR-11062, PR-16262, PR-16279, PR-12863; wiki knowledge list guidance -->
        - Execute concurrent enabled and disabled Snapshot schedules
            - Run a representative burst of enabled and disabled subscriptions across different users and objects.
                - Each execution produces at most one correlated History List instance, respects its own notification state, and does not leak subjects, notes, or recipients between subscriptions.
            <!-- Sources: Confluence design instance-level behavior; GitHub PR-33402 -->
    * Security and privacy <P0>
        - Prevent privilege bypass through requests and stale clients
            - As USER-SNAPSHOT and USER-NONE, replay or construct save requests that attempt to enable email notification or create a Snapshot without required privilege.
                - The server rejects or safely normalizes unauthorized behavior; no email is sent and no inaccessible Snapshot is created.
            - Repeat after privilege revocation while a create or edit page remains open.
                - Save honors current server-side privileges rather than stale client state.
            <!-- Sources: Confluence design AC5-AC7; wiki knowledge privacy and access guidance -->
        - Isolate notification content and History List instances
            - Use unique sensitive marker text in subjects and notes across two users, then execute enabled and disabled subscriptions.
                - Only authorized recipients receive enabled notifications; disabled content is not emailed; History List access follows object and subscription ACLs.
            <!-- Sources: Confluence design notification fields and privilege rules; wiki knowledge privacy guidance -->
    * Cross-functional reservoir disposition <P2>
        - Confirm no unsupported cross-functional scenarios were injected
            - Compare this plan's XFunc scenarios with the three frozen cross-functional reservoir artifacts.
                - The artifacts contribute no additional governed patterns; all XFunc coverage here is traceable to the frozen feature, design, implementation, Jira, or supplementary wiki evidence.
            <!-- Sources: cross-functional reservoir files (empty result set) -->

## Acceptance Criteria Coverage Audit

| Acceptance criterion | Covered by |
|---|---|
| AC1 — Notification defaults on for Snapshot | Web enabled lifecycle; iOS lifecycle; Android current-server lifecycle |
| AC2 — Off hides Subject and Note | Web disabled lifecycle; iOS lifecycle; accessibility |
| AC3 — On removes or clears suppression | Web re-enable; persistence contract |
| AC4 — Off persists `notSendEmail=true` and still generates Snapshot | Web disabled lifecycle; deployment matrix |
| AC5 — No Email privilege hides notification controls | Privilege-aware creation; role-change scenarios |
| AC6 — No Email privilege saves notification off | Privilege-aware creation and execution; security bypass checks |
| AC7 — Snapshot requires Subscribe to History List independently | Independent gating; privilege revocation |
| AC8 — Existing Snapshot is represented consistently across clients | Cross-client compatibility; legacy fixture loading; Workstation representation |

## Frozen Source Audit

| Source family | Use in plan |
|---|---|
| Confluence design | Acceptance criteria, persistence semantics, privilege gates, supported deployments |
| Figma | Create/edit states, selector, notification visibility, list and filter presentation |
| GitHub | Web, Workstation, iOS, Android, server compatibility, list/filter, defaults, bursting, localization |
| Jira | Feature scope, linked regressions BCIN-9138 and BCIN-9165, documentation child DOC-832 |
| Wiki knowledge | Supplementary risk guidance for access, privacy, localization, wire compatibility, save recovery, and object-type boundaries |
| Cross-functional reservoirs | Explicitly empty; no scenarios attributed to reservoir injection |

<!-- Frozen source snapshot SHA-256: 494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0 -->
