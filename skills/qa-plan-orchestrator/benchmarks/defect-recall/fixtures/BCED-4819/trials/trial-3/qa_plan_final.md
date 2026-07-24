Copy and move grouped dashboard elements across pages

| Field | Value |
|---|---|
| Feature ID | HOLDOUT_FEATURE |
| Target Release | 26.07 |
| Evidence Cutoff | 2026-06-05T04:00:00.000Z |

## Pre-Requisites

### Test Dashboards

- `DSH_GROUP_TRANSFER_SOURCE` — editable dashboard with Chapter North/Page Overview and Chapter South/Page Detail.
- `DSH_GROUP_TRANSFER_COLLISION` — editable dashboard page containing destination objects with names similar to the source objects.

### Test Element Groups

- `FX-GROUP-SALES-CONTEXT` — group containing `GRID_REVENUE`, `SELECT_REGION`, and `STACK_DETAILS`, with deterministic region filtering, relative positions, and layer order.
- `FX-GROUP-MIXED-LAYOUT` — group containing a text box, image, visualization, selector, and panel stack with unequal sizes and explicit z-order.
- `FX-UNSELECTED-MARGIN-CARD` — visualization adjacent to, but not included in, either declared group.

### Test Users

- `USR_DASHBOARD_GROUP_AUTHOR` — author with edit rights on both fixture dashboards.
- `USR_DASHBOARD_GROUP_VIEWER` — consumer with view rights only.

- Core Functional Flows
    - Copy destinations and preserved behavior
        * <P0> Copy a group within one page with a visible placement offset
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - As `USR_DASHBOARD_GROUP_AUTHOR`, select `FX-GROUP-SALES-CONTEXT`, copy it, paste on Page Overview, save, and consume the page.
                - Oracle: Exactly one complete group is added at a visible non-overlapping offset, relative layout and layer order match the source, and the original group is unchanged.
        * <P0> Copy a bound group to another page and execute selector interaction
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Copy `FX-GROUP-SALES-CONTEXT` from Page Overview to Page Detail, save, open Page Detail as `USR_DASHBOARD_GROUP_VIEWER`, and choose Region East in the copied selector.
                - Oracle: The copied `GRID_REVENUE` updates to Region East, every copied element remains inside the group, and the source-page grid keeps its prior selection.
        * <P0> Copy a mixed group across chapters without flattening nested content
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Copy `FX-GROUP-MIXED-LAYOUT` from Chapter North/Page Overview to Chapter South/Page Detail, save, reopen, and cycle every panel in the copied panel stack.
                - Oracle: The destination retains one group with all mixed element types, panel order and content remain intact, and relative bounds and z-order match the source.
        * <P0> Destination name collisions do not redirect copied bindings
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Copy `FX-GROUP-SALES-CONTEXT` into `DSH_GROUP_TRANSFER_COLLISION`, save, then change the copied `SELECT_REGION` while observing copied and pre-existing visualizations.
                - Oracle: Only the copied group's intended visualization responds, pre-existing same-named objects do not change, and the copied objects have distinct identities.
        * <P1> Repeated paste creates independent groups
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Copy `FX-GROUP-SALES-CONTEXT`, paste twice on Page Detail, rename the second pasted group, edit its selector default, save, and consume.
                - Oracle: Two complete groups exist with unique identities; renaming and editing the second group does not rename, filter, move, or resize the first.
    - Move atomicity and selection boundaries
        * <P0> Move a group within one page without leaving source fragments
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Select `FX-GROUP-MIXED-LAYOUT`, move it to a new canvas location on Page Overview, save, reopen, and inspect both old and new bounds.
                - Oracle: One complete group exists at the destination, no source fragment remains at the old bounds, and relative geometry and layer order are preserved.
        * <P0> Move a group across pages atomically
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Move `FX-GROUP-SALES-CONTEXT` from Page Overview to Page Detail, save, reopen both pages, and interact with the moved selector.
                - Oracle: The source page contains none of the moved group's elements, the destination contains exactly one complete group, and its selector still filters its visualization.
        * <P0> Move a group across chapters and retain panel-stack state model
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Set `STACK_DETAILS` to its second panel, move `FX-GROUP-SALES-CONTEXT` from Chapter North to Chapter South, save, reopen, and switch between stack panels.
                - Oracle: The moved stack opens with a valid selected panel, every panel remains reachable, and no stack content is lost or duplicated.
        * <P0> Group selection excludes an adjacent unselected visualization
            - Applies to: Library-Dashboard/authoring
            - Marquee-select only the elements of `FX-GROUP-SALES-CONTEXT`, form the group, copy it to Page Detail, and compare with `FX-UNSELECTED-MARGIN-CARD` on both pages.
                - Oracle: The copied group contains only the selected elements; `FX-UNSELECTED-MARGIN-CARD` is neither copied nor moved and retains its original position and data state.
        * <P0> Locked child prevents partial transfer and preserves the source
            - Applies to: Library-Dashboard/authoring
            - Lock one child of `FX-GROUP-MIXED-LAYOUT`, select the full group, request Move to Page Detail, and dismiss the visible refusal.
                - Oracle: No partial group appears at the destination, the complete source remains unchanged, and the blocked child is identified by a user-visible message.
    - Layout, history, and edit isolation
        * <P1> Narrow destination canvas keeps the pasted group recoverably in bounds
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Copy `FX-GROUP-MIXED-LAYOUT` from a wide page to a page 320 pixels narrower, paste at the right edge, save, and consume at desktop and narrow widths.
                - Oracle: The full group remains selectable and reachable inside canvas bounds, internal spacing is preserved, and no child overlaps an unrelated destination object.
        * <P0> Undo and redo restore complete copy operations
            - Applies to: Library-Dashboard/authoring
            - Copy `FX-GROUP-SALES-CONTEXT` to Page Detail, invoke Undo once, then Redo once.
                - Oracle: Undo removes the entire copied group and no source object; Redo restores exactly one complete group with the same layout and bindings.
        * <P0> Undo and redo restore both sides of a cross-page move
            - Applies to: Library-Dashboard/authoring
            - Move `FX-GROUP-SALES-CONTEXT` from Page Overview to Page Detail, invoke Undo, inspect both pages, then invoke Redo and inspect both again.
                - Oracle: Undo restores one complete source and removes the destination; Redo removes the source and restores one complete destination without duplicates.
        * <P1> Editing a copied child does not mutate the source group
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Copy `FX-GROUP-SALES-CONTEXT` to Page Detail, change only the copied grid title and selector default, save, and compare source and destination in consumption.
                - Oracle: Destination edits persist only on copied elements, while source title, selector default, layout, and displayed data remain unchanged.
        * <P1> Clipboard retains the selected group while navigating to the destination
            - Applies to: Library-Dashboard/authoring
            - Copy `FX-GROUP-MIXED-LAYOUT`, navigate from Chapter North/Page Overview to Chapter South/Page Detail before pasting, and paste once.
                - Oracle: The complete originally selected group is pasted once at the destination and navigation neither clears nor replaces the transfer payload.
    - Permissions and recovery
        * <P0> Read-only destination rejects transfer without changing either page
            - Applies to: Library-Dashboard/authoring
            - Copy `FX-GROUP-SALES-CONTEXT`, attempt to paste into a page where `USR_DASHBOARD_GROUP_AUTHOR` temporarily has view-only access, then return to an editable page and paste.
                - Oracle: The read-only page shows a visible permission refusal and remains unchanged; the editable page accepts one complete group on retry.
        * <P1> Canceling a destination choice leaves the source intact
            - Applies to: Library-Dashboard/authoring
            - Select `FX-GROUP-SALES-CONTEXT`, start Move across pages, open the destination chooser, cancel, and inspect the source page and history.
                - Oracle: The complete source group remains selected in its original bounds, no destination copy exists, and no move entry is committed to undo history.

- EndToEnd
    - Group-transfer journeys
        * <P0> [happy-path] Author, copy across chapters, save, and consume the bound group
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Group the declared sales elements as `FX-GROUP-SALES-CONTEXT` on Page Overview, copy the group to Chapter South/Page Detail, save, reopen as `USR_DASHBOARD_GROUP_VIEWER`, and change the copied Region selector.
                - Oracle: The destination opens with one complete group, selector interaction updates the intended copied grid, and source layout and data state remain unchanged.
        * <P1> [interruption] Navigate between copy and paste and finish the transfer
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Copy `FX-GROUP-MIXED-LAYOUT`, switch chapters and pages, inspect an unrelated page, return to Page Detail, paste, save, and reopen.
                - Oracle: The original transfer payload is pasted once, all children and their relative layout survive, and the saved destination reopens identically.
        * <P0> [error-recovery] Recover from a prohibited destination by selecting an editable page
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Attempt to move `FX-GROUP-SALES-CONTEXT` to a read-only page, acknowledge the permission message, choose editable Page Detail, complete the move, save, and consume.
                - Oracle: The refused attempt leaves the source complete; the retry produces one complete destination group, removes the source only after success, and preserves selector behavior.
