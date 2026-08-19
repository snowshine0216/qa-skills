function browserCommand(browser, command) {
  return `playwright-cli -s="${browser.sessionName}" ${command}`
}

const imageNames = [
  '01-library-home.png', '02-dashboard-entry.png', '03-dashboard-authoring.png',
  '04-dashboard-filter-panel.png', '05-dashboard-date-picker.png', '06-report-view.png',
  '07-report-authoring.png', '08-report-filter-panel.png', '09-report-format-panel.png',
  '10-report-theme-panel.png', '11-report-prompt-dialog.png', '12-report-result-grid.png',
  '13-library-returned.png', '14-library-favorite.png', '15-library-recent.png',
  '16-library-snapshots.png', '17-library-bookmarks.png', '18-library-insights.png',
  '19-library-subscriptions.png', '20-library-cards.png', '21-library-browse-folders.png',
  '22-bookmark-share-dashboard.png', '23-toolbar-bookmark-list.png',
  '24-toolbar-share-list.png', '25-library-final.png',
]

function screenshotCommands(browser, outputDir) {
  return Object.fromEntries(imageNames.map(name => [
    name,
    browserCommand(browser, `screenshot --filename="${outputDir}/screenshots/${name}"`),
  ]))
}

function startSection({ locale, objects, inputs, outputDir, browser, screenshots }) {
  const cli = command => browserCommand(browser, command)
  const headed = browser.headless ? '' : ' --headed'
  return `You are the Scenario 2 browser executor. Use only playwright-cli with the named session below.
Execute every checkpoint in order. After each navigation or click, wait for the target surface and run a fresh snapshot before selecting another ref. Never reuse stale refs.

## Fixed execution context
- Locale: ${locale.locale} (${locale.language})
- Library URL: ${locale.url}
- Username: ${locale.user}
- Password: ${locale.pass}
- Dashboard Authoring object: ${objects.dashboardAuthoring.name}
- Report Authoring object: ${objects.reportAuthoring.name}
- Bookmark/Share toolbar object: ${objects.libraryToolbar.name}
- Number input: ${inputs.numberValue}
- Datetime input: ${inputs.datetimeValue}
- Expected grid datetime format: ${locale.datetimeFormat1}
- Expected prompt datetime format: ${locale.datetimeFormat2}
- Expected number format: ${locale.numberFormat}
- Extracted output: ${outputDir}/extracted-output.json

## Start and login
\`\`\`bash
${cli(`--config="${browser.configPath}" open --browser=chrome${headed} "${locale.url}"`)}
${cli('resize 1680 1050')}
${cli('snapshot')}
\`\`\`
Log in with the supplied credentials. Wait until real Library home content is visible. Record only the OOTB Library Home strings and capture:
\`\`\`bash
${screenshots['01-library-home.png']}
\`\`\``
}

function dashboardSection({ objects, screenshots }) {
  return `## Dashboard Authoring

Find the exact object "${objects.dashboardAuthoring.name}" in Library Home. If it is present in the Home list, right-click its \`.ant-dropdown-trigger\`, using a native \`contextmenu\` MouseEvent or full right-button pointer sequence when the row overlay intercepts pointer events. Capture the localized entry/menu evidence:
\`\`\`bash
${screenshots['02-dashboard-entry.png']}
\`\`\`
Choose the localized Edit action from the Library Home context menu. Do not hard-code an English label. If the object is absent from Home, use global search, open the exact result in consumption mode, select its tab if needed, and enter authoring via \`[data-feature-id="navbar-authoring-enter"]\`. Global-search rows have no Home context menu; this documented fallback is not a localization failure. Record which entry path was used.

Wait for Dashboard Authoring. Record localized authoring chrome. For grid 1, record the first visible datetime and metric value. For grid 2, only record the first visible datetime; grid 2 has no metric and must not be checked for number formatting. Capture:
\`\`\`bash
${screenshots['03-dashboard-authoring.png']}
\`\`\`
Open the Filter panel. Record its localized UI, the exact Day filter datetime, and the exact displayed Cost number. Capture:
\`\`\`bash
${screenshots['04-dashboard-filter-panel.png']}
\`\`\`
Click the date input icon—not the date text field—to open the Day date picker. Record localized header/actions/weekday labels and the exact date value, then capture and close without changing it:
\`\`\`bash
${screenshots['05-dashboard-date-picker.png']}
\`\`\`
Return to Library home, using a fresh snapshot after every action.`
}

function reportSection({ objects, inputs, screenshots }) {
  return `## Report Scenario

From Library home, open the exact report "${objects.reportAuthoring.name}". If an initial prompt appears, enter \`${inputs.numberValue}\`; select the calendar date represented by \`${inputs.datetimeValue}\` through the calendar icon, enter hour, minute, and second through their time inputs, and apply. Record localized consumption UI and exact result-grid datetime and number values:
\`\`\`bash
${screenshots['06-report-view.png']}
\`\`\`
From the report consumption toolbar, choose the localized Edit action, verify authoring mode, record localized editor UI, and capture:
\`\`\`bash
${screenshots['07-report-authoring.png']}
\`\`\`
Open the Filter panel, Format panel, and Theme panel in order. For Filter, record Filter panel datetime and Filter panel metric values in addition to localized strings. Capture each visible panel:
\`\`\`bash
${screenshots['08-report-filter-panel.png']}
${screenshots['09-report-format-panel.png']}
${screenshots['10-report-theme-panel.png']}
\`\`\`
Trigger Resume Data Retrieval. Wait for the prompt answer dialog; record localized OOTB UI plus exact date/time and number defaults. Capture:
\`\`\`bash
${screenshots['11-report-prompt-dialog.png']}
\`\`\`
Click the localized Apply action without changing the defaults. Wait for the result grid, record exact datetime and number values, and capture:
\`\`\`bash
${screenshots['12-report-result-grid.png']}
\`\`\`
Return to Library home, verify real home content, and capture:
\`\`\`bash
${screenshots['13-library-returned.png']}
\`\`\``
}

function librarySection({ objects, screenshots }) {
  const blades = [
    ['Favorite', '14-library-favorite.png'], ['Recent', '15-library-recent.png'],
    ['Snapshots', '16-library-snapshots.png'], ['Bookmarks', '17-library-bookmarks.png'],
    ['Insights', '18-library-insights.png'], ['Subscriptions', '19-library-subscriptions.png'],
    ['Cards', '20-library-cards.png'], ['Browse Folders', '21-library-browse-folders.png'],
  ]
  const steps = blades.map(([name, image]) => `- Switch to the localized ${name} blade, wait for its content, record its OOTB UI strings, and capture:\n  ${screenshots[image]}`).join('\n')
  return `## Library Home and toolbar

Starting from Library home, visit every blade below with a fresh snapshot. The English names identify the target; select each localized control by current ref or stable feature id.
${steps}

Return home, find and open "${objects.libraryToolbar.name}", record localized consumption chrome, and capture:
\`\`\`bash
${screenshots['22-bookmark-share-dashboard.png']}
\`\`\`
Open the toolbar bookmark list. Record its localized OOTB strings and exact bookmark datetime, then capture:
\`\`\`bash
${screenshots['23-toolbar-bookmark-list.png']}
\`\`\`
Close it, open the toolbar Share list, record every localized OOTB item, and capture:
\`\`\`bash
${screenshots['24-toolbar-share-list.png']}
\`\`\`
Return to Library home, verify real home content, and capture:
\`\`\`bash
${screenshots['25-library-final.png']}
\`\`\``
}

function extractionSection({ outputDir, browser }) {
  return `## Structured extraction

Write ${outputDir}/extracted-output.json as valid JSON with exactly this structure:
\`\`\`json
{
  "libraryHome": { "uiObservation": "<strings>" },
  "dashboardAuthoring": { "uiObservation": "<strings>" },
  "dashboardFilter": { "uiObservation": "<strings>", "dayDatetimeObservation": "<value>", "costNumberObservation": "<value>", "datePickerUiObservation": "<strings>", "datePickerValueObservation": "<value>" },
  "dashboardGrids": { "first": { "datetimeObservation": "<values>", "numberObservation": "<values>" }, "second": { "datetimeObservation": "<values>" } },
  "reportView": { "uiObservation": "<strings>", "gridDateObservation": "<values>", "gridNumberObservation": "<values>" },
  "reportAuthoring": { "editorUiObservation": "<strings>", "filterPanelUiObservation": "<strings>", "filterPanelDatetimeObservation": "<values>", "filterPanelNumberObservation": "<values>", "formatPanelUiObservation": "<strings>", "themePanelUiObservation": "<strings>" },
  "reportPrompt": { "uiObservation": "<strings>", "datetimeObservation": "<values>", "numberObservation": "<values>" },
  "reportResult": { "gridDateObservation": "<values>", "gridNumberObservation": "<values>" },
  "libraryBlades": { "favoriteUiObservation": "<strings>", "recentUiObservation": "<strings>", "snapshotsUiObservation": "<strings>", "bookmarksUiObservation": "<strings>", "insightsUiObservation": "<strings>", "subscriptionsUiObservation": "<strings>", "cardsUiObservation": "<strings>", "browseFoldersUiObservation": "<strings>" },
  "libraryToolbar": { "dashboardUiObservation": "<strings>", "bookmarkListUiObservation": "<strings>", "bookmarkDatetimeObservation": "<value>", "shareListUiObservation": "<strings>" },
  "returnedToLibraryHome": true
}
\`\`\`
Verify all 25 screenshots and extracted-output.json exist. Close only this named session:
\`\`\`bash
${browserCommand(browser, 'close')}
\`\`\`
Report \`BROWSER_RUN_COMPLETE\` only after artifact verification and browser close succeed.`
}

/** Pure: build the Scenario 2 Playwright browser task for one locale. */
export function buildScenario2BrowserPrompt(params) {
  const context = { ...params, screenshots: screenshotCommands(params.browser, params.outputDir) }
  return [startSection(context), dashboardSection(context), reportSection(context), librarySection(context), extractionSection(context)].join('\n\n')
}
