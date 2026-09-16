# Feature QA Plan — BCIN-9446

| Field | Value |
| --- | --- |
| Feature ID | BCIN-9446 |
| Jira | https://jira.example.test/browse/BCIN-9446 |
| Target Release | 26.10 |
| Feature Summary | Support Seamless editing for Report. |
| Design Document | [BCIN-9446; Support Seamless editing for Report](https://wiki.example.test/wiki/spaces/TPAC/pages/6663274606/BCIN-9446+Support+Seamless+editing+for+Report) |
| Plan Generated | 2026-09-08T09:44:50.118Z |
| Source Draft | drafts/qa_plan_phase5b_r1_repair_a1.md |

## Pre-Requisites

### Test Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_NormalObjectPrompt | Library grid report with an object prompt, view filter, keep-only or exclude, added attribute, sort with at least two distinct values, totals, and page-by | Consume-then-edit persist of Prompt answers and object prompt |
| RPT_NormalElementPrompt | Library grid report with an element prompt and the same persist-list controls | Consume-then-edit persist of element prompt |
| RPT_TemplatePrompt | Library report that already has a template prompt | Execute, continue-edit, and save while the template prompt remains |
| RPT_Static | Static Library report; saved prompt answers produce a static report with no prompt cycle | Control: seamless edit must not invent a prompt cycle |
| RPT_AttrQualPrompt | Library grid report with a required Attribute Qualification prompt | Consume-then-edit persist of Attribute Qualification answers |
| RPT_MetricQualPrompt | Library grid report with a required Metric Qualification prompt | Consume-then-edit persist of Metric Qualification answers |
| RPT_HierarchyAttrPrompt | Library grid report with a required Attribute in a Hierarchy prompt | Consume-then-edit persist of hierarchy-attribute answers |
| RPT_ValuePrompt | Library grid report with a required Value prompt | Consume-then-edit persist of Value prompt answers |
| RPT_LevelPrompt | Library grid report with a required Level prompt | Consume-then-edit persist of Level prompt answers |
| RPT_NestedPrompt | Library grid report with required nested prompts | Consume-then-edit persist of nested prompt answers |
| RPT_OptionalPrompt | Alias of RPT_Static, using the same static physical report | Conversion/setup verification required before optional-to-required execution |
| RPT_DisplayForms | Library grid whose consumption Display Attribute Forms can be changed | Display attribute forms persist |
| RPT_AdvancedSort | Library grid that supports Advanced Sort on Columns against criteria | Advanced column sort persist |
| RPT_Subset | Library subset report | Report-type persist on Edit with current selections |
| RPT_Mdx | Library MDX report | Report-type persist on Edit with current selections |
| RPT_FlatGrid | Library flat grid with no page-by | Baseline structure |
| RPT_WithPageBy | Library grid with an active page-by | with-page-by persist |
| RPT_Subtotaled | Library grid with visible Show totals | Show totals remain-visible |
| RPT_OutlineCompact | Library grid that can enter and exit outline compact with expand or collapse | Outline compact across seamless entry |
| RPT_Drillable | Library report with a drill path | After drill the Edit control remains absent |
| RPT_Linked | Library report with a link to another report | Linked report is a new consumption context that can still seamless-edit |
| DSH_DossierShortcut | Library dossier shortcut | Dossier Edit menu still has both items |
| RPT_SqlView | Library SQL-view report with a view filter, a metric, and Default theme | SQL-view Save and View, Save as a new report, and overwrite-confirm |
| RPT_OverwriteTarget | Existing Library report whose name is the Save As overwrite target and whose definition is distinct from RPT_NormalObjectPrompt | Save As existing name, confirm overwrite |
| RPT_SqlViewOverwriteTarget | Existing SQL-view report whose name is the SQL-view Save As overwrite target | SQL-view Save As existing name, confirm overwrite |
| RPT_NotInUserLibrary | Shared object-prompted grid that is not in USR_Author My Library | Single not-in-library Save as a new report |

### Test Users
| Name | Profile |
| --- | --- |
| USR_Author | Library user who can run, edit, Save, Save and View, Save as a new report, Save As existing name with overwrite confirm, and discard a report shortcut |
| USR_OtherConsumer | Second Library user who already has the same report on a shortcut | Other-user shortcut must stay unmodified |

### Test Environments
| Name | Profile |
| --- | --- |
| ENV_Library2610 | library.example.test Library host selected by the operator | Release/build and merged-PR state require execution-time verification |
| ENV_OldClient | Library web client that never sends detach 231 | Pre-feature iServer behavior |

### Operator-confirmed reuse map (2026-09-10)

These are operator-confirmed inventory bindings. Their existence and stated capabilities are recorded in the inventory; no live browser verification is implied here. Source objects must not be overwritten during mutable scenarios.

| Fixture alias | Physical report | Object ID | Required capability or handling |
| --- | --- | --- | --- |
| RPT_TemplatePrompt | TemplatePrompt2 | EB7FB10640EEC36251DEC0A47DADC790 | template prompt; always choose Template 2 |
| RPT_Static; RPT_OptionalPrompt | report with Prompt, do not prompt | 1EF42E34BA4F3E80C4079FADDB99A4A8 | static; both aliases share this report |
| RPT_AttrQualPrompt | QA-AttrQual-Prompt-Report | 476F29920A4901D9F078F99C4F7EF855 | attribute qualification prompt; report filter |
| RPT_HierarchyAttrPrompt | DE332568 - Hierarchy Prompt | 4A368F5F7A4037A3C66FEB9E7AFA71DD | hierarchy prompt; report filter |
| RPT_ValuePrompt | RPT_ValuePromptDate | C017D7E5E344F04AD4DD85A4D660C557 | value prompt; date; report filter |
| RPT_DisplayForms | Revenue per Customer | 2DA151E14F2F906EBBDC2F8F4546D032 | display attribute forms |
| RPT_AdvancedSort | advanced sort | FB98AE216C4E7C2620956FAF7FBD5FC1 | advanced sort |
| RPT_Mdx | sapQueryReportCreatedFromLibrary | 6DF2BA5407447DEFEF9E109509E61082 | mdx |
| RPT_Subtotaled | subtotal | 6AEC78726846331E768A9FAEC827AA3B | subtotal |
| RPT_Drillable | 0 -- Lifetime Value Dataset | AC995CAB4836031D56A014B13ED06CA4 | drillable |
| RPT_Linked | tutorial_linkReportTest-link-to-sql-view | AC393B15D949049173C71DBDF7DD8B01 | report link on headers |
| RPT_SqlView | viewFilterWithPrompt-sqlview | FC788D110D4535431EA0DC86A11388C2 | sqlview |
| RPT_SqlViewOverwriteTarget | Prompt report for sales-sqlview | 0E756CFC4E94341213BBF0B23DC9F811 | sqlview overwrite target |
| RPT_NotInUserLibrary | Test Report - my reports | 8E4B55D3F54277E6D8884E811515E96F | active-author My Library absence must be checked |
| RPT_MixedPred_001 | RPT_MixedPred_001 | inventory path retained | embedding report filter; object prompt; value prompt; attribute elements prompt |

## Common Setup

### CS-1 Library report consumption

Sign in to Library web as USR_Author on ENV_Library2610. Open a Library report shortcut in consumption and run it until the grid is visible.

### CS-2 Consumption with persist-list selections

From Common Setup CS-1, answer prompts when present, then apply a view filter, keep only or exclude, add an attribute, sort at least two distinct values, show totals, and change the page-by selection when the report offers those controls. When a later persist-list scenario names an extra consumption manipulation, apply that manipulation on the named fixture before Edit with current selections.

### CS-3 Dossier shortcut consumption

Sign in to Library web as USR_Author. Open DSH_DossierShortcut in consumption until the Edit control is visible.

### CS-4 Template-prompt report authoring

Sign in to Library web as USR_Author. Open RPT_TemplatePrompt in the Library report editor, execute it, and remain in edit.

When answering its template prompt, always choose Template 2. Other selections are known to cause an error.

### CS-5 In My Library before seamless edit

From Common Setup CS-2, if Add to Library is visible on the open report, click Add to Library so the report is in USR_Author My Library, then continue. Do not click Add to Library when the scenario names RPT_NotInUserLibrary.

### CS-6 SQL-view report in My Library

Sign in to Library web as USR_Author on ENV_Library2610. Open RPT_SqlView in consumption, click Add to Library if that control is visible, and run it until the grid is visible.

<!-- RISK-001 RISK-002 RISK-003 RISK-004 RISK-005 RISK-006 RISK-007 RISK-008 RISK-009 RISK-010 RISK-011 RISK-012 RISK-013 RISK-014 RISK-015 RISK-016 RISK-017 RISK-018 RISK-019 RISK-020 -->

- EndToEnd
    - Library-Report consumption to authoring
        * <P0> [happy-path] Edit with current selections keeps prompt answers
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-5 on a normal object-prompted grid, open the Edit dropdown, choose Edit with current selections, confirm the editor retrieves data without re-prompting, then Save and reopen consumption
                - After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load
                - Prompt answers, View filters, keep only/exclude, add attributes, sort, totals, and Page-by selections remain visible in the editor and the prompt dialog stays absent
                - After Save, the next consumption reopen of this report shortcut matches the saved definition with refreshed answers and no stale manipulations; the changed setting persisted across reopen on this normal report flat grid
            <!-- RISK-001 RISK-002 RISK-005 personalization-state-contracts provider-consumer-atomicity -->
        * <P0> [interruption] Discard of Edit with current selections leaves the shortcut untouched
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - BCED-1804 analog: QA Summary unsaved-close fallback in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-5, choose Edit with current selections, change a filter or sort in the editor, then discard
                - In-memory answers and manipulations remain on the open editor
                - The original shortcut Delta XML and answers are not persisted from that discard
            <!-- RISK-006 bounded-recovery provider-consumer-atomicity -->
        * <P1> [error-recovery] Session timeout during Edit with current selections returns to Library home after login
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-5, choose Edit with current selections, then let the session expire
                - The browser redirects to the login page
                - After re-login the session opens Library home, not the unsaved editor
            <!-- RISK-006 bounded-recovery -->

- Core Functional Flows
    - Report Edit entry
        * <P0> Report Edit control shows a dropdown whose only item is Edit with current selections
            - Applies to: Library-Report/consumption
            - From Common Setup CS-1, expand the report shortcut Edit control
                - Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items
                - The dropdown arrow is visible
                - Choosing Edit with current selections reuses the live instance with data retrieval and no prompt dialog
            <!-- RISK-001 RISK-008 personalization-state-contracts test-effectiveness legacy-route-configuration -->
        * <P0> Edit without data remains absent from the report Edit dropdown
            - Applies to: Library-Report/consumption
            - From Common Setup CS-1, expand the report shortcut Edit dropdown
                - Edit without data remains absent
            <!-- RISK-008 personalization-state-contracts test-effectiveness -->
        * <P0> URL append /edit opens a new Report Editor instance on the saved base definition
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, append /edit to the Library report URL without choosing Edit with current selections
                - A new Report Editor instance opens with the prompt or pause handshake
                - The saved base definition loads rather than consumption deltas, using the default setting
                - After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load
            <!-- RISK-007 personalization-state-contracts test-effectiveness -->
        * <P0> click Edit without dropdown opens a new Report Editor instance on the saved base definition
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - [ANALOG-GATE] BCED-6531 closed high-severity analog from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-2, click the Edit control without expanding the dropdown
                - A new Report Editor instance opens with the prompt or pause handshake as a non-seamless editor open
                - Consumption deltas are not carried
                - After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load
                - Ordinary Edit does not show an empty page or a 404
            <!-- RISK-007 personalization-state-contracts test-effectiveness -->
        * <P0> Ordinary Edit still uses the saved base load
            - Applies to: Library-Report/authoring
            - [ANALOG-GATE] BCED-6531 closed high-severity analog from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-1, open the report editor by a non-seamless editor open path so ordinary Edit is used
                - After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load and the default setting
                - Prompts are not marked loaded in advance and pause is not exited before the saved base load
                - Ordinary Edit does not show an empty page or a 404
            <!-- RISK-007 RISK-012 personalization-state-contracts test-effectiveness -->
        * <P0> [negative] Seamless editing after instance create marks answers loaded and unpauses data retrieval
            - Applies to: Library-Report/authoring
            - From Common Setup CS-2, choose Edit with current selections and watch the editor become ready on the same running instance
                - if isSeamlessEditing after instance create: mark answers loaded and unpause data retrieval
                - The answers dialog does not appear and data retrieval is on
            <!-- RISK-001 personalization-state-contracts test-effectiveness -->
    - Persist list in the report editor
        * <P0> View filters remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, choose Edit with current selections
                - View filters remain visible in the editor
                - The prompt dialog stays absent
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> keep only/exclude remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - [ANALOG-GATE] BCED-6521 leftover To Do from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-2, choose Edit with current selections
                - keep only/exclude remain visible in the same order on the editor grid
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> add attributes remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, choose Edit with current selections
                - add attributes from consumption remain on the editor grid
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> sort remains visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on a grid with at least two distinct sort values, choose Edit with current selections
                - sort remains visible and the row order matches consumption
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> Show totals remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on a subtotaled grid with Show totals on, choose Edit with current selections
                - Show totals remain visible on the editor grid
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> Page-by selections remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on a with-page-by grid, choose Edit with current selections
                - Page-by selections remain visible as the active page
            <!-- RISK-002 personalization-state-contracts -->
        * <P1> Outline compact expand and collapse survive Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - [ANALOG-GATE] BCED-6528 leftover To Do from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-1 on an outline compact grid, enter or exit outline and expand or collapse rows, then choose Edit with current selections
                - The outline compact expand or collapse state that was visible in consumption is still the editor state
            <!-- RISK-002 personalization-state-contracts test-effectiveness -->
        * <P0> Undo and redo are cleared after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, sort the grid in consumption until Undo is enabled, then choose Edit with current selections
                - Consumption Undo is enabled after the sort
                - After Edit with current selections the authoring Undo and Redo buttons are disabled
                - The consumption undo stack is not carried into the editor
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> Display attribute forms remain after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-1 on RPT_DisplayForms, change the displayed attribute forms in consumption, then choose Edit with current selections
                - The same attribute forms remain displayed on the editor grid
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> Advanced Sort on Columns against criteria remains after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-1 on RPT_AdvancedSort, apply Advanced Sort on Columns against the chosen criteria in consumption, then choose Edit with current selections
                - The advanced column sort and its criteria remain on the editor grid
                - Column order matches consumption
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> View filter updates remain after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, update an existing view filter in consumption, then choose Edit with current selections
                - The updated view filter remains in the editor
                - The pre-update filter is not restored
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> Move to columns or move to rows remains after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, move an object to columns or to rows in consumption, then choose Edit with current selections
                - The moved object remains on the destination axis in the editor
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> Number format remains after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, change a metric number format in consumption, then choose Edit with current selections
                - The same number format remains on the editor grid
            <!-- RISK-002 personalization-state-contracts -->
        * <P0> Remove action remains after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, remove an object from the grid in consumption, then choose Edit with current selections
                - The removed object stays absent from the editor grid
            <!-- RISK-002 personalization-state-contracts -->
    - Prompt kinds
        * <P0> Object prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on an object-prompted report, choose Edit with current selections
                - The object prompt answers remain visible as Prompt answers
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
        * <P0> Element prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on an element-prompted report, choose Edit with current selections
                - The element prompt answers remain visible
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
        * <P0> Template prompt remains visible after execute and continue-edit
            - Applies to: Library-Report/authoring
            - From Common Setup CS-4, continue editing after execute
                - The existing template prompt remains visible
                - The prompt is not replaced by the executed first-grid template while still editing
            <!-- RISK-004 personalization-state-contracts provider-consumer-atomicity -->
        * <P1> Static report does not invent a prompt cycle on Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-1 on an unprompted report, choose Edit with current selections
                - No prompt dialog appears because this path has no prompt
                - The editor reuses the instance and retrieves data
            <!-- RISK-012 personalization-state-contracts -->
        * <P0> Attribute Qualification prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on RPT_AttrQualPrompt, answer the required Attribute Qualification prompt, then choose Edit with current selections
                - The Attribute Qualification answers remain visible as Prompt answers
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
        * <P0> Metric Qualification prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on RPT_MetricQualPrompt, answer the required Metric Qualification prompt, then choose Edit with current selections
                - The Metric Qualification answers remain visible as Prompt answers
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
        * <P0> Attribute in a Hierarchy prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on RPT_HierarchyAttrPrompt, answer the required Attribute in a Hierarchy prompt, then choose Edit with current selections
                - The Attribute in a Hierarchy answers remain visible as Prompt answers
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
        * <P0> Value prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on RPT_ValuePrompt, answer the required Value prompt, then choose Edit with current selections
                - The Value prompt answers remain visible as Prompt answers
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
        * <P0> Level prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on RPT_LevelPrompt, answer the required Level prompt, then choose Edit with current selections
                - The Level prompt answers remain visible as Prompt answers
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
        * <P0> Nested required prompt answers remain visible after Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on RPT_NestedPrompt, answer the required nested prompts, then choose Edit with current selections
                - Nested prompt answers remain visible as Prompt answers
                - The prompt dialog remains absent
            <!-- RISK-003 personalization-state-contracts -->
    - Template Prompt
        * <P0> Save a report that already has a template prompt after execute and continue-edit keeps the template prompt
            - Applies to: Library-Report/authoring
            - From Common Setup CS-4, save with save-with-prompt flags set
                - keep existing template prompt after save
                - save without those flags still replaces the template prompt with the executed grid
            <!-- RISK-004 RISK-018 provider-consumer-atomicity test-effectiveness -->
        * <P2> [negative] Save without a template prompt still replaces the template prompt with the executed grid
            - Applies to: Library-Report/authoring
            - From Common Setup CS-4 using a report with template prompt absent, or with save-with-prompt flags off, save the report
                - save does replace template with executed grid when the report has no prompt
                - template prompt present vs absent
            <!-- RISK-018 provider-consumer-atomicity test-effectiveness -->
    - Save outcomes
        * <P0> Save keeps the named editor manipulation on the same in-library report
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: editor-manipulation = add report filter; modify report filter; create derived metric; update prompt answer; update prompt in report filter; update prompt in drop zones; update view filter; update report limits; update theme
            - From Common Setup CS-5 on RPT_NormalObjectPrompt, choose Edit with current selections, apply exactly one declared manipulation, then Save (overwrite the same report and stay in the editor)
                - Add report filter: add report filter Country In list USA; after Save the editor stays in authoring; reopen consumption of this report shows Country In list USA and rows for other countries are absent
                - Modify report filter: change the existing report filter from Country In list USA to Country In list Canada; after Save, reopen consumption shows Canada only and USA rows are absent
                - Create derived metric: create derived metric DM_Profit equal to Revenue minus Cost and place it on the grid; after Save, reopen consumption shows column DM_Profit with that formula
                - Update prompt answer: change the object-prompt answer from the consumption default to Category Electronics; after Save with Keep this report prompted and use current answers as default, reopen consumption does not re-prompt and the grid uses Category Electronics
                - Update prompt in report filter: replace the prompt used as a report filter with prompt Year; after Save, reopen consumption shows Year as the report-filter prompt and the pre-edit prompt is absent from Report Filters
                - Update prompt in drop zones: replace the prompt on rows with prompt Region; after Save, reopen consumption shows Region on rows and the pre-edit row prompt is absent
                - Update view filter: change the view filter from Revenue greater than 1000 to Revenue greater than 5000; after Save, reopen consumption applies Revenue greater than 5000 and the pre-edit view filter is not restored
                - Update report limits: set report limits Max rows 10; after Save, reopen consumption returns at most 10 rows
                - Update theme: change the report theme from Default to Dark; after Save, reopen consumption shows theme Dark
                - My Library still opens this same report; stale consumption deltas from before Edit are not replayed
            <!-- RISK-005 RISK-011 provider-consumer-atomicity personalization-state-contracts -->
        * <P0> Save and View re-executes consumption with the named editor manipulation
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: editor-manipulation = update prompt answer; update prompt in drop zones; add report filter; modify report filter; create derived metric; update prompt in report filter; update view filter; update report limits; update theme
            - From Common Setup CS-5 on RPT_NormalObjectPrompt, choose Edit with current selections, apply exactly one declared manipulation, then Save and View
                - The client re-executes into consumption on this same report; the editor instance is not reused
                - Update prompt answer: Keep this report prompted and use current answers as default; the prompt dialog is absent on that run and the grid uses Category Electronics
                - Update prompt in drop zones: rows show prompt Region; the pre-edit row prompt is absent
                - Add report filter: Country In list USA is present and other-country rows are absent
                - Modify report filter: Country In list Canada applies and USA rows are absent
                - Create derived metric: column DM_Profit is visible with formula Revenue minus Cost
                - Update prompt in report filter: Report Filters shows prompt Year and the pre-edit prompt is absent
                - Update view filter: Revenue greater than 5000 applies
                - Update report limits: the grid shows at most 10 rows
                - Update theme: theme Dark is visible
            <!-- RISK-005 RISK-011 RISK-019 provider-consumer-atomicity personalization-state-contracts -->
        * <P0> Save as a new report keeps the named manipulation on the copy and leaves the original untouched
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: editor-manipulation = add report filter; modify report filter; create derived metric; update prompt answer; update prompt in report filter; update prompt in drop zones; update view filter; update report limits; update theme
            - From Common Setup CS-5 on RPT_NormalObjectPrompt, choose Edit with current selections, apply exactly one declared manipulation, then Save as a new report with a name that does not already exist
                - A second report exists under that new name
                - The new report consumption shows only that named manipulation (Country In list USA, or Country In list Canada, or column DM_Profit, or Category Electronics without re-prompt, or Year on Report Filters, or Region on rows, or Revenue greater than 5000, or at most 10 rows, or theme Dark)
                - Original RPT_NormalObjectPrompt consumption matches the pre-edit definition: the new filter, metric, prompt, limits, or theme is absent
                - The original My Library shortcut still opens RPT_NormalObjectPrompt
                - USR_OtherConsumer's shortcut on the original is unchanged
            <!-- RISK-006 provider-consumer-atomicity personalization-state-contracts -->
        * <P0> Save as a new report from a report not in My Library leaves the original without a personal shortcut
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-2 on RPT_NotInUserLibrary, do not click Add to Library, choose Edit with current selections, change the object-prompt answer to Category Electronics, then Save as a new report with a name that does not already exist
                - The new report consumption uses Category Electronics and does not re-prompt when Keep this report prompted and use current answers as default are set
                - Original RPT_NotInUserLibrary still has no USR_Author My Library shortcut
                - Original consumption still uses the pre-edit prompt answer
            <!-- RISK-006 provider-consumer-atomicity personalization-state-contracts -->
        * <P0> Save As existing name with overwrite confirmed replaces the target and leaves the original untouched
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: editor-manipulation = add report filter; modify report filter; create derived metric; update prompt answer; update prompt in report filter; update prompt in drop zones; update view filter; update report limits; update theme
            - From Common Setup CS-5 on RPT_NormalObjectPrompt, choose Edit with current selections, apply exactly one declared manipulation, Save As using the exact name of RPT_OverwriteTarget, and confirm overwrite
                - The overwrite dialog is shown before confirm
                - After confirm, RPT_OverwriteTarget consumption shows only that named manipulation
                - Original RPT_NormalObjectPrompt consumption matches the pre-edit definition
                - The original My Library shortcut still opens RPT_NormalObjectPrompt, not RPT_OverwriteTarget
                - RPT_OverwriteTarget no longer shows its pre-overwrite definition
            <!-- RISK-006 provider-consumer-atomicity personalization-state-contracts -->
        * <P0> Plain-edit save does not run shortcut cleanup
            - Applies to: Library-Report/authoring
            - Open the report editor without coming from consumption, create derived metric DM_Profit, then Save
                - Shortcut cleanup does not run on this plain-edit save
                - Existing shortcut Delta XML and prompt answers stay unchanged
            <!-- RISK-006 provider-consumer-atomicity -->
        * <P1> Save via Pause detaches then cleans the current user shortcut
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - BCED-1804 analog: QA Summary Pause fallback in context/supporting_issue_summary_BCED-1804_BCIN-9446.md; report Pause-then-save remains required
            - From Common Setup CS-5, choose Edit with current selections, add report filter Country In list USA, Pause, then Save
                - Detach still happens on the live instance for Save via Pause
                - Reopen consumption of this in-library report shows Country In list USA, matching Save without Pause
            <!-- RISK-013 personalization-state-contracts provider-consumer-atomicity test-effectiveness -->
        * <P1> Save keeps the report prompted and uses current answers as default
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-5, choose Edit with current selections, change the object-prompt answer to Category Electronics, then Save with Keep this report prompted checked and use current answers as default selected
                - Shortcut prompt answers are overwritten with Category Electronics as the prompt default
                - The next consumption run does not re-prompt and the grid uses Category Electronics
            <!-- RISK-011 provider-consumer-atomicity personalization-state-contracts -->
        * <P1> Save makes an optional prompt required
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - RPT_OptionalPrompt aliases RPT_Static. Before this scenario is executed, verify a conversion/setup path that genuinely contains an optional prompt; the supplied static report cannot attest to an optional-to-required transition.
                - Record the conversion/setup evidence before asserting any required-prompt behavior
                - Do not treat the static-report reuse as proof that an optional prompt became required
            <!-- RISK-011 provider-consumer-atomicity personalization-state-contracts -->
        * <P1> Incomplete prompt-save flags re-prompt on the next consumption run
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-5, choose Edit with current selections, change the object-prompt answer to Category Electronics, then Save with Keep this report prompted checked and discard current answers selected
                - After this Save with current answers discarded, shortcut property 2 is removed
                - The next consumption run shows the prompt dialog again
            <!-- RISK-011 provider-consumer-atomicity personalization-state-contracts -->
        * <P1> Save with Set as template keeps the saved definition as a template
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-5, choose Edit with current selections, update theme to Dark, then Save with Set as template
                - The original report is saved as a template
                - The next consumption reopen of this shortcut shows theme Dark on the saved template definition
            <!-- RISK-005 provider-consumer-atomicity -->
        * <P1> Save as a new report with Set as template leaves the original shortcut untouched
            - Applies to: Library-Report/authoring
            - From Common Setup CS-5, choose Edit with current selections, update theme to Dark, then Save as a new report with Set as template
                - The new report is saved as a template and consumption shows theme Dark
                - Original RPT_NormalObjectPrompt still uses theme Default
            <!-- RISK-006 provider-consumer-atomicity -->
        * <P1> Save with certify report certifies the original shortcut
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-5, choose Edit with current selections, update report limits to Max rows 10, then Save with certify report
                - The original report is certified
                - The next consumption reopen of this shortcut is certified and shows at most 10 rows
            <!-- RISK-005 provider-consumer-atomicity -->
        * <P1> Save as a new report with certify report leaves the original shortcut untouched
            - Applies to: Library-Report/authoring
            - From Common Setup CS-5, choose Edit with current selections, update report limits to Max rows 10, then Save as a new report with certify report
                - The new report is certified and consumption shows at most 10 rows
                - Original RPT_NormalObjectPrompt is not certified and does not use Max rows 10
            <!-- RISK-006 provider-consumer-atomicity -->
        * <P1> SQL view Save and View keeps the updated view filter
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-6, choose Edit with current selections, change the view filter to Revenue greater than 5000, then Save and View
                - Consumption re-executes the same SQL-view report
                - Revenue greater than 5000 applies; the pre-edit view filter is not restored
                - The object remains a SQL view
            <!-- RISK-005 provider-consumer-atomicity -->
        * <P1> SQL view Save as a new report keeps the derived metric on the copy
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-6, choose Edit with current selections, create derived metric DM_Profit equal to Revenue minus Cost, then Save as a new report with a name that does not already exist
                - The new object is a SQL view whose consumption shows column DM_Profit
                - Original RPT_SqlView has no DM_Profit column
            <!-- RISK-006 provider-consumer-atomicity -->
        * <P1> SQL view Save As existing name with overwrite confirmed replaces the target
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-6, choose Edit with current selections, update theme to Dark, Save As using the exact name of RPT_SqlViewOverwriteTarget, and confirm overwrite
                - The overwrite dialog is shown before confirm
                - After confirm, RPT_SqlViewOverwriteTarget is a SQL view with theme Dark
                - Original RPT_SqlView still uses theme Default
            <!-- RISK-006 provider-consumer-atomicity -->
        * <P1> Detach from consumption omits attach and keeps the live editor instance
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-5, choose Edit with current selections
                - The handoff targets the live editor instance with attach omitted
                - Attach is omitted
                - The editor does not create a new instance
            <!-- RISK-014 provider-consumer-atomicity legacy-route-configuration -->
    - Drill, link, dossier menu, and report types
        * <P1> Drilled report has no Edit control
            - Applies to: Library-Report/consumption
            - From Common Setup CS-1, drill into the report
                - The Edit control remains absent on the drilled report
            <!-- RISK-010 personalization-state-contracts test-effectiveness -->
        * <P1> Linked report can still Edit with current selections
            - Applies to: Library-Report/consumption
            - From Common Setup CS-1, follow a link to another report
                - The linked report is a new consumption context
                - Edit with current selections still appears and can open the editor
            <!-- RISK-010 personalization-state-contracts test-effectiveness -->
        * <P0> Dossier menu still has both Edit with current selections and Edit without data
            - Applies to: Library-Dashboard/consumption
            - From Common Setup CS-3, expand the dossier Edit control
                - Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items
                - Both dossier edit-menu items remain visible on the dossier shortcut
            <!-- RISK-008 personalization-state-contracts test-effectiveness legacy-route-configuration -->
        * <P1> Subset report carries consumption state through Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on a subset report, choose Edit with current selections
                - Consumption prompt answers, filters, and grid manipulations remain visible
            <!-- RISK-009 personalization-state-contracts test-effectiveness -->
        * <P1> Mdx report carries consumption state through Edit with current selections
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2 on an MDX report, choose Edit with current selections
                - Consumption prompt answers, filters, and grid manipulations remain visible on this mdx report
            <!-- RISK-009 personalization-state-contracts test-effectiveness -->

- Error Handling / Recovery
    - Discard and cleanup faults
        * <P0> Discard keeps in-memory prompt answers and manipulations
            - Applies to: Library-Report/authoring
            - BCED-1804 analog: QA Summary unsaved-close fallback in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-2, choose Edit with current selections, change the grid, then discard
                - In-memory prompt answers and manipulations remain
                - Nothing is written to the shortcut
            <!-- RISK-006 bounded-recovery -->
        * <P0> Closing authoring with x without save leaves the shortcut untouched
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - From Common Setup CS-2, choose Edit with current selections, make no save, then click the authoring x control
                - The editor closes without persisting the authoring session
                - The original shortcut Delta XML and prompt answers stay unchanged
                - Consumption of the same shortcut matches the pre-edit shortcut
            <!-- RISK-006 bounded-recovery provider-consumer-atomicity -->
        * <P2> Other user shortcut is not rewritten after save-over
            - Applies to: Library-Report/consumption
            - After USR_Author save-over, sign in as the other consumer and open the same report shortcut
                - The other user shortcut Delta XML and prompt answers are unchanged
                - Those answers apply best-effort against the new definition
            <!-- RISK-016 provider-consumer-atomicity personalization-state-contracts -->

- Regression / Known Risks
    - Mutation effectiveness
        * <P0> isSeamlessEditing true versus false mutation
            - Applies to: Library-Report/authoring
            - Repeat Edit with current selections and ordinary Edit on the same prompted report
                - After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load
            <!-- RISK-001 RISK-007 RISK-012 test-effectiveness personalization-state-contracts -->
        * <P0> Report menu versus dossier full edit menu mutation
            - Applies to: Library-Report/consumption; Library-Dashboard/consumption
            - Compare the report shortcut Edit dropdown with the dossier Edit dropdown
                - Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items
            <!-- RISK-008 test-effectiveness legacy-route-configuration -->
    - Template Prompt
        * <P0> keep versus replace template prompt on save mutation
            - Applies to: Library-Report/authoring
            - Save a template-prompt report with flags on, then save a flags-off or prompt-absent report
                - keep the existing template prompt after save
                - save without those flags still replaces the template prompt with the executed grid
                - template prompt present vs absent
            <!-- RISK-004 RISK-018 test-effectiveness -->
    - Mutation effectiveness
        * <P1> Library UI success is not a substitute for unmerged I-Server cleanup
            - Applies to: Library-Report/authoring
            - Treat a green Library save-over as incomplete until I-Server detach and save-cleanup from BCFR-6242 is merged
                - Client journeys that Save each documented outcome remain required
                - BCFR-6243, BCFR-6241, and the extra-false unit argument are additional, never substitutes
                - Remaining blocking [ANALOG-GATE] items BCED-6528, BCED-6521, BCED-6448, BCED-6531, and BCED-6429 stay open with this I-Server gate
            <!-- RISK-015 test-effectiveness release-governance -->
        * <P3> Go/no-go remains bound to BCIN-9446 26.10 and unmerged I-Server cleanup
            - Applies to: Library-Report/authoring
            - Before sign-off, record BCIN-9446 In Progress / 26.10 / due 2026-09-24 / Wei (Irene) Jiang, customer Golden Goose S.p.A. CS1040068 showstopper, BCIN-9777 In Progress with merged PR-1715 and PR-24769, BCFR-6240/6241 To Do with merged PR-13932, BCFR-6242/6243 To Do with no merged I-Server pull request, BCIN-9439 To Do, empty customer and internal defect inventory, and remaining blocking [ANALOG-GATE] items BCED-6528, BCED-6521, BCED-6448, BCED-6531, and BCED-6429 from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
                - Residual unfilled Pendo, feature-flag, and deployment-type sections do not waive those gates
                - Do not ship while those analog re-verifications and the unmerged BCFR-6242 I-Server detach/save-cleanup remain open
            <!-- RISK-020 release-governance -->
    - BCED-1804 analog regressions
        * <P1> [ANALOG-GATE] BCED-6448 template or prompt state remains on a second seamless entry
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - [ANALOG-GATE] BCED-6448 leftover To Do from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-4, save after execute and continue-edit, reopen consumption, then choose Edit with current selections a second time
                - The template prompt remains visible on the second seamless entry
                - Prompt answers from the first save remain present and the prompt dialog stays absent
            <!-- RISK-004 personalization-state-contracts test-effectiveness -->
        * <P0> [ANALOG-GATE] BCED-6531 ordinary Edit does not empty the page or 404
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - [ANALOG-GATE] BCED-6531 closed high-severity analog from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-2, click the Edit control without expanding the dropdown, or open the editor by another non-seamless path
                - The editor opens on the saved base definition as a non-seamless editor open
                - The page is not empty and no 404 is shown
            <!-- RISK-007 personalization-state-contracts test-effectiveness -->
        * <P0> [ANALOG-GATE] BCED-6429 repeated consumption-edit-consumption does not return a server error
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - [ANALOG-GATE] BCED-6429 closed high-severity analog from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-2, choose Edit with current selections, return to consumption, then repeat that round-trip three times
                - The editor and consumption grid stay on screen after each round-trip
                - No server-busy or HTTP 500 banner is shown
            <!-- RISK-001 bounded-recovery test-effectiveness -->

- Compatibility
    - Clients, empty history, and metadata
        * <P1> Old client that omits detach keeps pre-feature behavior
            - Applies to: Library-Report/authoring
            - Open and save a report from a client that never sends detach 231
                - Seamless history stays empty because the old client omits detach
                - iServer behavior matches pre-feature open and save
            <!-- RISK-014 RISK-019 legacy-route-configuration provider-consumer-atomicity -->
        * <P2> Empty seamless history stays empty when detach is omitted
            - Applies to: Library-Report/authoring
            - Use a client that omits detach 231
                - Empty seamless history remains empty when the old client omits detach
                - No seamless history entries are written
            <!-- RISK-014 legacy-route-configuration -->

- Security
    - Shortcut ownership
        * <P2> Save-over cleanup modifies only the current user shortcut
            - Applies to: Library-Report/authoring
            - From Common Setup CS-2, save over the same report after Edit with current selections
                - Only the author's writable shortcut is modified
                - Another user's shortcut for the same report is left alone
            <!-- RISK-016 provider-consumer-atomicity personalization-state-contracts -->

- i18n
    - Unfilled locale contract
        * <P3> No new translated catalog strings ship with the report menu change
            - Applies to: Library-Report/consumption
            - BCED-1804 analog: dashboard localized new Seamless Edit / Edit Without Data strings; this report change reuses the existing Edit with current selections label (context/supporting_issue_summary_BCED-1804_BCIN-9446.md)
            - Review the merged report Edit menu
                - The change reuses the existing Edit with current selections label
                - Localized menu labels are unconfirmed and are not asserted here
            <!-- locale-accessibility-resilience -->

- Accessibility
    - Unfilled accessibility contract
        * <P3> No new accessibility contract is specified for the report Edit dropdown
            - Applies to: Library-Report/consumption
            - analog-id exclusion: BCED-1804 Edit-menu Tab/Enter/Space/Arrows re-ask; no new numeric keyboard-budget or contrast oracles (context/supporting_issue_summary_BCED-1804_BCIN-9446.md)
            - Review frontend accessibility, contrast, and keyboard sections on the design page
                - Those sections are unfilled placeholders
                - Do not invent keyboard-budget or contrast oracles
            <!-- locale-accessibility-resilience -->

- Performance / Resilience
    - In-memory switch
        * <P1> Edit with current selections does not create a new instance or re-execute
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - BCED-1804 analog: instance reuse / no extra job BCFR-5843, BCED-4384, BCFR-4566 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - From Common Setup CS-2, choose Edit with current selections
                - The grid stays on screen without a blank reload
                - The editor does not stall on a second execute from scratch
                - Duplicate Edit controls are not added
            <!-- RISK-001 personalization-state-contracts -->

- Clarification covering
    - Publication expected projection
        * <P3> Covering trc_1a456f40
            - Applies to: Library-Report/consumption
            - After save-over with incomplete prompt-save flags, reopen the Library report shortcut in consumption.
                - Next-run prompt: appear Next-run prompt
        * <P3> Covering trc_2b2e091b
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-1, drill or follow a link, then choose Edit with current selections when that control is present.
                - Drill and link state: after drill -> there is not edit button in the drilled report. After link -> it goes to a linked report, so user can still click edit with current selections to do seamless edit Drill and link state
        * <P3> Covering trc_30876ef6
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-2 on a prompted report, choose Edit with current selections.
                - Prompt dialog: remain-absent Prompt dialog
        * <P3> Covering trc_6776404c
            - Applies to: Library-Report/consumption
            - there are two ways, is modify url to append with /edit 2. directly click the edit button (do not expand the dropdown)
                - Non-seamless edit: remain-visible Non-seamless edit
        * <P3> Covering trc_6b8c81e9
            - Applies to: Library-Report/authoring
            - From Common Setup CS-4, edit, execute, further edit, and save a report that already has a template prompt.
                - Template prompt: remain-visible Template prompt
        * <P3> Covering trc_73d2e46f
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-2, choose Edit with current selections and save over the original report shortcut.
                - Shortcut state: remain-visible Shortcut state; persistence: retain across save
        * <P3> Covering trc_c1941fcf
            - Applies to: Library-Dashboard/consumption
            - From Common Setup CS-3, open the Library dossier consumption Edit control.
                - Dossier edit menu: remain-visible Dossier edit menu
        * <P3> Covering trc_c4b082ef
            - Applies to: Library-Report/consumption
            - From Common Setup CS-1, open the Library report consumption Edit control.
                - Edit with current selections: appear Edit with current selections
        * <P3> Covering trc_ee5b5633
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - From Common Setup CS-2, open the Edit dropdown and choose Edit with current selections.
                - Consumption selections: remain-visible Consumption selections
- Out of Scope / Assumptions
    - Named coordinates and 26.10 exclusions
        * <P3> Save and View reattach is out of scope for reports in 26.10
            - Applies to: Library-Report/authoring
            - Exclusion: Save and View reattach
            - analog-id exclusion: BCED-1804 Save and View return path; BCFR-5843 job on Save and View from context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Confirm reports do not reuse the same instance after save
                - After save the client re-executes the report shortcut
            <!-- RISK-019 release-governance -->
        * <P3> attach 1 is out of scope for reports in 26.10
            - Applies to: Library-Report/authoring
            - Exclusion: attach 1
            - analog-id exclusion: BCED-1804 dashboard reattach froSave and View
                - After Save and View the client re-executes the report shortcut; the Save and View UI path remains in scope under Save outcomes
                - Reports never send attach 1 in 26.10
            <!-- RISK-014 RISK-019 legacy-route-configuration -->
    - Execution round and editInLibraryWeb versus editInMstrWeb
        * <P3> Workstation is not this feature
            - Applies to: Library-Report/authoring
            - Exclusion: Workstation
            - Unsupported execution unit: native desktop Report Editor is out of scope
            - analog-id exclusion: BCED-1804 QA Summary Library Web only in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not execute native desktop Report Editor journeys
                - Design surfaces are Library consumption and Library Report Editor
            <!-- RISK-019 legacy-route-configuration release-governance -->
    - Named coordinates and 26.10 exclusions
        * <P3> iOS is not this feature
            - Applies to: Library-Report/consumption
            - Exclusion: iOS
            - analog-id exclusion: BCED-1804 QA Summary Library Web only in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not execute iOS report seamless-edit
                - No mobile diffs or design exist
            <!-- RISK-019 -->
        * <P3> Android is not this feature
            - Applies to: Library-Report/consumption
            - Exclusion: Android
            - analog-id exclusion: BCED-1804 QA Summary Library Web only in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not execute Android report seamless-edit
                - No mobile diffs or design exist
            <!-- RISK-019 -->
        * <P3> Developer is not this feature
            - Applies to: Library-Report/authoring
            - Exclusion: Developer
            - Do not execute Developer report-editor seamless-edit
                - This is not a parity port
            <!-- RISK-019 -->
        * <P3> BI Web is not this feature
            - Applies to: Library-Report/consumption
            - Exclusion: BI Web
            - Treat BI Web as contrast only
                - BI Web has no consumption mode, so prompt answers already persist in edit
            <!-- RISK-019 legacy-route-configuration -->
    - Execution round and Embedding SDK
        * <P3> embedded-application host is not this feature
            - Applies to: Library-Report/consumption
            - Exclusion: embedded-application host
            - Do not execute embedded-application host journeys
                - embedded-application host, i18n, and server-side feature-flag sections are unfilled
            <!-- RISK-019 -->
    - Named coordinates and 26.10 exclusions
        * <P3> History List is unnamed for this feature
            - Applies to: Library-Report/consumption
            - Operator overlay: History List
            - Do not invent History List seamless-edit paths
                - History List is unnamed in the design
            <!-- RISK-019 legacy-route-configuration -->
        * <P3> Pendo has no approved tracking events
            - Applies to: Library-Report/consumption
            - Exclusion: Pendo
            - Do not invent Pendo oracles
                - Frontend Pendo is an unfilled stub that only says the features should be reviewed
            <!-- analytics-privacy RISK-020 -->
        * <P3> No server-side feature flag or rollback runbook is specified
            - Applies to: Library-Report/authoring
            - Exclusion: feature flag
            - Do not invent canary thresholds or rollback steps
                - Default ordinary Edit and client-driven detach are compatibility contracts, not a rollout runbook
            <!-- rollout-rollback RISK-020 -->
        * <P3> Incremental fetch is unconfirmed for Library Report seamless edit
            - Applies to: Library-Report/consumption
            - Operator overlay: incremental fetch
            - analog-id exclusion: BCED-1804 QA Summary in-flight parallel-render fallback; BCED-6676, BCFR-5654 from context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not add incremental fetch on this report path
                - No design, pull request, or acceptance contract names incremental fetch on Library Report seamless edit
        * <P3> Maximize is unconfirmed for this report editor
            - Applies to: Library-Report/authoring
            - Operator overlay: maximize
            - analog-id exclusion: BCED-6493, BCED-6519 from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not assert maximize state across seamless edit
                - No report-editor maximize contract is named for this feature
        * <P3> Info-window after seamless is unconfirmed for reports
            - Applies to: Library-Report/consumption
            - Operator overlay: info-window
            - analog-id exclusion: BCED-6584, BCED-6585, BCFR-5585 from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not assert report info-window after seamless edit
                - Info-window leftovers are dashboard overlays
        * <P3> BCED-1804 leftover To Do and high-severity dashboard analogs stay analog-id exclusions
            - Applies to: Library-Report/authoring
            - analog-id exclusion: leftover To Do BCED-6522, BCED-6427; closed high-severity BCED-6533, BCED-6597, BCED-6596, BCED-6582, BCED-6524, BCED-6506, BCED-6497, BCED-6432, BCED-6426, BCED-6425 from context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not execute dashboard chrome flash, viz-as-filter highlight, bookmark white screen, calendar selector, compound-grid style, chapter filter panel, empty panel on page switch, or prompt-cancel loading as report contracts
                - BCED-6522 authoring chrome flash and BCED-6427 source-viz highlight have no report-editor contract
                - BCED-6533 is the empty-page duplicate family already gated by [ANALOG-GATE] BCED-6531
                - Remaining high-severity dashboard overlays stay excluded by analog id, not unnamed drop
        * <P3> Localized menu labels are unconfirmed
            - Applies to: Library-Report/consumption
            - Operator overlay: localized menu labels
            - Do not assert translated Edit menu strings
                - Frontend i18n is an unfilled template
            <!-- locale-accessibility-resilience -->
        * <P3> Data-type and object-type axes are not applicable
            - Applies to: Library-Report/authoring
            - Exclusion: data-type
            - Seamless edit reuses instance state and does not branch on cell data types or derived-metric object types
                - Report types and prompt kinds are covered on their own dimensions

- Platform
    * Workstation
        * <P3> Workstation remains out of scope
            - Applies to: Library-Report/authoring
            - Exclusion: Workstation
            - analog-id exclusion: BCED-1804 QA Summary Library Web only in context/supporting_issue_summary_BCED-1804_BCIN-9446.md
            - Do not run Workstation or mobile clients for this feature
                - PR-24769 adds no Workstation branch
            <!-- RISK-019 -->
    * iOS
    * Android

- Upgrade
    * 26.10 Library web
        * <P2> 26.10 Library web is the supported version boundary
            - Applies to: Library-Report/consumption; Library-Report/authoring
            - Execute on 26.10 Library web with merged PR-1715, PR-24769, and PR-13932
                - Do not treat unmerged BCFR-6242 commit c09707bed30a as product behavior
            <!-- RISK-015 RISK-020 release-governance -->

- UI Responsive
    * Mobile View
        * <P3> Mobile view is not an in-scope delivery host
            - Applies to: Library-Report/consumption
            - Exclusion: Mobile View
            - Do not invent responsive oracles
                - This report port stays Library web
    * Tablet View
        * <P3> Tablet view is not an in-scope delivery host
            - Applies to: Library-Report/consumption
            - Exclusion: Tablet View
            - Do not invent tablet layout oracles
                - No tablet design exists

- Pendo
    * Analytics Tracking Verification
        * <P3> Analytics Tracking Verification has no approved events
            - Applies to: Library-Report/consumption
            - Exclusion: Pendo
            - Do not assert tracking of prompt answers, recipients, or notes
                - No approved tracking events and no explicit no-tracking decision appear in Jira, Confluence, or merged pull requests
            <!-- analytics-privacy RISK-020 -->

## Coverage Lens Dispositions

| lens_id | status | scenario_or_exclusion | reason | source_refs |
|---|---|---|---|---|
| bounded-recovery | covered | [interruption] Discard of Edit with current selections leaves the shortcut untouched; [error-recovery] Session timeout during Edit with current selections returns to Library home after login; Closing authoring with x without save leaves the shortcut untouched | Exercise documented faults and recovery integrity on Library-Report: discard leaves the shortcut untouched while in-memory prompt answers and manipulations remain; closing authoring with x without save leaves the shortcut untouched; session timeout redirects to login and re-login opens Library home. Do not invent retry, process restart, old-metadata, or queue-pressure oracles. | sources/context/confluence_design_BCIN-9446.md |
| personalization-state-contracts | covered | [happy-path] Edit with current selections keeps prompt answers; Object prompt answers remain visible after Edit with current selections; Element prompt answers remain visible after Edit with current selections; Attribute Qualification prompt answers remain visible after Edit with current selections; Nested required prompt answers remain visible after Edit with current selections; Show totals remain visible after Edit with current selections; Undo and redo are cleared after Edit with current selections; Dossier menu still has both Edit with current selections and Edit without data | Cover Library-Report Edit with current selections carrying prompt answers (object, element, template, Attribute Qualification, Metric Qualification, Attribute in a Hierarchy, Value, Level, nested, none), view filters and view-filter updates, keep only/exclude, add attributes, sort, Advanced Sort on Columns, Show totals, page-by, display attribute forms, move to columns or rows, number format, and remove; undo/redo history is cleared on seamless entry. Restoration via isSeamlessEditing (prompts loaded, unpaused retrieval, same messageId); selector state of the report Edit dropdown versus click-without-dropdown versus URL /edit; drill Edit remain-absent; link as a new consumption context that can still seamless-edit; dossier menu regression on Library-Dashboard. After save-over, the next consumption reopen matches the saved definition. Non-seamless open loads the default saved definition. | sources/context/jira_issue_BCIN-9446.md; sources/context/jira_related_issues_BCIN-9446.md; sources/context/confluence_design_BCIN-9446.md; sources/context/github_traceability_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-1715.patch; sources/context/github_raw_diff_BCIN-9446/PR-24769.patch; sources/context/github_raw_diff_BCIN-9446/PR-13932.patch |
| provider-consumer-atomicity | covered | Save keeps the named editor manipulation on the same in-library report; Save and View re-executes consumption with the named editor manipulation; Save as a new report keeps the named manipulation on the copy and leaves the original untouched; Save as a new report from a report not in My Library leaves the original without a personal shortcut; Save As existing name with overwrite confirmed replaces the target and leaves the original untouched; Save keeps the report prompted and uses current answers as default; Incomplete prompt-save flags re-prompt on the next consumption run; SQL view Save and View keeps the updated view filter; Save a report that already has a template prompt after execute and continue-edit keeps the template prompt | Cover valid detach 231 without attach on the live messageId; omitted 231 (old client, empty seamless history); Save versus Save and View versus Save as a new report versus Save As existing name with overwrite confirmed versus discard versus close-with-x versus plain-edit; Keep this report prompted with current answers as default versus discard current answers versus optional-to-required; Set as template, certify report, and SQL-view Save and View / Save as a new report / overwrite-confirm; template-prompt skip SetTemplate versus SetTemplate; other-user shortcuts unmodified. No partial persistence of shortcut Delta XML or answers. Private rbd / XMLSaveAsDocument are evidence origin, not a skip: Library-Report client journeys must Save/exercise each shape. Do not invent a new public API, malformed XML fixtures, or attach 1 / eReAttach as a report user action. | sources/context/confluence_design_BCIN-9446.md; sources/context/github_diff_BCIN-9446.md; sources/context/github_traceability_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-13932.patch; sources/context/github_raw_diff_BCIN-9446/PR-1715.patch |
| test-effectiveness | covered | isSeamlessEditing true versus false mutation; Report menu versus dossier full edit menu mutation; keep versus replace template prompt on save mutation; Subset report carries consumption state through Edit with current selections; [ANALOG-GATE] BCED-6448 template or prompt state remains on a second seamless entry; [ANALOG-GATE] BCED-6531 ordinary Edit does not empty the page or 404; [ANALOG-GATE] BCED-6429 repeated consumption-edit-consumption does not return a server error | Disposition mutation effectiveness as isSeamlessEditing true versus false; OBJ_TYPES.REPORT menu versus dossier full EDIT_MENU_ITEMS; SetTemplate skip versus run (PR-13932 GeneralCase expects ibSaveWithPrompt false). Frontend §5.2 and the backend testing section are empty. BCFR-6243 / BCFR-6241 automation and the unit-test argument change are additional, never a substitute for Library client journeys. Bounded exploratory charter: subset and MDX reports; drill/link; Pause-then-save-over; old client omit-231; other-user shortcut; object versus element prompt. BCED-1804 analog re-asks: outline compact BCED-6528, keep-only/exclude order BCED-6521, second seamless template/prompt BCED-6448, ordinary Edit empty-page/404 BCED-6531, repeated round-trip server error BCED-6429. | sources/context/confluence_design_BCIN-9446.md; sources/context/jira_related_issues_BCIN-9446.md; sources/context/github_diff_BCIN-9446.md; sources/context/github_traceability_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-13932.patch; sources/context/github_raw_diff_BCIN-9446/PR-24769.patch; sources/context/github_raw_diff_BCIN-9446/PR-1715.patch; context/supporting_issue_summary_BCED-1804_BCIN-9446.md |
| analytics-privacy | not_applicable | Pendo has no approved tracking events | Frontend Pendo is an unfilled stub that only says the features should be reviewed. No approved tracking events and no explicit no-tracking decision appear in Jira, Confluence, or merged PRs. Do not invent Pendo oracles or assert prompt-answer, recipient, or note content. | sources/context/confluence_design_BCIN-9446.md; sources/context/jira_issue_BCIN-9446.md; sources/context/github_diff_BCIN-9446.md |
| rollout-rollback | not_applicable | No server-side feature flag or rollback runbook is specified | No server-side feature flag exists. Frontend Feature Flag and all six deployment-type tasks are unfilled placeholders. No canary thresholds, post-deploy smoke, or rollback procedure are named. Default isSeamlessEditing=false and client-driven manipulation 231 are compatibility contracts, not a rollout runbook. Do not invent canary or rollback oracles. | sources/context/confluence_design_BCIN-9446.md; sources/context/github_diff_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-1715.patch |
| release-governance | covered | Go/no-go remains bound to BCIN-9446 26.10 and unmerged I-Server cleanup; Library UI success is not a substitute for unmerged I-Server cleanup | Bind go/no-go to BCIN-9446 In Progress / 26.10 / due 2026-09-24 / Wei (Irene) Jiang; customer Golden Goose S.p.A. CS1040068 showstopper; child statuses (BCIN-9777 In Progress with merged PR-1715 and PR-24769; BCFR-6240/6241 To Do with merged PR-13932; BCFR-6242/6243 To Do with unmerged I-Server commit only; BCIN-9439 To Do); empty customer and internal defect inventory (no waivers); residual BCFR-6242 detach/save-cleanup gap; remaining blocking [ANALOG-GATE] items BCED-6528, BCED-6521, BCED-6448, BCED-6531, and BCED-6429 from BCED-1804. Explicit exclusions: Save and View reattach, attach 1 / eReAttach, Workstation, iOS, Android, Developer, BI Web, Embedding SDK. | sources/context/jira_issue_BCIN-9446.md; sources/context/jira_related_issues_BCIN-9446.md; sources/context/confluence_design_BCIN-9446.md; sources/context/github_diff_BCIN-9446.md; sources/context/github_traceability_BCIN-9446.md; context/supporting_issue_summary_BCED-1804_BCIN-9446.md |
| legacy-route-configuration | covered | Dossier menu still has both Edit with current selections and Edit without data; Old client that omits detach keeps pre-feature behavior; BI Web is not this feature; Workstation is not this feature | Disposition BI Web as contrast-only (no consumption mode; customer ER compares Library against Web — not a delivery host), Workstation as out of scope (PR-24769 does not edit editInLibraryWeb versus editInMstrWeb and adds no Workstation branch), History List as unnamed (do not invent), version-pair as old clients that omit 231 plus merged client PRs versus unmerged BCFR-6242, empty-list as empty seamless history and hidden Edit without data, serialization as DossierShortcutCurrentState Delta XML (zlib) plus PromptAnswers keyed by report definition ID and shortcut ID. Library-Dashboard is the in-scope menu-regression sibling on shared EditNavItem, not dashboard seamless-edit coverage. | sources/context/confluence_design_BCIN-9446.md; sources/context/jira_issue_BCIN-9446.md; sources/context/jira_related_issues_BCIN-9446.md; sources/context/github_diff_BCIN-9446.md; sources/context/github_traceability_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-24769.patch |
| locale-accessibility-resilience | not_applicable | No new translated catalog strings ship with the report menu change; No new accessibility contract is specified for the report Edit dropdown; Localized menu labels are unconfirmed | Frontend i18n, a11y, OSCAR, and embedding-SDK NFR sections are unfilled placeholders. Merged diffs reuse existing EDIT_MENU_ITEMS[0] (editWithSelections) with no new catalog strings. Localized menu labels are unconfirmed. Do not invent locale, contrast, keyboard-budget, or responsive oracles. | sources/context/confluence_design_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-24769.patch; sources/context/github_raw_diff_BCIN-9446/PR-1715.patch; sources/context/github_diff_BCIN-9446.md |

## Source Traceability Audit

| source_family | disposition | scenario_or_exclusion_refs |
|---|---|---|
| Jira | used | [happy-path] Edit with current selections keeps prompt answers; Object prompt answers remain visible after Edit with current selections; Element prompt answers remain visible after Edit with current selections; Go/no-go remains bound to BCIN-9446 26.10 and unmerged I-Server cleanup; Outline compact expand and collapse survive Edit with current selections; keep only/exclude remain visible after Edit with current selections; [ANALOG-GATE] BCED-6448 template or prompt state remains on a second seamless entry; [ANALOG-GATE] BCED-6531 ordinary Edit does not empty the page or 404; [ANALOG-GATE] BCED-6429 repeated consumption-edit-consumption does not return a server error |
| Confluence | used | Save keeps the named editor manipulation on the same in-library report; [interruption] Discard of Edit with current selections leaves the shortcut untouched; Incomplete prompt-save flags re-prompt on the next consumption run; Drilled report has no Edit control; Linked report can still Edit with current selections |
| GitHub/PR | used | Report Edit control shows a dropdown whose only item is Edit with current selections; [negative] Seamless editing after instance create marks answers loaded and unpauses data retrieval; Save a report that already has a template prompt after execute and continue-edit keeps the template prompt; [negative] Save without a template prompt still replaces the template prompt with the executed grid; Dossier menu still has both Edit with current selections and Edit without data |
| Figma | not-used | No Figma or UX frames on either design page; operator request states no UX design (sources/context/confluence_design_BCIN-9446.md) |
| wiki | not-used | No separate wiki design beyond the Confluence frontend and backend pages already ingested |
| XF | not-used | Empty customer and internal defect inventory; no XF pattern articles were applied in this frozen snapshot |

## Change-impact findings

| change_id | kind | subject | mint | state | status | covers | reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PR-1715 | named-coordinate-drop | Library-Report/authoring | surfaces | merged | covered | [happy-path] Edit with current selections keeps prompt answers; [interruption] Discard of Edit with current selections leaves the shortcut untouched; [error-recovery] Session timeout during Edit with current selections returns to Library home after login; URL append /edit opens a new Report Editor instance on the saved base definition; click Edit without dropdown opens a new Report Editor instance on the saved base definition; Ordinary Edit still uses the saved base load; [negative] Seamless editing after instance create marks answers loaded and unpauses data retrieval; View filters remain visible after Edit with current selections; keep only/exclude remain visible after Edit with current selections; add attributes remain visible after Edit with current selections; sort remains visible after Edit with current selections; Show totals remain visible after Edit with current selections; Page-by selections remain visible after Edit with current selections; Outline compact expand and collapse survive Edit with current selections; Object prompt answers remain visible after Edit with current selections; Element prompt answers remain visible after Edit with current selections; Template prompt remains visible after execute and continue-edit; Unprompted report does not invent a prompt cycle on Edit with current selections; Save a report that already has a template prompt after execute and continue-edit keeps the template prompt; [negative] Save without a template prompt still replaces the template prompt with the executed grid; Save keeps the named editor manipulation on the same in-library report; Save as a new report keeps the named manipulation on the copy and leaves the original untouched; Plain-edit save does not run shortcut cleanup; Save via Pause detaches then cleans the current user shortcut; Save keeps the report prompted and uses current answers as default; Incomplete prompt-save flags re-prompt on the next consumption run; Detach from consumption omits attach and keeps the live editor instance; Subset report carries consumption state through Edit with current selections; Mdx report carries consumption state through Edit with current selections; Discard keeps in-memory prompt answers and manipulations; Save As existing name with overwrite confirmed replaces the target and leaves the original untouched; isSeamlessEditing true versus false mutation; keep versus replace template prompt on save mutation; Library UI success is not a substitute for unmerged I-Server cleanup; Go/no-go remains bound to BCIN-9446 26.10 and unmerged I-Server cleanup; Old client that omits detach keeps pre-feature behavior; SQL view Save As existing name with overwrite confirmed replaces the target; Empty seamless history stays empty when detach is omitted; Save-over cleanup modifies only the current user shortcut; Edit with current selections does not create a new instance or re-execute; Workstation remains out of scope; 26.10 Library web is the supported version boundary | — |
| PR-1715 | named-coordinate-drop | Library-Dashboard/consumption | surfaces | merged | covered | Dossier menu still has both Edit with current selections and Edit without data; Report menu versus dossier full edit menu mutation | — |
| PR-1715 | unbound-oracle | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | regression_oracle | merged | covered | [happy-path] Edit with current selections keeps prompt answers; URL append /edit opens a new Report Editor instance on the saved base definition; click Edit without dropdown opens a new Report Editor instance on the saved base definition; Ordinary Edit still uses the saved base load; isSeamlessEditing true versus false mutation | — |
| PR-1715 | unexercised-fallback | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval | changed_condition | merged | covered | [negative] Seamless editing after instance create marks answers loaded and unpauses data retrieval | — |
| PR-24769 | named-coordinate-drop | Library-Report/consumption | surfaces | merged | covered | [happy-path] Edit with current selections keeps prompt answers; [interruption] Discard of Edit with current selections leaves the shortcut untouched; Report Edit control shows a dropdown whose only item is Edit with current selections; Edit without data remains absent from the report Edit dropdown; URL append /edit opens a new Report Editor instance on the saved base definition; click Edit without dropdown opens a new Report Editor instance on the saved base definition; View filters remain visible after Edit with current selections; keep only/exclude remain visible after Edit with current selections; add attributes remain visible after Edit with current selections; sort remains visible after Edit with current selections; Show totals remain visible after Edit with current selections; Page-by selections remain visible after Edit with current selections; Outline compact expand and collapse survive Edit with current selections; Object prompt answers remain visible after Edit with current selections; Element prompt answers remain visible after Edit with current selections; Unprompted report does not invent a prompt cycle on Edit with current selections; Save keeps the named editor manipulation on the same in-library report; Save via Pause detaches then cleans the current user shortcut; Save keeps the report prompted and uses current answers as default; Incomplete prompt-save flags re-prompt on the next consumption run; Detach from consumption omits attach and keeps the live editor instance; Drilled report has no Edit control; Linked report can still Edit with current selections; Subset report carries consumption state through Edit with current selections; Mdx report carries consumption state through Edit with current selections; Other user shortcut is not rewritten after save-over; Report menu versus dossier full edit menu mutation; No new translated catalog strings ship with the report menu change; No new accessibility contract is specified for the report Edit dropdown; Edit with current selections does not create a new instance or re-execute; 26.10 Library web is the supported version boundary; Mobile view is not an in-scope delivery host; Tablet view is not an in-scope delivery host; Analytics Tracking Verification has no approved events | — |
| PR-24769 | named-coordinate-drop | Library-Dashboard/consumption | surfaces | merged | covered | Dossier menu still has both Edit with current selections and Edit without data; Report menu versus dossier full edit menu mutation | — |
| PR-24769 | unbound-oracle | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | regression_oracle | merged | covered | Report Edit control shows a dropdown whose only item is Edit with current selections; Dossier menu still has both Edit with current selections and Edit without data; Report menu versus dossier full edit menu mutation | — |
| PR-13932 | named-coordinate-drop | Library-Report/authoring | surfaces | merged | covered | [happy-path] Edit with current selections keeps prompt answers; [interruption] Discard of Edit with current selections leaves the shortcut untouched; [error-recovery] Session timeout during Edit with current selections returns to Library home after login; URL append /edit opens a new Report Editor instance on the saved base definition; click Edit without dropdown opens a new Report Editor instance on the saved base definition; Ordinary Edit still uses the saved base load; [negative] Seamless editing after instance create marks answers loaded and unpauses data retrieval; View filters remain visible after Edit with current selections; keep only/exclude remain visible after Edit with current selections; add attributes remain visible after Edit with current selections; sort remains visible after Edit with current selections; Show totals remain visible after Edit with current selections; Page-by selections remain visible after Edit with current selections; Outline compact expand and collapse survive Edit with current selections; Object prompt answers remain visible after Edit with current selections; Element prompt answers remain visible after Edit with current selections; Template prompt remains visible after execute and continue-edit; Unprompted report does not invent a prompt cycle on Edit with current selections; Save a report that already has a template prompt after execute and continue-edit keeps the template prompt; [negative] Save without a template prompt still replaces the template prompt with the executed grid; Save keeps the named editor manipulation on the same in-library report; Save as a new report keeps the named manipulation on the copy and leaves the original untouched; Plain-edit save does not run shortcut cleanup; Save via Pause detaches then cleans the current user shortcut; Save keeps the report prompted and uses current answers as default; Incomplete prompt-save flags re-prompt on the next consumption run; Detach from consumption omits attach and keeps the live editor instance; Subset report carries consumption state through Edit with current selections; Mdx report carries consumption state through Edit with current selections; Discard keeps in-memory prompt answers and manipulations; Save As existing name with overwrite confirmed replaces the target and leaves the original untouched; isSeamlessEditing true versus false mutation; keep versus replace template prompt on save mutation; Library UI success is not a substitute for unmerged I-Server cleanup; Go/no-go remains bound to BCIN-9446 26.10 and unmerged I-Server cleanup; Old client that omits detach keeps pre-feature behavior; SQL view Save As existing name with overwrite confirmed replaces the target; Empty seamless history stays empty when detach is omitted; Save-over cleanup modifies only the current user shortcut; Edit with current selections does not create a new instance or re-execute; Workstation remains out of scope; 26.10 Library web is the supported version boundary | — |
| PR-13932 | named-coordinate-drop | Library-Dashboard/consumption | surfaces | merged | covered | Dossier menu still has both Edit with current selections and Edit without data; Report menu versus dossier full edit menu mutation | — |
| PR-13932 | unbound-oracle | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | regression_oracle | merged | covered | Save a report that already has a template prompt after execute and continue-edit keeps the template prompt; [negative] Save without a template prompt still replaces the template prompt with the executed grid; keep versus replace template prompt on save mutation | — |
| PR-13932 | unexercised-fallback | template prompt present vs absent | boundary | merged | covered | [negative] Save without a template prompt still replaces the template prompt with the executed grid | — |

## Cross-Functional Coverage Audit

Patterns evaluated: 0

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Library-Report consumption to authoring | [happy-path] Edit with current selections keeps prompt answers → Save keeps the named editor manipulation on the same in-library report | [interruption] Discard of Edit with current selections leaves the shortcut untouched | [error-recovery] Session timeout during Edit with current selections returns to Library home after login | sources/context/jira_issue_BCIN-9446.md; sources/context/confluence_design_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-1715.patch; sources/context/github_raw_diff_BCIN-9446/PR-24769.patch | Core Functional Flows also cover close-with-x; it stays out of EndToEnd to keep the three-scenario cap |
| Library-Report template-prompt authoring | Template prompt remains visible after execute and continue-edit → Save a report that already has a template prompt after execute and continue-edit keeps the template prompt | [negative] Save without a template prompt still replaces the template prompt with the executed grid | — | sources/context/jira_related_issues_BCIN-9446.md; sources/context/github_raw_diff_BCIN-9446/PR-13932.patch | non-applicable recovery — flags-off SetTemplate is the documented opposite arm, not a recoverable fault |
| Library-Dashboard menu regression | Dossier menu still has both Edit with current selections and Edit without data | — | — | sources/context/github_raw_diff_BCIN-9446/PR-24769.patch; sources/context/confluence_design_BCIN-9446.md | non-applicable interruption — dossier coverage is remain-visible of both existing edit-menu items, not dashboard seamless-edit; non-applicable recovery — no dossier save-cleanup path is in scope for 26.10 reports |
| BCED-1804 analog regressions | Outline compact expand and collapse survive Edit with current selections → keep only/exclude remain visible after Edit with current selections → [ANALOG-GATE] BCED-6448 template or prompt state remains on a second seamless entry | [ANALOG-GATE] BCED-6429 repeated consumption-edit-consumption does not return a server error | [ANALOG-GATE] BCED-6531 ordinary Edit does not empty the page or 404 | context/supporting_issue_summary_BCED-1804_BCIN-9446.md | synthesis journey — derived from context/supporting_issue_summary_BCED-1804_BCIN-9446.md leftover To Do and high-severity closed analogs |

## Automation suggestions

### Unit-coverage suggestions

| change_id | repo | path | function | cases | sentinel | state |
| --- | --- | --- | --- | --- | --- | --- |
| PR-1715 | mstr-modules/react-report-editor | production/src/components/report-editor/report-editor.tsx | handleNewMessageId | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval; false keeps prior load; isSeamlessEditing true vs false; After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | merged |
| PR-1715 | mstr-modules/react-report-editor | production/src/containers/report-container.tsx | — | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval; false keeps prior load; isSeamlessEditing true vs false; After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | merged |
| PR-1715 | mstr-modules/react-report-editor | production/src/store/shared/shared-slice.ts | updateIsPromptLoaded | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval; false keeps prior load; isSeamlessEditing true vs false; After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | merged |
| PR-1715 | mstr-modules/react-report-editor | production/src/store/shared/shared-slice.ts | updatePauseMode | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval; false keeps prior load; isSeamlessEditing true vs false; After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | merged |
| PR-1715 | mstr-modules/react-report-editor | production/src/store/types.ts | — | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval; isSeamlessEditing true vs false; After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | merged |
| PR-24769 | mstr-kiai/web-dossier | production/src/react/src/components/ReportEditorWrapper/index.js | — | Report shortcut menu is only EDIT_MENU_ITEMS first item editWithSelections; showArrow true for report as well as dossier; Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true | OBJ_TYPES.REPORT vs DOSSIER menu | merged |
| PR-24769 | mstr-kiai/web-dossier | production/src/react/src/components/dossier/ViDocRenderer/index.js | selectIsSeamlessSwitchingEnabled | Report shortcut menu is only EDIT_MENU_ITEMS first item editWithSelections; showArrow true for report as well as dossier; Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | merged |
| PR-24769 | mstr-kiai/web-dossier | production/src/react/src/components/navbar/EditNavItem/index.js | — | Report shortcut menu is only EDIT_MENU_ITEMS first item editWithSelections; showArrow true for report as well as dossier; OBJ_TYPES.REPORT vs DOSSIER menu; Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | merged |
| PR-13932 | mstr-kiai/server | COM/Projects/DSSDocumentServer/UnitTest/TestCode/CDSSDocumentInstance_ReportEditor_ut.cpp | — | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains | template prompt present vs absent | merged |
| PR-13932 | mstr-kiai/server | COM/SourceCode/DSSDocumentInstance/CDSSDocumentInstance.cpp | SetTemplate | SetTemplate from first grid node skipped when template prompt exists and save-with-prompt flags are set; Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | merged |
| PR-13932 | mstr-kiai/server | COM/SourceCode/DSSDocumentInstance/CDSSDocumentInstance.h | — | SetTemplate from first grid node skipped when template prompt exists and save-with-prompt flags are set; Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains | template prompt present vs absent | merged |

### E2e-coverage suggestions

| change_id | surface | mode | transition | oracle | sentinel | fixture_role | skip | state |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PR-1715 | Library-Report | authoring | consumption messageId handoff to editor with prompts loaded and data retrieval on | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | consumption messageId handoff to editor with prompts loaded and data retrieval on | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | non-seamless editor open | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | non-seamless editor open | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | Prompt answers | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | Prompt answers | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | Save via Pause | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | object prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | object prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | element prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | element prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | template prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | template prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | no prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | no prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | both prompt-save flags set | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | both prompt-save flags set | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | prompt-save flags incomplete | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | consumption | prompt-save flags incomplete | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Report | authoring | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | consumption messageId handoff to editor with prompts loaded and data retrieval on | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | consumption messageId handoff to editor with prompts loaded and data retrieval on | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | non-seamless editor open | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | non-seamless editor open | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | Prompt answers | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | Prompt answers | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | Save via Pause | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | object prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | object prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | element prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | element prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | template prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | template prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | no prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | no prompt | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | both prompt-save flags set | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | both prompt-save flags set | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | consumption | prompt-save flags incomplete | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | prompt-save flags incomplete | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-1715 | Library-Dashboard | authoring | if isSeamlessEditing after instance create: mark prompts loaded and unpause data retrieval | After Edit with current selections the editor retrieves data without re-prompting; ordinary Edit still uses the saved base load | isSeamlessEditing true vs false | normal-grid | — | merged |
| PR-24769 | Library-Report | authoring | Edit with current selections sets seamlessSwitchCache and passes it into the report editor; report dropdown omits editWithoutData | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | consumption | Edit with current selections sets seamlessSwitchCache and passes it into the report editor; report dropdown omits editWithoutData | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | authoring | Edit with current selections | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | consumption | Edit with current selections | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | authoring | Page-by selections | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | consumption | Page-by selections | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | authoring | report shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | consumption | report shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | authoring | dossier shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | consumption | dossier shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | authoring | current user shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | consumption | current user shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | authoring | other user shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Report | consumption | other user shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Dashboard | consumption | Edit with current selections sets seamlessSwitchCache and passes it into the report editor; report dropdown omits editWithoutData | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Dashboard | consumption | Edit with current selections | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Dashboard | consumption | Page-by selections | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Dashboard | consumption | report shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Dashboard | consumption | dossier shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Dashboard | consumption | current user shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-24769 | Library-Dashboard | consumption | other user shortcut | Report Edit control shows a dropdown whose only item is Edit with current selections and opens the editor with isSeamlessEditing true; dossier menu still has both items | OBJ_TYPES.REPORT vs DOSSIER menu | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | save-as of an executed template-prompt report keeps the template prompt instead of replacing it with the executed grid template | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | save-as of an executed template-prompt report keeps the template prompt instead of replacing it with the executed grid template | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | non-seamless editor open | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | non-seamless editor open | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | Prompt answers | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | Prompt answers | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | object prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | object prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | element prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | element prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | template prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | template prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | no prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | no prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | both prompt-save flags set | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | both prompt-save flags set | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | prompt-save flags incomplete | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | prompt-save flags incomplete | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | skip SetTemplate | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | skip SetTemplate | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | authoring | SetTemplate from grid | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Report | consumption | SetTemplate from grid | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | save-as of an executed template-prompt report keeps the template prompt instead of replacing it with the executed grid template | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | save-as of an executed template-prompt report keeps the template prompt instead of replacing it with the executed grid template | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | non-seamless editor open | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | non-seamless editor open | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | Prompt answers | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | Prompt answers | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | object prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | object prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | element prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | element prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | template prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | template prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | no prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | no prompt | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | both prompt-save flags set | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | both prompt-save flags set | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | prompt-save flags incomplete | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | prompt-save flags incomplete | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | skip SetTemplate | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | skip SetTemplate | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | consumption | SetTemplate from grid | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |
| PR-13932 | Library-Dashboard | authoring | SetTemplate from grid | Save a report that already has a template prompt after execute and continue-edit and assert the template prompt remains; save without those flags still SetTemplate | template prompt present vs absent | normal-grid | — | merged |

## Phase 5b Release Recommendation

- Do not ship 26.10 Library Report seamless edit while remaining blocking [ANALOG-GATE] items BCED-6528, BCED-6521, BCED-6448, BCED-6531, and BCED-6429 from BCED-1804 in context/supporting_issue_summary_BCED-1804_BCIN-9446.md are unverified.
- **[ANALOG-GATE] BCED-6528** — re-verify report outline compact expand/collapse across Edit with current selections. Blocking until the labeled scenario passes.
- **[ANALOG-GATE] BCED-6521** — re-verify keep-only/exclude order stability across the switch. Blocking until the labeled scenario passes.
- **[ANALOG-GATE] BCED-6448** — re-verify template/prompt state on a second seamless entry after save. Blocking until the labeled scenario passes.
- **[ANALOG-GATE] BCED-6531** — ordinary Edit / non-seamless path must not empty-page or 404. Blocking until the labeled scenario passes.
- **[ANALOG-GATE] BCED-6429** — repeated consumption-edit-consumption must not return HTTP 500 / server busy. Blocking until the labeled scenario passes.
- **BCFR-6242 I-Server detach/save-cleanup** — unmerged commit c09707bed30a with no pull request. Library UI success is not a substitute. Blocking until merged and the documented save-over / discard / Save As cleanup journeys pass on 26.10 Library web.
- Do not ship while those analog re-verifications and the I-Server merge are open.
