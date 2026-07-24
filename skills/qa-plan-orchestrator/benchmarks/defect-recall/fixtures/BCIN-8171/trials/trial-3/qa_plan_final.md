Object information in the Library Report object browser

| Field | Value |
|---|---|
| Feature ID | BCIN-8171 |
| Target Release | 26.08 |
| Evidence Cutoff | 2026-07-23T04:00:00.000Z |

## Pre-Requisites

### Test Reports

- `RPT_OBJECT_BROWSER_REPORT` — editable report whose object browser can switch between tree and flat grid views.
- `RPT_OBJECT_BROWSER_SAP_REPORT` — SAP-backed report with two sibling hierarchies, one already placed on the report.

### Test Folders and Objects

- `FX-OB-EMPTY-FOLDER` — folder containing no objects.
- `FX-OB-MIXED-TYPES` — folder containing a prompt, Python query object, MDX cube objects, and a Day attribute with a midnight DateTime element.
- `FX-OB-SORTABLE-ATTRIBUTES` — folder containing an attribute whose children can be opened and a parent list sortable by owner.

### Test Users

- `USR_OBJECT_BROWSER_AUTHOR` — report author with browse, filter, save, and execute rights for all fixtures.

- Core Functional Flows
    - Availability, navigation, and state
        * <P0> SAP sibling hierarchy is disabled after one hierarchy is added
            - Applies to: Library-Report/authoring
            - As `USR_OBJECT_BROWSER_AUTHOR`, open the SAP BW report `RPT_OBJECT_BROWSER_SAP_REPORT`; after adding a hierarchy, confirm the hierarchy already in the report, return to its source folder, and select the sibling hierarchy.
                - Oracle: The sibling hierarchy is disabled, greyed out, and cannot be added while the existing hierarchy remains on the report.
        * <P0> Empty folder survives Tree then Flat view without truncated headers
            - Applies to: Library-Report/authoring
            - Open `FX-OB-EMPTY-FOLDER`, a folder that contains nothing, in the object browser; switch to Tree view, then back to Flat view.
                - Oracle: Every column header and all headers are fully visible at configured width, the empty-state message remains visible, and no header is truncated or cut off.
        * <P0> Parent-folder sort is restored after browsing attribute children
            - Applies to: Library-Report/authoring
            - In `FX-OB-SORTABLE-ATTRIBUTES`, sort the parent grid by Owner descending, drill into an attribute and its attribute children, then navigate back up and return to the parent folder.
                - Oracle: The Owner descending sort is restored and sorting still applied, including its header indicator and row order.
        * <P0> Header context menu is suppressed in object-browser grid view
            - Applies to: Library-Report/authoring
            - In `RPT_OBJECT_BROWSER_REPORT` object-browser grid view, test right-clicking a column header and invoke the keyboard header context-menu shortcut.
                - Oracle: The header context menu is disabled, does not open, and is not offered by pointer or keyboard, while ordinary row selection still works.
        * <P0> Switching folder after search completes without an application error
            - Applies to: Library-Report/authoring
            - After searching `FX-OB-MIXED-TYPES`, open the folder popup tree, switch folder and pick a different folder, `FX-OB-SORTABLE-ATTRIBUTES`, then wait for the grid to load.
                - Oracle: The destination folder rows replace the search result, no application error appears, no error is thrown, and the browser remains interactive.
    - Object metadata and typed values
        * <P0> Prompt displays its detailed subtype in the object browser
            - Applies to: Library-Report/authoring
            - Open `FX-OB-MIXED-TYPES`, locate the prompted object in the object-browser grid and object list, and read its Type column and accessible row text.
                - Oracle: The Type column shows the specific prompt subtype and exact type detail rather than only a generic Prompt label or numeric code.
        * <P0> Python query object displays the correct human-readable type
            - Applies to: Library-Report/authoring
            - Open `FX-OB-MIXED-TYPES` in the object browser grid, locate the Python query object in the object list, and compare its icon, Type column, and row details.
                - Oracle: The Type column shows the correct Python query type and right type, agrees with the icon and details, and does not show a fallback code.
        * <P0> MDX objects map to human-readable types instead of numeric codes
            - Applies to: Library-Report/authoring
            - In the object-browser grid and object list for `FX-OB-MIXED-TYPES`, inspect the MDX cube, MDX dimension, and hierarchy rows.
            - Iterates: object-subtype = MDX cube; MDX dimension; MDX hierarchy
                - Oracle: Each Type column displays the proper human-readable type and correct type, and no row exposes a raw numeric code.
        * <P0> Day DateTime element with zero-falsy midnight applies and executes as a filter
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - In `FX-OB-MIXED-TYPES`, open the Day attribute and day-level attribute, select its DateTime element at midnight `00:00` with a zero time component, add it to the report filter, and apply the filter qualification.
            - Execute the report and inspect the filter summary and returned rows.
            - Iterates: temporal-filter-value = DateTime midnight; Date noon
                - Oracle: The DateTime value is accepted and the date parses without an invalid-date error, the report executes, the midnight value remains in the filter summary, and returned rows match that exact day element.

- EndToEnd
    - Object-browser journeys
        * <P0> [happy-path] Browse object information, add an object, and execute
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Open `RPT_OBJECT_BROWSER_REPORT`, browse `FX-OB-MIXED-TYPES` in Flat view, sort by Type, add the prompt, save, and execute.
                - Oracle: Object metadata stays aligned through sorting, the prompt is added once, and the executed report opens without an object-browser error.
        * <P1> [interruption] View preferences survive closing and reopening the browser
            - Applies to: Library-Report/authoring
            - In `RPT_OBJECT_BROWSER_REPORT`, hide Owner, show Modified, sort Type ascending, close the object browser, navigate to another editor panel, and reopen it.
                - Oracle: Modified remains visible, Owner remains hidden, and Type ascending is restored without changing the report definition.
        * <P1> [error-recovery] Clear a zero-result search and continue browsing
            - Applies to: Library-Report/authoring
            - In `RPT_OBJECT_BROWSER_REPORT`, enter a query that returns zero objects, clear the search using the visible control, switch to `FX-OB-MIXED-TYPES`, and select a valid object.
                - Oracle: The zero-result state clears, the destination folder loads, and selection succeeds without reload or application error.
