Feature QA Plan (BCIN-7289)

## Pre-Requisites

> No additional fixtures required — corpus reference scenarios use source-bounded setup descriptions.

- Functional
    - Embed a report in the Workstation plugin
    * <P1> [O-001] Happy path: Embed a report in the plugin and view its data
        - Exercise the behavior represented by `EndToEnd > Happy path: Embed a report in the plugin and view its data` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-002] Interruption: Network connection drops during report data load
        - Exercise the behavior represented by `EndToEnd > Interruption: Network connection drops during report data load` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-003] Error recovery: Report access revoked while plugin is open
        - Exercise the behavior represented by `EndToEnd > Error recovery: Report access revoked while plugin is open` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-004] Configure an embedded report from the plugin settings panel
        - Exercise the behavior represented by `Core Functional Flows > Configure an embedded report from the plugin settings panel` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-005] Apply a filter to the embedded report from within the plugin canvas
        - Exercise the behavior represented by `Core Functional Flows > Apply a filter to the embedded report from within the plugin canvas` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-006] Show an inline error when the embedded report source is unreachable
        - Exercise the behavior represented by `Error Handling / Recovery > Show an inline error when the embedded report source is unreachable` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-007] Show a configuration error when the embedded report is deleted from the source
        - Exercise the behavior represented by `Error Handling / Recovery > Show a configuration error when the embedded report is deleted from the source` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-008] Embedded report frame stays within plugin canvas boundaries after resize
        - Exercise the behavior represented by `Regression / Known Risks > Embedded report frame stays within plugin canvas boundaries after resize` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-009] Embedded report data matches the standalone report view
        - Exercise the behavior represented by `Regression / Known Risks > Embedded report data matches the standalone report view` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-010] Embedded report renders correctly across all supported browsers
        - Exercise the behavior represented by `Compatibility > Embedded report renders correctly across all supported browsers` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-011] Plugin with embedded report loads on the minimum supported framework version
        - Exercise the behavior represented by `Compatibility > Plugin with embedded report loads on the minimum supported framework version` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-012] User without report permission cannot view embedded report data
        - Exercise the behavior represented by `Security > User without report permission cannot view embedded report data` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-013] Embedded report URL parameters do not expose authentication credentials
        - Exercise the behavior represented by `Security > Embedded report URL parameters do not expose authentication credentials` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-014] Date and numeric values in the embedded report match the configured locale
        - Exercise the behavior represented by `i18n > Date and numeric values in the embedded report match the configured locale` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-015] Status messages in the embed frame appear in the configured display language
        - Exercise the behavior represented by `i18n > Status messages in the embed frame appear in the configured display language` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-016] All interactive controls in the embedded report are reachable via keyboard
        - Exercise the behavior represented by `Accessibility > All interactive controls in the embedded report are reachable via keyboard` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-017] Report data table is announced correctly when navigated by screen reader
        - Exercise the behavior represented by `Accessibility > Report data table is announced correctly when navigated by screen reader` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-018] Embedded report initial data load completes within the target time threshold
        - Exercise the behavior represented by `Performance / Resilience > Embedded report initial data load completes within the target time threshold` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-019] Embedded report with a large result set does not cause browser tab unresponsiveness
        - Exercise the behavior represented by `Performance / Resilience > Embedded report with a large result set does not cause browser tab unresponsiveness` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-020] Editing report chart configuration from within the embedded plugin frame
        - Exercise the behavior represented by `Out of Scope / Assumptions > Editing report chart configuration from within the embedded plugin frame` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-021] Exporting report data to a file format from within the plugin embed frame
        - Exercise the behavior represented by `Out of Scope / Assumptions > Exporting report data to a file format from within the plugin embed frame` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-022] Workstation desktop client displays the plugin with embedded report correctly
        - Exercise the behavior represented by `Platform > Workstation desktop client displays the plugin with embedded report correctly` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-023] Embedded report plugin configuration persists after a minor version upgrade
        - Exercise the behavior represented by `Upgrade > Embedded report plugin configuration persists after a minor version upgrade` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-024] Analytics events are recorded when a user opens the plugin with an embedded report
        - Exercise the behavior represented by `Pendo > Analytics events are recorded when a user opens the plugin with an embedded report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
