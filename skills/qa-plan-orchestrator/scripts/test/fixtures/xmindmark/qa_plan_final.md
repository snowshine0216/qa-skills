# Feature QA Plan — BCIN-7624: Browse Attributes and Elements inside a User Hierarchy

**Feature:** Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)
**Release:** 26.06 (2026-06-18)
**Priority:** Highest
**Parity baseline:** BI Web and Desktop Developer hierarchy browse behavior
**Conflunce Link:** https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/6139642126/BCIN-7624+Browse+Attribtues+Elements+inside+a+User+Hierarchy 
**Feature:** BCIN-7624

---

- EndToEnd
    - End-to-end: open hierarchy, drill levels, apply element filter, verify report
        * <P0> A complete user workflow — expand hierarchy, drill two levels, drag element to filter, confirm data changes — succeeds without errors from start to finish
            - Open a report in the Library Report Editor with the Data Explorer panel visible and a User Hierarchy with at least two levels available
                - Click to expand the User Hierarchy node and see its top-level attributes
                    - Click a top-level attribute to see its element list
                        - Click an element in the element list to drill into child attributes
                            - Click a child attribute to see its filtered element list
                                - Drag an element from the child attribute's element list to the Report Filter
                                    - The Report Filter shows the element filter for the correct attribute and element
                                    - The report data re-executes and reflects the applied filter
                                    - The entire workflow completes without any error dialog, crash, or unexpected navigation
        * <P1> Repeating the complete end-to-end workflow multiple times in the same session produces consistent results without degrading performance or introducing stale state
            - Complete the full hierarchy browse and filter workflow (expand, drill, add to filter, verify data)
                - Clear the Report Filter and repeat the same workflow three additional times using different elements or hierarchy paths
                    - Each repetition completes correctly and the report data reflects the correct filter each time
                    - No stale element lists from a previous run appear in the browse panel on a new run
                    - No noticeable increase in load time is observed across repetitions within the same session
        * <P2> The end-to-end workflow functions correctly after the user refreshes the browser page mid-session
            - Complete the hierarchy browse and filter workflow including applying an element filter
                - Refresh the browser page
                    - The report reloads with its saved state or prompts the user to re-apply unsaved changes
                    - The hierarchy browse feature remains functional after the page reload
                    - No crash or permanent loss of the hierarchy browse capability occurs after the reload
    - Customer scenario: ResMed Geography hierarchy drill and filter
        * <P1> A user can navigate the Geography hierarchy from Country to USA to Region elements and drag "North" to the Report Filter in a single end-to-end workflow
            - Open the Library Report Editor and locate the Geography User Hierarchy in the Data Explorer
                - Expand the Geography hierarchy to see its top-level attributes including "Country"
                    - Click "Country" to see its element list including elements such as "USA", "Canada", "Mexico"
                        - Click "USA" to drill into the child attributes (for example Region, Call Center, Distribution Center)
                            - Click "Region" to see its element list filtered to the regions of USA (for example North, South, East, West)
                                - Drag "North" from the Region element list to the Report Filter
                                    - The Report Filter shows a Region element filter for "North"
                                    - The report grid data is filtered to show only the North region records
                                    - The full workflow completes without any error or unexpected behavior
        * <P1> The Geography hierarchy drill in Library produces the same element lists and stop conditions as the same drill in BI Web
            - Perform the geography drill sequence (Country attribute → USA element → Region child attribute → Region elements) in Library
                - Note the Region elements displayed after the cascading filter
                    - Perform the same drill sequence in BI Web using the same project and hierarchy
                        - The Region elements shown in Library for the USA filter match those shown in BI Web exactly
                        - Any stop conditions (locked or childless attributes) appear at the same points in both products
    - Customer scenario: BfA Year hierarchy navigation
        * <P1> A user can navigate the Year hierarchy to reach Report Month elements filtered to a specific year, following the documented BfA reproduction path
            - Open the Library Report Editor and locate the Year hierarchy in the Data Explorer (containing Year, Report Year, and Report Month attributes)
                - Expand the hierarchy and click the "Report Year" attribute to see its element list
                    - The element list includes available years such as "2023", "2024", "2025", "2026"
                        - Click the element "2025" to drill into the child attributes
                            - The "Report Month" attribute appears as a child of "2025" in the browse panel
                                - Click "Report Month" to open its filtered element list
                                    - Only the twelve months of 2025 are shown (January 2025 through December 2025)
                                    - No months from other years appear in the filtered element list
        * <P1> Dragging "January 2025" from the Report Month element list to the Report Filter creates the correct Report Month element filter
            - Navigate to the January 2025 element within the Year → Report Year 2025 → Report Month hierarchy path
                - Drag "January 2025" from the element list to the Report Filter
                    - The Report Filter shows a Report Month element filter for "January 2025"
                    - The report data updates to show only January 2025 records
                    - The attribute referenced in the filter is "Report Month" (not "Report Year" or "Year")
        * <P1> The three-level Year hierarchy behavior in Library matches the documented Developer application behavior used as the BfA parity reference
            - Perform the Year → Report Year → Report Month drill in the Library Report Editor
                - Record the elements shown at each level and the cascading filter behavior
                    - Perform the same drill sequence in the Desktop Developer application on the same project and hierarchy
                        - The element lists and cascading filter behavior at each level in Library match those in Developer
                        - No level appears browsable in Developer but non-browsable in Library, or vice versa

- Core Functional Flows
    - User Hierarchy tree expansion in Data Explorer
        * <P0> Expanding a User Hierarchy node in the Data Explorer reveals its top-level attributes in a tree structure
            - Open a report in the Library Report Editor with the Data Explorer panel visible
                - Locate a User Hierarchy node in the Data Explorer panel (distinct from System Hierarchy nodes)
                    - Click or tap the expand control on the User Hierarchy node
                        - The hierarchy expands and shows its top-level attributes listed as child nodes in a tree view
                        - No element list is displayed at this stage — only attribute names appear as tree nodes
                        - The tree view is visually distinct from the flat list view that existed before this release
                        - The hierarchy node label and icon remain visible after expansion
        * <P1> Expanding a second User Hierarchy node while the first is already expanded does not collapse the first hierarchy
            - Expand User Hierarchy A in the Data Explorer so that its top-level attributes are visible
                - Without collapsing Hierarchy A, locate and expand User Hierarchy B
                    - Hierarchy B shows its own top-level attributes as child nodes
                    - Hierarchy A remains expanded and its attributes remain visible simultaneously
                    - No state conflict or visual overlap between the two expanded hierarchies occurs
        * <P1> Collapsing an expanded User Hierarchy node hides its child attributes
            - Expand a User Hierarchy node so its top-level attributes are visible
                - Click or tap the collapse control on the same hierarchy node
                    - The attribute nodes disappear and only the hierarchy node itself remains
                    - The hierarchy node icon reflects the collapsed state
        * <P1> Re-expanding a previously collapsed User Hierarchy reloads its top-level attributes correctly
            - Expand, then collapse, then re-expand the same User Hierarchy node
                - The top-level attributes are displayed again after the second expansion
                    - No stale data, blank panel, or missing attributes appear on re-expansion
        * <P2> A User Hierarchy with no attributes defined expands without producing an error dialog
            - Locate a User Hierarchy in the Data Explorer that contains no attributes
                - Click to expand the hierarchy node
                    - An empty-state message or placeholder appears inside the expanded section
                    - No crash, no error dialog, and no broken layout occurs
    - Attribute element list display on attribute click
        * <P1> Clicking a top-level attribute within an expanded User Hierarchy reveals its element list in the browse panel
            - Expand a User Hierarchy in the Data Explorer to see its top-level attributes
                - Click one of the top-level attribute nodes (for example "Country")
                    - The browse panel transitions to show the element list for that attribute
                    - Individual elements (for example "USA", "Canada", "Mexico") are listed in the panel
                    - The attribute name appears as a context label or breadcrumb above the element list
        * <P1> The first batch of elements loads promptly on initial attribute click; a loading indicator is shown if the fetch takes noticeable time
            - Click a top-level attribute in a User Hierarchy that has a large number of elements
                - The first set of elements appears in the browse panel
                    - If the load takes more than a brief moment, a loading indicator (spinner or progress bar) is visible during the fetch
                    - The panel does not remain blank without any visual feedback
                    - The loading indicator disappears once the first batch is displayed
        * <P1> Clicking an attribute reached via a hierarchy node triggers element list display; clicking the same attribute accessed without going through a hierarchy node does not
            - Expand a User Hierarchy node and click one of its child attributes
                - The element list for that attribute is shown in the browse panel
            - Navigate to the same attribute by clicking it directly in the flat attribute list outside any hierarchy
                - No element list browse panel appears
                - The attribute interaction behaves identically to its behavior before this release
        * <P2> The element list browse panel includes a back-navigation control that returns the user to the parent level
            - Click an attribute within a User Hierarchy to open its element list
                - Confirm a back-navigation control (back button or breadcrumb link) is visible in the browse panel header
                    - Clicking the back control returns the panel to the parent attribute list or hierarchy root
                    - No data is lost or corrupted when navigating back
    - Multi-level hierarchy drill with cascading ancestor filter
        * <P0> Clicking an element in the element list drills into the attribute's child attributes and the child attributes are filtered by the selected element
            - Navigate to the Country attribute within a Geography User Hierarchy and open its element list
                - Click the element "USA" in the element list
                    - The browse panel transitions to show the child attributes of Country (for example Region, Call Center, Distribution Center)
                    - These child attributes are shown within the context of the selected element "USA"
                    - The parent element selection ("USA") is reflected in the browse panel header or breadcrumb
        * <P1> Only the child attributes defined in the User Hierarchy for the selected parent element are shown after drilling
            - Click a top-level attribute to see its elements, then click one of the elements to drill into child attributes
                - Only child attributes that the User Hierarchy defines for the selected parent element appear in the browse panel
                - Attributes that are siblings of the parent (not children of the selected element) are not shown at this level
        * <P1> Clicking a child attribute after drilling from an element shows only the elements of that child attribute that are associated with the selected ancestor element
            - Drill into the Country attribute of a Geography hierarchy, click "USA", then click the "Region" child attribute
                - The element list for Region shows only the Region elements belonging to the USA geography
                - Region elements belonging to Canada, Mexico, or other countries do not appear in the list
        * <P1> Three-level hierarchy drill shows the correct cascading filter at every intermediate level
            - Open a Year hierarchy that has Year as the top level, Report Year as the second level, and Report Month as the third level
                - Click the "Report Year" attribute to see its element list
                    - Click the element "2025" to drill into the child attributes
                        - Click the "Report Month" child attribute to open its element list
                            - Only the twelve months of 2025 appear (January 2025 through December 2025)
                            - No months from 2024 or 2026 appear in the filtered element list
        * <P1> Navigating back to a parent level after drilling restores the correct browse state for that level
            - Drill from a User Hierarchy into a first-level attribute element list, then click an element to drill into child attributes
                - Use the back-navigation control to return to the parent element list
                    - The parent element list is shown again with the same elements as before drilling
                    - No stale child-level state bleeds into the parent view
        * <P2> Drilling into a second sibling child attribute after returning from the first sibling shows fresh element data without stale items from the first sibling
            - From a selected element, drill into the first child attribute (for example Region)
                - Navigate back and drill into a different child attribute of the same element (for example Call Center)
                    - The element list for Call Center is shown, correctly filtered by the ancestor element selection
                    - The list does not retain stale Region elements from the prior browse
        * <P1> The element count visible in a child attribute list after drilling from a parent element is fewer than the total unfiltered count for that attribute, confirming the cascading ancestor filter is applied and not merely a label change
            - Access the Region attribute in a Geography hierarchy directly (without any ancestor filter selected) and note the total number of Region elements visible (for example 8 total Region elements)
                - Navigate to the Country attribute, click the element "USA" to drill into child attributes, then click the "Region" child attribute
                    - The Region element list shows fewer elements than the unfiltered total (for example 7 Region elements, not all 8)
                    - The reduction in count confirms the cascading ancestor filter is active
                    - The specific elements visible correspond to the Region elements associated with the USA geography, not the full Region set
    - Leaf-node stop condition: attribute with no child attributes
        * <P1> An attribute that has no child attributes in the User Hierarchy displays its element list without offering any drill-down affordance
            - Navigate through a User Hierarchy until reaching a terminal attribute (one with no children defined)
                - Click the terminal attribute to open its element list
                    - The element list for that attribute is displayed in the browse panel
                    - No expand arrow, drill indicator, or clickable element-to-child affordance appears
                    - The browse panel communicates visually that this is the deepest browsable level on this path
        * <P1> Elements of a leaf-node attribute (no children) can still be dragged to the Report Filter
            - Navigate to a leaf-node attribute and open its element list
                - Drag one of the displayed elements from the browse panel to the Report Filter area
                    - An attribute element list filter is created in the Report Filter for the dragged element
                    - The report re-executes with the filter applied
        * <P2> A leaf-node attribute at the deepest level of a hierarchy with four or more levels correctly stops the drill and shows only its element list
            - Navigate a hierarchy with at least four levels and reach the deepest attribute
                - Click the deepest attribute to open its element list
                    - The element list is shown without any child-drill affordance
                    - No error or unexpected navigation occurs at this terminal node
        * <P2> Activating "Browse Child Attributes" on an element of a leaf attribute (an attribute with no defined children) shows an empty child attribute list rather than an error or a hidden panel
            - Navigate to a leaf attribute and open its element list
                - Locate the "Browse Child Attributes" action label on one of the elements in the list
                    - Activate "Browse Child Attributes" on that element
                        - An empty child attribute list or empty-state placeholder is shown in the browse panel
                        - No error dialog, crash, or unexpectedly hidden panel occurs
                        - The back-navigation control remains available and returns the user to the leaf attribute's element list
    - Leaf-node stop condition: locked attribute
        * <P1> A locked attribute in the User Hierarchy is displayed as a non-drillable node with a visual indicator
            - TESTER NOTE: Before executing the scenarios in this subcategory, confirm with the design team whether a locked attribute hides its element list entirely or displays an empty element list. The expected outcomes below assume the element list is hidden. If the design team confirms that a locked attribute shows an empty element list instead, update the expected outcomes in all three scenarios in this subcategory before execution.
            - Navigate through a User Hierarchy and reach an attribute that is designated as locked
                - Observe the attribute node in the browse panel
                    - The attribute is displayed with a visual cue (for example a lock icon or a distinct visual state) indicating it cannot be drilled further
                    - No element list is shown for the locked attribute
                    - No expand control or drill-down action is available on the locked attribute node
        * <P1> Clicking or pressing Enter on a locked attribute node produces no error and no navigation
            - Locate a locked attribute node in the hierarchy browse panel
                - Click or activate the locked attribute
                    - No error dialog appears
                    - No element list is displayed
                    - The browse panel remains in its current state with the locked attribute visible but not expanded
        * <P2> When a locked attribute appears at an intermediate level alongside non-locked sibling attributes, the sibling attributes remain fully accessible
            - Navigate to a hierarchy level that contains both a locked attribute and one or more non-locked sibling attributes
                - Confirm the locked attribute is shown as non-drillable
                    - Click one of the non-locked sibling attributes
                        - The sibling attribute's element list opens correctly
                        - The locked attribute state does not interfere with sibling attribute browsing
    - System Hierarchy browse guard
        * <P1> Expanding a System Hierarchy node in the Data Explorer does not produce attribute or element hierarchy browse behavior
            - Locate a System Hierarchy node in the Data Explorer panel
                - Click or expand the System Hierarchy node
                    - The System Hierarchy behaves as it did before this release (existing folder-style expansion if applicable, or no expansion)
                    - No attribute tree view or element browse panel appears
                    - No drill-down affordance appears for the System Hierarchy
        * <P1> The System Hierarchy node is visually or textually distinguishable from User Hierarchy nodes in the Data Explorer
            - Open the Data Explorer with both a System Hierarchy node and at least one User Hierarchy node visible
                - Observe the icon, label, or other visual attribute of each hierarchy type
                    - The System Hierarchy and User Hierarchy nodes are visually differentiated so the user can identify which type is which
        * <P2> Any items exposed by a System Hierarchy node cannot be dragged to the Report Filter to create an element list filter
            - If the System Hierarchy exposes any browsable items in the Data Explorer
                - Attempt to drag one of those items to the Report Filter
                    - No attribute element list filter is created in the Report Filter as a result of the drag
                    - The drag action either has no visible effect or shows a visual cue that the item is not a valid drop target
    - Attribute accessed without hierarchy path guard
        * <P1> Clicking an attribute in the Data Explorer that was accessed outside a User Hierarchy path does not open an element browse panel
            - Open the Data Explorer in the Library Report Editor
                - Navigate to an attribute via the flat attribute list or a standard folder — not via a User Hierarchy node
                    - Click the attribute
                        - No element list browse panel is displayed
                        - The attribute click behavior is identical to its behavior before this release
                        - No error message, crash, or unexpected panel appears
        * <P1> All pre-existing interactions available on a non-hierarchy attribute (such as adding to the report template) continue to work after this feature is deployed
            - Navigate to an attribute in the Data Explorer without going through a User Hierarchy
                - Perform a pre-existing interaction on that attribute (for example dragging it to the report grid to add it as a template attribute)
                    - The interaction completes successfully
                    - The report template is updated as expected
                    - No regression in attribute behavior for the non-hierarchy browse path occurs
    - Drag element from hierarchy browse view to Report Filter
        * <P0> Dragging an element from the hierarchy element list to the Report Filter creates an attribute element list filter and the report re-executes with the filter applied
            - Navigate through a User Hierarchy to an attribute's element list (for example the Region attribute showing North, South, East, West)
                - Drag the element "North" from the browse panel to the Report Filter area
                    - An attribute element list filter appears in the Report Filter (for example "Region IN {North}")
                    - The report re-executes and the data is filtered to show only records matching the selected element
                    - The filter label correctly displays both the attribute name ("Region") and the element name ("North")
        * <P1> Drag-and-drop from an element list at a deep hierarchy level (third level or deeper) creates a filter for the correct attribute and element
            - Drill through a User Hierarchy to a third-level attribute element list (for example Report Month under 2025 under Report Year)
                - Drag an element from this deep-level list (for example "January 2025") to the Report Filter
                    - An element list filter is created for the correct third-level attribute ("Report Month") and the specific element ("January 2025")
                    - The filter does not incorrectly reference a parent attribute or a path-specific identifier
        * <P1> Dropping an element outside the Report Filter drop zone produces no filter and shows a clear visual indication that the area is not a valid drop target
            - Navigate to an element list in the hierarchy browse view
                - Drag an element toward the report grid or canvas area (not toward the Report Filter panel)
                    - No attribute element list filter is created in the Report Filter
                    - A visual cue (for example a "no drop" cursor or the absence of a drop highlight) indicates the target area does not accept this drag
        * <P1> Attempting to drag an element when no Report Filter panel is visible does not cause an error
            - Open a report that does not currently display a Report Filter section
                - Drag an element from the hierarchy browse panel toward the report area
                    - Either the Report Filter drop zone is revealed automatically during the drag, or the drag ends with no effect and no error dialog
        * <P2> Dragging an element from the hierarchy browse to the Report Filter does not interfere with the existing behavior of dragging objects from the Object Browser to the report grid
            - Open a report and drag an attribute from the standard Object Browser onto the report grid
                - Confirm the attribute is added to the report grid and the report executes
                    - Then drag an element from the hierarchy browse panel to the Report Filter
                        - The element filter is created correctly in the Report Filter
                        - The report grid attribute added in the first drag remains on the grid
                        - Neither drag operation produces an error or disrupts the other
    - Element list predicate merge: same attribute at root or first level
        * <P0> Dragging a second element of the same attribute to the Report Filter merges it into the existing predicate rather than creating a duplicate
            - Navigate to the Region attribute in a User Hierarchy and drag the element "North" to the Report Filter
                - Confirm the Report Filter shows "Region IN {North}"
                    - Without removing the Region filter, navigate back to the Region element list in the hierarchy browse
                        - Drag the element "South" from the same Region element list to the Report Filter
                            - The Report Filter shows "Region IN {North, South}" as a single combined predicate
                            - The total number of predicates for the Region attribute in the Report Filter remains one
        * <P1> Dragging a third element of the same attribute further extends the existing merged predicate
            - Add two elements of the same attribute to the Report Filter via drag-and-drop, resulting in a single merged predicate
                - Navigate back to the same attribute element list and drag a third element to the Report Filter
                    - The predicate is updated to include all three elements (for example "Region IN {North, South, East}")
                    - Only one predicate for that attribute exists in the Report Filter after the third drag
        * <P1> Adding a second element via drag-and-drop or via the context menu both merge into the same Report Filter element list predicate rather than creating separate filter conditions
            - Add one element to the Report Filter via drag-and-drop to create an initial element list predicate
                - Right-click a second element of the same attribute and select "Add to Filter" from the context menu
                    - The second element is merged into the existing predicate, not added as a new separate predicate
                    - The result is equivalent to having added both elements via the same method
    - Element list predicate creation when no valid merge target exists
        * <P1> Adding an element from an attribute whose existing element list predicate is nested inside a NOT operator creates a new top-level predicate instead of merging
            - Set up a Report Filter containing an element list predicate for Region nested inside a NOT operator (for example "NOT (Region IN {South})")
                - Navigate to the Region attribute element list in the hierarchy browse view
                    - Drag a Region element (for example "North") to the Report Filter
                        - A new top-level predicate is created in the Report Filter (for example "Region IN {North}")
                        - The existing NOT-nested predicate for Region is unchanged (still "NOT (Region IN {South})")
                        - No merge between the new predicate and the nested predicate occurs
        * <P2> Adding an element from an attribute whose existing predicate is inside a set relation creates a new predicate rather than merging
            - Set up a Report Filter where a Region element list predicate is part of an AND or OR grouping
                - Drag another Region element to the Report Filter
                    - A new predicate is created alongside the grouped predicate
                    - The existing AND/OR grouping structure is not altered
                    - The new element does not appear inside the existing set relation
        * <P2> Adding the first element for an attribute that has no existing filter in the Report Filter creates a new predicate correctly
            - Open a report with a Report Filter that contains no element list predicate for the target attribute
                - Drag an element from the hierarchy browse view to the Report Filter
                    - A new element list predicate is created for that attribute containing exactly the dragged element
                    - No merge-lookup error or blank predicate entry appears in the Report Filter
    - Right-click context menu add element to Report Filter
        * <P1> Right-clicking an element in the hierarchy browse view opens a context menu that includes an "Add to Filter" option
            - Navigate to an attribute's element list in the hierarchy browse panel
                - Right-click an element node in the list
                    - A context menu appears with at least one option visible
                    - An option labeled "Add to Filter" or equivalent is present in the context menu
        * <P1> Selecting "Add to Filter" from the context menu creates an attribute element list filter identical in structure to one created by drag-and-drop
            - Right-click an element in the hierarchy browse panel and select "Add to Filter"
                - The Report Filter shows an attribute element list filter for the selected attribute and element
                    - The predicate structure (attribute, element, predicate type) matches what drag-and-drop would produce for the same element
        * <P1> Dismissing the context menu without selecting any option leaves the Report Filter and browse panel state unchanged
            - Right-click an element to open the context menu
                - Press Escape or click outside the context menu to dismiss it
                    - The context menu closes without any action taken
                    - No filter is added to the Report Filter
                    - The hierarchy browse panel remains at the same level and state as before the right-click
        * <P2> The context menu is available on an element at a deep hierarchy level (third level or deeper after cascading drill)
            - Drill through a User Hierarchy to a third-level attribute's element list
                - Right-click an element at this depth
                    - The context menu appears with the "Add to Filter" option available
                    - The option functions the same as at a first-level attribute
    - Incremental element loading on scroll through large list
        * <P1> Scrolling to the bottom of an attribute's element list triggers the loading of additional elements when more remain on the server
            - Click an attribute in a User Hierarchy that has more elements than the initial page size (for example more than 50 elements)
                - The first batch of elements appears in the browse panel
                    - Scroll to the bottom of the visible element list
                        - A loading indicator appears briefly at the bottom of the list
                        - The next batch of elements is appended below the existing ones
                        - The newly loaded elements are visible after scrolling continues
        * <P1> All elements of a large attribute can be reached by repeated scrolling without any elements being skipped or duplicated
            - Open an attribute with 100 or more elements in the hierarchy browse panel
                - Scroll repeatedly through the list until no new elements appear on scrolling
                    - Every element is accessible without gaps in the sequence
                    - No element appears more than once in the list
                    - The total elements visible after complete scrolling matches the expected count for that attribute
        * <P1> A loading indicator appears during an incremental fetch and disappears once the new batch is received
            - Scroll to the bottom of a large element list to trigger an incremental load
                - Observe the loading indicator appearing at the bottom of the list
                    - After the batch arrives, new elements are appended and the indicator disappears
                    - The transition between "loading" and "loaded" state is visually clear
        * <P2> When all elements have been loaded, scrolling further does not trigger additional load attempts or show a spinner
            - Scroll through an attribute's element list until all elements have been loaded (the final batch has been appended)
                - Scroll to the very bottom once more
                    - No loading indicator appears
                    - No additional network request for elements is made
                    - The browse panel shows the last element clearly with no further content below
        * <P2> Incremental loading in the hierarchy browse panel does not break folder-browsing elsewhere in the Data Explorer
            - Trigger incremental loading in the hierarchy browse panel for a large element list
                - While elements are loading or after loading completes, open a standard folder in the Data Explorer
                    - The standard folder's contents display correctly
                    - All items in the folder are visible without any missing or duplicated entries
                    - No visual corruption or error message appears in the folder view
    - Search within element list in attribute browse panel
        * <P1> The element search control is not visible when the browse panel is showing the attribute list level — it appears only after clicking an attribute to reach the element list level
            - Expand a User Hierarchy in the Data Explorer so its top-level attribute list is shown in the browse panel
                - Confirm no element search text input is visible in the browse panel while the attribute list is displayed
                    - Click a top-level attribute to transition to the element list view
                        - The element search control becomes visible in the browse panel
                        - Typing in the search control filters the element list correctly
                        - Navigating back to the attribute list level causes the search control to disappear again
        * <P1> Typing a search term in the element search box narrows the displayed element list to only the matching elements
            - Open an attribute's element list in the hierarchy browse panel with the element search box visible
                - Type a search term (for example "jan") in the element search box
                    - The element list updates to show only elements whose names contain the typed term
                    - Elements that do not match are hidden from the view
                    - The results update progressively as more characters are typed
        * <P1> The element search retrieves results from the server, so elements not in the initially loaded batch can appear in search results
            - Open an attribute with a large number of elements where an element of interest appears only in later pages of results
                - Type a search term specific to that element
                    - The search result includes the element even though it was not in the initially visible batch
                    - The element appears in the search results without the user needing to manually scroll through all pages first
        * <P1> Clearing the search term restores the full element list starting from the first page
            - Type a search term in the element search box to filter the results to a subset of elements
                - Clear the search term by deleting all characters or using a clear button
                    - The element list resets to the full unfiltered view
                    - Incremental loading from the start of the list is available again
        * <P1> Incremental loading within search results works when the search matches more elements than a single page can display
            - Type a broad search term that is expected to match more elements than the initial page size
                - Scroll to the bottom of the search result list
                    - Additional elements matching the search term are appended from the server
                    - The search term filter remains active during incremental loading of search results
        * <P2> When no elements match the search term, a clear empty-state message is displayed
            - Type a search term that is unlikely to match any element in the attribute
                - The element list shows an empty state or a "no results found" message
                - No error dialog or completely blank panel without any context appears
        * <P2> Searching within an already-filtered child attribute element list (after cascading drill) applies the search only to the currently filtered set
            - Drill through a User Hierarchy to a filtered child attribute element list (for example Report Month filtered to 2025)
                - Type a search term in the element search box
                    - The search narrows the already-filtered set (for example only 2025 months containing "Jan" appear)
                    - The cascading ancestor filter context is preserved; results from other years do not appear
    - Local attribute search within hierarchy browse
        * <P2> Typing a search term while viewing the hierarchy's attribute list filters the attributes locally without making a server request
            - Expand a User Hierarchy in the Data Explorer to display its top-level attributes
                - Locate and use the local search or filter input for the attribute list
                    - Type a partial attribute name (for example "Reg" to find "Region")
                        - The attribute list is filtered immediately to show only attributes whose names contain the typed characters
                        - No loading indicator appears during the local filtering (the result is immediate)
                        - No network request is triggered by attribute search
        * <P2> Clearing the local attribute search restores the full attribute list without any server request
            - Apply a local attribute search to filter the attribute list to a subset of attributes
                - Clear the search input
                    - The full attribute list is restored immediately
                    - No network request or loading delay occurs during the restoration of the full list
    - Duplicate attribute reachable via two hierarchy paths
        * <P2> When the same attribute appears as a child of two different nodes in the hierarchy, both instances are independently browsable and show the correct element list for their respective paths
            - Navigate a User Hierarchy where a particular attribute (for example "A2") appears both as a direct child of the hierarchy root and as a child of another element's drill path
                - Navigate to A2 via the hierarchy root path and open its element list
                    - The element list is shown correctly for this path
                - Navigate to A2 via the second path (through element E1 of attribute A1) and open its element list
                    - The element list is shown correctly for this second path
                        - Interacting with the A2 instance on one path does not affect the browse state of the A2 instance on the other path
        * <P2> Dragging an element from a duplicate attribute instance creates an element list filter that references the correct attribute identity, not a path-specific identifier
            - Navigate to the same attribute via one of its two hierarchy paths
                - Drag an element from its element list to the Report Filter
                    - The filter is created using the attribute's actual identity (name and identifier as known to the report)
                    - The report executes and returns data filtered to the dragged element only
                    - The filter is not corrupted by any path-specific internal key used for tree navigation
    - Element list prompt pre-populated from selected elements
        * <P2> Creating a new element list prompt from the hierarchy browse view pre-populates the selected elements as default answers in the prompt dialog
            - Navigate to an attribute's element list in the hierarchy browse panel and select one or more elements
                - Open the prompt creation dialog from the element list (for example via a "Create prompt from selection" option)
                    - The prompt creation dialog opens with the selected elements already listed as default answer choices
                    - The default answers field is populated rather than empty
        * <P3> Removing a pre-populated element from the default answers in the prompt creation dialog and saving produces a prompt with only the remaining defaults
            - Create an element list prompt with two pre-populated default elements
                - Remove one of the two pre-populated elements from the default answers list in the dialog
                    - Save the prompt
                        - The saved prompt uses only the remaining element as its default answer
                        - The removed element does not appear in the default answers when the prompt is triggered later
    - Multiple elements from the same attribute added via sequential drag operations
        * <P1> Adding a third element of the same attribute to an existing two-element merged predicate further extends the merged predicate to include all three elements
            - Drag two elements of the same attribute to the Report Filter, resulting in a merged two-element predicate
                - Navigate back to the same attribute element list in the hierarchy browse panel
                    - Drag a third element from that same attribute to the Report Filter
                        - The Report Filter shows a single predicate for that attribute containing all three elements
                        - The predicate count for that attribute in the Report Filter is still one
        * <P2> The order in which multiple elements are dragged to the Report Filter does not affect the correctness of the merged predicate
            - Drag elements A, then B, then C from the same attribute to the Report Filter in that order
                - Confirm all three elements are present in a single merged predicate
                    - Drag elements C, then A, then B from the same attribute in a fresh session
                        - The merged predicate contains the same three elements
                        - The report filter is applied identically regardless of the drag order
    - Report re-execution after element filter is applied
        * <P0> After adding an element to the Report Filter via drag-and-drop, the report data changes to show only records matching the filter
            - Open a live report in the Library Report Editor showing data from multiple attribute elements
                - Drag an element (for example "North") from the hierarchy browse to the Report Filter
                    - The Report Filter shows the new element filter (for example "Region IN {North}")
                    - The report data is refreshed and shows only the records for the selected element
                    - The change is visible in the report view without requiring a manual page refresh
        * <P1> After removing a filter that was created via hierarchy browse drag-and-drop, the report data reverts to the pre-filter state
            - Add an element filter via hierarchy drag-and-drop and confirm the report data updates
                - Remove the element filter from the Report Filter panel
                    - The report re-executes and returns to showing all records without the element filter
                    - No residual filtering effect remains in the report
        * <P2> Applying multiple element filters from different attributes via sequential drag-and-drop operations produces the correctly combined filter on the report
            - Drag an element from Attribute A to the Report Filter
                - Confirm the report is filtered by Attribute A's element
                    - Drag an element from Attribute B (a different attribute) to the Report Filter
                        - The Report Filter shows both predicates: one for Attribute A and one for Attribute B
                        - The report is filtered by the intersection of both element conditions
                        - The data update reflects both filters applied simultaneously
    - End-of-list state after all elements are loaded
        * <P2> When all elements for an attribute fit within the initial page, no scroll-based load is triggered and no loading indicator appears
            - Click an attribute in a User Hierarchy that has a small number of elements (fewer than the page size)
                - All elements appear in the browse panel without any scroll
                    - Scrolling to the bottom of the complete list shows no loading indicator
                    - No network request for additional elements is triggered
        * <P2> After exhausting all elements through scrolling, the end-of-list state is visually communicated without a spinner
            - Load all elements for a large attribute by scrolling through the entire list until no new elements appear
                - Scroll to the very bottom one more time
                    - No loading spinner or loading indicator appears at the bottom
                    - The browse panel rests at the final element with no additional content below
    - Item action labels at each browse level
        * <P1> An attribute node in the hierarchy displays a "Browse Elements" label or equivalent action indicator, and activating it opens the element list for that attribute
            - Expand a User Hierarchy in the Data Explorer to view its top-level attributes
                - Hover over or right-click a top-level attribute node
                    - A "Browse Elements" label or equivalent action control is visible on or near the attribute node
                    - Activating the control opens the element list for that attribute in the browse panel
        * <P1> An element node in the hierarchy displays a "Browse Child Attributes" label or equivalent action indicator, and activating it opens the child attribute list filtered by that element
            - Navigate to an attribute element list in the hierarchy browse panel and locate an element that has child attributes
                - Hover over or right-click the element node
                    - A "Browse Child Attributes" label or equivalent action control is visible on or near the element node
                    - Activating the control drills into the child attributes filtered by the selected element
        * <P2> The action labels alternate correctly at every level of the hierarchy — attribute nodes always show the element-browsing label and element nodes always show the child-attribute-browsing label
            - Drill through a User Hierarchy to the third level and observe the action labels at each step
                - At each attribute node, confirm the element-browsing label ("Browse Elements" or equivalent) is present
                - At each element node that has children, confirm the child-attribute-browsing label ("Browse Child Attributes" or equivalent) is present
                    - No level shows a missing label, a raw key string, or an incorrect label type for the item's role in the hierarchy
    - Browse panel header title updates at each drill level
        * <P1> The browse panel header title changes to reflect the current level name as the user drills from hierarchy root through attribute to element to child attribute
            - Expand a User Hierarchy (for example Geography) and note the browse panel header title
                - Click the "Country" attribute to open its element list
                    - The browse panel header title updates to reflect "Country" as the current level
                        - Click the element "USA" to drill into child attributes
                            - The browse panel header reflects the selected element ("USA") or the current context
                                - Click the "Region" child attribute to open its element list
                                    - The browse panel header title updates to reflect "Region" or the full navigation path up to Region
                                    - At no point does the header retain a stale title from a prior level
        * <P2> Navigating back from a deep drill level causes the browse panel header to revert to the correct title for the parent level
            - Drill through a Geography hierarchy to a deep level (for example Country → USA → Region)
                - Note the browse panel header title at the Region element list level
                    - Use the back-navigation control to return one level up
                        - The browse panel header title updates to reflect the parent level (for example the Country attribute or the USA element context)
                        - The header does not skip levels or retain the deeper-level title after navigating back
    - Data Explorer header navigation via folder view switcher
        * <P2> The Data Explorer header provides a view-switching control (combobox, tab, or equivalent) that allows the user to switch between Hierarchies, Attributes, Metrics, and My Personal Objects views
            - Open the Library Report Editor with the Data Explorer panel visible
                - Locate the folder view-switching control in the Data Explorer header
                    - Select "Hierarchies" from the view-switcher to display the hierarchy list
                        - Confirm User Hierarchy nodes are listed in the Data Explorer
                            - Select "Attributes" from the view-switcher
                                - The Data Explorer updates to show the flat attribute list and the hierarchy list is no longer displayed
                                - No filter is inadvertently applied to the report as a result of switching views
        * <P2> Switching the Data Explorer folder view while a hierarchy browse panel is open closes or resets the browse panel without error
            - Browse a User Hierarchy in the Data Explorer until an element list is visible in the browse panel
                - Use the header view-switcher to switch to the Attributes view
                    - The hierarchy browse panel closes or resets to a neutral state
                    - The Attributes view is displayed in the Data Explorer panel
                    - No crash, no error dialog, and no residual browse panel content remains after the view switch

- Error Handling / Recovery
    - Network error and recovery during element fetch
        * <P1> When an element fetch fails due to a network problem, the browse panel shows an error state and offers a way to retry
            - Navigate to a User Hierarchy attribute whose element list is about to be fetched
                - When the network request for elements fails (due to timeout or connectivity loss)
                    - The browse panel shows a visible error state (not a blank white panel)
                    - A retry or reload action is available in the browse panel
                    - No crash, no data corruption, and no error that breaks the rest of the report editor occurs
        * <P1> Triggering the retry action after an element fetch failure successfully loads the element list when the network has recovered
            - Encounter a failed element fetch and see the error state in the browse panel
                - Click the retry or reload action
                    - The element list loads correctly after the network connection has recovered
                    - The browse panel returns to the normal element list view
                    - The user is at the correct attribute level (the same level that was being browsed before the error)
        * <P2> When an incremental fetch fails mid-scroll, the previously loaded elements remain visible and an error indicator appears at the bottom of the list
            - Scroll to the bottom of a large element list to trigger an incremental load
                - When the incremental fetch fails (network interruption)
                    - All elements that had already loaded remain visible in the browse panel
                    - An error indicator or message appears at the bottom of the list in place of the new elements
                    - A retry control is visible at the bottom of the list
    - Element search failure in browse panel
        * <P2> When a search request fails while the search box is active, the browse panel shows an error indicator near the search area, preserves the typed search term, and provides a way to retry or clear
            - Navigate to an attribute's element list in the hierarchy browse panel and type a search term in the element search box
                - When the search request to the server fails (for example due to a network interruption while the search is in progress)
                    - An error indicator appears in the browse panel near the search area — not a blank or fully frozen panel
                    - The search term the user typed remains visible in the search box after the failure
                    - The element list retains the state it had before the search was attempted, or shows the partial results already received before the failure
                    - A retry or clear action is available so the user can either attempt the search again or clear the search term and return to the unfiltered element list
                    - No crash, no navigation away from the current browse level, and no unintended change to the Report Filter occurs as a result of the search failure

- Regression / Known Risks
    - Regression: existing Data Explorer attribute interactions unaffected
        * <P1> Non-hierarchy attributes in the Data Explorer continue to behave exactly as they did before this release
            - Open the Data Explorer and navigate to an attribute that is NOT inside any User Hierarchy (for example a plain attribute inside a standard folder)
                - Click the attribute
                    - No element list browse panel appears
                    - The attribute behaves the same way it did before this release (for example it can still be dragged to the report grid but does not open a browse panel)
        * <P1> Standard folder navigation in the Data Explorer continues to work after this feature is active
            - Open a standard (non-hierarchy) folder in the Data Explorer
                - Browse into the folder to view its child items
                    - Items inside the folder load and display as they did before this release
                    - No errors related to the hierarchy browse feature appear during standard folder navigation
        * <P1> Dragging an attribute from a standard Data Explorer folder to the report grid continues to work correctly
            - Open a report and locate an attribute inside a standard folder in the Data Explorer (not in a hierarchy)
                - Drag the attribute from the folder onto the report grid
                    - The attribute is added to the report grid
                    - The report executes with the attribute on the grid
                    - No error related to the new hierarchy browse feature appears during this operation
        * <P2> No filter is inadvertently added to the Report Filter when clicking an attribute in the Data Explorer outside the hierarchy path
            - Click an attribute in the Data Explorer via the non-hierarchy path (flat attribute list or standard folder)
                - Check the Report Filter panel after the click
                    - The Report Filter remains unchanged — no element list filter is added as a side effect of the attribute click
    - BI Web parity: hierarchy drill sequence produces matching results
        * <P1> Performing the same hierarchy drill sequence in Library Report Editor and in the current BI Web application yields identical element lists at every level
            - Set up access to both Library Report Editor and the BI Web application, both connected to the same project and the same User Hierarchy
                - In Library: expand the hierarchy, click the top-level attribute, note the elements shown
                    - In BI Web: browse the same hierarchy, navigate to the same top-level attribute
                        - The element list shown in Library for that attribute matches the element list shown in BI Web
            - In Library: click an element to drill into child attributes, then click a child attribute to see its filtered element list
                - In BI Web: perform the same drill sequence
                    - The filtered child element lists in Library and BI Web are identical in their content
        * <P1> Stop conditions in Library match the stop conditions for the same hierarchy in BI Web
            - Navigate to a leaf attribute in Library (one with no child attributes or one that is locked)
                - Navigate to the same attribute in BI Web
                    - BI Web displays the same attribute as a leaf node with the same non-drillable behavior
                    - No attribute appears as drillable in Library but not in BI Web, or vice versa
        * <P2> The visual hierarchy structure shown in Library browse matches the hierarchy structure as displayed in BI Web
            - Compare the parent-child attribute nesting shown in the Library Data Explorer hierarchy browse with the equivalent view in BI Web
                - The attribute nesting in Library reflects the same hierarchy structure as in BI Web
                - No additional or missing levels appear in Library compared to BI Web for the same User Hierarchy
        * <P3> Hierarchy element list load performance in Library is not significantly worse than in BI Web for the same attribute
            - Load a large element list for an attribute in Library and note the approximate elapsed time to display the first batch
                - Load the same element list in BI Web
                    - Library does not take significantly longer than BI Web to display the same element data
    - BI Web parity: drag-to-filter produces matching predicate structure
        * <P1> Dragging an element to the Report Filter in Library produces the same predicate structure as the equivalent action in BI Web
            - In Library: navigate to an element via the hierarchy browse and drag it to the Report Filter
                - Note the resulting predicate (attribute identity, element name, predicate function type)
                    - In BI Web: perform the same drag from the equivalent hierarchy browse to the report filter
                        - The predicate in the BI Web report filter matches the predicate Library produced in all observable aspects (attribute, element, predicate type)
        * <P1> Adding multiple elements from the same attribute via drag-and-drop results in a single merged predicate in both Library and BI Web
            - In Library: drag two elements of the same attribute to the Report Filter
                - Confirm Library shows one merged predicate with both elements
                    - In BI Web: drag the same two elements of the same attribute to the filter
                        - BI Web also shows a single merged predicate with the same elements
                        - The merge behavior is consistent between Library and BI Web
    - BI Web parity: browse header navigation controls
        * <P2> If BI Web displays a "Tree" view toggle or navigation-mode switcher in the hierarchy browse panel header, Library either offers a comparable control or the design documentation explicitly notes its intentional omission
            - Access the hierarchy browse panel in BI Web and observe whether a "Tree" view toggle or equivalent header navigation control is present
                - Access the hierarchy browse panel in Library Report Editor and observe whether a comparable control appears in the browse panel header
                    - If both products show a comparable control, confirm activating it in Library produces an equivalent visual result
                    - If Library intentionally omits the control, confirm the design documentation records this as a deliberate scope decision and verify that no user workflow in Library requires the control to complete the hierarchy browse and filter task
                    - If the control appears in Library without being documented in the design doc, flag it to the design team as an undocumented feature requiring scope confirmation

- Compatibility
    - Platform coverage: feature active in all deployment types without configuration
        * <P2> The hierarchy browse feature works in a cloud-hosted container deployment without any administrator enabling a feature flag
            - Access the Library Report Editor on a cloud-hosted container deployment (for example a container environment)
                - Open the Data Explorer and expand a User Hierarchy node
                    - The hierarchy expands and shows top-level attributes in tree view
                        - Clicking an attribute shows its element list
                            - Drag-and-drop to the Report Filter creates an element filter
                                - The complete browse and filter workflow functions without any prerequisite configuration step
        * <P2> The hierarchy browse feature works in an on-premises server deployment with the same behavior as a cloud-hosted deployment
            - Access the Library Report Editor deployed on an on-premises server
                - Open the Data Explorer and browse a User Hierarchy to reach an element list
                    - Drag an element to the Report Filter
                        - The element filter is created and the report re-executes correctly
                        - The behavior is identical to the cloud-hosted deployment
        * <P3> The hierarchy browse feature is accessible in the government-compliant cloud deployment without requiring special configuration
            - Access the Library Report Editor in the government-compliant cloud environment
                - Expand a User Hierarchy and browse to an element list
                    - All browse and filter operations function as expected with no errors specific to this deployment type

- Security
    - Privilege boundary: user without access to User Hierarchy
        * <P2> A user who does not have view permission for a specific User Hierarchy does not see that hierarchy in the Data Explorer
            - Log in as a user account that lacks view rights to a particular User Hierarchy
                - Open the Data Explorer in Library Report Editor
                    - The restricted User Hierarchy is not listed in the Data Explorer
                    - No error dialog appears for the absence of the hierarchy — the hierarchy is simply not shown
                    - Other User Hierarchies that the user has permission to see are unaffected
        * <P2> A user with read-only access to the report cannot apply a new element filter via hierarchy browse drag-and-drop
            - Log in as a user who has read-only access to the report (cannot edit or save changes)
                - Open the Data Explorer in the read-only report and browse a User Hierarchy to reach an element list
                    - Attempt to drag an element to the Report Filter
                        - The drag is either prevented with a clear visual indication, or the drop has no effect and a message explains that editing is not permitted
                        - The Report Filter is not modified
        * <P3> A user with partial access to a User Hierarchy (some attributes accessible, some restricted) sees a consistent browse view that omits inaccessible attributes without error placeholders
            - Log in as a user who can see some but not all attributes within a User Hierarchy
                - Browse the User Hierarchy in the Data Explorer
                    - Only the permitted attributes appear in the hierarchy browse panel
                    - No broken node, error placeholder, or "access denied" icon appears for the restricted attributes

- i18n
    - Localization: user-facing text in non-English locale
        * <P2> When the Library application is set to a non-English display language, all new labels and controls introduced by this feature appear in the configured language
            - Set the Library display language to a supported non-English locale (for example French, German, or Japanese)
                - Open the Data Explorer and browse a User Hierarchy
                    - Labels such as "Add to Filter", browse panel headers, loading messages, error messages, and empty-state text appear in the configured language
                    - No raw English placeholder text appears where a translated label is expected
                    - No internal identifier key appears in the user interface where a translated label should be shown
        * <P2> Element names stored in a non-ASCII encoding (for example Japanese, Chinese, or Arabic) display correctly throughout the hierarchy browse flow and in the Report Filter label
            - Browse a User Hierarchy where attribute or element names contain non-ASCII characters
                - Click attributes and elements with non-ASCII names to open their element lists and drill through levels
                    - The non-ASCII names display correctly in the browse panel at every level without garbled characters
                        - After dragging a non-ASCII-named element to the Report Filter via drag-and-drop
                            - The filter label in the Report Filter shows the correct non-ASCII element name without corruption

- Accessibility
    - Accessibility: keyboard navigation through hierarchy browse
        * <P2> The hierarchy browse panel is keyboard-navigable using standard Tab and Arrow key interactions
            - Open a User Hierarchy in the Data Explorer using mouse interaction
                - Switch to keyboard navigation by pressing Tab to focus the browse panel
                    - Use arrow keys to move focus between attribute nodes or element nodes in the browse panel
                        - Keyboard focus is visibly indicated on the currently selected item
                        - Pressing Enter or Space activates the focused item (expands an attribute or drills into an element)
        * <P2> An element can be added to the Report Filter using only keyboard input without requiring mouse drag-and-drop
            - Navigate to an element in the hierarchy browse panel using keyboard navigation (Tab and arrow keys)
                - Open the context menu using keyboard input (for example Shift+F10 or the application context menu key)
                    - The "Add to Filter" option is present and focusable in the context menu
                        - Pressing Enter on the "Add to Filter" option adds the element filter to the Report Filter
                        - The Report Filter updates with the new element filter

- Performance / Resilience
    - Element browse response time
        * <P2> The element list for a large attribute loads its first batch within a reasonable time without leaving the panel blank for an extended duration
            - Click an attribute in a User Hierarchy that contains at least 100 elements to trigger an element list fetch
                - Observe the browse panel as the fetch completes
                    - The first batch of elements appears within a time period that is acceptable for interactive use
                    - The loading indicator is shown during the fetch and replaced by the element list promptly after the data arrives
                    - No extended blank-panel state is observed under normal network conditions
    - Browse panel resilience after repeated interactions
        * <P2> The browse panel remains stable and responsive after multiple drill-down, scroll, and search interactions without requiring a page refresh
            - Open a User Hierarchy in the browse panel and drill down two levels into a child attribute
                - Scroll through the element list to trigger incremental loading, then type a search term, then clear the search term
                    - Navigate back to the parent attribute and drill into a different sibling attribute
                        - Confirm the browse panel displays the correct elements for the new path
                        - Confirm no residual data from the previous drill path appears in the new context
                        - Confirm the panel remains interactive and the Report Filter is unaffected by the navigation

- Out of Scope / Assumptions
    - Dashboard editor scope boundary
        * <P3> The hierarchy browse capability is absent from the dashboard editor — no attribute tree view or element browse panel appears when accessing the data panel in the dashboard editor
            - Open the dashboard editor and access the data panel
                - Locate a User Hierarchy node in the panel
                    - Confirm that clicking or expanding the hierarchy node does not produce the attribute tree or element browse panel behavior
                    - Confirm the dashboard editor treats hierarchy nodes the same way it did before this release
                    - Note that testing this out-of-scope behavior is a guard check only — no test cases in this plan exercise dashboard editor hierarchy browse
    - Filter type scope boundary
        * <P3> Dragging an element from the hierarchy browse view to a page-by filter or view filter area has no effect and does not create a predicate in those filter areas
            - Navigate the hierarchy browse panel to reach an element list
                - Drag an element toward the page-by filter area or view filter area (not the Report Filter)
                    - No predicate is created in the page-by or view filter panels
                    - The drag ends with no visible effect on those filter areas or shows a visual "no drop" indicator
                    - Note that only the Report Filter is a supported drop target per the design scope for this release
    - Drag-to-grid and canvas addition scope boundary
        * <P3> Adding an attribute to the report grid or report canvas by dragging from the Data Explorer hierarchy browse panel is not tested in this plan — that capability is a separate delivery not covered in this release per design doc §4.3
            - Note as a test team assumption that dragging an element or attribute from the hierarchy browse panel to the report grid or report canvas is explicitly out of scope for this release
                - Design doc §4.3 limits drag-and-drop support to the Report Filter drop zone only for this release; the Jira feature description's reference to adding an attribute to the report grid via drag reflects aspirational intent that was narrowed to Report Filter only during the design phase
                    - Confirm that no test case in this plan requires or validates grid addition or canvas addition via drag from the hierarchy browse panel
                        - If a tester observes that dragging from the hierarchy browse panel to the report grid results in an attribute being added to the grid, flag that behavior to the design team as an undocumented side effect rather than treating it as a confirmed expected outcome within this plan's scope
    - Direct endpoint testing assumption
        * <P3> The new data browsing endpoint is verified only through Library user interface interactions — no direct endpoint-level calls are included in this test plan
            - Note as a test team assumption that no direct network-level testing scripts for the data browsing endpoint are included in this scope
                - All data retrieval correctness is inferred from element list contents and predicate results visible in the browse panel and Report Filter
                    - Confirm no test case in this plan requires direct access to the server endpoint outside the Library user interface
    - Context filter and custom hierarchy scope boundary
        * <P3> Cognos-style context filter intersection queries are not exercised in this test plan and their absence is intentional based on the separate feature boundary documented in the related feature tracker
            - Note as a test team assumption that context filter interaction behavior is tracked under a separate feature scope
                - Confirm that no test scenario in this plan references context filter intersection behavior or custom hierarchy scope filters beyond the tree-view capability
                    - If a test result encounters context filter behavior unexpectedly, flag it for the separate feature scope rather than treating it as a test case in this plan
    - Mobile application scope boundary
        * <P3> Native mobile phone and tablet app clients are not included in this test plan — the hierarchy browse feature is scoped to the Library web browser for this release
            - Note as a test team assumption that native mobile app parity is out of scope for this release
                - Confirm that no test scenario in this plan requires a native mobile device for execution
                    - Web browser responsive layout testing is covered separately under the UI Responsive checklist section
    - Embedding entry point scope boundary
        * <P3> No test scenarios for hierarchy browse accessed via embedded Library report entry points are included in this plan
            - Note as a test team assumption that embedding-specific behavior for this feature is not described in the design documentation for this release
                - Confirm that no test case in this plan assumes or requires an embedded report context for execution

- Platform
    * Workstation

- Upgrade
    * pre26.06

- UI Responsive
    * Mobile View
    * Tablet View

- Pendo
    * Analytics Tracking Verification

---

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
|---|---|---|---|---|---|
| Browse User Hierarchy to locate an element | Open Data Explorer → expand User Hierarchy node → click top-level attribute → view element list | Network timeout during element fetch → error state shown in browse panel | User activates retry control in browse panel → element list loads on reconnect | confluence_design_BCIN-7624.md §1.1.1, §4.1.2; jira_related_issues_BCIN-7624.md BCIN-7391 | — |
| Multi-level hierarchy drill with cascading ancestor filter | Click attribute element → child attributes listed → click child attribute → filtered element list shown | Locked attribute encountered mid-drill → browse stops with visual lock indicator | User navigates back to last drillable attribute and selects a different element or attribute | confluence_design_BCIN-7624.md §1.1.1, §1.1.2; jira_related_issues_BCIN-7624.md BCIN-7391 repro steps | — |
| Add element to Report Filter via drag-and-drop | Navigate to element list → drag element to Report Filter → predicate created → report re-executes | User drops element outside the Report Filter drop zone → no filter created, drop indicator shown | User re-drags the element to the correct Report Filter area | confluence_design_BCIN-7624.md §1.1.4, §4.2.1; jira_issue_BCIN-7624.md description | — |
| Add element to Report Filter via context menu | Right-click element → context menu appears → select "Add to Filter" → predicate created in Report Filter | Context menu does not appear on right-click | User retries right-click on the element node in the browse panel | confluence_design_BCIN-7624.md §1.1.4 | — |
| Element list predicate merge for same-attribute elements | Add first element → predicate created → add second element of same attribute → elements merged into one predicate | Second element lands outside the Report Filter drop zone → new separate predicate created unintentionally | User removes the extra predicate and re-drags the second element to the Report Filter area | confluence_design_BCIN-7624.md §4.2.2 | — |
| Search within a large hierarchy element list | Open element list with 100+ elements → type search term → list narrows to matching elements → incremental load available within results | Server-side search returns no results → empty-state shown | User clears the search term → full element list is restored from the beginning | confluence_design_BCIN-7624.md §4.1.4 | — |
| Element search failure and recovery | Type search term in browse panel → server-side search begins | Search request fails (network interruption) → error indicator shown near search area, search term preserved in box | User clears the search term to restore the full element list, or retries the search once connectivity is available | confluence_design_BCIN-7624.md §4.1.4; review_notes_BCIN-7624.md AF-7 | — |
| BI Web parity comparison for hierarchy drill and filter | Perform drill in Library → record element lists and stop conditions → perform same drill in BI Web → compare results | Hierarchy configured differently between Library and BI Web environments → results differ | Verify both environments point to the same project and hierarchy; reconcile configuration before re-running comparison | confluence_design_BCIN-7624.md §6; jira_related_issues_BCIN-7624.md BCIN-7565 parity benchmark | — |
| Incremental element loading through scroll | Open large attribute element list → first batch shown → scroll to bottom → next batch appended | Network failure during incremental fetch → error indicator at bottom of list | User scrolls up then back to bottom to trigger retry; or activates the retry control shown in the error indicator | confluence_design_BCIN-7624.md §4.1.3 | — |
| Regression check: existing Data Explorer attribute interactions | Click non-hierarchy attribute → behaves as before release (no browse panel) → drag to report grid → report executes correctly | Hierarchy browse code inadvertently affects non-hierarchy attribute click → noop broken | Developer investigation required; user works around by refreshing the page and retesting | jira_related_issues_BCIN-7624.md regression risk note (BCIN-7391) | — |
| End-to-end: expand hierarchy, drill two levels, filter, verify report data | Open hierarchy → drill two levels → drag element to Report Filter → report data changes to reflect filter | Session timeout mid-workflow → user redirected to login page | User re-authenticates and re-opens the report; previously applied filter may need to be re-applied if the session state was not saved | confluence_design_BCIN-7624.md §1.1, §4.3; jira_issue_BCIN-7624.md description | — |
