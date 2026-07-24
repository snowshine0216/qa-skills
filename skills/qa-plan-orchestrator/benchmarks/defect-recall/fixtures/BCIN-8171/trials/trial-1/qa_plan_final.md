# QA Plan — Library Report Object Browser Information

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8171 |
| Target Release | 26.08 |
| Scope | Object metadata grid, navigation, sorting, preferences, and Developer parity |

## Pre-Requisites

### Test Reports

- `RPT_BROWSER_CORE_01` — editable report with an object browser and filter qualification panel.
- `RPT_BROWSER_SAP_01` — SAP-backed report with two sibling hierarchies.
- `RPT_BROWSER_TYPES_01` — project folder containing prompt, Python query, MDX folder, cube, and dimension objects.

### Test Folders

- `FLD_BROWSER_MIXED_01` — at least 20 objects with distinct owners, modified dates, and access levels.
- `FLD_BROWSER_EMPTY_01` — accessible folder containing zero child objects.
- `FLD_BROWSER_ALT_01` — second accessible folder used after search.

### Test Users

- `USR_BROWSER_AUTHOR` — report author with browse and filter rights.
- `USR_BROWSER_LIMITED` — author who can see a bounded subset of objects.

- EndToEnd
    - Golden object-selection journey
        * <P1> Browse metadata, add an object, apply, and execute
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Risk: High — the metadata presentation can break the authoring journey.
                - As `USR_BROWSER_AUTHOR`, open `RPT_BROWSER_CORE_01`, browse `FLD_BROWSER_MIXED_01`, sort by Modified, select an attribute, add it to the report, apply, and execute.
                    - The report executes with the selected attribute, while Type, Owner, Modified, and Access remain aligned with the same object before and after the add.
    - Developer parity journey
        * <P1> Metadata and sort persist between Developer and Library
            - Applies to: Developer-Report/authoring; Library-Report/authoring
            - Risk: High — client mappings can display different identities.
                - In Developer, record the type and owner of three objects in `FLD_BROWSER_MIXED_01`; open `RPT_BROWSER_CORE_01` in Library and sort those objects by Owner.
                    - Library shows the same object identity, detailed type and owner as Developer, and its Owner sort is deterministic and reversible.

- Core Functional Flows
    - Availability and navigation state
        * <P1> SAP sibling hierarchy stays disabled after one hierarchy is added
            - Applies to: Library-Report/authoring; Developer-Report/authoring
            - Risk: High — source-specific hierarchy rules can be bypassed.
                - In the object browser for SAP report `RPT_BROWSER_SAP_01`, add Geography hierarchy to the report, then inspect its Time sibling hierarchy.
                    - After one hierarchy is already added, the sibling hierarchy is disabled and cannot be added; the restriction matches Developer.
        * <P1> Empty folder survives Tree-to-Flat transition without clipping headers
            - Applies to: Library-Report/authoring
            - Risk: High — zero-row sizing can collapse the grid header.
                - In `RPT_BROWSER_CORE_01`, open empty folder `FLD_BROWSER_EMPTY_01`, switch to Tree view, and then switch to Flat view.
                    - Every column header renders fully at its configured full width and is not truncated after the Tree view to Flat view transition.
        * <P1> Returning from attribute children restores the prior sort
            - Applies to: Library-Report/authoring
            - Risk: High — child navigation can replace parent-list state.
                - In the data explorer for `RPT_BROWSER_CORE_01`, sort the parent folder by Owner ascending, open an attribute child list, and return to parent.
                    - The parent sort is restored exactly: Owner remains ascending, the same top row is visible, and no secondary sort is introduced.
        * <P1> Search followed by popup-tree folder switch completes without error
            - Applies to: Library-Report/authoring
            - Risk: High — stale search state can address a detached folder model.
                - Search for Revenue in `FLD_BROWSER_MIXED_01`, then use the popup tree to switch folder to `FLD_BROWSER_ALT_01`.
                    - The destination folder loads once with its own rows, no application error is shown, and clearing search does not restore stale source-folder results.
        * <P2> Grid header context menu is suppressed
            - Applies to: Library-Report/authoring
            - Risk: Medium — row actions can be incorrectly bound to header chrome.
                - In grid view for `FLD_BROWSER_MIXED_01`, right click the Type column to invoke the grid header context menu.
                    - The header context menu is disabled and not offered, while the supported row context menu still opens on an object row.
    - Type and subtype mapping
        * <P2> Prompt object shows its detailed subtype
            - Applies to: Library-Report/authoring; Developer-Report/authoring
            - Risk: Medium — generic mapping can erase prompt semantics.
                - In the object browser for `RPT_BROWSER_TYPES_01`, locate the prompt fixture and compare it with Developer.
                    - The object browser displays the detailed prompt subtype and prompt type rather than only the generic Prompt family.
        * <P2> Python query report has a human-readable type
            - Applies to: Library-Report/authoring
            - Risk: Medium — a new enum can fall through to a raw value.
                - In the object browser for `RPT_BROWSER_TYPES_01`, locate the Python query report and read its Type column.
                    - The Type column shows the correct type "Python Query Report" and never an enum number, blank, or unrelated report subtype.
        * <P2> MDX objects never expose raw numeric subtype codes
            - Applies to: Library-Report/authoring; Developer-Report/authoring
            - Risk: Medium — sparse MDX mappings can leak implementation codes.
                - In the object browser for `RPT_BROWSER_TYPES_01`, inspect the MDX folder, cube, and dimension rows and compare them with Developer.
                    - Each MDX row has the correct displayed type in the Type column, and no numeric code is visible for any of the three subtypes.
    - Value and qualification boundaries
        * <P1> Midnight DateTime day element completes the filter execution chain
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: qualification-value-type = DateTime; Date
            - Risk: High — a zero time component can be treated as missing.
                - In `RPT_BROWSER_CORE_01`, select a day attribute element with DateTime `2026-07-01 00:00` (midnight, the zero-falsy boundary), add to filter, apply, and execute the report.
                    - Execution completes without error, the report filter retains the exact date time value, and the report runs with only the matching day rows.
        * <P2> Unknown subtype uses a safe localized fallback
            - Applies to: Library-Report/authoring
            - Risk: Medium — forward-compatible enum members can break the grid.
                - Open `RPT_BROWSER_TYPES_01` with one fixture subtype intentionally unknown to the current mapping table.
                    - The row remains usable and the Type cell shows a localized "Unknown object type" fallback, never a raw numeric code or application error.
    - Sorting and preferences
        * <P2> Every metadata column sorts nulls deterministically
            - Applies to: Library-Report/authoring
            - Iterates: metadata-sort-column = Type; Owner; Modified; Access
            - Risk: Medium — absent metadata can make sort order unstable.
                - In `FLD_BROWSER_MIXED_01`, sort the first declared metadata column ascending, descending, then ascending again with one blank value present.
                    - Both ascending runs produce the same row order, the blank value has a consistent terminal position, and the sort indicator matches the result.
        * <P2> Column visibility preference survives reopen for the same user
            - Applies to: Library-Report/authoring
            - Risk: Medium — a per-user preference can be lost or shared globally.
                - As `USR_BROWSER_AUTHOR`, hide Owner and Access in `RPT_BROWSER_CORE_01`, close the browser, reopen it, then sign in as `USR_BROWSER_LIMITED`.
                    - The first user reopens with Owner and Access hidden, while the second user retains the default column set; neither preference changes the other account.

- Error Handling / Recovery
    - State restoration
        * <P2> Failed folder access preserves the last valid browser state
            - Applies to: Library-Report/authoring
            - Risk: Medium — an authorization failure can clear a usable selection.
                - As `USR_BROWSER_LIMITED`, attempt to open an inaccessible sibling of `FLD_BROWSER_ALT_01`, dismiss the authorization message, and return to the browser.
                    - The last permitted folder, search value, sort, and selected row remain intact and no restricted object metadata is exposed.

- Out of Scope / Assumptions
    - Metadata accuracy is checked against the sanitized fixture definitions and Developer parity; repository administration outside report authoring is excluded.
    - The plan uses one representative sort-column value per execution and bounded canaries rather than multiplying every column by every navigation path.
