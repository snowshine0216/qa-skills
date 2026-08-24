/**
 * Pure: build the Playwright execution prompt for one Scenario 1 locale.
 * @param {{ locale: object, dashboard: object, inputs: object, outputDir: string, browser?: object }} params
 * @returns {string}
 */
function calendarSelectionCode({ day, locale }) {
  return `async page => { const prompt2 = page.locator('.mstrPromptQuestion:has([aria-label=\\\"2.Date\\\"])'); const calendarIcon = prompt2.locator('.mstrCalendarAndTimePickerCellCalendarButton'); await calendarIcon.waitFor({ state: 'visible' }); await calendarIcon.click(); const popup = page.locator('.mstrCalendar.mstrAsPopup'); await popup.waitFor({ state: 'visible' }); const title = popup.locator('.mstr-rc-3-calendar-caption__title'); await title.waitFor({ state: 'visible' }); const targetYear = 2022; const targetMonthIndex = 4; const monthNames = Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat('${locale}', { month: 'long' }).format(new Date(targetYear, month, 1)).toLocaleLowerCase()); const captionText = async () => (await title.textContent() || '').trim(); const captionState = text => ({ year: Number(text.match(/\\b\\d{4}\\b/)?.[0]), monthIndex: monthNames.findIndex(name => text.toLocaleLowerCase().includes(name)) }); const waitForCaptionChange = before => page.waitForFunction(({ before, selector }) => (document.querySelector(selector)?.textContent || '').trim() !== before, { before, selector: '.mstrCalendar.mstrAsPopup .mstr-rc-3-calendar-caption__title' }, { timeout: 5_000 }); const nextYear = popup.getByLabel('Go to next year'); const previousYear = popup.getByLabel('Go to previous year'); const nextMonth = popup.getByLabel('Go to next month'); const previousMonth = popup.getByLabel('Go to previous month'); for (let attempt = 0; attempt < 24; attempt += 1) { const before = await captionText(); const { year, monthIndex } = captionState(before); if (year === targetYear && monthIndex === targetMonthIndex) break; const control = year < targetYear ? nextYear : year > targetYear ? previousYear : monthIndex < targetMonthIndex ? nextMonth : previousMonth; await control.waitFor({ state: 'visible' }); await control.click(); await waitForCaptionChange(before) } const finalCaption = await captionText(); const { year: finalYear, monthIndex: finalMonthIndex } = captionState(finalCaption); if (finalYear !== targetYear || finalMonthIndex !== targetMonthIndex) throw new Error('Calendar did not reach May 2022'); const dayValue = page.locator('.mstr-rc-3-calendar-day-content__value').filter({ hasText: /^${day}$/ }); const dayButton = popup.locator('button.rdp-day:not(.mstr-rc-3-calendar__outside)').filter({ has: dayValue }).first(); await dayButton.waitFor({ state: 'visible' }); await dayButton.click(); const dateTextbox = prompt2.getByRole('textbox').first(); await dateTextbox.waitFor({ state: 'visible' }); console.log('date textbox readback', await dateTextbox.inputValue()) }`
}

export function buildBrowserPrompt({ locale, dashboard, inputs, outputDir, browser = {} }) {
  const screenshotDir = `${outputDir}/screenshots`
  const sessionName = browser.sessionName ?? `locale-s1-${locale.locale.toLowerCase()}`
  const configPath = browser.configPath ?? '<absolute skills/locale-test/playwright.config.json>'
  const pw = `playwright-cli -s=${sessionName}`
  return `You are a browser automation agent using the playwright-cli skill and CLI.
Complete the following steps exactly in order. Use only the named session \`${sessionName}\` for this locale.

## Context
- Locale: ${locale.locale} (${locale.language})
- Library URL: ${locale.url}
- Username: ${locale.user}
- Password: ${locale.pass}
- Dashboard name: ${dashboard.name}
- Dashboard ID: ${dashboard.id}
- Screenshot output dir: ${screenshotDir}
- Extracted output file: ${outputDir}/extracted-output.json
- Session name: ${sessionName}
- Playwright config: ${configPath}

## Input values to type into prompts
- Prompt 1 — Number/value: ${inputs.numberValue}
- Prompt 2 — Datetime: ${inputs.datetimeValue}
- Prompt 2 reprompt — Datetime: ${inputs.datetimeValue2}

## Steps

### STEP 1 — Login
\`\`\`bash
${pw} open "${locale.url}" --config=${configPath} --headed
${pw} resize 1920 1080
${pw} run-code "async page => await page.waitForLoadState('networkidle')"
${pw} snapshot
\`\`\`
Fill the username field with "${locale.user}" and the password field with "${locale.pass}", then click the login/submit button.
Wait until the Library home page loads.

### STEP 2 — Library home page snapshot and UI string capture
Wait for the page to fully load. Do NOT take the screenshot until actual page content is visible (navigation bar, dashboard cards, or menu items — not just a loading spinner).
\`\`\`bash
${pw} run-code "async page => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(5000) }"
${pw} snapshot
\`\`\`
If the snapshot shows only a loading spinner, blank page, or "(no interactive elements)", wait another 3 seconds and snapshot again before proceeding:
\`\`\`bash
${pw} run-code "async page => await page.waitForTimeout(3000)"
${pw} snapshot
\`\`\`
Once the Library home content is confirmed visible:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/01-library-home.png
\`\`\`
From the snapshot, read and record these OOTB UI strings (ignore dashboard/document names and usernames — those are user-defined):
- Page heading (e.g. "Library")
- Sidebar toggle button label (e.g. "Show Sidebar")
- Sort button label (e.g. "Sort By: Date Viewed")
- Create button label (e.g. "Create New")
- Favorites section heading (e.g. "Favorites (5)")
- Home section heading (e.g. "Home (233)")
- "Viewed" label on cards (e.g. "Viewed")
Also note any datetime shown on the home page and its format.

### STEP 3 — Discover dashboard URL and open it
First inspect the current Home page links:
\`\`\`bash
${pw} snapshot
\`\`\`
An exact Home match requires both: its title exactly equals "${dashboard.name}", and its URL contains the configured object ID "${dashboard.id}" in the path \`/app/<folderID>/${dashboard.id}\`. For a candidate exact-title link, read its real URL with \`${pw} eval "el => el.href" <ref-for-exact-dashboard-link>\`. If that exact link is present, use its URL and skip the fallback below.

If the exact link is absent from Home, use the Home Global Search combobox with the exact dashboard name:
\`\`\`bash
${pw} fill <ref-for-home-global-search-combobox> "${dashboard.name}"
${pw} press <ref-for-home-global-search-combobox> Enter
${pw} snapshot
# If search readiness is not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
Poll for up to 10 attempts. Search is ready only when the snapshot is not blank, the loading spinner is absent, and the full Global Search results are visible. In those full results, accept only a link whose title exactly equals "${dashboard.name}" and whose URL, read with \`${pw} eval "el => el.href" <ref-for-exact-dashboard-link>\`, contains the configured object ID "${dashboard.id}" in \`/app/<folderID>/${dashboard.id}\`.

If search readiness or that exact title-and-ID link is still absent after 10 attempts, report the run as blocked and stop before opening a dashboard. Do not open a similarly named or partial match.

Open only the exact Home or Global Search match:
\`\`\`bash
${pw} goto "<exact matched dashboard URL>"
${pw} run-code "async page => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(3000) }"
${pw} snapshot
\`\`\`
The prompt dialog should appear. Take the snapshot:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/02-prompt-empty.png
\`\`\`
From the snapshot, read and record these OOTB prompt dialog UI strings (ignore prompt names like "Cost", "Date", "Day" — those are user-defined):
- Dialog title (e.g. "Prompt")
- Index panel label (e.g. "Index")
- Apply button label (e.g. "Apply")
- Cancel button label (e.g. "Cancel")
- View summary toggle label (e.g. "View summary")
- Available list label (e.g. "Available:")
- Selected list label (e.g. "Selected:")
- Match case checkbox label (e.g. "Match case")
- Operator dropdown value (e.g. "Greater than or equal to")

### STEP 4 — Observe Prompt 3 element list datetime format
Click the last item in the Index panel (the "Day" prompt entry) to scroll the dialog to Prompt 3, making the Available listbox fully visible:
\`\`\`bash
${pw} click <ref-for-index-3-day>
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
${pw} screenshot --filename=${screenshotDir}/02b-prompt3-list.png
\`\`\`
Read the datetime values shown in Prompt 3's "Available:" listbox.
Note the **exact format** of those datetime values — the expected format is \`${locale.datetimeFormat1}\`.
Do NOT select or click any element from the list. Confirm the Selected box shows "(none)".

### STEP 5 — Fill Prompt 1 and Prompt 2 only
Type the number value directly into Prompt 1. For Prompt 2, click the calendar icon through the verified scoped calendar surface below to select May 15, 2022. Do not type the date into the date textbox. Then fill the separate hour input, minute input, and second input with \`21\`, \`01\`, and \`15\` respectively. The resulting logical datetime must equal \`${inputs.datetimeValue}\`:
\`\`\`bash
${pw} fill <ref-for-prompt1-textbox> "${inputs.numberValue}"
${pw} run-code "${calendarSelectionCode({ day: 15, locale: locale.locale })}"
${pw} fill <ref-for-prompt2-hour-input> "21"
${pw} fill <ref-for-prompt2-minute-input> "01"
${pw} fill <ref-for-prompt2-second-input> "15"
${pw} snapshot
\`\`\`
Playwright \`fill\` clears each segmented field before entering its value. Read back the three time inputs with DOM value evaluation and confirm hour = "21", minute = "01", and second = "15":
\`\`\`bash
${pw} eval "el => el.value" <ref-for-prompt2-hour-input>
${pw} eval "el => el.value" <ref-for-prompt2-minute-input>
${pw} eval "el => el.value" <ref-for-prompt2-second-input>
\`\`\`
If any value mismatches, retry the entire three-field \`fill\` sequence exactly once using the current refs, then snapshot and read back all three fields again with the same \`eval "el => el.value"\` commands. If any value still mismatches after that single retry, report the run as blocked and do not click Apply.

Only after the exact readback is confirmed:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/03-prompt-filled.png
\`\`\`
Then click the Apply/Run button to submit:
\`\`\`bash
${pw} click <ref-for-apply-button>
\`\`\`

### INITIAL RESULT READINESS
Do not use a fixed delay as evidence that the result is ready. Poll with \`${pw} snapshot\` for up to 10 attempts, waiting 1 second between attempts:
\`\`\`bash
${pw} snapshot
# If the readiness conditions below are not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
The result is ready only when the snapshot is not blank, the loading spinner is absent, and either a first non-empty data row in a real result grid or the Re-Prompt button is visible. Do not enter STEP 6 until these conditions are confirmed. If they are not met after 10 attempts, report the run as blocked; do not take result screenshots or extract loading/blank content as valid results.

### STEP 6 — Capture result WITH filter panel open and record UI strings
Inspect the current snapshot instead of assuming the Filter panel is already open. If the Filter panel is closed (for example, only the Filters bar is visible), open it and immediately inspect the updated snapshot:
\`\`\`bash
${pw} snapshot
${pw} click <ref-for-filters-bar>
${pw} snapshot
\`\`\`
Whether it was already open or you just opened it, poll with \`${pw} snapshot\` for up to 10 attempts, waiting 1 second between attempts, until the Filter panel title and its qualifier/date content are visible:
\`\`\`bash
${pw} snapshot
# If the real panel content is not visible, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
A shell, empty panel, loading indicator, or Filters bar alone is not valid panel content. If the real content cannot be confirmed after 10 attempts, report the run as blocked and do not take screenshots or extract Filter panel values.

Only after the panel content is confirmed, take the full screenshot with the Filter panel visible:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/04-result-full.png
\`\`\`
From the snapshot, read and record these OOTB dashboard page UI strings (ignore column headers like "Year", "Day", "Cost", "Revenue" — those are user-defined metric/attribute names):
- Filters bar label (e.g. "FILTERS (1)")
- Filter panel title (e.g. "Filter Data")
- Add filters button label (e.g. "Add Filters")
- Clear all button label (e.g. "Clear All Filters")
- Filter qualifier word (e.g. "After" in "After 5/15/2022")
- Re-Prompt button label (e.g. "Re-Prompt")
- View all link label (e.g. "View all")
Also read the **first data row** from each of the two grids (the row immediately after the column headers):
- Grid 1 first row Date value (Day column) — record the exact text as displayed
- Grid 1 first row Cost value — record the exact text as displayed
- Grid 2 first row Date value (Day column) — record the exact text as displayed
Also note:
- The datetime format shown in the Filter panel (e.g. "After 5/15/2022 9:01:15 PM" — what format is the datetime?)
- The datetime values shown in the result grid (Day column format) — expected \`${locale.datetimeFormat1}\`
- The number values shown in the result grid (Cost/Revenue column format)

Then scroll to focus on the data grid values and take a close-up:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/05-result-closeup.png
\`\`\`

### STEP 7 — Re-Prompt with new datetime value
Click the Re-Prompt button to open the prompt dialog again:
\`\`\`bash
${pw} click <ref-for-reprompt-button>
${pw} run-code "async page => await page.waitForLoadState('networkidle')"
${pw} run-code "async page => await page.waitForTimeout(3000)"
${pw} snapshot
\`\`\`
For Prompt 2, click the calendar icon through the same verified scoped calendar surface and select May 16, 2022. Do not type the date into the date textbox. Then fill the separate hour input, minute input, and second input with \`21\`, \`01\`, and \`15\` respectively. The resulting logical datetime must equal \`${inputs.datetimeValue2}\`:
\`\`\`bash
${pw} run-code "${calendarSelectionCode({ day: 16, locale: locale.locale })}"
${pw} fill <ref-for-prompt2-hour-input> "21"
${pw} fill <ref-for-prompt2-minute-input> "01"
${pw} fill <ref-for-prompt2-second-input> "15"
${pw} snapshot
${pw} eval "el => el.value" <ref-for-prompt2-hour-input>
${pw} eval "el => el.value" <ref-for-prompt2-minute-input>
${pw} eval "el => el.value" <ref-for-prompt2-second-input>
\`\`\`
Read back the three reprompt time inputs and confirm hour = "21", minute = "01", and second = "15". If any value mismatches, retry the entire three-field \`fill\` sequence exactly once using the current refs, then snapshot and read back all three fields again with the same \`eval "el => el.value"\` commands. If any value still mismatches after that single retry, report the run as blocked and do not click Apply.

Only after the exact readback is confirmed:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/06-reprompt-filled.png
\`\`\`
Click the Apply/Run button to submit the reprompt:
\`\`\`bash
${pw} click <ref-for-apply-button>
\`\`\`

### REPROMPT RESULT READINESS
Do not use a fixed delay as evidence that the reprompt result is ready. Poll with \`${pw} snapshot\` for up to 10 attempts, waiting 1 second between attempts:
\`\`\`bash
${pw} snapshot
# If the readiness conditions below are not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
The reprompt result is ready only when the snapshot is not blank, the loading spinner is absent, and either a first non-empty data row in a real result grid or the Re-Prompt button is visible. If these conditions are not met after 10 attempts, report the run as blocked. Do not take 07-reprompt-result.png or extract loading/blank content as valid reprompt results.

Only after readiness is confirmed:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/07-reprompt-result.png
\`\`\`
After the dashboard reloads, read the **first data row** from the result grid:
- First row Date value (Day column) — record the exact text as displayed (expected format \`${locale.datetimeFormat1}\`)
- First row Cost value — record the exact text as displayed
Record whether the reprompt completed successfully (dashboard reloaded with new results).

### STEP 8 — Open unpublished dashboard and capture server error message
Navigate back to the Library home page:
\`\`\`bash
${pw} goto "${locale.url}"
${pw} run-code "async page => await page.waitForLoadState('networkidle')"
${pw} run-code "async page => await page.waitForTimeout(3000)"
${pw} snapshot
\`\`\`
Use the Home Global Search combobox to run a full search for the exact dashboard name "D02_ServerMessage_Unpublish":
\`\`\`bash
${pw} fill <ref-for-home-global-search-combobox> "D02_ServerMessage_Unpublish"
${pw} press <ref-for-home-global-search-combobox> Enter
${pw} snapshot
# If search readiness is not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
Poll for up to 10 attempts. Search is ready only when the snapshot is not blank, the loading spinner is absent, and the full Global Search results are visible. Accept only a link whose title exactly equals "D02_ServerMessage_Unpublish" and whose URL, read with \`${pw} eval "el => el.href" <ref-for-exact-D02-link>\`, contains object ID "9749EEC68E414F5D2E9FC591B10F3323" in \`/app/<folderID>/9749EEC68E414F5D2E9FC591B10F3323\`.

If readiness or that exact title-and-ID link is absent after 10 attempts, report the run as blocked and stop. Never choose a similar or partial match. Otherwise open only the exact URL:
\`\`\`bash
${pw} goto "<exact matched D02 dashboard URL>"
${pw} snapshot
\`\`\`
A Server Error dialog is expected to appear. Take a screenshot:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/08-server-error.png
\`\`\`
Click the "Show details" button/link in the error dialog:
\`\`\`bash
${pw} click <ref-for-show-details>
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
${pw} screenshot --filename=${screenshotDir}/09-server-error-details.png
\`\`\`
Read and record:
- The full error message text as displayed (title + body + any detail text)
- The exact label of the "Show details" button/link as displayed

### STEP 9 — Write extracted output and close browser
Write a JSON file at ${outputDir}/extracted-output.json:
\`\`\`json
{
  "libraryHomeLanguageObservation": "<UI language observed on Library home — nav labels, button text>",
  "libraryHomeDatetimeObservation": "<any datetime shown on Library home and its format>",
  "prompt3ElementListFormat": "<date format observed in Prompt 3 Available list, e.g. M/D/YYYY>",
  "filterPanelDateObservation": "<date shown in filter panel on result page and its format>",
  "resultGridDateFormat": "<date format in result grid Day column, e.g. M/D/YYYY>",
  "resultGridNumberFormat": "<number format in result grid Cost/Revenue column, e.g. $19,356.86>",
  "firstRowDate": "<exact Day value from the first data row in grid 1>",
  "firstRowCost": "<exact Cost value from the first data row in grid 1>",
  "grid2FirstRowDate": "<exact Day value from the first data row in grid 2>",
  "repromptCompleted": true,
  "repromptFirstRowDate": "<exact Day value from the first data row after reprompt>",
  "repromptFirstRowCost": "<exact Cost value from the first data row after reprompt>",
  "serverErrorMessage": "<full error message text shown in the D02 error dialog, including title and body>",
  "showDetailsLabel": "<exact text of the Show details button/link>",
  "uiStrings": {
    "libraryHome": {
      "pageHeading": "<exact text of page heading>",
      "sidebarButton": "<exact text of sidebar toggle button>",
      "sortButton": "<exact text of sort button>",
      "createButton": "<exact text of create button>",
      "favoritesHeading": "<exact text of Favorites section heading>",
      "homeHeading": "<exact text of Home section heading>",
      "viewedLabel": "<exact word used for 'Viewed' on cards>"
    },
    "promptDialog": {
      "dialogTitle": "<exact text of dialog title>",
      "indexLabel": "<exact text of Index panel label>",
      "applyButton": "<exact text of Apply button>",
      "cancelButton": "<exact text of Cancel button>",
      "viewSummaryLabel": "<exact text of View summary toggle>",
      "availableLabel": "<exact text of Available list label>",
      "selectedLabel": "<exact text of Selected list label>",
      "matchCaseLabel": "<exact text of Match case checkbox>",
      "operatorLabel": "<exact text of operator dropdown>"
    },
    "dashboardPage": {
      "filtersLabel": "<exact text of Filters bar label>",
      "filterPanelTitle": "<exact text of Filter panel title>",
      "addFiltersButton": "<exact text of Add Filters button>",
      "clearAllButton": "<exact text of Clear All Filters button>",
      "filterQualifier": "<exact qualifier word, e.g. After>",
      "repromptButton": "<exact text of Re-Prompt button>",
      "viewAllLink": "<exact text of View all link>"
    }
  }
}
\`\`\`

Close the browser:
\`\`\`bash
${pw} close
\`\`\`

## Done
Report "BROWSER_RUN_COMPLETE" when all steps are finished.`
}
