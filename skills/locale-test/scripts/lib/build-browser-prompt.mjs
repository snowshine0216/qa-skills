/**
 * Pure: build the agent-browser execution prompt for one locale.
 * @param {{ locale: object, dashboard: object, inputs: object, outputDir: string }} params
 * @returns {string}
 */
export function buildBrowserPrompt({ locale, dashboard, inputs, outputDir }) {
  const screenshotDir = `${outputDir}/screenshots`
  return `You are a browser automation agent using the agent-browser CLI.
Complete the following steps exactly in order. After EVERY navigation or click, run \`agent-browser snapshot -i\` before the next action.
Use \`agent-browser --ignore-https-errors\` flags when launching (lab environment with self-signed cert).

## Context
- Locale: ${locale.locale} (${locale.language})
- Library URL: ${locale.url}
- Username: ${locale.user}
- Password: ${locale.pass}
- Dashboard name: ${dashboard.name}
- Dashboard ID: ${dashboard.id}
- Screenshot output dir: ${screenshotDir}
- Extracted output file: ${outputDir}/extracted-output.json

## Input values to type into prompts
- Prompt 1 — Number/value: ${inputs.numberValue}
- Prompt 2 — Datetime: ${inputs.datetimeValue}
- Prompt 2 reprompt — Datetime: ${inputs.datetimeValue2}

## Steps

### STEP 1 — Login
\`\`\`bash
agent-browser --headed --ignore-https-errors open "${locale.url}"
agent-browser wait --load networkidle
agent-browser snapshot -i
\`\`\`
Fill the username field with "${locale.user}" and the password field with "${locale.pass}", then click the login/submit button.
Wait until the Library home page loads.

### STEP 2 — Library home page snapshot and UI string capture
Wait for the page to fully load. Do NOT take the screenshot until actual page content is visible (navigation bar, dashboard cards, or menu items — not just a loading spinner).
\`\`\`bash
agent-browser wait --load networkidle
agent-browser wait 5000
agent-browser snapshot -i
\`\`\`
If the snapshot shows only a loading spinner, blank page, or "(no interactive elements)", wait another 3 seconds and snapshot again before proceeding:
\`\`\`bash
agent-browser wait 3000
agent-browser snapshot -i
\`\`\`
Once the Library home content is confirmed visible:
\`\`\`bash
agent-browser screenshot ${screenshotDir}/01-library-home.png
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
Run \`agent-browser snapshot -i -u\` and find the link for the dashboard named "${dashboard.name}".
The URL format will be: \`<base>/app/<folderID>/${dashboard.id}\`
Navigate to that URL directly:
\`\`\`bash
agent-browser open "<discovered dashboard URL>"
agent-browser wait --load networkidle
agent-browser wait 3000
agent-browser snapshot -i
\`\`\`
The prompt dialog should appear. Take the snapshot:
\`\`\`bash
agent-browser screenshot ${screenshotDir}/02-prompt-empty.png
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
agent-browser click <ref-for-index-3-day>
agent-browser wait 1000
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/02b-prompt3-list.png
\`\`\`
Read the datetime values shown in Prompt 3's "Available:" listbox.
Note the **exact format** of those datetime values — the expected format is \`${locale.datetimeFormat1}\`.
Do NOT select or click any element from the list. Confirm the Selected box shows "(none)".

### STEP 5 — Fill Prompt 1 and Prompt 2 only
Type the number value directly into Prompt 1. For Prompt 2, click the calendar icon, navigate the calendar controls, and select May 15, 2022. Do not type the date into the date textbox. Then fill the separate hour input, minute input, and second input with \`21\`, \`01\`, and \`15\` respectively. The resulting logical datetime must equal \`${inputs.datetimeValue}\`:
\`\`\`bash
agent-browser fill <ref-for-prompt1-textbox> "${inputs.numberValue}"
agent-browser click <ref-for-prompt2-calendar-icon>
agent-browser snapshot -i
# Use the calendar month/year controls as needed, then select May 15, 2022.
agent-browser click <ref-for-May-15-2022-calendar-cell>
agent-browser fill <ref-for-prompt2-hour-input> "21"
agent-browser fill <ref-for-prompt2-minute-input> "01"
agent-browser fill <ref-for-prompt2-second-input> "15"
agent-browser wait 3000
\`\`\`
After filling:
\`\`\`bash
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/03-prompt-filled.png
\`\`\`
Then click the Apply/Run button to submit:
\`\`\`bash
agent-browser click <ref-for-apply-button>
agent-browser wait --load networkidle
agent-browser wait 3000
\`\`\`

### STEP 6 — Capture result WITH filter panel open and record UI strings
Do NOT close the Filter panel. Take the full screenshot with the filter panel visible:
\`\`\`bash
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/04-result-full.png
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
agent-browser screenshot ${screenshotDir}/05-result-closeup.png
\`\`\`

### STEP 7 — Re-Prompt with new datetime value
Click the Re-Prompt button to open the prompt dialog again:
\`\`\`bash
agent-browser click <ref-for-reprompt-button>
agent-browser wait --load networkidle
agent-browser wait 3000
agent-browser snapshot -i
\`\`\`
For Prompt 2, click the calendar icon and select May 16, 2022. Do not type the date into the date textbox. Then fill the separate hour input, minute input, and second input with \`21\`, \`01\`, and \`15\` respectively. The resulting logical datetime must equal \`${inputs.datetimeValue2}\`:
\`\`\`bash
agent-browser click <ref-for-prompt2-calendar-icon>
agent-browser snapshot -i
# Use the calendar month/year controls as needed, then select May 16, 2022.
agent-browser click <ref-for-May-16-2022-calendar-cell>
agent-browser fill <ref-for-prompt2-hour-input> "21"
agent-browser fill <ref-for-prompt2-minute-input> "01"
agent-browser fill <ref-for-prompt2-second-input> "15"
agent-browser wait 2000
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/06-reprompt-filled.png
\`\`\`
Click the Apply/Run button to submit the reprompt:
\`\`\`bash
agent-browser click <ref-for-apply-button>
agent-browser wait --load networkidle
agent-browser wait 3000
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/07-reprompt-result.png
\`\`\`
After the dashboard reloads, read the **first data row** from the result grid:
- First row Date value (Day column) — record the exact text as displayed (expected format \`${locale.datetimeFormat1}\`)
- First row Cost value — record the exact text as displayed
Record whether the reprompt completed successfully (dashboard reloaded with new results).

### STEP 8 — Open unpublished dashboard and capture server error message
Navigate back to the Library home page:
\`\`\`bash
agent-browser open "${locale.url}"
agent-browser wait --load networkidle
agent-browser wait 3000
agent-browser snapshot -i
\`\`\`
Find and open the dashboard named "D02_ServerMessage_Unpublish" (ID: 9749EEC68E414F5D2E9FC591B10F3323). The URL format will be: \`<base>/app/<folderID>/9749EEC68E414F5D2E9FC591B10F3323\`
\`\`\`bash
agent-browser open "<discovered D02 dashboard URL>"
agent-browser wait --load networkidle
agent-browser wait 3000
agent-browser snapshot -i
\`\`\`
A Server Error dialog is expected to appear. Take a screenshot:
\`\`\`bash
agent-browser screenshot ${screenshotDir}/08-server-error.png
\`\`\`
Click the "Show details" button/link in the error dialog:
\`\`\`bash
agent-browser click <ref-for-show-details>
agent-browser wait 1000
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/09-server-error-details.png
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
agent-browser close --all
\`\`\`

## Done
Report "BROWSER_RUN_COMPLETE" when all steps are finished.`
}
