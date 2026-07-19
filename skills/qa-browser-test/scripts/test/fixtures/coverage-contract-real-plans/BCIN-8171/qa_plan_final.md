# Feature QA Plan — BCIN-8171

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8171 |
| Design Document | [https://microstrategy.atlassian.net/wiki/spaces/~kawang/pages/6479872057/BCIN-8171+Add+Ability+to+display+the+objects+information+in+Library+Report+object+browser](https://microstrategy.atlassian.net/wiki/spaces/~kawang/pages/6479872057/BCIN-8171+Add+Ability+to+display+the+objects+information+in+Library+Report+object+browser) |
| UX / Figma | https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report-Enhancements-2026-Q3?node-id=234-6124&t=8tcFym3F9SKy0Drb-0 |
| Plan Generated | 2026-07-14T11:20:32.984Z |
| Source Draft | drafts/qa_plan_phase6_r1.md |
| Field | Value |
| --- | --- |
| Feature | Ability to display the objects information in Library Report object browser |
| Feature Key | BCIN-8171 |
| Target Release | 26.08 |
| Primary Surface | Library web (Report editor object browser) |
| Parity Baseline | Strategy Developer object browser (Report editor) |
| Object-browser branch | m2021 (BCIN-9006, react-object-browser change 462) |

## Pre-Requisites

### Test Reports and Objects

| Fixture Name | Shape Description | Purpose |
| --- | --- | --- |
| RPT_MixedTypes | A saved report whose object-browser starting folder holds at least one of each in-scope object type (attribute, metric, filter, prompt, report, dashboard) plus one sub-folder | Object-type coverage, folder-first sort, default grid rendering |
| RPT_ElementList | A report whose object browser can open an attribute with a large element list (enough elements to trigger more than one incremental batch) and several attribute forms of differing data types | Dynamic element columns and incremental pagination |
| OBJ_FullAccess | One object the signed-in owner holds full control over (all rights) | Access Granted shows "Full Access" |
| OBJ_PartialRights | One object on which the limited user holds only read plus use/execute rights (renders as "B, U/E") | Concatenated bit-description display and no-translation assertion |
| DASH_WebDossier | A Web-Dossier / dashboard that opens the same object browser from its authoring surface | Cross-surface propagation of the column setting |

### Test Users

| Fixture Name | Role Shape | Purpose |
| --- | --- | --- |
| USR_Owner | Standard Library report author with full control of the test objects | Browse, sort, toggle, and select objects |
| USR_LimitedACG | Author holding only read plus use/execute rights on OBJ_PartialRights | Partial Access Granted display and no-translation check |
| USR_Admin | Administrator with access to the Application Editor Report Settings section | Set default column visibility |

### Locales

| Fixture Name | Interface Language | Purpose |
| --- | --- | --- |
| LOC_English | English interface language | Baseline localized date formatting and header labels |
| LOC_German | German interface language (the customer's language) | Localized headers and dates, plus the Access Granted no-translation check |

### Environment and Build

| Fixture Name | Build Shape | Purpose |
| --- | --- | --- |
| ENV_2608_m2021 | A 26.08 Library build carrying the m2021 object-browser branch | Feature availability, regression smoke, deployment-offer enablement |

## Common Setup

### CS-1
    - Sign in to the Library web report editor as USR_Owner on ENV_2608_m2021
    - Open RPT_MixedTypes in authoring mode
    - Open the object browser used to add objects to the report
### CS-2
    - Sign in to the Library web application as USR_Admin on ENV_2608_m2021
    - Open the Application Editor and select the Report Settings section
### CS-3
    - Sign in as USR_Owner on ENV_2608_m2021 and open DASH_WebDossier in authoring mode
    - Open the object browser from inside the dashboard authoring surface

- EndToEnd
    - End-to-end object browsing journeys
        * <P1> [AC1] Browse and sort object meta-information in the report editor as in Strategy Developer
            - Applies to: Library-Report/authoring; Developer-Report/authoring
                - From Common Setup CS-1, then reveal the description, creation-time, and path metadata, sort by Creation Time ascending and descending, and select an object to add to the report
                    - The report editor object browser shows path, description, and creation-date metadata with working ascending and descending sort
                    - Folders stay grouped first while sorting
                    - The selected object is added to the report definition, matching how the Strategy Developer object browser behaves
        * <P1> [AC2] Object meta-information displays and sorts ascending and descending like the Developer report editor
            - Applies to: Library-Report/authoring; Developer-Report/authoring
                - From Common Setup CS-1, then read the Type, Description, and Creation Time columns and sort each ascending and then descending
                    - Type, description, and creation-date columns render for real objects
                    - Each of those columns sorts ascending and descending, reversing the row order, the same way the Developer report editor sorts them
        * <P1> [AC3] Every supported object type displays its meta-information in Library
            - Applies to: Library-Report/authoring
            - Iterates: object-browser-object-type-coverage = attribute; metric; filter; prompt; report; dashboard; folder; shortcut
                - From Common Setup CS-1 in the RPT_MixedTypes starting folder, then reveal all metadata columns and read each object type's row
                    - Every listed object type shows its meta-information across the grid columns in Library
                    - No supported object type renders as a bare name with empty metadata cells

- Core Functional Flows
    - Grid mode rendering (`isGridMode`, `ObjectListGrid`, `ObjectBrowser`)
        * <P1> Object browser renders as a multi-column grid when grid mode is enabled
            - Applies to: Library-Report/authoring; Developer-Report/authoring
            - Iterates: grid-mode-flag = isGridMode=true → renders ag-Grid table; isGridMode=false → renders legacy virtual flat list
                - From Common Setup CS-1, then look at how the object list is drawn
                    - The object list is drawn as a multi-column grid table with column headers, not the single-column flat list
                    - Each row shows more than just a name, with separate cells under the column headers
        * <P2> Object browser renders the legacy flat list when the grid-mode flag is not passed
            - Applies to: Library-Dashboard/authoring
                - From Common Setup CS-3, then look at how the object list is drawn when the caller does not turn on grid mode
                    - The object list is drawn as the legacy single-column flat list with one name per row
                    - No metadata column headers appear above the list
    - Grid columns and default visibility (`displayedColumns`, `ObjectListCellRenderer`)
        * <P1> Grid exposes the seven object-browser columns with their default visibility
            - Applies to: Library-Report/authoring
            - Iterates: object-browser-grid-columns = name (locked visible, cannot be hidden); type (visible by default); owner (visible by default); acg (hidden by default); dateCreated (hidden by default); dateModified (visible by default); description (hidden by default)
                - From Common Setup CS-1 with no personal preference saved, then read the visible headers and open the show/hide column picker from the Columns button at the right edge of the grid header
                    - Name, Type, Owner, and Modification Time are shown by default
                    - Access Granted, Creation Time, and Description are hidden by default
                    - Every one of the seven columns is offered in the show/hide list except that Name has no hide option
        * <P2> Object browser panel opens at the increased 300px default width
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1 with no saved panel-width preference, then look at the object browser panel width on first open
                    - The object browser panel opens at the 300px default width
                    - The default column set is visible without immediate horizontal scrolling
        * <P1> Name column stays visible and offers no hide option
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1, then open the show/hide column control and try to hide every column
                    - The Name column has no hide checkbox and cannot be turned off
                    - The Name column keeps rendering its drag handle and object tooltip after other columns are hidden
    - Access Granted display formatting (`acg`)
        * <P1> Full Access shows for an object the user fully controls
            - Applies to: Library-Report/authoring
            - Iterates: acg-display-rule = acg=255 → "Full Access"; partial rights concatenated with ", " (e.g. read+useExecute → "B, U/E"); no i18n applied to acg value (raw bit description)
                - From Common Setup CS-1, then reveal the Access Granted column and locate OBJ_FullAccess
                    - The Access Granted cell for OBJ_FullAccess reads "Full Access"
        * <P2> Partial rights render as concatenated bit descriptions
            - Applies to: Library-Report/authoring
                - Sign in as USR_LimitedACG on ENV_2608_m2021, open RPT_MixedTypes, reveal the Access Granted column, and locate OBJ_PartialRights
                    - The Access Granted cell for OBJ_PartialRights reads "B, U/E" with the individual right descriptions joined by a comma and a space
        * <P2> Access Granted value is not translated into the interface language
            - Applies to: Library-Report/authoring
                - Sign in as USR_LimitedACG with LOC_German, open the object browser, and read the Access Granted cell for OBJ_PartialRights
                    - The Access Granted cell still reads "B, U/E" in the German session, identical to the value seen under LOC_English
                    - The surrounding column headers are translated but the Access Granted value stays in the raw English bit description
    - Column show and hide persistence (`objectBrowserGridColumnOptions`, `event.source`)
        * <P1> Hidden column stays hidden after reopening in the same browser
            - Applies to: Library-Report/authoring
            - Iterates: column-visibility-persistence-trigger = changed setting persisted across reopen
            - Iterates: column-visibility-persistence-trigger = initial load: localStorage key objectBrowserGridColumnOptions present → used; initial load: localStorage missing → fallback to initialDisplayedColumns application-setting prop; user toggle (ag-Grid sidebar): reads full column state, writes localStorage, dispatches updateDisplayedColumns; programmatic rebuild (folder navigation / applyColumnState): does not trigger a save; sort order retained after the sorted column is subsequently hidden; default setting; changed setting persisted across reopen
                - From Common Setup CS-1, then hide the Modification Time column, close the object browser, and reopen it in the same browser profile
                    - The Modification Time column is still hidden after the browser reopens
                    - No other column visibility changed on its own
        * <P1> Missing saved preference falls back to the application default columns
            - Applies to: Library-Report/authoring
            - Iterates: column-visibility-persistence-trigger = default setting
                - Clear the site data for the report editor, then follow Common Setup CS-1 so the browser opens with no saved personal preference
                    - The visible columns match the application default setting, not a blank or all-columns layout
        * <P2> Folder navigation redraw does not overwrite the saved column preference
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1, then hide the Owner column, navigate into a sub-folder and back out so the list redraws several times
                    - The Owner column stays hidden through every folder redraw
                    - Closing and reopening the browser still shows the Owner column hidden, proving the automatic redraw never saved over the choice
        * <P2> Column preference resets to default in a different or cleared browser
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1 hide the Type column, then reopen the report editor in a private window, in a different browser, and after clearing site storage
                    - Each fresh context opens with the application default columns rather than the earlier hidden-Type layout
        * <P2> Newly shown column stays visible after reopening
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1, then reveal the Description column, close the object browser, and reopen it in the same browser profile
                    - The Description column is still shown after the browser reopens
    - Column sorting (`withFolderFirst`)
        * <P1> Column sorts ascending and descending by comparator type
            - Applies to: Library-Report/authoring
            - Iterates: grid-sort-comparator-type = Text; Number; Date
                - From Common Setup CS-1, then for each declared comparator type click a column whose values use that comparator, once to sort ascending and again to sort descending
                    - A text column reorders rows alphabetically in each direction
                    - A numeric element column reorders rows by numeric value in each direction
                    - A date column such as Creation Time reorders rows by chronological date in each direction
        * <P1> Folders always sort before other objects regardless of direction
            - Applies to: Library-Report/authoring; Developer-Report/authoring
                - From Common Setup CS-1 in a folder that mixes sub-folders and objects, then sort a column ascending and then descending
                    - Sub-folders appear as a group above all non-folder objects in both sort directions
                    - Within the folder group and within the non-folder group the chosen column still orders correctly
        * <P2> Sort order is kept after the sorted column is hidden
            - Applies to: Library-Report/authoring
            - Iterates: column-visibility-persistence-trigger = sort order retained after the sorted column is subsequently hidden
                - From Common Setup CS-1, then sort on the Creation Time column and afterwards hide that column
                    - The row order stays exactly as the Creation Time sort left it after the column disappears
                    - No columns visibly re-sort back to the original order
        * <P2> Element columns sort by their attribute-form data type
            - Applies to: Library-Report/authoring
                - Sign in as USR_Owner on ENV_2608_m2021, open RPT_ElementList, open the attribute element list, and sort an element column ascending then descending
                    - Element rows reorder by that column's underlying data type, with text values ordered alphabetically and numeric values ordered by number
                    - Per-value data-type enumeration is confirmed against the live element list because the exact data-type set is not fixed in the design evidence
    - Element list columns and pagination (`formValues`)
        * <P2> Element list builds its columns from the element form values
            - Applies to: Library-Report/authoring
            - Iterates: element-list-dynamic-columns = column set built dynamically from the element's formValues field; first column supports drag-and-drop + show-object-info; non-first columns do not support drag-and-drop + show-object-info
                - Sign in as USR_Owner on ENV_2608_m2021, open RPT_ElementList, and open an attribute element list with several forms
                    - The element columns match the element's own form values rather than the fixed seven object columns
                    - Each attribute form appears as its own element column
        * <P2> Only the first element column supports drag-and-drop and show-object-info
            - Applies to: Library-Report/authoring
                - In the RPT_ElementList element list, try to drag from a non-first column and request object info from a non-first column, then try the same from the first column
                    - Drag-and-drop and show-object-info respond only when started from the first element column
                    - The same gestures from a non-first column do nothing
        * <P2> Element list loads additional rows incrementally on scroll
            - Applies to: Library-Report/authoring
            - Iterates: element-list-pagination = incremental load, qualification-panel-style implementation, distinct batch size
                - In the RPT_ElementList element list, scroll toward the bottom of a long list several times
                    - The list starts with one batch of elements and appends further batches as the user scroll reaches the end
                    - Elements are not all loaded at once on first open
    - Row and first-column interaction scope
        * <P1> Whole-row actions target the entire row
            - Applies to: Library-Report/authoring
            - Iterates: grid-row-interaction-scope = single tap: entire row; double tap: entire row; context menu: entire row; multi-select: entire row (ag-Grid native)
                - From Common Setup CS-1, then for each declared whole-row action tap once, double-tap, open the context menu, and hold to multi-select while clicking cells in different columns of a row
                    - Single tap, double tap, context menu, and multi-select each act on the whole row no matter which column cell was clicked
        * <P2> Drag-and-drop and show-object-path act only on the first column
            - Applies to: Library-Report/authoring
            - Iterates: grid-row-interaction-scope = drag-and-drop: first column only; show object path (footer + tooltip): first column only
            - Iterates: grid-row-interaction-scope = single tap: entire row; double tap: entire row; context menu: entire row; multi-select: entire row (ag-Grid native); drag-and-drop: first column only; show object path (footer + tooltip): first column only; drag-and-drop or context-menu on a non-selected item deselects all other selected items
                - From Common Setup CS-1, then start a drag from the first column and from a later column, and hover the first column and a later column to read the object path footer and tooltip
                    - Drag-and-drop begins only from the first column cell
                    - The object path footer and tooltip appear only when the first column cell is used
        * <P2> Acting on a non-selected item deselects the other selected items
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1, multi-select two rows, then start a drag or open the context menu on a third row that is not selected
                    - The two previously selected rows lose their selection
                    - Only the third row is acted upon
        * <P2> [XF-xf_drag_lifecycle_survives_midflight_dom_rerender] A drag from the first column survives a mid-drag tooltip redraw and cancels cleanly on escape or an invalid drop
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1, begin dragging an object from its first-column cell, and while still holding the drag hover a neighboring row so its object-path tooltip appears and disappears, then release over the report definition area
                    - The drag keeps going through the tooltip appearing and disappearing and is not cut short
                    - The object is added to the report definition when the drag is released
                - From Common Setup CS-1, begin a drag from the first column and press the Escape key before releasing
                    - The drag cancels cleanly with no stuck drag image and no leftover half-dragged state
                    - The object browser stays fully interactive after the cancel
                - From Common Setup CS-1, begin a drag from the first column and release the pointer outside any valid drop target
                    - The drag cancels cleanly, the same way pressing Escape does, and nothing is added to the report
                - From Common Setup CS-1, begin a drag from the first column and scroll the object list while dragging so off-screen rows are recycled
                    - The drag continues and does not end early when the list redraws its rows
                - After each drop or cancel above, hover the first column of a row again
                    - The object-path tooltip appears normally on hover once the drag has finished
        * <P2> [XF-xf_hover_affordance_renders_stable_without_flicker] The object-path tooltip appears at its final position without flicker as the pointer sweeps across adjacent rows
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1, move the pointer onto the first-column cell of an object row and watch the object-path footer and tooltip appear
                    - The footer and tooltip fade in directly at their final position, with no first flash at a wrong spot and no visible jump to the correct one
                    - There is no twinkle or flicker as the affordance appears
                - From Common Setup CS-1, sweep the pointer across several adjacent rows in succession, over both folder rows and non-folder object rows, at a natural browsing pace
                    - Moving from one row to the next does not make the affordance flash, rebuild jarringly, or briefly show a previous row's path
                    - Starting the sweep from a folder row shows the same steady behavior, so folder-first ordering does not change how the tooltip behaves
                - From Common Setup CS-1, move the pointer off the first column of a row, either onto a later column or off the row entirely
                    - The footer and tooltip dismiss cleanly with no leftover ghost affordance
    - Cross-surface setting propagation (`isGrid`)
        * <P1> Report editor activates grid mode and applies the default column setting
            - Applies to: Library-Report/authoring
            - Iterates: cross-surface-setting-propagation = Report Editor passes isGrid + application setting
                - From Common Setup CS-1, then observe whether the grid appears and which columns are visible on first open
                    - The object list opens in grid mode straight from the report editor
                    - The initial visible columns match the application default setting
        * <P2> Web-Dossier object browser applies the column setting without the grid-mode flag
            - Applies to: Library-Dashboard/authoring
            - Iterates: cross-surface-setting-propagation = Web-Dossier passes application setting only (no isGrid)
                - From Common Setup CS-3, then observe which columns are visible on first open of the dashboard's object browser
                    - The visible columns follow the same application default setting used by the report editor
                    - The dashboard surface does not itself turn on grid mode, so its behavior matches the no-flag rendering path
        * <P2> [XF-xf_object_set_membership_parity_across_presentation_modes] Grid mode and flat-list mode show the identical object set for the same folder
            - Applies to: Library-Report/authoring; Library-Dashboard/authoring
                - Open the RPT_MixedTypes starting folder as USR_Owner through the report editor object browser in grid mode (Common Setup CS-1), and record every object name, its type, and whether it is a sub-folder
                    - The grid lists the objects of the RPT_MixedTypes folder together with their types
                - Open the same RPT_MixedTypes starting folder as USR_Owner through the dashboard authoring object browser in flat-list mode (Common Setup CS-3), and record the same details
                    - The flat list shows the objects of the same folder
                - Compare the two recorded lists side by side across all seven in-scope object types: attribute, metric, filter, prompt, report, dashboard, and folder
                    - Every object shown in grid mode also appears in flat-list mode for the same folder, and the reverse holds as well
                    - No object type quietly disappears from one presentation because a per-surface visibility choice filtered it out of only one path
                    - Any difference between the two presentations traces back to a documented rule rather than an accidental divergence between the two rendering paths
    - Application Editor admin defaults
        * <P1> Administrator toggles the six default metadata columns in Report Settings
            - Applies to: Library-Report/authoring
            - Iterates: application-editor-column-toggle = Type; Owner; Access Granted; Creation Time; Modification Time; Description
                - From Common Setup CS-2, then read the Report Settings default-column controls
                    - An independent visibility toggle appears for each of Type, Owner, Access Granted, Creation Time, Modification Time, and Description
                    - Toggling one column off and saving does not change the others
        * <P1> Name has no default-visibility toggle in Report Settings
            - Applies to: Library-Report/authoring
                - From Common Setup CS-2, then scan the Report Settings default-column controls for a Name toggle
                    - No visibility toggle exists for the Name column
                    - Name is treated as always visible with no admin control to hide it
        * <P1> Administrator default reaches a fresh user's first browser open
            - Applies to: Library-Report/authoring
                - From Common Setup CS-2 turn the Creation Time default on and save, then sign in as USR_Owner in a fresh browser profile with no saved preference and open the object browser
                    - The fresh user's grid opens with Creation Time visible, reflecting the administrator's new default
        * <P2> Non-administrator cannot reach the Report Settings default-column toggles
            - Applies to: Library-Report/authoring
                - Sign in as USR_Owner on ENV_2608_m2021 and attempt to open the Application Editor Report Settings section
                    - The report author has no path to the Report Settings default-column controls
                    - The author can still personalize their own columns but cannot change the shared default
    - Data Explorer and applications enrichment (`dataExplorer` responses)
        * <P2> Data explorer and attribute responses return the richer object metadata
            - Applies to: Library-Report/authoring; Library-Dashboard/authoring
            - Iterates: api-enhancement-endpoint = POST /api/hierarchies/{hierarchyId}/dataExplorer (richer object metadata); GET /api/hierarchies/{hierarchyId}/attributes (richer object metadata)
                - From Common Setup CS-1, then browse into an attribute hierarchy so the data explorer and attribute requests run, and reveal the owner, creation-time, and description columns
                    - Objects reached through the attribute hierarchy show populated owner, creation-time, and description cells
                    - The richer metadata response carries the owner, creation-time, and description fields that fill those cells
        * <P2> Applications settings store persists and returns the default column visibility
            - Applies to: Library-Report/authoring; Library-Dashboard/authoring
            - Iterates: api-enhancement-endpoint = POST/GET api/v2/applications (Object-Browser default column-visibility section)
                - From Common Setup CS-2 change a default column toggle and save, then reload the Application Editor and also open the object browser as a fresh user
                    - The reloaded Report Settings section shows the saved default-column selection persisted server-side
                    - A fresh user with no personal preference receives the saved default columns
    - Object-type coverage
        * <P2> Mixed object-type list keeps folders first while every type shows metadata
            - Applies to: Library-Report/authoring
            - Iterates: object-browser-object-type-coverage = attribute; metric; filter; prompt; report; dashboard; folder; shortcut
                - From Common Setup CS-1 in the RPT_MixedTypes starting folder, then reveal all metadata columns and sort a column ascending and descending
                    - Every listed object type populates its Type, Owner, Modification Time, and other revealed cells
                    - Folders remain grouped ahead of the other object types in both sort directions
        * <P2> Each object type's metadata is sortable in the grid
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1 with a mix of attributes, metrics, filters, prompts, reports, and dashboards visible, then sort the Owner and Creation Time columns
                    - The row order changes for every object type, not just one type
                    - No object type row is left unsorted or missing its metadata cells

- Error Handling / Recovery
    - Asynchronous load-failure recovery
        * <P2> [XF-xf_load_failure_surface_must_carry_actionable_detail] A folder-contents load failure shows a meaningful message and a recovery path, not a blank panel
            - Applies to: Library-Report/authoring
                - Sign in as USR_Owner on ENV_2608_m2021, open the report editor object browser from RPT_MixedTypes, and before the folder listing loads block or fail the request that loads the folder contents using the browser developer tools or a proxy rule
                    - The grid shows a meaningful, cause-specific error message rather than an empty grid that looks like a folder with no objects
                    - The error state offers a recovery action such as a visible retry control or a clear next step to reload
                    - The failed state looks visibly different from a folder that is legitimately empty
                - Use the recovery action, or unblock the request, and let the folder load again
                    - The grid reloads its objects successfully without needing a full page refresh
        * <P2> [XF-xf_load_failure_surface_must_carry_actionable_detail] An element-list batch load failure shows an actionable error while scrolling instead of silently stopping
            - Applies to: Library-Report/authoring
                - Sign in as USR_Owner on ENV_2608_m2021, open RPT_ElementList, open an attribute element list long enough to load in batches, scroll partway so another batch is requested, and block or fail the request that appends the next batch
                    - The element list shows a meaningful error that more elements failed to load, instead of silently stopping as if every element had already loaded
                    - No blank area appears below the last loaded element
                    - The elements already loaded stay visible and the error offers a retry or scroll-to-retry action
                - Unblock the request, or use the retry action, and continue scrolling
                    - The remaining element rows load correctly and appear below the ones already shown
    - Non-Destructive Operation Smoke
        * <P3> Object browsing and personalization surface no recoverable failure mode
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1, browse the object list, sort a column, hide a column, then close and reopen the object browser
                    - Each browse, sort, and hide action is a read or preference change that finishes without a partial or half-applied state
                    - No failure banner, retry prompt, or rollback path appears because the object browser performs no destructive operation

- Regression / Known Risks
    - Post-branch-switch regression smoke (m2021 repoint)
        * <P1> Object browser smoke test after the m2021 branch repoint
            - Applies to: Library-Report/authoring
            - Iterates: post-branch-switch-regression-smoke = object tree loads; folders expand; object selection (single & multi-select) functions
                - On ENV_2608_m2021 after the m2021 branch repoint, open the object browser and for each declared smoke check exercise it: wait for the tree, expand folders, and select single and multiple objects
                    - The object tree loads with its top-level folders
                    - Folders expand to show their children on click
                    - Single object selection and multiple object selection both work with no regression introduced by the branch switch

- Compatibility
    - Deployment offer enablement
        * <P2> Grid object browser is enabled by default across all seven deployment offers
            - Applies to: Library-Report/authoring
            - Iterates: deployment-offer-enablement = enabled-by-default across all 7 deployment offers (MCE-VM, MEP-OnPrem, MCG-Container, MCE-GCP-Container, VMWare-Tanzu-Container, CMC-Container, MCP-VM)
                - On an ENV_2608_m2021 build representing each of the seven deployment offers, open the object browser without any extra configuration
                    - The grid object browser appears turned on by default on every one of the seven offers
                    - No offer requires a manual switch to reach the grid experience
    - Release version support
        * <P3> Object browser is supported on the target release across the standard matrix
            - Applies to: Library-Report/authoring
                - On a 26.08 Library build carrying the m2021 object-browser branch, run the standard compatibility matrix from references/standard-qa-checklist.md against the object browser
                    - The grid object browser loads and functions on each supported browser and version cell in the matrix
                    - No matrix cell shows a regression against the 26.08 baseline

- Security
    - Object-browser privilege boundary
        * <P3> A limited user sees only permitted objects and cannot widen rights from the browser
            - Applies to: Library-Report/authoring
                - Sign in as USR_LimitedACG on ENV_2608_m2021, open the object browser, and read the listed objects and the Access Granted column
                    - The object browser lists only objects the signed-in user already has rights to reach
                    - The Access Granted column reports the user's existing rights and offers no control that grants or widens access from inside the browser
    - Access-control parity with the Strategy Developer reference surface
        * <P2> [XF-xf_acl_gated_browse_parity_with_legacy_reference_surface] A partial-permission object is reachable in the Library object browser exactly as in the Strategy Developer reference surface
            - Applies to: Library-Report/authoring; Developer-Report/authoring
                - Give USR_LimitedACG read plus use/execute rights on OBJ_PartialRights while restricting that user's browse rights on the parent folder, then open both the Library report editor object browser and the Strategy Developer report editor object browser as USR_LimitedACG against the same object structure
                    - If the Strategy Developer reference surface shows OBJ_PartialRights to the user even without parent-folder browse rights, the Library object browser shows it in exactly the same way
                    - The new grid surface adds no extra parent-folder browse check that the reference surface does not already apply
                - As USR_Owner, locate OBJ_FullAccess on both the Library and the Strategy Developer object browsers
                    - The fully controlled object is reachable on both surfaces
                - As a user with no rights on a given object, try to reach that object on both surfaces
                    - The object cannot be reached on either surface, confirming the deny case behaves identically

- i18n
    - Internationalization of new strings
        * <P2> Column headers and date values render in the active interface locale
            - Applies to: Library-Report/authoring
                - Sign in as USR_Owner with LOC_German, open the object browser, and read the column headers and the Creation Time and Modification Time cells, then repeat with LOC_English
                    - The Type, Owner, Access Granted, Creation Time, Modification Time, and Description headers appear translated for the active language
                    - The Creation Time and Modification Time cells show dates formatted for the active locale
                    - Switching between LOC_German and LOC_English changes the header text and date format but keeps the same rows

- Accessibility
    - Sort-header accessibility (unconfirmed, WCAG migration driver)
        * <P2> Keyboard focus can move to a sortable header and toggle the sort
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1 using only the keyboard, move focus to a sortable column header and activate it, then activate it again
                    - Focus can reach the column header without a mouse
                    - Activating the header from the keyboard toggles the sort ascending then descending, matching the mouse behavior
                    - This keyboard path is confirmed against the live 26.08 build because the design evidence does not fix the keyboard implementation
        * <P3> Screen reader announces the sortable header's current sort state
            - Applies to: Library-Report/authoring
                - From Common Setup CS-1 with a screen reader running, move focus to a sortable header and change the sort direction
                    - The screen reader announces the header as sortable and reads out the current ascending or descending state
                    - The announced state updates when the sort direction changes
                    - This announcement is confirmed against the live 26.08 build because the design evidence does not fix the announcement implementation

- Performance / Resilience
    - Large element-list responsiveness
        * <P3> A long element list stays responsive while incremental batches load
            - Applies to: Library-Report/authoring
                - Sign in as USR_Owner on ENV_2608_m2021, open RPT_ElementList, open an attribute with a long element list, and scroll steadily toward the bottom
                    - The first batch of elements appears quickly and further batches append as the scroll reaches the end without freezing the list
                    - Because no exact latency budget is documented, the standard performance matrix from references/standard-qa-checklist.md is used to judge responsiveness

- Out of Scope / Assumptions
    - Deferred Element and Object-Type Depth
        * <P3> Element-column data-type per-value enumeration is deferred
            - Open the attribute element list on RPT_ElementList and note which comparator each element column applies
                - Only the three confirmed comparator classes, text, number, and date, are exercised this round
                - The exact per-value data-type set awaits a live element-list capture, so no per-value assertion is made
        * <P3> Object composite and derived subtypes are deferred
            - Browse the object list holding the seven confirmed base object types
                - The supported base types, attribute, metric, filter, prompt, report, dashboard, and folder, are covered
                - Derived subtypes such as derived metric, custom group, or multi-form attribute are not separately verified because no evidence shows they render differently from their base type
    - Report and Dashboard Grid Structure
        * <P3> Report and dashboard grid-structure permutations are not applicable
            - Compare the feature scope against the pre-report object-selection browser
                - The feature only changes the object-selection browser, which is a picker dialog
                - Flat, cross-tab, hierarchical, subtotaled, and page-by report grids are untouched and out of scope per the design overview
        * <P3> Report-grid render modes are not applicable
            - Compare the object-browser picker against report-grid rendering concerns
                - Outline-compact, outline-standard, and threshold formatting are report-grid rendering concerns absent from the picker
                - The picker's own incremental element loading is covered separately under core browsing
    - Notation and Budget Assumptions
        * <P3> Arrow-notation spine values are covered by named behavioral scenarios
            - Cross-check the grid-mode, Access Granted, and column-visibility persistence behaviors against the raw spine value list
                - Each behavior whose raw spine text embeds an arrow character is covered by a named scenario, including grid mode on and off, Full Access, partial-rights concatenation, no-translation, fallback to default, reset across browsers, and folder-navigation no-overwrite
                - No behavior is dropped merely because its raw spine value used an arrow character
        * <P3> No below-budget coverage was cut
            - Compare the retained scenario count against the priority budget of 119
                - The plan retains all evidence-backed scenarios well under the budget
                - No evidence-backed behavior was cut for budget reasons
    - Later-Release Object Definition
        * <P3> Object-definition and properties view is out of scope
            - Review the later-release object-definition requirement against this feature
                - Object definitions, properties, edit, dependents, and components belong to a broader later-release requirement
                - This feature is limited to displaying and sorting object meta-information in the object browser
    - Canonical Layer Stubs
        * <P3> Error handling and recovery is limited to a non-destructive smoke stub plus asynchronous load-failure recovery
            - Review the object-browser operations for destructive or partial-state actions
                - Browsing, sorting, and column personalization are non-destructive read and preference operations with no partial state to roll back
                - The only recoverable failure modes in evidence are asynchronous folder and element-list load failures, which are covered under the Asynchronous load-failure recovery subcategory

- Platform
    * Workstation
    * Apple and Android mobile clients not applicable — the grid object browser is a Library web report-editor authoring surface and report authoring with it is not offered on mobile clients
- Upgrade
    * pre26.08 build upgraded to 26.08 keeps saved column preferences and opens the grid object browser without loss
- UI Responsive
    * Mobile View
    * Tablet View
- Pendo
    * Analytics Tracking Verification

## Cross-Functional Coverage Audit

The orchestrator evaluated 25 patterns from the cross-functional reservoir against this feature. 5 applied, 0 already covered, 20 skipped.

> **NOTE (Stage A):** This audit included 25 draft-status articles. Promote them via human review before relying on the audit in production.

### Applied ([XF] tags injected)
| Pattern | Reason it applies | Scenarios added | Target section |
| --- | --- | --- | --- |
| <a id="xf-xf_acl_gated_browse_parity_with_legacy_reference_surface"></a>[XF-xf_acl_gated_browse_parity_with_legacy_reference_surface] | feature reimplements a browse path on a new surface for which a legacy/reference surface exists AND browsing can hit objects whose access is governed by permissions/ACLs that may differ between an object and its parent container (shortcut inside a folder the user cannot browse) | 1 | Security |
| <a id="xf-xf_drag_lifecycle_survives_midflight_dom_rerender"></a>[XF-xf_drag_lifecycle_survives_midflight_dom_rerender] | feature adds drag-and-drop from a surface whose rows can re-render while a drag is in progress (tooltips, hover affordances, lazy-loaded children, virtualized rows mounting/unmounting) AND a successful drop depends on the drag lifecycle (dragStart through dragEnd) completing without interruption | 1 | Core Functional Flows |
| <a id="xf-xf_hover_affordance_renders_stable_without_flicker"></a>[XF-xf_hover_affordance_renders_stable_without_flicker] | feature adds hover-triggered transient affordances (tooltips, popovers, hover cards) to rows of a listing or tree that the user moves the pointer across | 1 | Core Functional Flows |
| <a id="xf-xf_load_failure_surface_must_carry_actionable_detail"></a>[XF-xf_load_failure_surface_must_carry_actionable_detail] | feature loads content asynchronously into a surface that can fail (folder/element fetch, lazy node load) AND the failure is shown to the user as an inline or panel error state | 2 | Error Handling / Recovery |
| <a id="xf-xf_object_set_membership_parity_across_presentation_modes"></a>[XF-xf_object_set_membership_parity_across_presentation_modes] | feature adds a second presentation mode (tree vs list, grouped vs flat) of the same underlying object source OR introduces a per-consumer visibility flag/prop that filters which object categories are shown, such that the same folder/source can be rendered through more than one code path | 1 | Core Functional Flows |

### Skipped (with reason)
| Pattern | Skip reason |
| --- | --- |
| <a id="xf-xf_association_type_parity_across_remapping_on_copy_or_move"></a>[XF-xf_association_type_parity_across_remapping_on_copy_or_move] | skip_if matched: the entity holds only one type of cross-reference, or the feature is read-only and never copies or moves the entity |
| <a id="xf-xf_browser_refresh_on_orphaned_navigation_state"></a>[XF-xf_browser_refresh_on_orphaned_navigation_state] | skip_if matched: feature URLs do not encode sub-entity references OR every URL transition explicitly validates sub-entity existence before commit |
| <a id="xf-xf_current_container_context_syncs_to_selected_item_parent"></a>[XF-xf_current_container_context_syncs_to_selected_item_parent] | skip_if matched: feature has no separate current-container concept OR selection is always confined to the currently highlighted container |
| <a id="xf-xf_dependent_field_state_preserved_on_sibling_field_edit"></a>[XF-xf_dependent_field_state_preserved_on_sibling_field_edit] | skip_if matched: feature has no coupled field groups OR the fields are fully independent (no cross-field validation, no cross-field defaulting) |
| <a id="xf-xf_disabled_object_rendering_visual_and_interaction_state"></a>[XF-xf_disabled_object_rendering_visual_and_interaction_state] | skip_if matched: every object in the listing is always enabled and expandable OR the feature renders no disabled-object state |
| <a id="xf-xf_display_mode_state_preserved_across_secondary_editor_open"></a>[XF-xf_display_mode_state_preserved_across_secondary_editor_open] | skip_if matched: the surface offers no display-mode toggle OR no secondary editor / sub-dialog can be opened from the surface within the same session |
| <a id="xf-xf_embedded_asset_failure_tolerance_on_object_render"></a>[XF-xf_embedded_asset_failure_tolerance_on_object_render] | skip_if matched: objects cannot embed external assets OR asset loads are isolated from the host-render error channel |
| <a id="xf-xf_error_dialog_dismiss_must_clear_inflight_loading_state"></a>[XF-xf_error_dialog_dismiss_must_clear_inflight_loading_state] | skip_if matched: feature has no loading indicator OR feature has no error dialogs that interrupt in-flight operations (pure synchronous UI) |
| <a id="xf-xf_format_panel_mixed_value_display_for_partitioned_targets"></a>[XF-xf_format_panel_mixed_value_display_for_partitioned_targets] | keyword threshold met but applies_when did not: feature adds no format-panel target scopes or mixed-value display over analytical grid cells; the object browser grid shows single metadata values per object row with no format panel in scope |
| <a id="xf-xf_in_canvas_affordance_coverage_under_special_mode"></a>[XF-xf_in_canvas_affordance_coverage_under_special_mode] | keyword threshold met but applies_when did not: feature does not introduce a new mode that wraps an existing dossier/canvas/document view; it enhances the object browser picker dialog within the existing report editor and Web-Dossier surfaces without adding a wrapper mode |
| <a id="xf-xf_modal_trigger_must_be_idempotent_under_rapid_input"></a>[XF-xf_modal_trigger_must_be_idempotent_under_rapid_input] | skip_if matched: the action target is disabled / hidden the moment the action fires (single-action gate already in place) OR there is no confirm dialog (action is direct) |
| <a id="xf-xf_new_partition_format_defaults_and_inheritance_edges"></a>[XF-xf_new_partition_format_defaults_and_inheritance_edges] | keyword threshold met but applies_when did not: feature does not let users add, blank, or reorder partitions inside a formatted grid; the object browser is a metadata-display picker with no partition structure, subtotals, or format inheritance |
| <a id="xf-xf_object_manipulation_matrix_preserves_row_partition_identity"></a>[XF-xf_object_manipulation_matrix_preserves_row_partition_identity] | keyword threshold met but applies_when did not: feature does not add row partitions to an analytical report grid; the object browser's context menu and drag-and-drop are picker-dialog affordances, not row-partition-identity commands on a partitioned report grid |
| <a id="xf-xf_post_save_dirty_flag_clearing_atomic_with_persistence"></a>[XF-xf_post_save_dirty_flag_clearing_atomic_with_persistence] | skip_if matched: feature does not track dirty state OR feature has no close-confirmation flow gated by dirty state |
| <a id="xf-xf_row_partition_layout_matrix_for_special_object_shapes"></a>[XF-xf_row_partition_layout_matrix_for_special_object_shapes] | keyword threshold met but applies_when did not: feature does not add row or section partitioning to an existing analytical report grid; the object browser is a metadata-display picker, not a partitioned report visualization with custom groups, merged headers, or subtotals |
| <a id="xf-xf_shared_filter_selection_handlers_must_be_regressed_on_legacy_surfaces"></a>[XF-xf_shared_filter_selection_handlers_must_be_regressed_on_legacy_surfaces] | skip_if matched: implementation is fully isolated to the new mode and does not touch shared handlers or request builders |
| <a id="xf-xf_status_indicator_visual_coverage_across_all_states"></a>[XF-xf_status_indicator_visual_coverage_across_all_states] | skip_if matched: feature has no status indicator UI OR the indicator has only one rendered form (boolean visible/hidden with no state-dependent styling) |
| <a id="xf-xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics"></a>[XF-xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics] | skip_if matched: the feature adds no generated grid cells or all generated cells are static and non-focusable |
| <a id="xf-xf_validation_error_messages_localized_in_active_locale"></a>[XF-xf_validation_error_messages_localized_in_active_locale] | skip_if matched: feature has no validation surface that emits a user-visible error string OR the application is single-locale only |
| <a id="xf-xf_zero_result_first_partition_after_user_operations"></a>[XF-xf_zero_result_first_partition_after_user_operations] | skip_if matched: partitions cannot become empty after user interaction and only static blank fixtures exist |

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Browse and select with metadata | [AC1] Browse and sort object meta-information in the report editor as in Strategy Developer → Object browser renders as a multi-column grid when grid mode is enabled → Whole-row actions target the entire row | Missing saved preference falls back to the application default columns | Column preference resets to default in a different or cleared browser | coverage_ledger_BCIN-8171.md §Primary User Journeys | — |
| Sort by metadata | [AC2] Object meta-information displays and sorts ascending and descending like the Developer report editor → Column sorts ascending and descending by comparator type → Folders always sort before other objects regardless of direction | Sort order is kept after the sorted column is hidden | — | coverage_ledger_BCIN-8171.md §Primary User Journeys | non-applicable recovery — sorting is non-destructive and keeps prior order, no partial state to recover |
| Personalize columns | Hidden column stays hidden after reopening in the same browser → Newly shown column stays visible after reopening | Folder navigation redraw does not overwrite the saved column preference | Column preference resets to default in a different or cleared browser | coverage_ledger_BCIN-8171.md §Primary User Journeys | — |
| Admin sets defaults | Administrator toggles the six default metadata columns in Report Settings → Administrator default reaches a fresh user's first browser open | Non-administrator cannot reach the Report Settings default-column toggles | Missing saved preference falls back to the application default columns | coverage_ledger_BCIN-8171.md §Primary User Journeys | — |
| Element-list drill | Element list builds its columns from the element form values → Element list loads additional rows incrementally on scroll | Only the first element column supports drag-and-drop and show-object-info | — | coverage_ledger_BCIN-8171.md §Primary User Journeys | non-applicable recovery — element-list paging is read-only browsing with no partial state to recover |
