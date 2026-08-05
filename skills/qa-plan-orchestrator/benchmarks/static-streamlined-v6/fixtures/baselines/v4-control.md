# Feature QA Plan — BCIN-8194

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8194 |
| Jira | https://strategyagile.atlassian.net/browse/BCIN-8194 |
| Target Release | 26.08 |
| Feature Summary | Allow to create snapshot subscriptions with the option to enable or disable email notifications |
| Design Document | [BCIN-8194; Allow to create snapshot subscriptions with the option to enable or disable email notifications](https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/6479348189/BCIN-8194+Allow+to+create+snapshot+subscriptions+with+the+option+to+enable+or+disable+email+notifications) |
| Plan Generated | 2026-08-04T17:08:09.244Z |
| Source Draft | drafts/qa_plan_phase6_r3.md |
| Field | Value |
| --- | --- |
| Feature | Allow to create snapshot subscriptions with the option to enable or disable email notifications |
| Target Release | 26.08 |
| Primary Surface | Library web, Workstation, BI Web, Android, Apple mobile, Admin REST, and I-Server delivery |

## Pre-Requisites

### Test Content

| Fixture Name | Shape Description | Purpose |
| --- | --- | --- |
| RPT_SnapshotCapable | Subscribable grid report with Snapshot support, one bookmark, and PDF, Excel, and CSV email formats | Create, edit, format-transition, and delivery checks |
| DSH_SnapshotCapable | Subscribable dashboard with Snapshot support and one bookmark | Accepted Dashboard path and content-boundary checks |
| DOC_SnapshotBoundary | Document with an existing subscription whose delivery type is locked in edit mode | Document delivery-lock boundary |
| RPT_ResizableEditor | Editable report with report-objects and object-browser panels containing enough objects to require scrolling | Minimum-viewport regression check |

Fixture: CAP_SubscriptionStateProbe
Provides fixture capabilities: subscription-state-action-capture; snapshot-state-readback

### Test Subscriptions

| Fixture Name | Shape Description | Captured Manipulations | Purpose |
| --- | --- | --- | --- |
| SUB_EmailBackedSnapshot | Existing Snapshot persisted as Email-backed delivery with Snapshot content | Saved with a valid recipient, bookmark, schedule, and notification enabled | Legacy detection, edit, and reopen checks |
| SUB_NonEmail | Existing File or FTP subscription | Saved with its valid delivery destination | Non-Email edit-lock boundary |
| SUB_BurstingEmail | Existing editable Email subscription with valid bursting configuration | Saved with a valid bursting selection before changing type | Bursting visibility and restoration |
| SUB_MixedList | Subscription list containing existing and newly created Email and Snapshot records | Includes distinguishable names and schedules for both types | Label, detail, sort, and filter checks |

### Test Users

| Fixture Name | Privilege Shape | Purpose |
| --- | --- | --- |
| USR_EmailPrivilege | Base subscription privileges plus Subscribe to Email | Notification-on/off and cross-client positive paths |
| USR_NoEmailPrivilege | Same base subscription privileges without Subscribe to Email | Negative visibility and saved-state privilege checks |
| USR_LegacySchedulePrivileges | Subscribe to Email plus Web schedule FTP and File privileges | Legacy selector-option enabled states |
| USR_NoLegacySchedulePrivileges | Subscribe to Email without Web schedule FTP or File privileges | Legacy selector-option disabled states |
| USR_EmptySubscriptionList | Base subscription privileges and no existing subscriptions | Empty-to-populated list rendering check |

### Test Destinations

| Fixture Name | Shape Description | Purpose |
| --- | --- | --- |
| HIST_SnapshotProbe | Controlled History List destination with unique per-run subscription names | Observe snapshot creation independently of email |
| MAIL_SnapshotProbe | Controlled non-production mailbox using a unique per-run subject marker | Observe notification presence or absence without exposing recipients |
| CAP_AdminRestProbe | Sanitized Admin REST request, response, and subscription readback capture | Observe suppression-state acceptance, persistence, and forwarding |

### Test Environments and Locales

| Fixture Name | Shape Description | Purpose |
| --- | --- | --- |
| ENV_AndroidBelow2608 | Android client connected with at least one of I-Server or Web server below 26.08 | Downlevel notification gate |
| ENV_Android2608 | Android client connected with both I-Server and Web server at or above 26.08 | Eligible notification gate |
| ENV_AndroidMismatch | Android client that can switch between mismatched server pairs and a jointly eligible pair | Stale-control and paired-version boundary |
| LOC_Fallback | Product fallback locale with the release string catalogs installed | Fallback-label checks |
| LOC_Translated | Representative non-English locale with the release string catalogs installed | Client-specific localization checks |
| APP_ApplePreFix | Apple mobile build from before the notification string-key correction | Upgrade-boundary setup |
| APP_ApplePostFix | Apple mobile build containing the corrected notification string key | Upgrade-boundary oracle |
| ENV_WorkstationMergedStrings | Workstation build containing the merged Snapshot string resources | Workstation localization oracle |

## Common Setup

### CS-1
    - Sign in as USR_EmailPrivilege and open RPT_SnapshotCapable in Library
    - Open the subscription creation dialog
### CS-2
    - Sign in as USR_NoEmailPrivilege and open RPT_SnapshotCapable in Library
    - Open the subscription creation dialog
### CS-3
    - Sign in as USR_EmailPrivilege and open the subscription list containing SUB_MixedList
### CS-4
    - Open SUB_EmailBackedSnapshot for editing as USR_EmailPrivilege
### CS-5
    - Prepare HIST_SnapshotProbe and MAIL_SnapshotProbe with a unique run marker

- EndToEnd
    - Snapshot notification golden journey
        * <P0> [happy-path] [AC2,AC3,AC4,AC7] Snapshot notification states complete with the expected Snapshot and email outcomes
            - Applies to: Library-SubscriptionEditor/authoring; Library-Report/authoring; Library-Dashboard/authoring; Library-Document/consumption; iOS-SubscriptionEditor/authoring
            - Iterates: email-notification-toggle = disabled; enabled (default)
            - Iterates: email-field-visibility = hidden; visible
            - Risk refs: risk_52b27160; risk_8ec64f93
            - Risk boundary: notification enabled versus disabled
            - Risk transition: turn Email Notification off, save and trigger, then turn it on and trigger again
            - Risk transition: turn notification off, save, and reopen the editor
                - As a privileged Apple mobile user who creates or edits Snapshot, start from Common Setup CS-5 with HIST_SnapshotProbe and MAIL_SnapshotProbe
                    - Cover create versus edit and enabled versus disabled while entering valid recipient, bookmark, and schedule data as USR_EmailPrivilege
                        - Toggle switch to reveal or hide the visible Email Subject and Note controls.
                            - Email Subject and Note disappear while the bookmark, recipient, and schedule remain intact
                    - Save, reopen, and execute the subscription
                        - The notification-off state remains selected and Note remains hidden
                        - A new snapshot with the run marker appears in HIST_SnapshotProbe
                        - No matching notification arrives in MAIL_SnapshotProbe during the defined delivery window
                        - Valid recipient and content data are retained for both create and edit paths
                    - Turn Email Notification on again, save, and execute the same subscription
                        - Email Subject and Note return with editable values
                        - A new snapshot appears in HIST_SnapshotProbe and one matching email arrives in MAIL_SnapshotProbe
                        - Subject and note visibility follows the toggle; the enabled run sends an email and the disabled run produces the Snapshot without an email
                - From Common Setup CS-1 with RPT_SnapshotCapable and USR_EmailPrivilege
                    - Select Snapshot for a new subscription without changing the notification switch
                        - Email Notification is visible and enabled by default
                        - Email Subject and Note are visible and accept valid values
                        - Schedule and recipient-time-zone controls remain visible as shown in Screenshot 2026-07-17 at 10.02.30.png
                - From Common Setup CS-5 with HIST_SnapshotProbe and MAIL_SnapshotProbe
                    - Create or edit a Snapshot as USR_EmailPrivilege with notification enabled
                        - Email Subject and Note are visible and retain the unique run marker
                    - Save and execute the subscription
                        - A new snapshot with the run marker appears in HIST_SnapshotProbe
                        - One matching notification arrives in MAIL_SnapshotProbe with the configured subject and note
                - Open Snapshot creation as USR_EmailPrivilege on Apple mobile and in ENV_Android2608
                    - Email Notification is present with the new-feature treatment shown in Screenshot 2026-07-17 at 10.02.58.png and Screenshot 2026-07-17 at 10.03.16.png
                    - Note is visible while notification is enabled
                    - Toggle switch to reveal or hide the visible Email Subject and Note controls.
                        - Note hides when notification is disabled and returns when re-enabled
    - Interruption journey
        * <P1> [interruption] Snapshot transition reports Email-backed delivery and removes obsolete notification state
            - Applies to: Library-SubscriptionEditor/authoring
                - From Common Setup CS-1 with RPT_SnapshotCapable
                    - Select Snapshot and observe the approved delivery-change probe
                        - The completed transition reports Email-backed delivery
                        - `notificationEnabled` is absent
                        - The selected personal recipient set is retained

    - Recovery journey
        * <P0> [error-recovery] Bounded dependency faults recover without lost or duplicate Snapshot delivery
            - Applies to: IServer-Delivery/execution
            - Route: manual
                - Delay and fail a delivery dependency, retry once, restart the worker, and apply bounded queue pressure
                    - No run marker is lost or duplicated, no deadlock or hidden failure occurs, and the failure is visible
                - Restore the dependency and execute a normal Snapshot
                    - Normal delivery resumes without manual repair and final markers reconcile


- Core Functional Flows
    - Snapshot notification creation and delivery
        * <P1> Snapshot personalization keeps only eligible bookmark settings
            - Applies to: Library-SubscriptionEditor/authoring
                - From Common Setup CS-1 with RPT_SnapshotCapable
                    - Select Snapshot and inspect Content personalization
                        - Eligible bookmark settings remain visible
                        - Non-bookmark personalization controls are absent
                        - Standard send options are absent while the current format is Snapshot
                    - Change to Email and inspect Content personalization again
                        - Available non-Snapshot formats and their applicable personalization controls return
        * <P1> Snapshot format requires both capability and active Snapshot type
            - Applies to: Library-SubscriptionEditor/authoring
                - Open RPT_SnapshotCapable with Snapshot capability enabled and compare Email with Snapshot type
                    - Snapshot format is offered only while Snapshot is the active type
                - Open the same report with Snapshot capability unavailable
                    - Snapshot format is not offered even when the editor can display other subscription types
        * <P1> Notification changes safely ignore a subscription without email settings
            - Applies to: Library-SubscriptionEditor/authoring
                - Open SUB_NonEmail and attempt the notification-state transition through the approved state probe
                    - The stored non-Email subscription remains unchanged when email settings are absent
                    - No notification field is created and the existing delivery destination is preserved
        * <P1> Notification flag semantics remove the field when enabled and store true when disabled
            - Applies to: Library-SubscriptionEditor/authoring
                - Save a Snapshot with notification enabled, then inspect the sanitized stored state
                    - `notSendEmail` is absent and the visible switch remains enabled
                - Toggle switch to reveal or hide the visible Email Subject and Note controls.
                    - Save the disabled state and inspect the sanitized stored state
                        - `notSendEmail` is true and the visible switch remains disabled after reopen
    - Backend persistence and delivery
        * <P0> Admin REST persists and forwards Snapshot email suppression without changing other delivery types
            - Applies to: AdminREST-Subscription/authoring
            - Route: api
            - Risk refs: risk_a9d48116
            - Risk precondition: a Snapshot subscription request is configured with email notification disabled
            - Risk transition: submit the request through Admin REST and read the mapped execution payload
                - With CAP_AdminRestProbe ready, configure a Snapshot request for RPT_SnapshotCapable with email notification disabled
                    - Submit the request through Admin REST and read the sanitized mapped execution data plus subscription readback
                        - At `notSendEmail` true versus absent, the suppression choice is accepted, persisted, and forwarded without changing unrelated request values
                        - The stored delivery mode is Email and the stored Snapshot content value is `library_snapshot`
                    - Submit the same suppression value for SUB_NonEmail and compare Snapshot versus non-Snapshot delivery
                        - Non-Snapshot behavior remains unchanged and does not retain the Snapshot-only suppression choice
        * <P0> I-Server generates Snapshot results for both notification states and suppresses only the disabled email
            - Applies to: IServer-Delivery/execution
            - Route: manual
            - Risk refs: risk_53f6e989
            - Risk precondition: I-Server receives equivalent Snapshot executions with suppression enabled and disabled
            - Risk boundary: suppression flag true versus false
                - From Common Setup CS-5, prepare equivalent RPT_SnapshotCapable schedules with suppression enabled and disabled for I-Server delivery
                    - Trigger each scheduled Snapshot through the I-Server delivery engine
                        - At suppression true versus false, both executions create distinct run-marked results in HIST_SnapshotProbe
                        - Only the suppression-enabled execution omits the matching delivery from MAIL_SnapshotProbe
                        - The notification-enabled execution sends one matching email without altering either Snapshot result
        * <P0> BI Web executes a saved no-email Snapshot and omits only its notification
            - Applies to: BIWeb-SubscriptionDelivery/consumption
            - Route: browser
            - Risk refs: risk_78dffb6b
            - Risk precondition: BI Web receives a saved Snapshot no-email subscription
                - From Common Setup CS-5, save RPT_SnapshotCapable once with email enabled and once with email suppressed, then make both available to BI Web
                    - Execute each subscription through BI Web personalization and open both generated results
                        - At email delivery enabled versus suppressed, BI Web completes both Snapshot executions and each result opens with the subscribed report content
                        - Only the suppressed execution has no matching email in MAIL_SnapshotProbe
                        - The enabled execution has exactly one matching email and the suppressed result remains available in HIST_SnapshotProbe
    - Snapshot type initialization and selection
        * <P0> [AC1] [AC5] Library selector and Apple restricted states preserve Snapshot while applying email privilege controls
            - Applies to: Library-SubscriptionEditor/authoring; iOS-SubscriptionEditor/authoring
            - Iterates: subscription-type-selector-options = Snapshot
            - Iterates: subscribe-to-email-privilege = present; absent
            - Risk refs: risk_f738f0e8; risk_f0a39c1a
            - Risk boundary: cancel versus save
            - Risk precondition: the user lacks Subscribe to email privilege but retains eligible Snapshot creation privileges
            - Risk boundary: email privilege present versus absent
            - Risk precondition: an Apple mobile user without email privilege opens an existing Snapshot subscription
            - Risk boundary: privilege present versus absent
                - As a privileged user who opens a new Library subscription, start from Common Setup CS-1 with RPT_SnapshotCapable and USR_EmailPrivilege
                    - Click/tap the Type dropdown to open type choices.
                        - Email appears before Snapshot as a separate selectable item
                        - Snapshot carries the visible new-feature treatment shown in Screenshot 2026-07-17 at 10.02.26.png
                    - Select Snapshot for the new Library subscription
                        - Snapshot is the selected type, notification defaults on, and subject and note are visible
                        - Across Email versus Snapshot and new versus existing Email-backed Snapshot, the labels and forms remain distinct
                    - Open SUB_EmailBackedSnapshot and inspect its initial type
                        - The existing Email-backed Snapshot opens as Snapshot rather than Email
                        - The new and existing Email-backed paths both expose the expected Snapshot form
                    - Click/tap the Type dropdown to open type choices.
                        - The existing Email-backed subscription offers only Email and Snapshot
                - As a Library user who lacks Subscribe to Email privilege, start from Common Setup CS-2 with RPT_SnapshotCapable and USR_NoEmailPrivilege
                    - Click/tap the Type dropdown to open type choices.
                        - Email is absent while Snapshot remains selectable
                    - Open the selector, choose Snapshot, and save while comparing Subscribe to Email privilege granted versus absent
                        - Email Notification, Email Subject, Note, and other email-delivery controls are absent
                    - Save the Snapshot with a valid schedule and bookmark
                        - The Snapshot is saved and later appears in HIST_SnapshotProbe
                        - No email-delivery setting is added to the saved user-visible configuration
                - As an Apple mobile user who lacks Subscribe to Email privilege, open Snapshot create and edit as USR_NoEmailPrivilege
                    - Email-notification information is absent while Snapshot remains available
                - Compare privileged versus unprivileged, cancel one edit, then save a separate unprivileged edit and reopen both stored states
                    - Cancel leaves the prior notification value unchanged
                    - The saved unprivileged request persists notification as disabled and does not revive email delivery
                    - The Snapshot configuration retains valid bookmark, schedule, and recipient-independent data
        * <P1> New and incoming subscriptions derive the correct Snapshot state
            - Applies to: Library-SubscriptionEditor/authoring
                - Open a new subscription state for RPT_SnapshotCapable through the approved model-state probe
                    - The new state has no file-location type and `isSnapshotType` is false
                - Open SUB_EmailBackedSnapshot with Snapshot content present but no personalization format
                    - The incoming Email delivery is identified as Snapshot form
                    - The absent format resolves to Snapshot, and the derived format, delivery type, and `isSnapshotType` value remain in the opened state
                - Open a non-Email subscription with Snapshot-like content
                    - `isSnapshotType` remains false because Snapshot state requires Email delivery with Snapshot format or Snapshot send-content behavior
        * <P1> Snapshot selection records and exposes the exact model-state action
            - Applies to: Library-SubscriptionEditor/authoring
            - Iterates: subscription-type-selector-options = Email
            - Requires fixture capabilities: subscription-state-action-capture; snapshot-state-readback
            - Fixture: CAP_SubscriptionStateProbe
                - From Common Setup CS-1 with RPT_SnapshotCapable
                    - Select Snapshot, then select Email, while observing the subscription state
                        - Snapshot selection records `SET_SNAPSHOT_TYPE` with the supplied Boolean in `isSnapshotType`
                        - Email selection records the same action with `isSnapshotType` false
                        - The Snapshot-state reader returns the current `subscription.isSnapshotType` value from subscription state
                        - Snapshot content is represented by `LibrarySnapshot` while the visible type remains Snapshot
                - From Common Setup CS-1 with RPT_SnapshotCapable
                    - Click/tap the Type dropdown to open type choices.
                        - Email is selectable independently of Snapshot
                    - Select Email and inspect the form
                        - Standard Email formats and send options are shown without activating Snapshot state
                        - The Snapshot notification toggle is absent while Email is active
    - Subscription discovery and filtering
        * <P1> [AC6] Existing and new Snapshot rows and details display Snapshot instead of Email
            - Applies to: Library-SubscriptionList/consumption
            - Iterates: subscription-list-snapshot-presentation = Snapshot label
                - From Common Setup CS-3 with SUB_MixedList
                    - Compare existing Email-backed Snapshot, newly created Snapshot, and Email rows
                        - Both Snapshot rows display Snapshot in the Type column while the Email row displays Email
                    - Tap a subscription row to open Subscription Details.
                        - Snapshot details display Snapshot without exposing the Email-backed storage representation
        * <P1> [AC8] Mobile lists and Snapshot filters distinguish Snapshot from Email
            - Applies to: Library-SubscriptionList/consumption
            - Iterates: subscription-list-snapshot-presentation = Snapshot filter/search option
            - Iterates: subscription-list-search-state = unfiltered; Snapshot filter active
            - Risk refs: risk_dc4cabbd
            - Risk boundary: active versus cleared filter
            - Risk precondition: the subscription list contains Email and Snapshot rows and a type filter is active
            - Risk transition: apply Snapshot filtering, clear it, leave the list, and return
            - Risk boundary: Snapshot versus Email membership
            - Typed oracle: persistence — filter clearing and list membership persist after navigation
                - Given Snapshot and Email subscriptions on Library, Android, and Apple mobile, open SUB_MixedList on each client
                    - Tap a subscription row to open Subscription Details.
                        - Existing and new Snapshot records display Snapshot while Email records display Email
                    - Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices.
                        - Snapshot appears immediately after Email in the applicable type choices
                    - Select Snapshot and apply the filter
                        - Across existing versus new and Snapshot versus Email, each client labels Snapshot distinctly and returns Snapshot records without misclassifying Email
                    - Clear the filter
                        - The mixed Email and Snapshot list returns
                    - Leave the subscription list and return
                        - The cleared state remains in effect and no stale Snapshot-only result is shown
        * <P1> Email filter remains the comparison baseline
            - Applies to: Library-SubscriptionList/consumption
                - From Common Setup CS-3 with SUB_MixedList
                    - Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices.
                        - Email remains selectable independently of Snapshot
                    - Select Email and apply the filter
                        - Email records remain while Snapshot records are excluded
        * <P1> Snapshot filter mapping retains its distinct option identity and documented order
            - Applies to: Library-SubscriptionList/consumption
                - Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices.
                    - Snapshot is listed immediately after Email and before File in the broad and detailed type lists
                    - The Snapshot filter choice retains option code 10 in the approved filter-state probe
                - Apply Snapshot to SUB_MixedList
                    - The stored Snapshot filter choice resolves to Snapshot delivery type and returns Snapshot rows
        * <P2> Empty subscription list re-renders a newly created Snapshot with the correct type
            - Applies to: Library-SubscriptionList/consumption
            - Iterates: subscription-list-container-state = empty; Snapshot entry present
            - Risk refs: risk_44528ee4
            - Risk boundary: empty container versus Snapshot entry present
            - Typed oracle: membership — the new Snapshot replaces the empty container and joins list membership
                - As USR_EmptySubscriptionList, open the subscription list and confirm that it is empty
                    - Create a Snapshot subscription for RPT_SnapshotCapable and return to the list
                        - The empty container is replaced by the new subscription row
                        - The new row displays Snapshot rather than Email in its Type value

                - Submit null and invalid optional request values with a unique cross-system marker, then create a bounded representative volume
                    - Invalid or null data is rejected or normalized without contaminating stored state
                    - The marker reconciles across request, subscription, list, and delivery evidence with no missing or duplicate row
    - Backend and component behavior
        * <P0> CI contract suite preserves subscription requests across provider and consumer boundaries
            - Applies to: AdminREST-Subscription/authoring
            - Route: api
                - Run provider and consumer CI contracts for valid POST data, omitted optional notSendEmail, malformed values, and compatible legacy requests
                    - Valid and omitted requests return the documented status, preserve unchanged fields, and persist the expected suppression state
                    - Malformed requests are rejected without persistence and compatible clients retain prior behavior
                - Submit provider-accepted payloads to each consumer and inject one downstream rejection
                    - Accepted payloads retain schema and state; downstream rejection leaves no partial subscription or hidden delivery

- Error Handling / Recovery
    - Snapshot state persistence and editing
        * <P0> Notification setting persists through save, close, reopen, and execution
            - Applies to: Library-SubscriptionEditor/authoring
                - For each declared setting state, create or edit SUB_EmailBackedSnapshot with RPT_SnapshotCapable
                    - Save the state, close the editor, and reopen the same subscription
                        - The switch, subject, and note visibility match the saved state
                    - Execute the reopened subscription
                        - Snapshot and email outcomes match the reopened state rather than the earlier state
        * <P1> Existing Email-backed Snapshot opens with synchronized type, format, and notification state
            - Applies to: Library-SubscriptionEditor/authoring
                - Given an existing Email-backed Snapshot that can be edited in Library, open SUB_EmailBackedSnapshot with its valid recipient and multiple email formats
                    - The editor identifies Snapshot from either Snapshot format or Snapshot send-content behavior
                    - Snapshot type, Snapshot format, recipient, and notification fields match the stored subscription
                    - The saved Email-backed subscription is editable because it has a stored subscription identity and Email delivery
                - Switch Email to Snapshot and back, save each final state, and reopen
                    - Entering Snapshot selects Snapshot format and reports Email-backed delivery
                    - At the Snapshot format versus first available non-Snapshot format boundary, leaving Snapshot selects the first available non-Snapshot format
                    - Reopened type, format, recipients, and notification fields match the final selection
        * <P1> Snapshot transitions retain the correct recipient set and format initialization
            - Applies to: Library-SubscriptionEditor/authoring
                - Open a new subscription for RPT_SnapshotCapable with valid personal, File, and FTP destinations
                    - Select File and inspect the bound destination and first available format
                        - The File destination is retained and a valid format is initialized
                    - Select FTP and inspect the bound destination and first available format
                        - The FTP destination is retained and a valid format is initialized
                    - Select Email, then Snapshot
                        - Personal recipients are retained and Snapshot uses Email-backed delivery with Snapshot format
                        - The obsolete `notificationEnabled` field is absent after every delivery change
        * <P1> Snapshot-to-Email restoration preserves bursting configuration
            - Applies to: Library-Report/authoring
            - Risk refs: risk_3e29d9ec
            - Risk precondition: an editable Email subscription has bursting controls available
            - Risk coordinate: Library-Report/authoring
                - Given an editable subscription that can switch between Email and Snapshot, open SUB_BurstingEmail and record its valid bursting configuration
                    - Select Snapshot, inspect bursting controls, then return to Email across the Snapshot versus Email boundary
                        - Bursting controls are hidden only for Snapshot
                    - Return to Email and inspect the editor
                        - Bursting controls return with the prior valid configuration intact
                    - Save and reopen as Email
                        - The restored bursting configuration remains available

    - Controlled dependency recovery
        * <P1> Bounded faults recover without loss, duplication, deadlock, or hidden failure
            - Applies to: IServer-Delivery/execution
            - Route: manual
                - Inject bounded latency, failure, retry, restart, and queue pressure with unique markers
                    - No marker is lost or duplicated, no deadlock or hidden failure occurs, and normal processing resumes without manual repair

- Regression / Known Risks
    - Workstation subscription and report-editor regressions
        * <P1> Workstation Snapshot format transitions persist the final label and content type
            - Applies to: Workstation-SubscriptionMonitor/consumption
            - Risk refs: risk_821760b8
            - Risk precondition: Workstation Subscription Monitor contains an existing Library Snapshot subscription
            - Risk transition: open the subscription, save it, and reopen the monitor and editor
            - Risk boundary: Snapshot versus Email representation
            - Risk boundary: localized string present versus fallback
            - Typed oracle: render — monitor and editor render the final localized type and content state
                - Given an existing Library Snapshot visible in the Workstation editor and monitor, open SUB_EmailBackedSnapshot in LOC_Translated
                    - Switch Snapshot to Email, save, and reopen the monitor and editor
                        - The monitor initially shows the translated Snapshot label and shows Email after the switch
                        - The stored content form no longer retains Snapshot and uses the expected data form
                    - Switch back to Snapshot, save, and reopen
                        - Editor and monitor labels plus persisted content type match Snapshot after reopen
                        - Compared with LOC_Fallback, the translated locale shows localized text rather than a fallback label
        * <P2> Workstation History List notification option persists across reopen
            - Applies to: Workstation-SubscriptionMonitor/consumption
            - Iterates: history-list-workstation-notification-option = Send notification to user’s email
                - Open SUB_EmailBackedSnapshot in Workstation as USR_EmailPrivilege
                    - Select Send notification to user’s email and save
                        - The selected choice is shown again after reopening the subscription
        * <P1> Minimum report-editor viewport keeps the object browser visible and operable
            - Applies to: Library-Report/authoring
            - Risk refs: risk_a87b79f5
            - Risk precondition: the report editor object panel has been resized and saved
            - Risk transition: reopen the editor and resize the viewport across normal and minimum available heights
            - Risk boundary: reduced versus minimum viewport height
            - Typed oracle: persistence — the saved panel remains usable after reopen and viewport changes
                - Given report editor panels that have been resized and reopened, open RPT_ResizableEditor
                    - Shrink to the minimum supported viewport and resize the mixed panels through zero, short, and normal heights
                        - Across zero, short, and normal container heights, the object browser stays visible and scrollable at every supported height
                        - At minimum height, an object can be selected and added without the browser being truncated
    - Analytics and documentation readiness
        * <P2> Snapshot frontend interactions have recorded Pendo review evidence
            - Applies to: Library-SubscriptionEditor/authoring
                - Review the release analytics decision for opening Snapshot, changing notification, and saving
                    - A reviewer-approved mapping or explicit no-tracking decision is recorded for each interaction before release
                - Perform each mapped interaction in RPT_SnapshotCapable
                    - Any approved analytics record contains the intended interaction name and no recipient value
        * <P2> Product documentation explains standalone Snapshot and notification outcomes
            - Applies to: Library-SubscriptionEditor/authoring
                - Compare the DOC-832 release documentation with the Library editor using RPT_SnapshotCapable
                    - Documentation describes Snapshot as a separate visible type
                    - Documentation states that disabling notification still delivers the snapshot without email
                    - Privilege and mobile version limitations match the product behavior

    - Test effectiveness and exploratory evidence
        * <P1> Mutation gate rejects plausible defects in every changed subscription behavior
            - Applies to: IServer-Delivery/execution
            - Route: manual
                - In repository CI, mutate selector transitions, request normalization, suppression delivery, and client eligibility
                    - Every plausible mutant is killed by a linked test or blocks release; each survivor has owner and remediation
        * <P1> Time-boxed exploratory charter probes cross-cutting interruption and recovery risks
            - Applies to: Library-SubscriptionEditor/authoring; Android-SubscriptionEditor/authoring; iOS-SubscriptionEditor/authoring
                - Run a 60-minute owner-assigned charter covering interruption, concurrency, unusual navigation, privilege change, overlapping schedules, and recovery
                    - Capture timestamped evidence and stop conditions; classify each probe as pass, defect, blocked, or residual risk
    - Rollout controls and observability
        * <P0> Controlled rollout uses monitored canaries and a tested rollback trigger
            - Applies to: IServer-Delivery/execution
            - Route: manual
                - Enable an approved canary and monitor logs, metrics, traces, synthetic delivery, post-deploy smoke, and owner-approved thresholds
                    - Threshold breach triggers tested rollback and restores prior behavior

- Compatibility
    - Mobile version gating
        * <P1> Apple and Android preserve Snapshot state through create, edit, list, details, and filtering
            - Applies to: Android-SubscriptionEditor/authoring; Android-SubscriptionEditor/consumption; iOS-SubscriptionEditor/authoring; iOS-SubscriptionEditor/consumption
            - Risk refs: risk_7b34ac58; risk_2b06613e
            - Exercise supported-mobile-client values across Apple; Android
            - Risk precondition: a supported Android client is connected to a supported server pair and the user has email privilege
            - Risk precondition: a supported Apple mobile client opens Create Subscription for eligible content
            - Risk transition: select Snapshot, change notification state, save, then open list, details, and type filter
            - Risk boundary: Snapshot versus Email
            - Risk boundary: notification enabled versus disabled
            - Typed oracle: membership — saved Snapshot membership remains visible across create, edit, list, details, and filter
                - As an eligible Apple mobile user, open Snapshot creation with USR_EmailPrivilege and RPT_SnapshotCapable
                    - Select Snapshot, turn notification off, save, and reopen the saved subscription
                        - Snapshot remains selected and Note remains hidden after reopen
                        - The saved notification choice matches the editor state
                    - Open the subscription list, then tap a subscription row to open Subscription Details.
                        - The saved item is labeled Snapshot in every view
                    - Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices.
                        - Snapshot is available as a filter choice and returns the saved item
                        - Each labeled control is announced with a distinct accessible name
                - Given a supported Android client connected to ENV_Android2608 as USR_EmailPrivilege, create and edit a Snapshot subscription
                    - Save once with notification enabled and once with notification disabled
                        - The reopened editor shows the selected notification state
                        - The saved request state agrees with the visible switch
                - Open the subscription list, then tap a subscription row to open Subscription Details.
                    - Snapshot appears in create, list, details, and filter views
                - Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices.
                    - Email remains distinct from Snapshot in every view
        * <P0> Android I-Server and Web server downlevel or privilege boundaries keep notification unavailable
            - Applies to: Android-SubscriptionEditor/authoring
            - Iterates: android-server-version-gate = below 26.08
            - Iterates: android-server-pair-support = either server unsupported
            - Route: mobile
            - Risk refs: risk_64a1c2ae
            - Risk boundary: both servers supported versus either server unsupported
            - Risk precondition: the Android Snapshot editor is opened across iServer and Web server support combinations
            - Risk transition: evaluate the editor after connecting to each server-version pair and each email-privilege state
            - Risk boundary: email privilege present versus absent
                - With Android Snapshot creation available under configurable privilege and server versions, open ENV_AndroidBelow2608 as USR_EmailPrivilege
                    - Vary the two server versions plus privilege, then open Snapshot and toggle when offered
                        - At either server below 26.08 versus both at or above, the toggle appears only for a privileged user when both qualify
                        - At privilege on versus off, Note and the saved subscription state follow the visible control without stale values
                    - The established list label, type filter, and legacy note behavior remain available for the downlevel path
                - Open Snapshot creation in ENV_AndroidMismatch as USR_NoEmailPrivilege
                    - With privilege off, notification-related controls remain absent regardless of the server pair
        * <P0> Android jointly eligible servers bind toggle, note, and saved payload
            - Applies to: Android-SubscriptionEditor/authoring; Library-SubscriptionEditor/authoring; iOS-SubscriptionEditor/authoring
            - Iterates: android-server-version-gate = 26.08 or later
            - Iterates: android-server-pair-support = both iServer and Web server supported
            - Iterates: subscribe-to-email-privilege = absent; present
                - Open Snapshot creation in ENV_Android2608 as USR_EmailPrivilege
                    - When both servers are at or above 26.08, Email Notification and Note are visible
                    - Toggle switch to reveal or hide the visible Email Subject and Note controls.
                        - Disabling hides Note and saves a suppressed-email state
                        - Re-enabling restores Note and saves an email-enabled state
                - Open Snapshot creation in ENV_Android2608 as USR_NoEmailPrivilege
                    - Email Notification and Note are absent while Snapshot remains selectable and savable
                - Save and reopen the Snapshot
                    - No stale notification control or email note appears
                - Open Snapshot creation as USR_EmailPrivilege on each declared client
                    - The notification control is visible wherever the client and server version support it
                    - Selecting its enabled state exposes the applicable subject or note fields

        * <P0> Switching Android server pairs does not leave stale controls
            - Applies to: Android-SubscriptionEditor/authoring
                - In ENV_AndroidMismatch, open Snapshot with one server below 26.08, then reconnect with both servers eligible
                    - The toggle is absent for the mismatched pair and appears for the jointly eligible pair
                - Reconnect to a mismatched pair and reopen Snapshot
                    - The toggle and gated Note state disappear without retaining stale controls or stale saved payload
        * <P1> Creation, saving, and filtering responsibilities stay aligned <!-- createsubscriptionview subscriptionrequestbody subscriptionsortfilterhelper -->
            - Applies to: Android-SubscriptionEditor/authoring
                - Exercise Snapshot create and edit with USR_EmailPrivilege
                    - The visible form and saved notification state match the final switch choice
                - Inspect the sanitized saved subscription request
                    - The suppressed-email value matches the final visible switch state
                - Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices.
                    - Snapshot appears after Email and the chosen type filters Snapshot records
    - Content and legacy selector boundaries
        * <P1> Content defaults and locked delivery preserve Report, Dashboard, Document, and non-Email boundaries
            - Applies to: Library-Report/authoring
            - Iterates: history-list-content-type-library = Report; Dashboard; Document
            - Risk refs: risk_00a9f4f7
            - Risk transition: open the subscription editor and inspect the default type
            - Risk boundary: Report default versus deliberate Snapshot selection
                - As a user who starts a new subscription from Report, Dashboard, or Document content, open the editor for each declared value
                    - Use RPT_SnapshotCapable, DSH_SnapshotCapable, and DOC_SnapshotBoundary for the content-type default boundaries
                    - Report defaults to Email and an available non-Snapshot format
                    - Click/tap the Type dropdown to open type choices.
                        - Snapshot remains explicitly selectable
                - Open subscription creation from DSH_SnapshotCapable and compare the accepted equivalent path
                    - The Dashboard path retains its expected initial selection behavior
                    - Explicit Snapshot selection saves the same observable History List outcome as the Report representative
                - Open the subscription path for DOC_SnapshotBoundary
                    - Document follows its expected Snapshot path without inheriting the Report or Dashboard default
                - Given a Document or existing non-Email subscription opened for edit, open DOC_SnapshotBoundary and attempt to change delivery type
                    - Delivery-type controls remain locked and the stored Document type does not change
                - Open SUB_NonEmail and compare Document versus Report or Dashboard and Email versus non-Email
                    - Delivery-type controls remain locked and the stored non-Email type does not change
                - Compare with RPT_SnapshotCapable and DSH_SnapshotCapable
                    - Eligible Report and Dashboard creation paths retain selectable Email and Snapshot choices
        * <P1> FTP and File retain their shared privilege-gated selector behavior
            - Applies to: Library-SubscriptionEditor/authoring
            - Iterates: subscription-type-selector-options = FTP; File
            - Risk refs: risk_8a550d1a
            - Risk precondition: an eligible user opens the new-subscription type selector
            - Risk transition: inspect and select Email, Snapshot, FTP, and File in turn
            - Risk boundary: email privilege and FTP/File scheduling privileges
            - Typed oracle: negative-visibility — unavailable privilege-gated options remain absent
                - Open a new RPT_SnapshotCapable subscription as USR_LegacySchedulePrivileges
                    - Click/tap the Type dropdown to open type choices.
                        - FTP and File are enabled after Email and Snapshot
                - Repeat as USR_NoLegacySchedulePrivileges
                    - Click/tap the Type dropdown to open type choices.
                        - FTP and File remain visible but each is disabled by its corresponding missing privilege
                - Select Snapshot as USR_EmailPrivilege
                    - FTP and File privilege states do not change when Snapshot state changes
    - Legacy History List parity dimensions
        * <P1> Library, BI Web, Workstation, and Developer preserve confirmed History List paths and content matrices
            - Applies to: Developer-Report/authoring; Developer-Report/consumption; Workstation-Report/authoring
            - Iterates: history-list-platform-support = Library; Web; Workstation; Developer
            - Iterates: history-list-content-type-web = Report; Dashboard; Document; Dossier
            - Iterates: history-list-content-type-workstation = Report; Dashboard; Document; Intelligence Cube
            - Iterates: history-list-content-type-developer = Report; Dossier; Document
            - Risk refs: risk_ee85cc37; risk_06f26b51
            - Risk transition: author and consume the primary subscription behavior
            - Risk precondition: a Developer Report has a History List subscription available
            - Risk boundary: feature-enabled build
                - For the declared Library value, create a History List subscription from RPT_SnapshotCapable
                    - The subscription saves with the selected content and schedule
                - Open the generated result from the Library subscription list
                    - The result opens without an application error and shows the subscribed report content
                - Given a BI Web Report with a completed History List subscription, open the primary result on a feature-enabled build
                    - The report result opens without an application error
                    - The expected subscribed content is usable
                - Given a Workstation Report available in the native editor, author and save the primary History List behavior
                    - Authoring completes without an application error
                    - The saved subscription is available for the assigned native-route evidence check
                - Given a Developer Report with History List available, author and execute the primary subscription behavior
                    - Authoring completes without an application error
                    - The generated result opens and is consumable
                - For each declared value, create the confirmed History List subscription and open its result in BI Web
                    - The result matches the selected content type
                    - No declared content type is mislabeled or rejected as unsupported
                - For each declared value, author the confirmed History List subscription in Workstation
                    - The selected content type remains attached to the saved subscription
                    - Authoring completes without an application error
                - For each declared value, author and execute the confirmed History List subscription in Developer
                    - The generated result corresponds to the declared content type
                    - The result opens without an application error
        * <P2> Document serialization honors None and HTML boundaries
            - Applies to: Library-Document/consumption
            - Iterates: history-list-document-format-none-serialization = None; HTML
                - For each declared value, execute the same Document History List subscription with that serialization choice
                    - None preserves the evidenced unwrapped document result
                    - HTML produces the evidenced markup-form result
                    - Neither choice is silently substituted for the other
        * <P1> History List creation requires both declared privileges
            - Applies to: Library-SubscriptionEditor/authoring
            - Iterates: history-list-create-privileges = Use Distribution Services; Web Subscribe to History List
                - For each declared privilege, remove only that privilege from an otherwise eligible user and open subscription creation
                    - The History List create or switch path is unavailable
                - Restore both declared privileges and reopen subscription creation
                    - The eligible History List path becomes available
        * <P2> Legacy History List availability honors the 11.3.4 boundary
            - Applies to: Library-Report/consumption
            - Iterates: history-list-version-gate = 11.3.4
                - Evaluate the same History List result immediately below and at the declared version boundary
                    - The capability is unavailable below the supported boundary
                    - The result opens successfully at the supported boundary

    - Supported deployment families
        * <P1> Snapshot behavior is consistent under every supported deployment family
            - Applies to: IServer-Delivery/execution
            - Route: manual
            - Exercise deployment-family values across VMware; internal container; MEP on-premises; MCE VM; MCE container; CMC container; MCG Fed-RAMP
                - Establish representative identity, routed network, configuration, data, delivery, and reopen probes for each family
                    - Outcomes remain consistent; any family-specific failure names an owner and blocks closure

- Security
    - Privilege boundaries
    - Non-functional release evidence
        * <P0> Security, recovery, scalability, compliance, and accessibility gates have owners and evidence
            - Applies to: IServer-Delivery/execution
            - Route: manual
                - Reconcile owner-signed security, recovery, bounded scalability, compliance, and accessibility evidence
                    - Missing, failed, or unowned evidence blocks release; quantitative performance is N/A without a sourced threshold

- i18n
    - Client localization
        * <P2> Library, Android, and Apple notification labels preserve locale and upgrade boundaries
            - Applies to: Library-SubscriptionEditor/authoring; Library-SubscriptionList/consumption; Android-SubscriptionEditor/authoring; iOS-SubscriptionEditor/authoring; iOS-SubscriptionEditor/consumption
            - Risk refs: risk_9f20a113; risk_33103be7; risk_f2bf7ea4
            - Exercise localization-client values across Library; Android; Apple
            - Risk precondition: Android runs in a supported non-English locale
            - Risk boundary: compatibility and notification string states
            - Risk precondition: Apple mobile runs in a supported non-English locale
            - Risk transition: open Snapshot editor, list, details, and filter after the key-casing correction
            - Risk boundary: legacy key case versus corrected key case
            - Risk precondition: Library runs in a supported non-English locale
            - Risk transition: open the Snapshot type selector, notification settings, list, and filter
            - Risk boundary: new Snapshot and notification labels
                - With Library running in fallback and representative translated locales, switch locale and open Snapshot delivery settings using LOC_Fallback and LOC_Translated
                    - Click/tap the Type dropdown to open type choices.
                        - Snapshot and Email Notification display as localized user-interface text in each active locale
                    - Open the subscription list and its Type filter in each locale
                        - Snapshot labels the saved rows and the filter choice in the active locale
                    - At the fallback versus translated locale boundary, no untranslated placeholder or missing-key text is visible
                - With Android running in a representative translated locale, open Snapshot delivery settings after a locale change to LOC_Translated in ENV_Android2608
                    - Compare supported, unsupported, notification-on, and notification-off Snapshot states
                        - Email Notification displays from the Android locale resource whenever the control is eligible
                        - Unsupported and notification-off states show no stale notification text
                    - Across uppercase resource lookup across locales, no fallback placeholder or missing-key text is visible
                - With Apple mobile upgraded across the string-key correction, change locale and open Snapshot delivery settings with APP_ApplePreFix and APP_ApplePostFix in LOC_Translated
                    - The corrected build displays Email Notification in the active locale
                    - Open the subscription list, then tap a subscription row to open Subscription Details.
                        - Snapshot displays with corrected localized text in the list and details
                    - Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices.
                        - Snapshot displays with corrected localized text in the filter choices
                    - Across mixed-case old key versus uppercase corrected key, no raw or missing-key text appears after upgrade
        * <P2> Workstation Snapshot labels use the merged locale resource
            - Applies to: Workstation-SubscriptionMonitor/consumption
                - With merged Workstation strings installed, change locale and open the subscription editor or monitor in ENV_WorkstationMergedStrings and LOC_Translated
                    - Snapshot and notification labels display from the merged resource
                    - Across merged PR-16262 versus open duplicate PR-16260, the open duplicate is not required for the visible localized labels

        * <P1> Complete dialog-string inventory resolves in every shipped locale and fallback
            - Applies to: Library-SubscriptionEditor/authoring; Android-SubscriptionEditor/authoring; iOS-SubscriptionEditor/authoring; Workstation-SubscriptionMonitor/consumption
                - Reconcile every affected active catalog key and reject hardcoded user-facing strings
                    - Every shipped locale and fallback renders all create, edit, list, detail, filter, notification, disabled, compatibility, and error states

- Accessibility
    - Snapshot subscription accessibility
        * <P2> Snapshot controls remain operable and distinctly announced
            - Applies to: Library-SubscriptionEditor/authoring; Android-SubscriptionEditor/authoring; iOS-SubscriptionEditor/authoring
                - Navigate through the type selector, notification switch, subject, note, and save controls without relying on pointer input
                    - Focus order follows the visible form order and every control has a distinct accessible name
                - Change the notification state and review the updated form with assistive reading enabled
                    - The subject and note visibility change is announced without moving focus to an unrelated control

- Performance / Resilience
    - Snapshot editor responsiveness
        * <P2> Snapshot editor remains responsive through save and reopen
            - Applies to: Library-SubscriptionEditor/authoring
                - Create a Snapshot with valid recipients, bookmark, schedule, subject, and note, then save and reopen it
                    - The editor shows progress without a stall or blank state and restores the saved fields when reopening completes
                - Change the notification state and save again
                    - The visible state settles to the saved choice without duplicate controls or an unresponsive editor

                - Record quantitative performance acceptance as N/A because no source defines a threshold
                    - Functional responsiveness remains executable without an invented numerical gate
- Out of Scope / Assumptions
    - Evidence-bounded exclusions
        * <P3> Unconfirmed legacy variants remain outside the executable plan
            - Applies to: Library-SubscriptionList/consumption
                - Review the Explicit Exclusions table before executing the grouped plan
                    - Every unconfirmed legacy variant remains recorded with its evidence limitation
                    - The covered duplicate string change remains tied to its named surviving scenario

    - Release evidence governance
        * <P0> Release evidence record reconciles results, defects, waivers, residual risks, owners, and sign-off
            - Applies to: IServer-Delivery/execution
            - Route: manual
                - Reconcile scenario and route status, evidence refs, defect and waiver disposition, residual-risk owner, mitigation, monitoring, rollback, and sign-off
                    - Every route is terminal and every exception has accountable approval
        * <P0> Final go or no-go record binds checkpoint evidence to accountable sign-off
            - Applies to: IServer-Delivery/execution
            - Route: manual
                - Review blockers, accepted risks, mitigations, monitoring thresholds, rollback, and execution evidence
                    - Engineering, QA, and feature owner sign only when every gate is terminal

- Platform
    * Workstation
    * iOS
    * Android

- Upgrade
    * pre26.08 to 26.08

- UI Responsive
    * Mobile View
    * Tablet View

- Pendo
    * Analytics Tracking Verification

## Cross-Functional Coverage Audit

Patterns evaluated: 0

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Snapshot notification golden journeys | [happy-path] [AC2,AC3,AC4,AC7] Snapshot notification states complete with the expected Snapshot and email outcomes | [interruption] Snapshot transition reports Email-backed delivery and removes obsolete notification state | [error-recovery] Bounded dependency faults recover without lost or duplicate Snapshot delivery | jira_issue_BCIN-8194.md §AC2–§AC4, §AC7 | synthesis journey — completion, interruption, and recovery |
| Protected suppression routes | Admin REST persists and forwards Snapshot email suppression without changing other delivery types → I-Server generates Snapshot results for both notification states and suppresses only the disabled email → BI Web executes a saved no-email Snapshot and omits only its notification | [interruption] Snapshot transition reports Email-backed delivery and removes obsolete notification state | [error-recovery] Bounded dependency faults recover without lost or duplicate Snapshot delivery | github_traceability_BCIN-8194.md | synthesis journey — protected routes remain independently observable |
| Privilege and mobile lifecycle | [AC1] [AC5] Library selector and Apple restricted states preserve Snapshot while applying email privilege controls → Apple and Android preserve Snapshot state through create, edit, list, details, and filtering | Android I-Server and Web server downlevel or privilege boundaries keep notification unavailable | Android jointly eligible servers bind toggle, note, and saved payload | jira_issue_BCIN-8194.md §AC1, §AC5, §AC7 | synthesis journey — privilege and eligibility boundaries |
| Create Snapshot with notification | [happy-path] [AC2,AC3,AC4,AC7] Snapshot notification states complete with the expected Snapshot and email outcomes | — | — | jira_issue_BCIN-8194.md §AC2–§AC4 | non-applicable interruption and recovery — completed delivery is atomic |
| Discover Snapshot subscriptions | [AC6] Existing and new Snapshot rows and details display Snapshot instead of Email → [AC8] Mobile lists and Snapshot filters distinguish Snapshot from Email | — | Email filter remains the comparison baseline | jira_issue_BCIN-8194.md §AC6, §AC8 | synthesis journey — filter recovery is evidence-backed |
| Preserve Snapshot through edit | Existing Email-backed Snapshot opens with synchronized type, format, and notification state → Snapshot-to-Email restoration preserves bursting configuration | [interruption] Snapshot transition reports Email-backed delivery and removes obsolete notification state | Notification setting persists through save, close, reopen, and execution | design_contracts_BCIN-8194.md CT37 | synthesis journey — edit restoration is independently evidenced |
| Execute suppression across persistence and delivery | Admin REST persists and forwards Snapshot email suppression without changing other delivery types → I-Server generates Snapshot results for both notification states and suppresses only the disabled email → BI Web executes a saved no-email Snapshot and omits only its notification | [interruption] Snapshot transition reports Email-backed delivery and removes obsolete notification state | [error-recovery] Bounded dependency faults recover without lost or duplicate Snapshot delivery | github_traceability_BCIN-8194.md | synthesis journey — protected execution routes |

## Explicit Exclusions

| Coverage Item | Disposition | Reason |
| --- | --- | --- |
| history-list-platform-support:Library Mobile (iOS) | unconfirmed | The capability article lists this legacy History List value without a confirmed receipt; current Apple mobile coverage is based on direct BCIN-8194 evidence instead. |
| history-list-web-my-subscriptions-grouping:dedicated History List section | unconfirmed | The capability article provides no confirmed receipt for a dedicated grouping, so the plan tests the evidenced subscription list and filter behavior only. |
| PR-16260 open duplicate string change | covered-by: Workstation Snapshot labels use the merged locale resource | The merged PR-16262 is the authoritative visible-resource path. |
