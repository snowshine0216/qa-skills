BCIN-7289 QA Plan: Use Embedding Report in Workstation Plugin

- EndToEnd
    - Report Embedding Workflow
        * <P1> Happy path: Embed a report in the plugin and view its data
            - Navigate to the plugin configuration panel and open the report embed option
            - Select a report from the report picker dialog and confirm the selection
            - Save the plugin layout and navigate back to the plugin canvas
                - The embedded report widget renders with the correct title and chart type
                - Data rows in the embedded report match the expected values from the source
            - Apply a date range filter within the embedded report widget
                - The chart data updates to reflect the selected date range
                - The filter controls remain visible and operable after the update
        * <P1> Interruption: Network connection drops during report data load
            - Open the plugin canvas with the embedded report configured
            - Simulate a network drop while the report widget is fetching data
                - A connection-error banner appears in the embed frame with a retry button
                - The plugin canvas does not freeze or display a blank unresponsive state
            - Click the retry button after restoring the network connection
                - The report data loads successfully on the second attempt
                - The connection-error banner disappears after a successful load
        * <P1> Error recovery: Report access revoked while plugin is open
            - Open the plugin with an embedded report that the current user can view
            - Revoke the current user's view access to the underlying report source
            - Reload the plugin page
                - An access-denied message appears in the embed frame with a request-access link
                - No report data from the prior session is visible in the embed frame
                - The rest of the plugin canvas outside the embed frame remains functional

- Core Functional Flows
    - Report Configuration
        * <P1> Configure an embedded report from the plugin settings panel
            - Open plugin settings and navigate to the report embed configuration section
            - Select a target report from the list of available reports
            - Save the configuration and return to the plugin canvas
                - The configured report name appears in the plugin embed header
                - The report data renders in the embed frame within a reasonable time
    - Filter Interaction
        * <P1> Apply a filter to the embedded report from within the plugin canvas
            - Open the plugin canvas with an embedded report showing unfiltered data
            - Click a filter control and select a specific value to narrow the results
                - The chart updates to show only data matching the selected filter value
                - A filter indicator appears in the embed toolbar showing the active filter

- Error Handling / Recovery
    - Load Failures
        * <P1> Show an inline error when the embedded report source is unreachable
            - Open the plugin canvas when the report data endpoint is unavailable
                - An inline error message appears in the embed frame describing the failure
                - The error message does not expose technical stack trace details
    - Invalid Configuration
        * <P1> Show a configuration error when the embedded report is deleted from the source
            - Delete the report that is configured in the plugin embed settings
            - Open the plugin canvas that referenced the deleted report
                - A "Report not found" message appears in the embed frame
                - A link to reconfigure the embed source is visible below the error message

- Regression / Known Risks
    - Layout Preservation
        * <P1> Embedded report frame stays within plugin canvas boundaries after resize
            - Open the plugin canvas with an embedded report visible
            - Resize the browser window to a narrower viewport width
                - The embedded report frame scales proportionally within the canvas boundary
                - No horizontal overflow or clipped content appears in the embed frame
    - Data Consistency
        * <P1> Embedded report data matches the standalone report view
            - Open the standalone version of the same report in a separate browser tab
            - Open the plugin canvas with the same report embedded
                - Both views display the same row count and column values
                - The embedded view applies no additional filters beyond those in the standalone view

- Compatibility
    - Browser Versions
        * <P1> Embedded report renders correctly across all supported browsers
            - Open the plugin canvas in each supported browser version listed in the release notes
            - Load the embedded report widget and interact with its filter controls
                - The report chart renders without visual distortion in each tested browser
                - Filter interactions produce the same data update in each tested browser
    - Framework Compatibility
        * <P1> Plugin with embedded report loads on the minimum supported framework version
            - Deploy the plugin to a Workstation instance running the minimum supported version
            - Open the plugin canvas and wait for the embedded report to load
                - The embedded report renders without any version-mismatch warning
                - All filter and navigation controls in the embed frame are operable

- Security
    - Access Control
        * <P1> User without report permission cannot view embedded report data
            - Log in as a user who lacks view permission for the configured report source
            - Open the plugin canvas with that report embedded
                - An access-denied placeholder appears in the embed frame
                - No data rows or chart content from the report are visible in the frame
    - Credential Exposure
        * <P1> Embedded report URL parameters do not expose authentication credentials
            - Open browser developer tools and inspect the embed frame source URL
            - Review all query parameters in the embed URL for credential-shaped values
                - No bearer token or session identifier values appear in the embed URL parameters
                - The embed URL contains only permitted non-sensitive parameters

- i18n
    - Date and Number Formatting
        * <P1> Date and numeric values in the embedded report match the configured locale
            - Set the Workstation locale to a non-default locale in user preferences
            - Open the plugin canvas with an embedded report containing date and number columns
                - Date values in the embed frame appear in the locale-appropriate date format
                - Numeric values use the correct decimal separator for the configured locale
    - Interface Language
        * <P1> Status messages in the embed frame appear in the configured display language
            - Set the Workstation interface language to a supported non-English language
            - Trigger an error state in the embedded report widget
                - The error message text is displayed in the configured interface language
                - No untranslated placeholder strings are visible in the error message area

- Accessibility
    - Keyboard Navigation
        * <P1> All interactive controls in the embedded report are reachable via keyboard
            - Open the plugin canvas with the embedded report loaded and visible
            - Press Tab to navigate through the interactive controls in the embed frame
                - Each interactive control receives a visible focus outline when tabbed to
                - The tab traversal order follows a logical reading sequence through the embed frame
    - Screen Reader Compatibility
        * <P1> Report data table is announced correctly when navigated by screen reader
            - Activate a screen reader and open the plugin canvas with the embedded report
            - Use screen reader navigation commands to reach the data table in the embed frame
                - Column header text is announced before the first data cell in each column
                - The total row count is announced when the table receives focus

- Performance / Resilience
    - Initial Load Time
        * <P1> Embedded report initial data load completes within the target time threshold
            - Open the plugin canvas with the embedded report configured
            - Measure the elapsed time from plugin canvas visible to data displayed in the embed frame
                - Report data appears in the embed frame within the target load time limit
                - A loading progress indicator is visible throughout the data fetch period
    - Large Dataset Handling
        * <P1> Embedded report with a large result set does not cause browser tab unresponsiveness
            - Configure the embedded report source to return a dataset exceeding ten thousand rows
            - Open the plugin canvas and wait for the embedded report to complete loading
                - The plugin canvas remains interactive during the data load period
                - The embed frame applies pagination or virtual scrolling to the large result set

- Out of Scope / Assumptions
    - Edit Mode Limitations
        * <P2> Editing report chart configuration from within the embedded plugin frame
            - Attempt to modify chart axis or filter settings from within the embedded report frame
            - Confirm that edit controls for the underlying report are not available in embed view
                - No chart edit panel or configuration dialog opens from within the embed frame
                - A read-only mode indicator is visible in the embed frame header area
    - Export from Embed Frame
        * <P3> Exporting report data to a file format from within the plugin embed frame
            - Open the plugin canvas with an embedded report displaying data rows
            - Look for a data export option within the embedded report controls
                - No export-to-file button or menu option is visible within the embed frame
                - The standalone report page export functionality remains unchanged

- Platform
    - Workstation
        * <P1> Workstation desktop client displays the plugin with embedded report correctly
            - Open the Workstation desktop application and navigate to the plugin panel
            - Verify the embedded report widget is visible in the plugin canvas area
                - The embedded report renders in the Workstation desktop client without layout errors
                - The plugin toolbar controls above the embed frame remain accessible

- Upgrade
    - Version Migration
        * <P2> Embedded report plugin configuration persists after a minor version upgrade
            - Record the embedded report plugin configuration on the current version
            - Upgrade the Workstation installation to the next minor version
            - Open the plugin panel after the upgrade completes
                - The embedded report configuration is preserved after the upgrade
                - Report data loads correctly in the post-upgrade Workstation environment

- Pendo
    - Analytics Tracking Verification
        * <P2> Analytics events are recorded when a user opens the plugin with an embedded report
            - Open the plugin canvas with an embedded report configured and a tracking session active
            - Check the analytics event log for the plugin-open event entry
                - The plugin-open event entry appears in the analytics log with the correct feature tag
                - The event timestamp and user identifier fields are populated in the event payload
