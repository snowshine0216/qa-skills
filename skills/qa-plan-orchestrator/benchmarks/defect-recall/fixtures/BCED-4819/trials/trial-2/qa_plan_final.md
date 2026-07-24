# Feature QA Plan (HOLDOUT_FEATURE)

| Field | Value |
| --- | --- |
| Feature ID | HOLDOUT_FEATURE |
| Target Release | 26.07 |
| Feature Summary | Copy or move a group of dashboard elements across page boundaries |
| Replay Role | Isolated blind post-enhancement replay, trial 2 |

## Pre-Requisites

### Test Dashboards

| Fixture | Purpose |
| --- | --- |
| DSH_GroupTransferMatrix26 | Free-form dashboard with three pages and two chapters |
| DSH_GroupMixedBindings26 | Group containing visualizations, selectors, and a panel stack with internal and external references |
| DSH_GroupLayoutVariants26 | Same-page and cross-page destinations with known layout origins and z-order |

### Test Users

| Fixture | Purpose |
| --- | --- |
| USR_DashboardAuthor26 | Dashboard author with edit, save, copy, and move permission |
| USR_DashboardViewer26 | Consumption-only user without authoring permission |

## Common Setup

### CS-1
    - Sign in as USR_DashboardAuthor26 and open DSH_GroupTransferMatrix26 in Library dashboard authoring
### CS-2
    - Sign in as USR_DashboardAuthor26 and open DSH_GroupMixedBindings26 in Library dashboard authoring
### CS-3
    - Save a fresh copy of DSH_GroupLayoutVariants26 and open its source page in authoring

- EndToEnd
    - Group transfer journeys
        * <P0> [happy-path] Copy a mixed group to another page and consume the preserved result
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_5ae8703c; risk_17b4d962; risk_e02c6ad1
                - From Common Setup CS-2, select the group containing visualizations, selectors, and a panel stack
                    - Copy the group to another page, save, and open that page in consumption mode
                        - One destination group contains every copied member in the original relative layout and internal bindings drive the copied visualizations
        * <P0> [interruption] Cancel destination selection without creating or removing a group
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_7679c30f
                - From Common Setup CS-1, start Copy group, change the proposed destination page, and cancel
                    - Inspect both source and proposed destination pages
                        - The source group remains unchanged and no destination group or member is created
        * <P0> [error-recovery] Failed destination transfer can be retried exactly once
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_034fb6a9
                - From Common Setup CS-1, make the destination temporarily unavailable and attempt Move group
                    - Restore the destination and use the visible retry action once
                        - A single complete group appears at the destination, the source is removed only after success, and no partial duplicate remains

- Core Functional Flows
    - Destination boundaries
        * <P0> Same-page copy applies one visible offset and preserves member geometry
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_610df39a
                - From Common Setup CS-3, copy the selected group within the same page
                    - Compare the destination bounding box, relative member coordinates, sizes, and z-order with the source
                        - The copy has the single expected 20px offset while every member keeps its relative geometry and stacking order
        * <P0> Cross-page copy keeps the saved destination position without the same-page offset rule
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_93a20cde
                - From Common Setup CS-3, copy the group to a different page and save
                    - Reopen the destination in consumption and compare its coordinates with the destination placement
                        - The group persists at the destination position with no extra same-page offset and retains member sizes and order
        * <P0> Cross-chapter move removes the source only after destination completion
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_86d140ab
                - From Common Setup CS-1, move the selected group to a page in another chapter and save
                    - Inspect source and destination, then reopen the dashboard
                        - Exactly one complete group exists in the destination chapter and no source group remains after reload
    - Composition matrix
        * <P1> Visualization-only group copies as one initialized container
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Iterates: visualization-composition = single visualization; multiple visualizations
            - Risk refs: risk_1f39b602
                - From Common Setup CS-1, copy a group containing only the declared visualization composition to another page
                    - Save and render every copied visualization
                        - One destination group owns the copied visualizations and each visualization renders with its original data and format
        * <P1> Selector-only group preserves selector state without requiring a visualization member
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_b40de81f
                - From Common Setup CS-2, copy a group containing selectors but no visualization to another page
                    - Save, reopen, and change each copied selector
                        - The destination group initializes, each selector accepts a selection, and no missing-visualization error appears
        * <P1> Panel-stack-only group preserves panels, active panel, and member order
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_4ab586c1
                - From Common Setup CS-2, copy a group containing a panel stack but no standalone visualization
                    - Save, reopen, and navigate every panel
                        - Panel membership and order are preserved, the saved active panel opens, and navigation completes without error
        * <P0> Heterogeneous group preserves visualization, selector, and panel-stack composition
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_17b4d962
                - From Common Setup CS-2, move the mixed group across pages and save
                    - Reopen the destination and enumerate every member type and its parent group
                        - All visualizations, selectors, and panel-stack members exist exactly once under one destination group in the original order
    - Set membership and bindings
        * <P0> All selector targets inside the group remap to copied visualizations
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_c93e61af
                - From Common Setup CS-2, copy a group whose selector targets are all inside the selected group
                    - Save, reopen the destination, and change the copied selector
                        - Only copied destination visualizations update and every target binding points to its copied member
        * <P0> No selector targets inside the group clears cross-page references cleanly
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_a86f20d9
                - From Common Setup CS-2, copy a selector group whose targets all remain outside the group to another page
                    - Save, reopen, and inspect then use the copied selector
                        - The destination selector has an empty target list, shows no broken-reference indicator, and interaction produces no error
        * <P0> Partial selector membership remaps inside targets and clears outside targets
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_ef75a618
                - From Common Setup CS-2, copy a group with some selector targets inside and some outside the selected group
                    - Save, reopen, and change the copied selector
                        - Inside targets are remapped to their copied visualizations, outside targets are cleared, and no source visualization changes
        * <P1> Single-target selector remains usable after cross-page copy
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_18d3b54e
                - From Common Setup CS-2, copy a group containing one selector and its single target
                    - Save, reopen, and choose another selector element
                        - The one copied target refreshes once and no extra target binding is created

- Regression / Known Risks
    - Reference families
        * <P0> Visualization-as-filter bindings remap within the copied group
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_d841527e
                - From Common Setup CS-2, copy a group where one visualization filters another inside the group
                    - Save, reopen, and select a mark in the copied source visualization
                        - Only the copied target visualization filters and the source-page target remains unchanged
        * <P1> Legend association follows its copied visualization and does not bind back to source
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_9583f60c
                - From Common Setup CS-2, copy a grouped visualization with its associated legend across pages
                    - Save, reopen, and change a legend selection
                        - The copied legend controls the copied visualization and has no association to the source visualization
        * <P1> Panel-stack member links stay inside the destination stack
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_f40e76b8
                - From Common Setup CS-2, copy the group containing a panel stack and linked selectors
                    - Save, reopen, and activate each linked panel
                        - Every copied link resolves to a member of the copied destination stack with no source-page navigation
    - Operation parity
        * <P0> Undo and redo restore a same-page group copy as one operation
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_627b4cd0
                - From Common Setup CS-3, copy the group within the page, invoke Undo once, then Redo once
                    - Compare group count and member geometry after each command
                        - Undo removes the complete copy without changing the source and Redo restores one complete copy with the same offset
        * <P0> Undo and redo restore a cross-page group move atomically
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_31bf7a68
                - From Common Setup CS-1, move the group across pages, invoke Undo once, then Redo once
                    - Inspect both pages after each command
                        - Undo restores one source group and removes the destination; Redo restores one destination group and removes the source
        * <P0> Save and reload preserve transferred group structure and bindings
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_7a93df11
                - From Common Setup CS-2, copy the mixed group across chapters and save
                    - Close, reopen in authoring, then open in consumption
                        - Group identity, parentage, member order, layout, and internal bindings remain stable across both reloads
    - Scope isolation
        * <P0> Unit copy inside a group does not trigger group-copy behavior
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_214f0d7c
                - From Common Setup CS-2, select one visualization inside the group and invoke the unit-level copy action
                    - Inspect the destination and original group
                        - One visualization copy is created without a new group container and the other group members remain unchanged
        * <P0> Group copy does not spill into unselected neighboring units
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_a306f591
                - From Common Setup CS-2, select the group beside an unselected standalone visualization and copy across pages
                    - Inspect source and destination membership
                        - Only selected group members are copied and the unselected neighboring visualization remains solely on the source page

- Error Handling / Recovery
    - Eligibility and validation
        * <P1> Copy and move affordances appear only for an eligible selected group in authoring
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_3d5e80a4
                - Open the same dashboard as USR_DashboardAuthor26 in authoring and as USR_DashboardViewer26 in consumption
                    - Compare the group menu with no selection, a standalone-unit selection, and an eligible group selection
                        - Copy group and Move group are offered only for the eligible group in authoring and are absent in consumption and ineligible states
        * <P1> Destination validation blocks a transfer without mutating source state
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_65cb3f8e
                - From Common Setup CS-1, choose a destination page where editing is unavailable and confirm transfer
                    - Dismiss the visible validation message and inspect the source
                        - The transfer is blocked, the source group and bindings are unchanged, and another eligible destination can be selected

- Compatibility
    - Authoring surfaces
        * <P1> Library and Workstation authoring preserve the same transferable group structure
            - Applies to: Library-Dashboard/authoring; Workstation-Dashboard/authoring
            - Risk refs: risk_cb716902
                - Copy the same bounded mixed group across pages on each authoring surface and save
                    - Reopen both results in Library consumption
                        - Both saved groups preserve the same member set, relative layout, and internal binding outcomes
- Security
    - Authorization boundary
        * <P1> Viewer cannot transfer or mutate an authored group
            - Applies to: Library-Dashboard/consumption
            - Risk refs: risk_8e4f3c22
                - Sign in as USR_DashboardViewer26 and open the source dashboard
                    - Inspect group menus and attempt keyboard shortcuts associated with copy or move
                        - No transfer action is available and the dashboard state remains unchanged
- i18n
    - Visible labels
        * Copy, Move, destination, validation, retry, Undo, and Redo labels use the active locale
- Accessibility
    - Keyboard transfer
        * Eligible group selection, destination choice, cancellation, validation, and retry expose focus and announced names
- Performance / Resilience
    - Bounded large-group transfer
        * <P1> Thirty-member group transfers once without loss or duplication
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Iterates: group-member-count = thirty
            - Risk refs: risk_4de932fb
                - From Common Setup CS-1, copy a thirty-member group to another page and save
                    - Count destination members and render the destination once
                        - Exactly thirty members render under one group with no timeout, loss, or duplicate
- Platform
    - Workstation
        * Covered by the explicit authoring compatibility scenario
- Upgrade
    - pre26.07
        * Existing groups without transfer history open and save unchanged
- UI Responsive
    - Mobile View
        * Consumption renders the saved transferred group without authoring controls
    - Tablet View
        * Consumption retains the saved relative layout at the supported tablet width
- Pendo
    - Analytics Tracking Verification
        * Verify sanitized events for transfer start, cancel, success, failure, and retry without object names
- Out of Scope / Assumptions
    - Boundaries
        * <P3> Native mobile authoring is not scheduled by this plan
            - Applies to: iOS-Dashboard/consumption; Android-Dashboard/consumption
            - Risk refs: risk_419ef5dc
                - Open the saved destination dashboard on each consumption client
                    - Verify the transferred group can be consumed without exposing transfer controls
                        - The saved group renders and no unsupported authoring action is presented

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Group transfer lifecycle | [happy-path] Copy a mixed group to another page and consume the preserved result | [interruption] Cancel destination selection without creating or removing a group | [error-recovery] Failed destination transfer can be retried exactly once | blinded feature.json description digest and active production contracts | — |

