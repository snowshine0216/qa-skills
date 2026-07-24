# Feature QA Plan (BCIN-8171)

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8171 |
| Target Release | 26.08 |
| Feature Summary | Object information in the Library Report object browser |
| Replay Role | Post-enhancement frozen replay, trial 2 |

## Pre-Requisites

### Test Reports and Folders

| Fixture | Purpose |
| --- | --- |
| RPT_ObjectBrowserMixed26 | Report whose browser exposes prompt, Python query, MDX, attribute, and metric objects |
| RPT_SAPHierarchyGate26 | SAP-backed report with sibling hierarchies |
| FLD_ObjectBrowserEmpty26 | Empty folder for Tree/Flat transition checks |
| FLD_ObjectBrowserNested26 | Nested folders and attribute children with enough rows to sort |
| RPT_DayFilterMidnight26 | Day attribute with a DateTime element at 00:00 |

### Test Users

| Fixture | Purpose |
| --- | --- |
| USR_ReportAuthor26 | Library report author with browse and filter permissions |

## Common Setup

### CS-1
    - Sign in as USR_ReportAuthor26 and open RPT_ObjectBrowserMixed26 in Library report authoring
### CS-2
    - Sign in as USR_ReportAuthor26 and open FLD_ObjectBrowserNested26 in the Library Report object browser

- EndToEnd
    - Object-browser journeys
        * <P1> [happy-path] Browse object information, choose a day element, apply the filter, and execute
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: filter-value-type = DateTime; Date
            - Risk refs: risk_2278db90; risk_9ad4f711
                - Open RPT_DayFilterMidnight26 and browse the day attribute in the object browser
                    - Select the day element whose DateTime has a midnight 00:00 zero time component and add to filter
                        - Apply the report filter and execute the report
                            - The report runs with the intended date time value and without error; the zero-falsy boundary is not replaced
        * <P1> [interruption] Returning from attribute children restores the prior parent sort
            - Applies to: Library-Report/authoring
            - Risk refs: risk_74838cb2
                - From Common Setup CS-2, sort the parent object grid and navigate into attribute children
                    - Return to parent and inspect the grid
                        - The previous sort is restored and the parent sort order is preserved
        * <P1> [error-recovery] Search then switch folder in the popup tree without an application error
            - Applies to: Library-Report/authoring
            - Risk refs: risk_c37a90f5
                - From Common Setup CS-2, enter a search and then switch folder in the popup tree
                    - Clear the search and select an object from the changed folder
                        - No application error appears, the folder loads, and browsing remains usable

- Core Functional Flows
    - Hierarchy and view state
        * <P1> SAP sibling hierarchies disable after one hierarchy is added to the report
            - Applies to: Library-Report/authoring
            - Risk refs: risk_0abf7248
                - Open RPT_SAPHierarchyGate26 after one SAP hierarchy is already added into report
                    - Inspect each sibling hierarchy in the object browser
                        - Every sibling hierarchy is disabled or greyed out while non-SAP eligible objects retain their correct state
        * <P1> Empty folder Tree-to-Flat transition keeps full column headers
            - Applies to: Library-Report/authoring
            - Risk refs: risk_47bb09ce
                - Open FLD_ObjectBrowserEmpty26 in Tree view and then switch to Flat view
                    - Inspect every column header at the supported browser width
                        - Each header renders fully at full width and is not truncated
        * <P2> Grid header context menu remains disabled independently of row menus
            - Applies to: Library-Report/authoring
            - Risk refs: risk_139b26fd
                - From Common Setup CS-1, right click the grid header in grid view
                    - Compare with the context menu available on an eligible object row
                        - The grid header context menu is disabled and no header menu is offered while the row menu remains scoped to its row
    - Type and subtype mapping
        * <P2> Prompt subtype in the object browser matches Developer parity
            - Applies to: Library-Report/authoring; Developer-Report/authoring
            - Risk refs: risk_f10d8e73
                - From Common Setup CS-1, locate each prompt in the object browser and compare with Developer
                    - Inspect the Type value for each prompt subtype
                        - The detailed prompt subtype shown in the object browser matches the corresponding Developer prompt type
        * <P2> Python query report shows its correct type-column label
            - Applies to: Library-Report/authoring
            - Risk refs: risk_65e10c4b
                - From Common Setup CS-1, locate the Python query report in the object browser
                    - Inspect the Type column
                        - The type column shows the correct Python query report type rather than a generic or raw value
        * <P2> MDX objects use readable subtype labels rather than numeric codes
            - Applies to: Library-Report/authoring
            - Iterates: mdx-object-subtype = folder; cube; dimension
            - Risk refs: risk_bc7219d0
                - From Common Setup CS-1, inspect MDX folder, cube, and dimension rows in the object browser
                    - Compare each displayed Type column value with its selected object subtype
                        - The type column shows the correct readable MDX subtype and never exposes a raw numeric code

- Regression / Known Risks
    - Sort and selection persistence
        * <P1> Parent sort survives repeated child navigation and return
            - Applies to: Library-Report/authoring
            - Risk refs: risk_74838cb2
                - From Common Setup CS-2, sort by Modified descending, enter an attribute child, and return to the parent twice
                    - Compare the parent rows before and after both returns
                        - The parent keeps the sort and the same stable row order is restored after each child visit
    - Temporal filter boundary
        * <P1> Day attribute midnight DateTime survives add-to-filter, apply, and execute
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: temporal-filter-boundary = DateTime 00:00; Date noon
            - Risk refs: risk_9ad4f711
                - Open RPT_DayFilterMidnight26 and select a day attribute element with a zero-falsy midnight value
                    - Add to filter, apply the report filter, and execute
                        - The date time filter qualification retains 00:00 and the report executes without an incorrect date time error

- Error Handling / Recovery
    - Popup state recovery
        * <P1> Folder switch after search leaves no stale error state
            - Applies to: Library-Report/authoring
            - Risk refs: risk_c37a90f5
                - From Common Setup CS-2, search for an object, change folder in the popup tree, and select a result
                    - Reopen the popup after the selection
                        - No error is displayed and the current folder, search field, and selection are coherent

- Compatibility
    - Developer parity
        * Type/subtype outcomes with a parity claim are compared directly on Developer-Report/authoring
- Security
    - Access column
        * Visible access information reflects USR_ReportAuthor26 permissions without revealing inaccessible object metadata
- i18n
    - Locale-aware metadata
        * Owner, Modified, Access, and subtype labels remain readable in the active locale
- Accessibility
    - Grid semantics
        * Column headers expose names and sort state; keyboard focus returns to the invoking row
- Performance / Resilience
    - Bounded folder load
        * Search and folder switching remain responsive for the bounded nested fixture
- Platform
    - Workstation
        * Native object-browser parity is manual-gated when the browser route cannot observe it
- Upgrade
    - pre26.08
        * Existing report definitions open without changing stored object references
- UI Responsive
    - Mobile View
        * not applicable — authoring object browser is not exposed on this route
    - Tablet View
        * Column visibility and headers remain usable at the supported tablet width
- Pendo
    - Analytics Tracking Verification
        * Verify one sanitized event for object-browser open and one for column preference change
- Out of Scope / Assumptions
    - Boundaries
        * <P3> Mobile consumption does not expose report object-browser authoring controls
            - Applies to: Library-Report/consumption
            - Risk refs: risk_ed6075b9
                - Open the report in consumption mode
                    - Inspect the available browse and metadata controls
                        - No authoring-only object-browser mutation control is presented

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Object browse and consume | [happy-path] Browse object information, choose a day element, apply the filter, and execute | [interruption] Returning from attribute children restores the prior parent sort | [error-recovery] Search then switch folder in the popup tree without an application error | feature.json description digest and known-at-cutoff assertions | — |
