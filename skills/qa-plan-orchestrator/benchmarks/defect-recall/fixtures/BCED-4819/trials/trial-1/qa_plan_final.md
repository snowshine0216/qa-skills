# QA Plan — Copy and Move Dashboard Element Groups

| Field | Value |
| --- | --- |
| Feature ID | HOLDOUT_FEATURE |
| Target Release | 26.07 |
| Scope | Grouped dashboard elements copied or moved within and across pages and chapters |

## Pre-Requisites

### Test Dashboards

- `DB_GROUP_SOURCE_01` — two chapters and three pages with a 12-column canvas.
- `DB_GROUP_TARGET_01` — separate dashboard with compatible datasets and a narrower 8-column canvas.

### Test Element Groups

- `GRP_SALES_BOUND_01` — Revenue grid, Region selector, and text label; selector targets the grid.
- `GRP_MIXED_LAYOUT_01` — two visualizations, selector, image, and panel stack with nonuniform z-order and spacing.
- `GRP_NESTED_01` — outer group containing one simple inner group plus an ungrouped neighboring visualization.
- `GRP_EXTERNAL_TARGET_01` — selector inside the group targets one visualization inside and one outside the group.

### Test Users

- `USR_GROUP_AUTHOR` — edit rights on both dashboards.
- `USR_GROUP_VIEWER` — consumption-only rights.

- EndToEnd
    - Copy journey
        * <P1> Copy a bound group across pages and execute every interaction
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — copied elements can render while their bindings are broken.
                - As `USR_GROUP_AUTHOR`, copy `GRP_SALES_BOUND_01` from page 1 to page 2 of `DB_GROUP_SOURCE_01`, save, reopen as `USR_GROUP_VIEWER`, and select Region = West.
                    - The copied group appears once at the destination, preserves relative layout and data bindings, and its copied selector filters only its copied Revenue grid to West without changing the source group.
    - Move journey
        * <P1> Move a mixed group across chapters without losing members
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — a cross-chapter move can become a partial copy plus deletion.
                - Move `GRP_MIXED_LAYOUT_01` from chapter 1 page 2 to chapter 2 page 1 of `DB_GROUP_SOURCE_01`, save, and reopen both chapters.
                    - Every visualization, selector, image, panel stack, binding, size, and relative position exists once in the destination; no member or placeholder remains on the source page.
    - Recovery journey
        * <P1> Undo and redo an across-page move as one atomic operation
            - Applies to: Library-Dashboard/authoring
            - Risk: High — grouped history can restore only part of the selection.
                - Move `GRP_SALES_BOUND_01` from page 1 to page 3, invoke Undo once, then Redo once.
                    - One Undo restores the complete group and all bindings to the original page, and one Redo moves the complete group back to page 3 with no duplicates or orphan elements.

- Core Functional Flows
    - Destination boundaries
        * <P1> Same-page copy creates independent identities at a deterministic offset
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — duplicate identifiers can couple edits or overlap invisibly.
                - Copy `GRP_SALES_BOUND_01` within page 1 of `DB_GROUP_SOURCE_01`, change the copied label, save, and reopen.
                    - The copy has unique element identities, is offset visibly within canvas bounds, retains internal bindings, and changing the copied label does not alter the source label.
        * <P1> Same-page move preserves geometry without creating a duplicate
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — move can accidentally follow copy semantics.
                - Move `GRP_MIXED_LAYOUT_01` by exactly two grid columns and one row on its current page, save, and reopen.
                    - All members translate by the same delta, keep size, spacing and z-order, and exactly one group remains.
        * <P1> Cross-page copy preserves source and creates one complete destination group
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — page serialization can omit element subtypes.
                - Copy `GRP_MIXED_LAYOUT_01` from page 1 to page 2, save, and reopen both pages.
                    - The source remains unchanged and the destination has one complete group with every supported member, original relative geometry, and working interactions.
        * <P1> Cross-page move removes only selected members from the source
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — deletion scope can include nearby unselected elements.
                - Place `GRP_SALES_BOUND_01` beside an ungrouped visualization, move the group to page 3, save, and reopen both pages.
                    - Only the selected group moves; the neighboring unselected visualization stays unchanged, and no group member remains at the source.
        * <P1> Cross-chapter copy retains datasets, formats, and interactions
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — chapter boundaries can drop references resolved at page scope.
                - Copy `GRP_SALES_BOUND_01` from chapter 1 page 1 to chapter 2 page 1, save, reopen, and operate the selector.
                    - The source and copy both render from the intended dataset, retain formatting, and filter their own target grids independently.
        * <P1> Narrower destination clamps the group without changing member spacing
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — coordinate conversion can crop or scatter a group.
                - Copy `GRP_MIXED_LAYOUT_01` from the 12-column page in `DB_GROUP_SOURCE_01` to the 8-column page in `DB_GROUP_TARGET_01`.
                    - The complete group is placed inside destination bounds using one documented translation, while member sizes, relative spacing, alignment, and z-order remain unchanged.
    - Group structure and bindings
        * <P1> Nested group structure survives copy and remains editable
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — flattening can lose selection and layout semantics.
                - Copy `GRP_NESTED_01` to another page, select the outer group, then enter it and select the inner group.
                    - Outer and inner group boundaries are preserved, every member appears once, and editing an inner member does not ungroup or move its siblings.
        * <P1> Internal selector targets are rebound to copied peers
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — a copied selector can continue controlling the source visualization.
                - Copy `GRP_SALES_BOUND_01` to page 2, set the copied selector to East, and compare source and destination grids.
                    - The copied selector updates the copied grid to East, the source grid is unchanged, and no copied binding points back to a source element identity.
        * <P1> Mixed internal and external selector targets follow an explicit boundary rule
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — dangling cross-page targets can disable all interactions.
                - Copy `GRP_EXTERNAL_TARGET_01` to another page where its external target is absent, save, and operate the copied selector.
                    - The copied selector controls its copied internal target, the unavailable external target is omitted with visible authoring guidance, and no silent or cross-page update occurs.
        * <P1> Move preserves selector targets rather than creating source references
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — a move can serialize bindings before destination identities settle.
                - Move `GRP_SALES_BOUND_01` across chapters, save, reopen, and change Region twice.
                    - Each selection updates the moved grid exactly once, all target references resolve inside the moved group, and no source-page dependency remains.
        * <P2> Panel stack keeps active panel, order, and child visibility
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: Medium — only the active child can be captured during transfer.
                - Activate the second panel in `GRP_MIXED_LAYOUT_01`, copy the group across pages, save, and traverse every panel in the copy.
                    - Panel order, active-panel state, child elements, and visibility rules match the source, and each panel renders once.
        * <P2> Layer order is retained over overlapping members
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: Medium — recreated elements can receive new stacking order.
                - Copy `GRP_MIXED_LAYOUT_01` where its image, label, and visualization overlap, then inspect and interact with the destination.
                    - The same element is frontmost at every overlap, click targets match the visible layer, and no member becomes hidden behind the canvas.
    - Selection and commands
        * <P1> Context command acts on the whole selected group and nothing else
            - Applies to: Library-Dashboard/authoring
            - Risk: High — command selection can diverge from the visible selection outline.
                - Select all members of `GRP_SALES_BOUND_01`, leave a neighboring visualization unselected, invoke Copy from the context menu, and paste on page 2.
                    - Exactly the visibly selected members are copied as one group; the unselected neighbor is neither copied nor modified.
        * <P2> Keyboard copy and context-menu copy produce equivalent results
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: Medium — command entry points can use different serialization paths.
                - Copy `GRP_SALES_BOUND_01` once with the keyboard and once with the context menu onto separate empty pages.
                    - Both copies have the same members, geometry, formats, bindings, and interaction results, with unique identities for each copy.
        * <P2> Repeated paste creates independent copies from one clipboard snapshot
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: Medium — clipboard state can reuse identities across pastes.
                - Copy `GRP_SALES_BOUND_01` once and paste it on pages 2 and 3, then edit the page-2 label and selector.
                    - Each paste produces one independent group with unique identities; the page-2 edit changes neither page 1 nor page 3.
        * <P2> Cut followed by destination cancel leaves the source intact
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — eager deletion can lose work before a destination is committed.
                - Start moving `GRP_MIXED_LAYOUT_01` to another chapter, cancel destination selection, and reopen the source page.
                    - The full source group remains selected and unchanged, no destination artifacts exist, and the operation adds no partial history entry.
    - Persistence and isolation
        * <P1> Save and hard reopen preserve the transferred group
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — in-memory success can mask incomplete persistence.
                - Copy `GRP_SALES_BOUND_01` across pages, save, close the dashboard, hard reopen it in a clean viewer session, and operate the copy.
                    - The copied group, geometry, bindings, formats, and data interaction survive the clean reopen with no source-session dependency.
        * <P2> Source edits after copy do not mutate the destination copy
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: Medium — shallow cloning can share mutable configuration.
                - Copy `GRP_SALES_BOUND_01` to page 2, then change the source label, size, and selector default before saving.
                    - The destination retains its copied label, size, and default, while the source changes persist only on page 1.
        * <P2> Concurrent destination change fails without partial transfer
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — stale page versions can accept only part of a group.
                - In two author sessions, change the destination page in session B after session A starts a group move, then complete and save from session A.
                    - Session A receives one conflict outcome; after refresh the dashboard contains either the complete move or the unchanged source, never a partial or duplicate group.

- Error Handling / Recovery
    - Eligibility and authorization
        * <P1> Read-only destination blocks transfer before source mutation
            - Applies to: Library-Dashboard/authoring
            - Risk: High — permission checks can occur after destructive source work.
                - As an author without edit rights on `DB_GROUP_TARGET_01`, attempt to move `GRP_SALES_BOUND_01` into it.
                    - The move is blocked with actionable permission guidance, the source group remains complete and editable, and no target element is created.
        * <P2> Unsupported group member blocks atomically with a named reason
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — silently skipping one member corrupts the group.
                - Add one unsupported authoring-only element to `GRP_MIXED_LAYOUT_01` and attempt an across-page copy.
                    - The operation identifies the unsupported member and creates no destination group; every source member remains unchanged.
        * <P2> Deleted destination page does not consume the source move
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — destination disappearance can strand a cut payload.
                - Begin moving `GRP_SALES_BOUND_01`, delete the chosen destination page from another session, and confirm the move.
                    - A destination-unavailable message is shown, the source group is restored completely, and retry can target another existing page.
    - History recovery
        * <P1> Undoing a copy removes only the newest copy
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: High — shared group identity can make Undo delete the source.
                - Copy `GRP_SALES_BOUND_01` to page 2, invoke Undo once, save, and reopen pages 1 and 2.
                    - The destination copy is removed as one unit, the source group and bindings remain unchanged, and Redo can restore exactly one complete copy.

- Performance / Resilience
    - Bounded large group
        * <P2> Forty-member group transfers once without dropped interactions
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Iterates: group-size = 40; 1; 10
            - Risk: Medium — transfer work can become quadratic or exceed payload limits.
                - Copy a sanitized 40-member group containing visualizations, selectors, text, images, and panel content to another page, save, and reopen.
                    - The authoring action completes within 5 seconds in the benchmark environment, all 40 members appear once, and three sampled bindings plus first and last z-order positions remain correct.

- Out of Scope / Assumptions
    - The replay covers supported dashboard elements named in the feature input; cross-project dataset migration and export formats are excluded.
    - Coordinates are bounded to Library dashboard authoring and consumption because the feature input names dashboard authoring and no other delivery client.
