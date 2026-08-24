import { extractDatePattern } from './build-scenario2-validator-prompt.mjs'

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
    browserCommand(browser, `run-code "async page => { await page.setViewportSize({ width: 1920, height: 1080 }); const size = page.viewportSize(); if (!size || size.width !== 1920 || size.height !== 1080) throw new Error('Expected 1920x1080 viewport'); await page.screenshot({ path: '${outputDir}/screenshots/${name}' }) }"`),
  ]))
}

function reportSteadyReadyCode() {
  return `async page => { const timeout = 60_000; await page.locator('[role=progressbar]').first().waitFor({ state: 'hidden', timeout }); await page.locator('.ag-root[role=grid]').waitFor({ state: 'visible', timeout }); await page.locator('.ag-center-cols-container [role=row]').first().waitFor({ state: 'visible', timeout }); await page.locator('.report-footer__right').waitFor({ state: 'visible', timeout }); await page.waitForFunction(() => { const text = document.querySelector('.report-footer__right')?.textContent ?? ''; const token = text.match(/\\d[\\d\\s\\u00A0\\u202F.,]*/)?.[0] ?? ''; return Number(token.replace(/[^\\d]/g, '')) > 0 }, null, { timeout }) }`
}

function reportReadinessArmCode() {
  return `async page => { await page.evaluate(() => { window.__localeTestReportReadiness?.observer?.disconnect(); const footerBefore = document.querySelector('.report-footer__right')?.textContent ?? ''; const visibleProgress = () => Array.from(document.querySelectorAll('[role=progressbar]')).some(element => getComputedStyle(element).visibility !== 'hidden' && element.getClientRects().length); const state = { footerBefore, progressSeen: false, observer: null }; state.observer = new MutationObserver(() => { if (visibleProgress()) state.progressSeen = true }); state.observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true }); if (visibleProgress()) state.progressSeen = true; window.__localeTestReportReadiness = state }) }`
}

function reportPostApplyReadyCode() {
  return `async page => { const timeout = 60_000; try { await page.waitForFunction(() => { const state = window.__localeTestReportReadiness; const visible = selector => { const element = document.querySelector(selector); return Boolean(element && getComputedStyle(element).visibility !== 'hidden' && element.getClientRects().length) }; const footerText = document.querySelector('.report-footer__right')?.textContent ?? ''; const token = footerText.match(/\\d[\\d\\s\\u00A0\\u202F.,]*/)?.[0] ?? ''; return Boolean(state) && !visible('[role=progressbar]') && visible('.ag-root[role=grid]') && visible('.ag-center-cols-container [role=row]') && Number(token.replace(/[^\\d]/g, '')) > 0 && (state.progressSeen || footerText !== state.footerBefore) }, null, { timeout }) } finally { await page.evaluate(() => { window.__localeTestReportReadiness?.observer?.disconnect(); delete window.__localeTestReportReadiness }) } }`
}

function reportInitialDetectionCode() {
  return `async page => { const timeout = 60_000; const initialPrompt = page.locator('.mstrPromptEditor'); await page.waitForFunction(() => { const visible = selector => { const element = document.querySelector(selector); return Boolean(element && getComputedStyle(element).visibility !== 'hidden' && element.getClientRects().length) }; return visible('.mstrPromptEditor') || (visible('.ag-root[role=grid]') && visible('.ag-center-cols-container [role=row]')) }, null, { timeout }); const initialSurface = await initialPrompt.isVisible() ? 'initial prompt' : 'ready consumption grid'; console.log('Initial report surface', initialSurface) }`
}

function evidenceContractSection({ objects }) {
  return `## Mandatory checkpoint evidence contract

- Always verify the checkpoint surface identity before every screenshot using a fresh snapshot plus visible, surface-specific evidence: object title and grid for consumption; edit URL and editor chrome for authoring; the opened panel/dialog/menu title and content; or the selected Library blade and its content. A screenshot file existing does not prove checkpoint success.
- After every new tab or page appears, identify the correct target page by its expected URL or visible object title, bring that target page to front, set its viewport to 1920x1080, and take a fresh snapshot on that target page before any checkpoint screenshot. Never capture a checkpoint from the wrong tab or page.
- To locate "${objects.reportAuthoring.name}" or "${objects.libraryToolbar.name}", use an exact visible Home card first. If absent, use committed Global Search: fill the exact name and press Enter. Never trust a type-ahead suggestion. Only click an exact result row that displays owner and modified metadata.
- For virtualized results or asynchronous readiness, use an element/state wait with a 60-second timeout safety limit and take a fresh snapshot after each state change. Never treat a fixed sleep as readiness. If the target surface remains unavailable, record an explicit \`BLOCKED: <reason>\` observation, stop that dependent checkpoint chain, and do not manufacture its remaining screenshots.
- Never save Library Home or the previous surface under a later checkpoint filename. A blocker screenshot is allowed only when it visibly proves the checkpoint-specific failed attempt; otherwise leave that screenshot absent and record the blocker.
- Capture only through the supplied \`run-code\` commands using \`page.screenshot\`; they reject a non-1920x1080 viewport. During final artifact verification, verify every captured PNG is exactly 1920x1080.
- At the final artifact gate, compare captured PNG basenames against the supplied canonical checkpoint names and require no missing or unexpected basenames. Never create a PNG with a non-canonical basename. A BLOCKED dependent chain may omit canonical files only when every missing checkpoint has a related explicit blocker observation.
- Byte-compare screenshots for checkpoints that require a visible UI state change: byte-identical screenshots are an evidence error; reopen the real target surface and recapture or record a blocker. Only 01-library-home.png, 13-library-returned.png, and 25-library-final.png may be byte-identical when Library Home did not change.`
}

function startSection({ locale, objects, inputs, outputDir, browser, screenshots }) {
  const cli = command => browserCommand(browser, command)
  const headed = browser.headless ? '' : ' --headed'
  const datePattern = extractDatePattern(locale.datetimeFormat1)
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
- Expected grid date format: ${datePattern}
- Expected report prompt date format: ${datePattern}
- Expected number format: ${locale.numberFormat}
- Extracted output: ${outputDir}/extracted-output.json

## Start and login
\`\`\`bash
${cli(`--config="${browser.configPath}" open --browser=chrome${headed} "${locale.url}"`)}
${cli('resize 1920 1080')}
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

function reportSection({ objects, inputs, screenshots, browser }) {
  return `## Report Scenario

From Library home, open the exact report "${objects.reportAuthoring.name}". Run this executable 60-second wait for either the initial prompt or the ready consumption grid; branch only after it reports the matching surface. If it reports the prompt, enter \`${inputs.numberValue}\`, select the calendar date represented by \`${inputs.datetimeValue}\` through the calendar icon, enter hour, minute, and second through their time inputs, and apply. Record localized consumption UI and exact result-grid datetime and number values:
\`\`\`bash
${browserCommand(browser, `run-code "${reportInitialDetectionCode()}"`)}
\`\`\`
If the detection output is \`initial prompt\`, fill the values, run the labeled arm command immediately before clicking the localized Apply ref, then run the labeled post-Apply readiness command. If it is \`ready consumption grid\`, do not arm or answer a prompt; run only the labeled steady readiness command. Do not take 06 until the command for the detected branch completes.
\`\`\`bash
# INITIAL-PROMPT ONLY: arm immediately before clicking Apply.
${browserCommand(browser, `run-code "${reportReadinessArmCode()}"`)}
# INITIAL-PROMPT ONLY: click the localized Apply ref, then run post-Apply readiness.
${browserCommand(browser, `run-code "${reportPostApplyReadyCode()}"`)}
# READY-CONSUMPTION-GRID ONLY: steady readiness.
${browserCommand(browser, `run-code "${reportSteadyReadyCode()}"`)}
\`\`\`
\`\`\`bash
${screenshots['06-report-view.png']}
\`\`\`
Before each of the following report screenshots, take a fresh snapshot, identify the target's surface-specific locator, then wait on it with \`locator.waitFor({ state: 'visible' })\`; do not capture until that wait resolves. Report authoring: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot.

From the report consumption toolbar, choose the localized Edit action, verify authoring mode, record localized editor UI, and capture:
\`\`\`bash
${screenshots['07-report-authoring.png']}
\`\`\`
Filter panel: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Format panel: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Theme panel: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot.

Open the Filter panel, Format panel, and Theme panel in order. For Filter, record the Filter panel metric value in addition to localized strings. Capture each visible panel:
\`\`\`bash
${screenshots['08-report-filter-panel.png']}
${screenshots['09-report-format-panel.png']}
${screenshots['10-report-theme-panel.png']}
\`\`\`
Resume prompt: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Trigger Resume Data Retrieval. Wait for the prompt answer dialog; record localized OOTB UI plus exact date/time and number defaults. Capture:
\`\`\`bash
${screenshots['11-report-prompt-dialog.png']}
\`\`\`
After 11, run the arm command immediately before clicking the localized Apply action without changing defaults; then run post-Apply readiness before recording values or taking the result screenshot:
\`\`\`bash
${browserCommand(browser, `run-code "${reportReadinessArmCode()}"`)}
# Click the localized Apply ref, then run this post-Apply readiness command.
${browserCommand(browser, `run-code "${reportPostApplyReadyCode()}"`)}
\`\`\`
result grid: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Record exact datetime and number values, and capture:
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
Open the toolbar bookmark list and record its localized OOTB strings. Record the exact bookmark date as displayed in \`bookmarkDatetimeObservation\`. If the UI also displays a time, record it too; preserve the complete visible value as bookmark datetime evidence, then capture:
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
  "reportAuthoring": { "editorUiObservation": "<strings>", "filterPanelUiObservation": "<strings>", "filterPanelNumberObservation": "<values>", "formatPanelUiObservation": "<strings>", "themePanelUiObservation": "<strings>" },
  "reportPrompt": { "uiObservation": "<strings>", "datetimeObservation": "<values>", "numberObservation": "<values>" },
  "reportResult": { "gridDateObservation": "<values>", "gridNumberObservation": "<values>" },
  "libraryBlades": { "favoriteUiObservation": "<strings>", "recentUiObservation": "<strings>", "snapshotsUiObservation": "<strings>", "bookmarksUiObservation": "<strings>", "insightsUiObservation": "<strings>", "subscriptionsUiObservation": "<strings>", "cardsUiObservation": "<strings>", "browseFoldersUiObservation": "<strings>" },
  "libraryToolbar": { "dashboardUiObservation": "<strings>", "bookmarkListUiObservation": "<strings>", "bookmarkDatetimeObservation": "<value>", "shareListUiObservation": "<strings>" },
  "returnedToLibraryHome": true
}
\`\`\`
File count alone is not artifact verification. For every checkpoint, verify real target-surface evidence or an explicit blocker in the related observation; verify every present PNG has the expected identity and dimensions. Do not report \`BROWSER_RUN_COMPLETE\` merely because 25 files exist. Close only this named session:
\`\`\`bash
${browserCommand(browser, 'close')}
\`\`\`
Report \`BROWSER_RUN_COMPLETE\` only after artifact verification and browser close succeed.`
}

/** Pure: build the Scenario 2 Playwright browser task for one locale. */
export function buildScenario2BrowserPrompt(params) {
  const context = { ...params, screenshots: screenshotCommands(params.browser, params.outputDir) }
  return [startSection(context), evidenceContractSection(context), dashboardSection(context), reportSection(context), librarySection(context), extractionSection(context)].join('\n\n')
}
