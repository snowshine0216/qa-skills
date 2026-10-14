- EndToEnd
    - Library report authoring
        * <P0> Saving a list derived element from the Report objects panel keeps the group after reopen
- Core Functional Flows
    - Report save and reopen
        * <P0> Saving a second list appends it before All Other and keeps the first list
    - Dialog editing
        * <P1> Opening the dialog selects the first real row and pins All Other last
    - Grid results
        * <P1> Drilling a group limits the next report to the group members
    - Workstation authoring
        * <P0> Saving a list derived element in Workstation report authoring keeps the group after reopen
    - Clarification coverings
        * <P1> Exporting a grid-only derived element group keeps the on-screen group in the file
- Error Handling / Recovery
    - Rejected writes
        * <P1> Rejecting a derived element when a required identifier is missing [negative]
- Regression / Known Risks
    - Change-impact checks
        * <P1> Reading each saved derived element back from the report after the dialog edit
    - Known gaps
        * <P1> Marking a multi-condition filter unsupported leaves it unapplied
- Compatibility
    - Web and Library
        * <P1> Displaying a Web-authored derived element in the Library report editor
    - Version boundary
        * <P2> Checking the unmerged editor against m2021 before save and reopen
- Security
    - Session boundary
        * <P1> Rejecting a derived element save when the report session is missing
- i18n
    - Locale labels
        * <P1> Switching the Library locale to zh-CN shows the derived element labels
- Accessibility
    - Dialog controls
        * <P1> Moving through the derived element dialog with the keyboard
- Performance / Resilience
    - Large lists
        * <P1> Opening the dialog on a large attribute list truncates instead of hanging
- Out of Scope / Assumptions
    - Capability article capability-matrix-developer-derived-elements-c724994d is an UNREVIEWED draft (status: draft). Review knowledge/domain/capability-matrix-developer-derived-elements-c724994d.md. Promote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature BCIN-152 --slug capability-matrix-developer-derived-elements-c724994d. Demote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature BCIN-152 --slug capability-matrix-developer-derived-elements-c724994d.
    - Exclusions
        * <P2> Leaving coordinates outside this report editor
- Platform
    * Workstation
    * iOS
    * Android
    - Workstation and mobile
        * <P1> Showing a saved derived element on iOS and Android after the report is saved
- Upgrade
    - In-scope deployments
        * <P1> Running save and reopen on MCE AWS VM and MCE Azure VM
- UI Responsive
    * Mobile View
    * Tablet View
    - Dialog viewport
        * <P1> Keeping the derived element dialog inside the viewport while the list scrolls
- Pendo
    * Analytics Tracking Verification
    - No tracking
        * <P2> Leaving derived element names out of analytics
- Core Functional Flows
    - Recorded behavior checks
        * <P1> Keeping old and new derived elements available on the same report
