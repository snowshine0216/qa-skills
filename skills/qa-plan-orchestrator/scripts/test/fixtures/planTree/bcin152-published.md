- Core Functional Flows
    - Create derived elements of element lists
        * <P0> Saving a list derived element from the Report objects panel keeps the group after reopen
    - Create derived elements of calculations
        * <P1> Building a calculation from an element, a constant, and a derived element
    - Create derived elements of filters
        * <P0> Saving a sibling filter keeps concrete elements separate from consolidation elements
    - Mix list, calculation, and filter
        * <P0> Saving the report persists the derived element with the report definition
    - Save a standalone derived element
        * <P1> Saving the derived element with Save As stores a standalone object
    - Open and link a standalone derived element
        * <P1> Inserting an existing standalone derived element onto a Library report
    - Update format
        * <P1> Formatting a pending list includes that format on the created element
    - Update properties
        * <P1> Showing one consolidated row and expanded member rows
    - Unlink derived elements
        * <P1> Clearing derived elements from the attribute menu removes them from this report
    - Custom sort
        * <P1> Creating a custom sort from the derived element editor matches that attribute order
    - Derived element context menu
        * <P1> Opening Derived Elements from the Report objects panel on an executed report
- X-Func
    - Authoring and consumption cross-functions
        * <P1> Design mode and consumption each show their derived element cross-functions
    - Drill, page-by, and view filter
        * <P1> Drilling a group limits the next report to the group members
    - Prompt and security filter
        * <P1> Prompt behavior stays in effect when a derived element is on the report
    - Export and mobile display
        * <P1> Exporting a grid-only derived element group keeps the on-screen group in the file
    - Grid attribute menu
        * <P1> Using the grid attribute menu on a derived element
- Error Handling / Recovery
    - Rejected writes
        * <P1> Rejecting a derived element when a required identifier is missing [negative]
- Regression / Known Risks
    - Change-impact checks
        * <P1> Reading each saved derived element back from the report after the dialog edit
    - Known gaps
        * <P1> Keeping dashboard groups separate from this report derived element
- Compatibility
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
