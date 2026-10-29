Feature QA Plan (BCIN-976)

## Pre-Requisites

> No additional fixtures required — corpus reference scenarios use source-bounded setup descriptions.

- Functional
    - Export unsaved report changes
    * <P1> [O-001] Exported data reflects the unsaved change made in Design Mode
        - Exercise the behavior represented by `EndToEnd > Exported data reflects the unsaved change made in Design Mode` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-002] Export to Excel from Design Mode without saving the report
        - Exercise the behavior represented by `Core Functional Flows > Export to Excel from Design Mode without saving the report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-003] Export to CSV from Design Mode without saving the report
        - Exercise the behavior represented by `Core Functional Flows > Export to CSV from Design Mode without saving the report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-004] Export to PDF from Design Mode without saving the report
        - Exercise the behavior represented by `Core Functional Flows > Export to PDF from Design Mode without saving the report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-005] Export to Google Sheets from Design Mode without saving the report
        - Exercise the behavior represented by `Core Functional Flows > Export to Google Sheets from Design Mode without saving the report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-006] Export to Excel from the Resume Data Retrieval view without saving
        - Exercise the behavior represented by `Core Functional Flows > Export to Excel from the Resume Data Retrieval view without saving` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-007] Export to PDF from the Resume Data Retrieval view without saving
        - Exercise the behavior represented by `Core Functional Flows > Export to PDF from the Resume Data Retrieval view without saving` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-008] Export after adding a new metric in Design Mode, without saving
        - Exercise the behavior represented by `Core Functional Flows > Export after adding a new metric in Design Mode, without saving` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-009] Export in pause mode prompts for answers before sending the export request
        - Exercise the behavior represented by `Core Functional Flows > Export in pause mode prompts for answers before sending the export request` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-010] Answering prompts for export does not alter the report's original prompt state
        - Exercise the behavior represented by `Core Functional Flows > Answering prompts for export does not alter the report's original prompt state` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-011] Export in data retrieval mode (non-paused) proceeds without a prompt dialog
        - Exercise the behavior represented by `Core Functional Flows > Export in data retrieval mode (non-paused) proceeds without a prompt dialog` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-012] Export settings for page-by selection are active when the report includes a page-by attribute
        - Exercise the behavior represented by `Core Functional Flows > Export settings for page-by selection are active when the report includes a page-by attribute` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-013] Export settings for page-by selection are unavailable when the report has no page-by attribute
        - Exercise the behavior represented by `Core Functional Flows > Export settings for page-by selection are unavailable when the report has no page-by attribute` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-014] A server error during export displays the expected error dialog and the report remains unsaved
        - Exercise the behavior represented by `Error Handling / Recovery > A server error during export displays the expected error dialog and the report remains unsaved` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-015] Dismissing the export panel without completing the export leaves the report unsaved
        - Exercise the behavior represented by `Error Handling / Recovery > Dismissing the export panel without completing the export leaves the report unsaved` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-016] Excel export is blocked when the user lacks the Export to Excel privilege
        - Exercise the behavior represented by `Security > Excel export is blocked when the user lacks the Export to Excel privilege` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-017] Google Sheets export is blocked when the user lacks the Export to Google Sheets privilege
        - Exercise the behavior represented by `Security > Google Sheets export is blocked when the user lacks the Export to Google Sheets privilege` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-018] CSV export is blocked when the user lacks the Export to CSV privilege
        - Exercise the behavior represented by `Security > CSV export is blocked when the user lacks the Export to CSV privilege` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-019] PDF export is blocked when the user lacks the Export to PDF privilege
        - Exercise the behavior represented by `Security > PDF export is blocked when the user lacks the Export to PDF privilege` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-020] Each export format is hidden when its Custom App setting is disabled
        - Exercise the behavior represented by `Security > Each export format is hidden when its Custom App setting is disabled` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-021] All four export menu items are absent when the connected server version is below 11.3.0760
        - Exercise the behavior represented by `Compatibility > All four export menu items are absent when the connected server version is below 11.3.0760` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-022] All four export menu items are present when the connected server meets the minimum version requirement
        - Exercise the behavior represented by `Compatibility > All four export menu items are present when the connected server meets the minimum version requirement` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-023] Library-vs-Workstation export parity is preserved for report authoring mode entry points and gating behavior
        - Exercise the behavior represented by `Compatibility > Library-vs-Workstation export parity is preserved for report authoring mode entry points and gating behavior` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-024] Export menu is present in a report embedded in Workstation authoring mode
        - Exercise the behavior represented by `Compatibility > Export menu is present in a report embedded in Workstation authoring mode` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-025] Export time from authoring mode is comparable to export time from consumption mode for the same report
        - Exercise the behavior represented by `Performance / Resilience > Export time from authoring mode is comparable to export time from consumption mode for the same report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-026] A network interruption occurring after the export request is sent but before the file downloads shows the expected error state and leaves the report unsaved
        - Exercise the behavior represented by `Performance / Resilience > A network interruption occurring after the export request is sent but before the file downloads shows the expected error state and leaves the report unsaved` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-027] Initiating a second export from the same report in a separate browser tab while the first export is still in progress does not corrupt either file or leave the report in an unexpected state
        - Exercise the behavior represented by `Performance / Resilience > Initiating a second export from the same report in a separate browser tab while the first export is still in progress does not corrupt either file or leave the report in an unexpected state` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-028] Existing export behavior in View Mode (consumption mode) is unchanged after deployment
        - Exercise the behavior represented by `Regression / Known Risks > Existing export behavior in View Mode (consumption mode) is unchanged after deployment` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-029] Dashboard File menu in authoring mode does not contain the new report export items
        - Exercise the behavior represented by `Regression / Known Risks > Dashboard File menu in authoring mode does not contain the new report export items` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-030] Dashboard export behavior is unchanged after BCIN-976 deployment
        - Exercise the behavior represented by `Regression / Known Risks > Dashboard export behavior is unchanged after BCIN-976 deployment` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-031] MCG Google Sheets block applies consistently to both report export and dashboard export
        - Exercise the behavior represented by `Regression / Known Risks > MCG Google Sheets block applies consistently to both report export and dashboard export` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-032] Workstation application-level Export Settings page is not affected by BCIN-976 Library changes
        - Exercise the behavior represented by `Regression / Known Risks > Workstation application-level Export Settings page is not affected by BCIN-976 Library changes` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-033] Charter: explore edge-case behavior of the four export formats when triggered in unusual or boundary states within Design Mode
        - Exercise the behavior represented by `Exploratory Testing > Charter: explore edge-case behavior of the four export formats when triggered in unusual or boundary states within Design Mode` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-034] Charter: explore boundary and enforcement-order edge cases for privilege and App Settings gating
        - Exercise the behavior represented by `Exploratory Testing > Charter: explore boundary and enforcement-order edge cases for privilege and App Settings gating` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-035] Charter: explore whether the four export formats behave consistently with respect to unsaved-state preservation, prompt handling, and error recovery
        - Exercise the behavior represented by `Exploratory Testing > Charter: explore whether the four export formats behave consistently with respect to unsaved-state preservation, prompt handling, and error recovery` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-036] Verify that all four export menu items are visible in Library Design Mode immediately after the BCIN-976 build is deployed to production
        - Exercise the behavior represented by `Shift-Right Monitoring > Verify that all four export menu items are visible in Library Design Mode immediately after the BCIN-976 build is deployed to production` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-037] Verify that at least one export format completes a full end-to-end export in the production environment after deployment
        - Exercise the behavior represented by `Shift-Right Monitoring > Verify that at least one export format completes a full end-to-end export in the production environment after deployment` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-038] Verify that privilege-based gating continues to function correctly in the production environment after deployment
        - Exercise the behavior represented by `Shift-Right Monitoring > Verify that privilege-based gating continues to function correctly in the production environment after deployment` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
