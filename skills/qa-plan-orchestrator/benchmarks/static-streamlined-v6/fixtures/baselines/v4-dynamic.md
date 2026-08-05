Feature QA Plan (BCIN-8194)

## Pre-Requisites

### Test Objects

| Name | Shape | Purpose |
| --- | --- | --- |
| `SNAP_DASHBOARD` | Library dashboard/dossier with stable, prompt-free rendered content | Snapshot creation, execution, and cross-client comparison |
| `SNAP_REPORT` | Grid report with Excel output, bursting-capable configuration, and enough objects to scroll the subscription object browser | Report defaults, bursting, and layout regression |
| `SNAP_DOCUMENT` | Document with an existing supported non-Snapshot subscription | Locked-type regression control |

### Seeded Subscriptions

| Name | Shape | Purpose |
| --- | --- | --- |
| `EMAIL_EXISTING` | Email subscription for `SNAP_DASHBOARD` with recipients, Subject, Note, and known schedule | Email→Snapshot transition |
| `SNAPSHOT_EMAIL_ON` | Snapshot subscription with Email Notification enabled | Read normalization, execution, and on→off edit |
| `SNAPSHOT_EMAIL_OFF` | Snapshot subscription with Email Notification disabled | Suppression persistence and off→on edit |
| `REPORT_EMAIL_EXISTING` | Report subscription using Email and Excel | Report regression control |

### Test Users

| Name | Profile |
| --- | --- |
| `snapshot_full` | Has History List and Subscribe-to-email privileges |
| `snapshot_no_email` | Has History List capability but lacks Subscribe-to-email privilege |
| `snapshot_no_history` | Lacks the History List capability required for Snapshot |

### Environments and Observability

| Requirement | Purpose |
| --- | --- |
| Supported desktop Library/Web and Workstation deployment | Primary create/edit/list/filter and mapping paths |
| Android and iOS clients against supported 26.08 deployment | Supported mobile paths |
| Android combinations with each iServer/Web-server side supported and unsupported; iOS unsupported-server case | Capability boundaries and legacy behavior |
| Controllable mailbox or delivery sink plus History List access | Distinguishes suppressed email from failed snapshot execution |
| REST read/write access and request capture or equivalent server logs | Wire format, tri-state, and persistence oracles |
| Representative non-English locales, iOS accessibility inspection, and affected desktop viewport scales | Localization, accessibility, and layout checks |
| Customer-facing documentation build associated with DOC-832 | Documentation accuracy check |

<!-- Frozen evidence boundary: 494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0. -->

- EndToEnd
    * Snapshot creation and delivery <P0>
        - Create and execute Snapshot with Email Notification enabled
            - Sign in to desktop Library as `snapshot_full` and start a subscription for `SNAP_DASHBOARD`
                - Snapshot appears as a distinct type, separate from Email
            - Select Snapshot and retain the default notification state
                - Email Notification defaults on
                - Recipient, Subject, and Note controls are visible and usable
            - Save and execute
                - Request capture shows Email delivery mode with Snapshot content rather than a new delivery mode
                - The generated snapshot appears in History List
                - The configured recipient receives the expected email and snapshot content
            - Reopen the saved item
                - List, details, and editor identify it as Snapshot
            <!-- Covers O-001, O-002; RISK-001, RISK-002, RISK-006. Sources: Jira AC1/AC2/AC4/AC6; Confluence; desktop Figma frames; PR-23849, PR-33402, PR-12863. -->
        - Create and execute Snapshot with Email Notification disabled
            - Turn Email Notification off
                - Subject and Note are hidden while recipients and schedule remain intact
            - Save and execute
                - Request capture includes `delivery.email.notSendEmail=true`
                - No email is delivered
                - The schedule completes and the snapshot appears in History List
            - Reopen, turn notification on, save, and execute again
                - Subject and Note return
                - Suppression is cleared and email delivery resumes without changing Snapshot identity
            <!-- Covers O-003; RISK-002, RISK-003. Sources: Jira AC3/AC4; Confluence; desktop Figma on/off frames; PR-11062, PR-12863, PR-33402. -->

    * Privilege enforcement <P0>
        - Create Snapshot as a user without Subscribe-to-email privilege
            - Sign in as `snapshot_no_email` and open the type selector
                - Email is absent and Snapshot remains available
            - Select Snapshot
                - Email Notification, Subject, and Note are absent
            - Save and execute
                - Creation succeeds without email privilege
                - No email is delivered, while the snapshot is generated in History List
            <!-- Covers O-005; RISK-004. Sources: Jira AC5; PR-23871, PR-3814, PR-2984; reviewed wiki History List capability context. -->
        - Reject Snapshot creation without required History List capability
            - Sign in as `snapshot_no_history` and inspect the supported creation surfaces
                - Snapshot is unavailable according to the established capability gate
            - Attempt the equivalent direct request where permitted by the test environment
                - Authorization cannot be bypassed to create an accessible Snapshot subscription
            <!-- Covers O-005; RISK-004. Sources: Jira privilege model; Web/mobile privilege patches; wiki is corroborative only. -->
        - Keep full-privilege notification choices independent
            - As `snapshot_full`, create one on-state and one off-state Snapshot
            - Execute both in the same observation window
                - Both generate snapshots
                - Only the on-state subscription sends email
            <!-- Covers O-002, O-003, O-005; RISK-002, RISK-004. -->

    * Email and Snapshot transitions <P1>
        - Convert an existing Email subscription to Snapshot
            - Edit `EMAIL_EXISTING` and choose Snapshot
                - Snapshot format is forced
                - Compatible recipients and schedule values are preserved
            - Save, list, reopen, and execute
                - The item displays as Snapshot on read surfaces
                - The persisted request retains Email-mode Snapshot transport
                - Delivery follows the selected notification state
            <!-- Covers O-006; RISK-001, RISK-005. Sources: Confluence transition contract; PR-23849, PR-1900. -->
        - Convert an existing Snapshot subscription to Email
            - Edit `SNAPSHOT_EMAIL_ON` and choose Email
                - A non-Snapshot Email format is selected
                - Compatible recipients and schedule values are preserved
            - Save, list, reopen, and execute
                - The item remains Email and does not normalize back to Snapshot
                - Delivery uses the chosen non-Snapshot format
            <!-- Covers O-006; RISK-005. Sources: Confluence; PR-23849, PR-1900. -->

    * Cross-client persistence <P1>
        - Create on desktop and consume on Android, iOS, and Workstation
            - Create notification-on and notification-off Snapshot subscriptions on desktop
            - Open both on every supported client
                - Each client identifies Snapshot consistently
                - Recipients, schedule, and notification state agree wherever exposed
            - Edit a compatible field on one client and reopen on the others
                - The update persists without changing type or suppression state
            <!-- Covers O-007, O-013; RISK-006, RISK-009. Sources: Jira platform scope; Figma list/detail frames; PR-1900, PR-3812, PR-2964. -->
        - Create on Android and iOS and consume on desktop
            - Create both notification states on each supported mobile client
            - Reopen and execute the resulting items on desktop
                - All list and edit as Snapshot
                - Email and History List outcomes match the mobile-saved state
            <!-- Covers O-007, O-011, O-012, O-013; RISK-006, RISK-008, RISK-009. -->

    * REST-to-engine behavior <P0>
        - Prove UI identity, wire identity, and email-only suppression together
            - Create Snapshot through REST using `mode=EMAIL`, `sendContentAs=library_snapshot`, and `notSendEmail=true`
                - A read returns the qualifying persisted combination and suppression state
            - Execute while observing schedule, History List, and mailbox
                - Only the email-delivery auxiliary path is suppressed
                - Snapshot generation and History List publication complete
            - Open the subscription in desktop Library
                - The UI normalizes the item to Snapshot
            <!-- Covers O-003, O-004; RISK-001, RISK-002, RISK-003. Sources: Confluence API contract; PR-11062, PR-12863, PR-23849. -->

- Functional
    * Desktop editor and visible states <P1>
        - Match the Snapshot type menu and notification-on design
            - Open subscription creation for `SNAP_DASHBOARD` and select Snapshot
                - Type-menu placement, Snapshot label, notification default, and visible fields match the frozen desktop frames
                - Snapshot is not presented merely as an Email format
            <!-- Covers O-001; RISK-001, RISK-006. Sources: Jira, Confluence, Figma, PR-23849. -->
        - Match notification-off and restored field states
            - Toggle notification off and on repeatedly before saving
                - Subject and Note hide only while off and return while on
                - Recipients, schedule, and visible Snapshot type do not reset
            - Save the final state and reopen
                - The persisted state matches the last saved selection
            <!-- Covers O-003; RISK-003, RISK-006. Sources: desktop Figma frames; Confluence; PR-33402. -->

    * REST tri-state and applicability <P0>
        - Set suppression with explicit true
            - Create or update a qualifying Snapshot with `delivery.email.notSendEmail=true`
                - The instance stores `NotSendEmail` with exact supported casing
                - A read returns the suppressed state
            <!-- Covers O-004; RISK-003. Source: PR-11062. -->
        - Clear suppression with explicit false
            - Update `SNAPSHOT_EMAIL_OFF` with `delivery.email.notSendEmail=false`
                - The stored true value is cleared
                - Subsequent valid execution can send email
            <!-- Covers O-004; RISK-003. Sources: PR-11062, PR-12863. -->
        - Preserve state when the field is omitted
            - Update an unrelated property of `SNAPSHOT_EMAIL_OFF` without `notSendEmail`
                - Suppression remains true
            - Repeat for `SNAPSHOT_EMAIL_ON`
                - The unsuppressed state remains unchanged
            <!-- Covers O-004; RISK-003. Source: PR-11062. -->
        - Confine suppression to the Snapshot combination
            - Send the field with ordinary Email and representative non-Email modes
                - Those subscriptions do not become Snapshot or inherit Snapshot-only delivery semantics
            <!-- Covers O-004; RISK-003, RISK-010. Sources: PR-11062; Confluence UI/wire distinction. -->

    * List, details, filter, search, and actions <P1>
        - Round-trip Snapshot identity across desktop read and action surfaces
            - Locate on-state and off-state Snapshot items in list, details, search, and edit
                - Each is labeled Snapshot with its saved state intact
            - Exercise each supported row/action-menu operation
                - The operation completes without reclassifying or corrupting the subscription
            <!-- Covers O-007; RISK-006. Sources: Jira AC6; desktop Figma list/edit frames; PR-23849. -->
        - Filter by Snapshot without misclassifying legacy types
            - Apply the Snapshot filter on desktop, Android, and iOS
                - Snapshot items are included and ordinary Email/non-Email items are excluded
            - Clear the filter and open a non-Snapshot Email item
                - Legacy items return with correct labels and no Snapshot-only state
            <!-- Covers O-007; RISK-006, RISK-009. Sources: desktop/mobile Figma filter frames; PR-23849, PR-3812, PR-2964. -->

    * Report and unrelated-type regressions <P1>
        - Retain Report Email and Excel defaults
            - Start a subscription for `SNAP_REPORT`
                - Email is the default type and Excel is the default format
            - Save and reopen without selecting Snapshot
                - The Report subscription remains Email/Excel
            <!-- Covers O-008; RISK-010. Sources: Jira BCIN-9138; PR-23950. -->
        - Hide bursting for deliberately selected Report Snapshot
            - Choose Snapshot for `SNAP_REPORT` where supported
                - Bursting controls are absent and cannot leave stale request data
            - Return to Email
                - Controls reappear only when valid for that Email configuration
            <!-- Covers O-008; RISK-010. Source: PR-23969. -->
        - Keep Document, File, FTP, and other types isolated
            - Edit `SNAP_DOCUMENT` and representative File/FTP subscriptions
                - Unsupported delivery-type controls remain locked
                - Snapshot-only fields are not displayed or serialized
            - Save an unrelated permitted change
                - Original delivery types remain unchanged
            <!-- Covers O-006, O-008; RISK-005, RISK-010. Sources: Confluence; reviewed wiki collapse decisions. File→FTP equivalence was rejected and Document remains distinct. -->

    * Report editor object-browser layout <P1>
        - Keep all Report objects reachable at affected viewport boundaries
            - Open subscription create/edit for `SNAP_REPORT` at the affected viewport and representative scaling
            - Scroll through and select objects near the bottom of the browser
                - The object browser is not vertically truncated
                - Selection, surrounding panels, navigation, and Save remain usable
            <!-- Covers O-009; RISK-011. Source: Jira BCIN-9165. -->

    * Android supported behavior <P1>
        - Create and edit notification-on Snapshot
            - On a fully supported deployment, create Snapshot as `snapshot_full`
                - Controls and Note placement match the frozen Android on-state frame
            - Save, list, filter, reopen, edit, and execute
                - Snapshot identity and on-state persist
                - Snapshot generation and email delivery succeed
            <!-- Covers O-007, O-011; RISK-006, RISK-009. Sources: Android Figma; PR-3812, PR-3813, PR-3814. -->
        - Create and edit notification-off Snapshot
            - Turn Email Notification off
                - Note and other email-dependent inputs follow the designed hidden state
            - Save, reopen, and execute
                - Snapshot identity and off-state persist
                - Snapshot is generated without email
            <!-- Covers O-003, O-011; RISK-002, RISK-006. Sources: Android Figma; PR-3812, PR-3813. -->
        - Apply Android's no-email-privilege state
            - Sign in as `snapshot_no_email` on a supported deployment
                - Snapshot remains creatable and notification controls are unavailable
            - Save and execute
                - Effective request suppresses email and History List receives the snapshot
            <!-- Covers O-005, O-011; RISK-004. Sources: Jira AC5; PR-3814. -->

    * Android server-version matrix <P1>
        - Enable notification behavior only when both dependencies pass
            - Test supported iServer with supported Web server
                - The notification behavior is available and the supported field is sent
            - Test supported iServer with unsupported Web server, unsupported iServer with supported Web server, and both unsupported
                - One passing dependency never enables the feature alone
                - No unsupported `notSendEmail` field is sent
                - Existing legacy subscription behavior remains functional
            <!-- Covers O-011; RISK-007, RISK-014. Sources: Confluence 26.08 boundary; PR-3814. -->

    * iOS supported state and privilege behavior <P1>
        - Create both notification states on iOS
            - On a supported deployment, create on-state and off-state Snapshot as `snapshot_full`
                - Editor controls match the frozen iOS state frames
            - Save, list, inspect details, filter, and execute both
                - Snapshot identity and state persist
                - On sends email; off does not; both generate snapshots
            <!-- Covers O-003, O-007, O-012; RISK-002, RISK-006, RISK-008. Sources: iOS Figma; PR-2964, PR-2972. -->
        - Keep Cancel non-persistent and Save persistent
            - Open the on-state item, turn notification off, and Cancel
                - Reopening shows notification still on
            - Open the off-state item, turn notification on, and Cancel
                - Reopening shows notification still off
            - Repeat both edits using Save
                - Each saved state persists as selected
            <!-- Covers O-012; RISK-008. Source: PR-2984. -->
        - Apply iOS no-email privilege safely
            - Sign in as `snapshot_no_email`
                - Snapshot remains available without an actionable email toggle
            - Save and execute
                - Email is prevented and snapshot output is retained
            <!-- Covers O-005, O-012; RISK-004, RISK-008. Sources: Jira AC5; PR-2984. -->

    * iOS unsupported-server behavior <P1>
        - Avoid unsupported request state and data corruption
            - Open existing Snapshot and legacy subscriptions against an unsupported server
                - The new request field is not sent
                - Editor uses the implemented hidden, legacy, or read-only state
            - Reconnect to a supported server and reopen the same items
                - Original type and notification state remain intact
            <!-- Covers O-012; RISK-008, RISK-014. Sources: PR-2964, PR-2972, PR-2984. No unshown iOS visual details are inferred from Confluence. -->

    * Workstation mapping <P1>
        - Create, monitor, edit, and reopen Snapshot in Workstation
            - Create or open a supported Snapshot subscription
                - Workstation presents Snapshot as the visible type
            - Inspect its monitor/request representation and reopen it
                - It maps to Email-mode Snapshot transport
                - It continues to list and edit as Snapshot with preserved state
            <!-- Covers O-013; RISK-001, RISK-009. Sources: Confluence; PR-1900. -->

    * Customer-facing documentation <P2>
        - Document standalone Snapshot and optional notification behavior
            - Review documentation delivered for desktop and supported mobile clients
                - Snapshot is described as its own selectable type, not only as an Email format
                - Email Notification is described as enabled by default
                - Notification-off guidance states that Subject/Note hide and the snapshot is generated without email
            - Review privilege and compatibility guidance
                - No-email-privilege users are described as able to use Snapshot without the notification control
                - Mobile behavior is bounded to supported releases and does not imply incompatible server support
            - Compare labels and images with the frozen product designs
                - Snapshot, Email Notification, Subject, and Note terminology is current across desktop, Android, and iOS
                - Obsolete format-only guidance is absent
            <!-- Covers O-010; RISK-013. Sources: Jira DOC-832 and BCIN-8194; Confluence; frozen Figma frames; client/localization GitHub patches; wiki corroborative only; XF reservoir empty. -->

- XFunc
    * Localization and accessibility <P2>
        - Validate localized Snapshot strings across clients
            - Exercise creation, list, detail, edit, and filter in representative non-English locales
                - Labels are translated, consistently cased, not truncated, and never replaced by raw keys
                - UI terminology remains Snapshot rather than exposing the Email wire implementation
            <!-- Covers O-013; RISK-012. Sources: PR-16224, PR-16244, PR-16262, PR-16279; Figma layout context. -->
        - Operate the iOS editor and list with assistive technology
            - Navigate type, notification control, conditional fields, list/detail rows, and filter
                - Controls expose accurate accessible names, values, states, and focus order
                - Subject and Note are absent from the accessibility tree while hidden
            - Toggle notification and revisit the updated UI
                - Accessibility state updates without stale or duplicate elements
            <!-- Covers O-012, O-013; RISK-012. Source: PR-2964. Empty XF evidence is not treated as an accessibility waiver. -->

    * Compatibility and deployment consistency <P2>
        - Prevent partial deployments from creating incompatible writable state
            - Exercise available supported, mixed, and legacy client/server combinations
                - New fields are sent only when the documented capability gate passes
                - Existing subscriptions remain readable and executable when the capability is unavailable
            - Compare exposed state across deployed surfaces
                - No surface presents Snapshot as safely writable when its saved combination cannot be preserved
            <!-- Covers O-011, O-012, O-013; RISK-007, RISK-008, RISK-014. Sources: Confluence deployment notes; PR-3814, PR-2964, PR-2972. The unnamed feature flag is not invented. -->

    * Delivery observability and isolation <P2>
        - Prove suppressed email is not failed execution
            - Execute notification-off Snapshot while collecting request, schedule, History List, and mail-sink evidence
                - Positive evidence proves successful snapshot generation
                - Negative evidence proves only email delivery was suppressed
                - Recipient, Subject, and Note data is not emitted through the suppressed path
            <!-- Covers O-003; RISK-002, RISK-003. Sources: Jira; PR-12863. XF supplied no additional operability pattern. -->
        - Preserve unrelated execution behavior
            - Execute on-state Snapshot, off-state Snapshot, ordinary Email, Report Email, and Document/non-Email controls in one observation window
                - Each follows only its configured delivery behavior
                - Snapshot suppression does not leak into another subscription
            <!-- Covers O-002, O-003, O-008; RISK-002, RISK-010. Sources: PR-12863, PR-23950; reviewed wiki collapse boundaries. No numeric load/NFR target is asserted. -->

<!-- Obligation coverage: O-001 desktop type/default; O-002 notification-on; O-003 notification-off; O-004 REST tri-state; O-005 privilege; O-006 transitions/type isolation; O-007 list/detail/filter/actions; O-008 Report/unrelated regressions; O-009 Report layout; O-010 documentation; O-011 Android; O-012 iOS; O-013 Workstation/cross-client/localization/accessibility. -->

<!-- Risk coverage: RISK-001 UI/wire; RISK-002 suppression scope; RISK-003 tri-state; RISK-004 privileges; RISK-005 transitions; RISK-006 read/filter identity; RISK-007 Android versions; RISK-008 iOS state/version; RISK-009 cross-client/Workstation; RISK-010 Report/unrelated types; RISK-011 layout; RISK-012 localization/accessibility; RISK-013 documentation; RISK-014 partial deployment. Every risk has at least one executable scenario above. -->

<!-- Evidence-family accounting: Jira requirements, linked work, DOC-832, BCIN-9138, and BCIN-9165; Confluence UI/wire/edit/deployment design; twelve frozen Figma desktop/Android/iOS frames plus metadata/manifest; eighteen GitHub implementation patches plus summary/traceability/index; three reviewed but untrusted wiki articles; empty XF audit/summary/keyword-bag evidence with zero injected scenarios. -->
